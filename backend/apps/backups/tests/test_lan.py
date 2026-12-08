import sys
from datetime import timedelta
from ipaddress import IPv4Address

import pytest
from django.db import OperationalError, connection
from django.utils import timezone

from apps.backups import lan, standby
from apps.backups.models import Standby

pytestmark = pytest.mark.django_db(transaction=True)

ADDRESS = IPv4Address("192.168.1.106")


@pytest.fixture
def paired(monkeypatch):
    monkeypatch.setenv("PONISTRA_PEER", "standby.example.org")
    monkeypatch.setenv("PONISTRA_ADDRESS", str(ADDRESS))


@pytest.fixture
def own_side():
    with connection.cursor() as cursor:
        return standby.side(cursor)


@pytest.mark.parametrize(
    "given, found",
    [("", None), (" 192.168.1.106 ", ADDRESS), ("10.0.0.9", IPv4Address("10.0.0.9"))],
)
def test_the_address_is_an_ipv4_address_or_none(monkeypatch, given, found):
    monkeypatch.setenv("PONISTRA_ADDRESS", given)
    assert lan.configured() == found


def test_an_ipv6_address_is_refused(monkeypatch):
    monkeypatch.setenv("PONISTRA_ADDRESS", "2001:db8::6")
    with pytest.raises(ValueError, match="no IPv4 address"):
        lan.configured()


FAKE = """#!{python}
import json, os, sys, time

state = os.environ["FAKE_DIR"]
held = False


def control(name):
    try:
        return open(os.path.join(state, name)).read().strip()
    except FileNotFoundError:
        return ""


for line in sys.stdin:
    line = " ".join(line.split())
    with open(os.path.join(state, "looks"), "a") as looks:
        looks.write(line + "\\n")
    if line not in ("primary", "primary vouched", "standby", "unknown"):
        sys.exit(1)
    if control("crash"):
        sys.exit(3)
    if control("hang"):
        time.sleep(60)
    elsewhere = ""
    if line == "primary" and control("elsewhere"):
        elsewhere = control("elsewhere")
    elif line.startswith("primary"):
        held = True
    elif line == "standby":
        held = False
    answer = {{"address": sys.argv[2], "held": held}}
    if elsewhere:
        answer["elsewhere"] = elsewhere
    if control("error"):
        answer["error"] = control("error")
    print(json.dumps(answer), flush=True)
open(os.path.join(state, "released"), "w").write(sys.argv[2])
"""


class Network:
    """The ponistra-pair the service runs, played by a script that keeps what it was told."""

    def __init__(self, monkeypatch, tmp_path):
        self.dir = tmp_path / "pair"
        self.dir.mkdir()
        program = tmp_path / "ponistra-pair"
        program.write_text(FAKE.format(python=sys.executable))
        program.chmod(0o755)
        monkeypatch.setattr(lan, "PROGRAM", str(program))
        monkeypatch.setenv("FAKE_DIR", str(self.dir))

    def set(self, name: str, value: str = "1") -> None:
        (self.dir / name).write_text(value)

    def clear(self, name: str) -> None:
        (self.dir / name).unlink()

    @property
    def looks(self) -> list[str]:
        path = self.dir / "looks"
        return path.read_text().splitlines() if path.exists() else []

    @property
    def released(self) -> bool:
        return (self.dir / "released").exists()


@pytest.fixture
def network(monkeypatch, tmp_path):
    return Network(monkeypatch, tmp_path)


@pytest.fixture
def holding(paired, network):
    holding = lan.Holding(ADDRESS)
    yield holding
    holding.released()


def peer_is(monkeypatch, other):
    monkeypatch.setattr(standby, "asked", lambda quiet=False: other)


def test_a_primary_its_standby_vouches_for_is_told_so_and_reported_holding_the_address(
    holding, network, monkeypatch, own_side
):
    peer_is(monkeypatch, standby.Side(own_side.system, 0, True))
    holding.looked()
    assert network.looks == ["primary vouched"]
    row = Standby.objects.get(pk=1)
    assert row.address_held and row.address_at and not row.address_elsewhere
    assert lan.state(row)["problem"] == ""


def test_a_primary_whose_peer_does_not_answer_leaves_an_answered_address_alone(
    holding, network, monkeypatch
):
    network.set("elsewhere", "02:00:00:00:02:12")
    peer_is(monkeypatch, None)
    holding.looked()
    assert network.looks == ["primary"]
    row = Standby.objects.get(pk=1)
    assert not row.address_held and row.address_elsewhere == "02:00:00:00:02:12"
    assert lan.state(row)["problem"] == "address_elsewhere"
    network.clear("elsewhere")
    holding.looked()
    row = Standby.objects.get(pk=1)
    assert row.address_held and lan.state(row)["problem"] == ""


def test_a_standby_just_promoted_takes_the_address_without_asking_its_peer(
    holding, network, monkeypatch, own_side
):
    def asked(quiet=False):
        raise AssertionError("the peer was asked")

    monkeypatch.setattr(standby, "asked", asked)
    monkeypatch.setattr(standby, "side", lambda cursor: standby.Side(own_side.system, 0, True))
    holding.looked()
    monkeypatch.setattr(standby, "side", lambda cursor: own_side)
    holding.looked()
    assert network.looks == ["standby", "primary"]


def test_a_primary_its_standby_was_promoted_past_lets_the_address_go_for_good(
    holding, network, monkeypatch, own_side
):
    peer_is(monkeypatch, standby.Side(own_side.system, 0, True))
    holding.looked()
    assert holding.held
    peer_is(monkeypatch, standby.Side(own_side.system, own_side.timeline + 1, False))
    holding.asked_at = float("-inf")
    holding.looked()
    assert not holding.held
    assert Standby.objects.get(pk=1).replaced_at is not None
    peer_is(monkeypatch, None)
    holding.asked_at = float("-inf")
    holding.looked()
    assert not holding.held
    assert network.looks == ["primary vouched", "standby", "standby"]


def test_an_installation_whose_database_does_not_answer_keeps_the_address_a_while(
    holding, network, monkeypatch
):
    peer_is(monkeypatch, None)
    holding.looked()
    assert holding.held

    def failing(cursor):
        raise OperationalError("gone")

    monkeypatch.setattr(standby, "side", failing)
    holding.looked()
    assert holding.held
    holding.answered_at -= lan.STALE.total_seconds()
    holding.looked()
    assert not holding.held
    assert network.looks == ["primary", "unknown", "standby"]


def test_the_childs_error_is_reported(holding, network, monkeypatch):
    network.set("error", "no interface of this server stands in the network of 192.168.1.106")
    peer_is(monkeypatch, None)
    holding.looked()
    row = Standby.objects.get(pk=1)
    assert "network of 192.168.1.106" in row.address_error
    assert lan.state(row)["problem"] == "address_failed"


def test_a_child_that_exits_is_reported_and_replaced_at_the_next_look(
    holding, network, monkeypatch, caplog
):
    peer_is(monkeypatch, None)
    holding.looked()
    first = holding.child
    network.set("crash")
    holding.looked()
    assert holding.child is None and "exited with 3" in holding.error
    assert "holding 192.168.1.106 failed" in caplog.text
    assert "exited with 3" in Standby.objects.get(pk=1).address_error
    network.clear("crash")
    holding.looked()
    assert holding.child is not first and holding.held and not holding.error
    assert not Standby.objects.get(pk=1).address_error


def test_a_child_that_does_not_answer_is_killed_and_replaced(holding, network, monkeypatch):
    monkeypatch.setattr(lan, "ANSWER", 0.5)
    peer_is(monkeypatch, None)
    holding.looked()
    network.set("hang")
    hung = holding.child.process
    holding.looked()
    assert "did not answer within 0.5 s" in holding.error
    assert hung.poll() is not None and holding.child is None
    network.clear("hang")
    holding.looked()
    assert holding.held and not holding.error


def test_a_child_that_is_not_there_is_an_error_not_a_crash(paired, monkeypatch, tmp_path):
    monkeypatch.setattr(lan, "PROGRAM", str(tmp_path / "missing"))
    peer_is(monkeypatch, None)
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert "missing" in Standby.objects.get(pk=1).address_error
    assert holding.child is None


def test_the_child_lets_the_address_go_as_the_service_stops(holding, network, monkeypatch):
    peer_is(monkeypatch, None)
    holding.looked()
    assert not network.released
    holding.released()
    assert network.released and holding.child is None


def test_an_unchanged_state_is_written_again_only_after_a_while(holding, network, monkeypatch):
    peer_is(monkeypatch, None)
    holding.looked()
    first = Standby.objects.get(pk=1).address_at
    holding.looked()
    assert Standby.objects.get(pk=1).address_at == first
    Standby.objects.filter(pk=1).update(address_at=None)
    holding.looked()
    assert Standby.objects.get(pk=1).address_at > first
    holding.reported_at -= lan.REPORT.total_seconds()
    holding.looked()
    assert Standby.objects.get(pk=1).address_at > first


def test_the_health_page_tells_of_an_address_nobody_reports(paired):
    Standby.objects.create(pk=1)
    shown = standby.state()["address"]
    assert shown["address"] == "192.168.1.106" and not shown["held"]
    assert shown["problem"] == "address_silent"
    Standby.objects.filter(pk=1).update(address_at=timezone.now(), address_held=True)
    assert standby.state()["address"]["problem"] == ""
    Standby.objects.filter(pk=1).update(address_at=timezone.now() - timedelta(minutes=4))
    assert standby.state()["address"]["problem"] == "address_silent"


def test_a_pair_without_an_address_shows_none(paired, monkeypatch):
    monkeypatch.delenv("PONISTRA_ADDRESS")
    assert standby.state()["address"] is None


def test_a_promoted_standby_drops_the_old_primarys_report(paired, monkeypatch):
    Standby.objects.create(pk=1, address_at=timezone.now(), address_held=True)
    monkeypatch.setattr("apps.network.address.taken", lambda: [])
    standby.promoted()
    row = Standby.objects.get(pk=1)
    assert row.address_at is None and not row.address_held
