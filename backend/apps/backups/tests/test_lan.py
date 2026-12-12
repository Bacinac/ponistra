import sys
from datetime import timedelta
from ipaddress import IPv4Address

import pytest
from django.db import OperationalError, connection
from django.utils import timezone

from apps.backups import lan, standby
from apps.backups.models import Standby
from apps.core.views import shipped
from apps.journal.entries import Kind
from apps.journal.models import Entry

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
witnesses = sys.argv[4::2]


def control(name):
    try:
        return open(os.path.join(state, name)).read().strip()
    except FileNotFoundError:
        return ""


if witnesses and control("usage"):
    sys.exit(2)
with open(os.path.join(state, "started"), "a") as started:
    started.write(" ".join(sys.argv[3:]) + "\\n")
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
    if not control("plain"):
        answer["witnesses"] = int(control("witnesses") or len(witnesses))
    if control("answered"):
        answer["answered"] = control("answered")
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
    def started(self) -> list[str]:
        return (self.dir / "started").read_text().splitlines()

    @property
    def released(self) -> bool:
        return (self.dir / "released").exists()


@pytest.fixture
def network(monkeypatch, tmp_path):
    return Network(monkeypatch, tmp_path)


class Database:
    """What the service would do to Postgres and tell its primary, kept instead of done: closing
    ends every connection of the server the tests share."""

    def __init__(self, monkeypatch):
        self.closed: list[bool] = []
        self.told: list[str] = []
        self.taken = 0
        self.held = False
        self.streaming = True
        self.keeper = shipped()
        monkeypatch.setattr(standby, "closed", self.closed.append)
        monkeypatch.setattr(standby, "told", lambda unready: self.told.append(unready) or True)
        monkeypatch.setattr(standby, "taken_over", self.take)
        monkeypatch.setattr(standby, "held", lambda: self.held)
        monkeypatch.setattr(standby, "streaming", lambda: self.streaming)
        monkeypatch.setattr(standby, "kept_by", lambda: self.keeper)
        monkeypatch.setattr(standby, "migrated", shipped)

    def take(self) -> None:
        self.taken += 1


@pytest.fixture(autouse=True)
def database(monkeypatch):
    return Database(monkeypatch)


@pytest.fixture
def holding(paired, network):
    holding = lan.Holding(ADDRESS)
    yield holding
    holding.released()


def peer_is(monkeypatch, other):
    monkeypatch.setattr(standby, "asked", lambda quiet=False, timeout=5: other)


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

    peer_is(monkeypatch, None)
    monkeypatch.setattr(standby, "side", lambda cursor: standby.Side(own_side.system, 0, True))
    holding.looked()
    monkeypatch.setattr(standby, "asked", asked)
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


# With witnesses a primary that lost its network closes, a standby whose primary is gone takes over.

WITNESSES = ["192.168.1.2", "192.168.1.3", "192.168.1.4"]
CLOSE = lan.CLOSE.total_seconds()
TAKE = lan.TAKE.total_seconds()


@pytest.fixture
def witnesses():
    Standby.objects.update_or_create(pk=1, defaults={"witnesses": WITNESSES})


@pytest.fixture
def following(monkeypatch, own_side):
    monkeypatch.setattr(standby, "side", lambda cursor: standby.Side(own_side.system, 0, True))


def test_the_child_is_given_the_witnesses_and_started_anew_when_they_change(
    holding, network, monkeypatch, witnesses
):
    peer_is(monkeypatch, None)
    holding.looked()
    assert network.started == ["--witness 192.168.1.2 --witness 192.168.1.3 --witness 192.168.1.4"]
    Standby.objects.filter(pk=1).update(witnesses=["192.168.1.2"])
    holding.looked()
    assert network.started[-1] == "--witness 192.168.1.2" and network.released


def test_a_primary_waits_for_the_witnesses_word_and_then_takes_the_address_and_writes(
    holding, network, monkeypatch, witnesses, database
):
    peer_is(monkeypatch, None)
    network.set("witnesses", "2")
    holding.looked()
    assert network.looks == ["unknown"] and database.closed == []
    holding.looked()
    assert network.looks == ["unknown", "primary"] and holding.held
    assert database.closed == [False]


def test_a_primary_that_sees_neither_its_network_nor_its_standby_closes_and_lets_go(
    holding, network, monkeypatch, witnesses, database
):
    peer_is(monkeypatch, None)
    holding.looked()
    holding.looked()
    assert holding.held
    network.set("witnesses", "1")
    holding.looked()
    holding.looked()
    assert network.looks[-1] == "unknown" and holding.held and database.closed == [False]
    holding.sighted_at -= CLOSE
    holding.looked()
    assert network.looks[-1] == "standby" and not holding.held
    assert database.closed == [False, True]
    holding.looked()
    assert database.closed == [False, True, True]
    network.set("witnesses", "2")
    holding.looked()
    holding.looked()
    assert network.looks[-1] == "primary" and holding.held
    assert database.closed[-1] is False


def test_a_blind_primary_its_standby_vouches_for_goes_on_writing(
    holding, network, monkeypatch, witnesses, database, own_side
):
    peer_is(monkeypatch, standby.Side(own_side.system, 0, True))
    network.set("witnesses", "0")
    holding.looked()
    holding.sighted_at -= CLOSE
    holding.looked()
    assert network.looks == ["primary vouched"] * 2 and database.closed == [False]


def test_a_closed_primary_stays_closed_while_another_machine_answers_for_the_address(
    holding, network, monkeypatch, witnesses, database
):
    peer_is(monkeypatch, None)
    network.set("witnesses", "0")
    holding.looked()
    holding.looked()
    assert database.closed == [True]
    network.set("witnesses", "3")
    network.set("elsewhere", "02:00:00:00:02:12")
    holding.looked()
    holding.looked()
    assert network.looks[-1] == "primary" and not holding.held
    assert True in database.closed and False not in database.closed


def test_a_service_that_stood_still_closes_before_it_looks(
    holding, network, monkeypatch, witnesses, database
):
    peer_is(monkeypatch, None)
    holding.looked()
    holding.looked()
    holding.looked_at -= CLOSE
    holding.looked()
    assert database.closed == [False, True] and network.looks[-1] == "unknown"
    holding.looked()
    assert database.closed[-1] is False and holding.held


def test_a_primary_without_witnesses_never_closes(holding, network, monkeypatch, database):
    peer_is(monkeypatch, None)
    holding.looked()
    holding.looked_at -= CLOSE
    holding.sighted_at -= CLOSE
    holding.looked()
    assert network.looks == ["primary", "primary"] and True not in database.closed


def test_a_replaced_primary_closes_at_once(holding, network, monkeypatch, database, own_side):
    peer_is(monkeypatch, standby.Side(own_side.system, own_side.timeline + 1, False))
    holding.looked()
    assert network.looks == ["standby"] and database.closed == [True]


def test_a_standby_takes_over_once_its_primary_is_gone_for_long_enough(
    holding, network, monkeypatch, witnesses, following, database, own_side
):
    peer_is(monkeypatch, standby.Side(own_side.system, 1, False))
    network.set("answered", "02:00:00:00:02:11")
    holding.looked()
    holding.looked()
    assert holding.met and database.told == [""] and database.closed == [False]
    peer_is(monkeypatch, None)
    network.clear("answered")
    holding.looked()
    assert holding.absent_at is not None and database.taken == 0
    holding.absent_at -= TAKE - 1
    holding.looked()
    assert database.taken == 0
    holding.absent_at -= 1
    holding.looked()
    assert database.taken == 1 and network.looks == ["standby"] * 5


@pytest.mark.parametrize("what", ["blind", "answered", "peer", "held", "unmet", "behind", "keeper"])
def test_a_standby_does_not_take_over(
    holding, network, monkeypatch, witnesses, following, database, own_side, what
):
    peer_is(monkeypatch, standby.Side(own_side.system, 1, False))
    network.set("answered", "02:00:00:00:02:11")
    if what == "behind":
        database.streaming = False
    if what != "unmet":
        holding.looked()
        holding.looked()
    peer_is(monkeypatch, None)
    network.clear("answered")
    holding.looked()
    holding.looked()
    if what == "blind":
        network.set("witnesses", "1")
    elif what == "answered":
        network.set("answered", "02:00:00:00:02:11")
    elif what == "peer":
        peer_is(monkeypatch, standby.Side(own_side.system, 1, False))
    elif what == "held":
        database.held = True
    elif what == "keeper":
        database.keeper = ""
    for _ in range(3):
        if holding.absent_at is not None:
            holding.absent_at -= TAKE
        holding.looked()
    assert database.taken == 0


def test_a_standby_whose_child_asks_no_witnesses_says_so_and_never_takes_over(
    holding, network, monkeypatch, witnesses, following, database, own_side
):
    network.set("plain")
    peer_is(monkeypatch, standby.Side(own_side.system, 1, False))
    holding.looked()
    holding.looked()
    assert holding.plain and database.told[-1] == "old_pair"
    assert network.started[-1] == ""


def test_a_child_that_knows_no_witnesses_is_started_without_them(
    holding, network, monkeypatch, witnesses, database
):
    network.set("usage")
    peer_is(monkeypatch, None)
    holding.looked()
    assert holding.plain and holding.child is None
    holding.looked()
    assert network.looks == ["primary"] and holding.held and True not in database.closed


@pytest.mark.parametrize(
    "seen, keeper, unready",
    [(3, "x", ""), (1, "x", "blind"), (3, "", "no_keeper")],
)
def test_a_standby_tells_its_primary_why_it_would_not_take_over(
    holding, network, monkeypatch, witnesses, following, database, own_side, seen, keeper, unready
):
    database.keeper = keeper
    network.set("witnesses", str(seen))
    network.set("answered", "02:00:00:00:02:11")
    peer_is(monkeypatch, standby.Side(own_side.system, 1, False))
    holding.looked()
    holding.looked()
    assert database.told[-1] == unready


def test_the_health_page_tells_whether_the_standby_takes_over(paired, monkeypatch):
    monkeypatch.setattr(standby, "shut", lambda: False)
    Standby.objects.create(pk=1)
    assert standby.state()["takeover"] == {"witnesses": [], "problem": "no_witnesses"}
    assert lan.witnessed(["192.168.1.2", " 192.168.1.3", "192.168.1.2"]) == WITNESSES[:2]
    assert standby.state()["takeover"]["problem"] == "takeover_silent"
    Standby.objects.filter(pk=1).update(takeover_at=timezone.now(), takeover="blind")
    assert standby.state()["takeover"] == {"witnesses": WITNESSES[:2], "problem": "blind"}
    Standby.objects.filter(pk=1).update(takeover="")
    assert standby.state()["takeover"]["problem"] == ""
    monkeypatch.setattr(standby, "shut", lambda: True)
    assert standby.state()["takeover"]["problem"] == "closed"


@pytest.mark.parametrize("given", ["192.168.1.106", "2001:db8::6", "switch"])
def test_a_witness_is_an_ipv4_address_other_than_the_pairs(paired, given):
    with pytest.raises(ValueError):
        lan.witnessed([given])


@pytest.mark.parametrize(
    "left, given, cause",
    [
        ("", [], "promote"),
        ("", ["handover"], "handover"),
        (standby.TAKEN, ["handover"], "takeover"),
    ],
)
def test_a_promotion_is_written_into_the_journal_with_its_cause(
    paired, monkeypatch, left, given, cause
):
    Standby.objects.create(pk=1, takeover=left)
    monkeypatch.setattr("apps.network.address.taken", lambda: [])
    standby.promoted(*given)
    (entry,) = Entry.objects.filter(kind=Kind.PRIMARY_CHANGED)
    assert entry.detail == {"peer": "standby.example.org:5432", "cause": cause}
    assert Standby.objects.get(pk=1).takeover == ""
