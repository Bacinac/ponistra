import errno
import socket
import struct
from datetime import timedelta
from ipaddress import IPv4Address

import pytest
from django.db import connection
from django.utils import timezone

from apps.backups import lan, standby
from apps.backups.models import Standby

pytestmark = pytest.mark.django_db(transaction=True)

ADDRESS = IPv4Address("192.168.1.106")
OWN = IPv4Address("192.168.1.104")
OWN_MAC = bytes.fromhex("020000000104")
OTHER_MAC = bytes.fromhex("020000000212")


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


def test_the_address_belongs_on_the_interface_of_its_network_with_its_prefix():
    found = [
        lan.Assigned(1, IPv4Address("127.0.0.1"), 8),
        lan.Assigned(2, IPv4Address("10.0.0.5"), 32),
        lan.Assigned(3, OWN, 24),
        lan.Assigned(3, ADDRESS, 24),
    ]
    assert lan.placed(ADDRESS, found) == lan.Assigned(3, ADDRESS, 24)
    with pytest.raises(LookupError, match="network of 10.0.0.9"):
        lan.placed(IPv4Address("10.0.0.9"), found)


def test_netlink_attributes_are_padded_and_read_back():
    packed = lan.attribute(lan.IFA_LOCAL, ADDRESS.packed) + lan.attribute(3, b"eth0\0")
    assert len(packed) == 8 + 12
    assert lan.attributes(packed) == {lan.IFA_LOCAL: ADDRESS.packed, 3: b"eth0\0"}


def test_a_refusing_acknowledgement_raises_its_error():
    payload = struct.pack("=i", -errno.EPERM) + lan.HEADER.pack(16, lan.RTM_NEWADDR, 0, 1, 0)
    message = lan.HEADER.pack(lan.HEADER.size + len(payload), lan.NLMSG_ERROR, 0, 1, 0) + payload
    with pytest.raises(PermissionError):
        lan.answers(message)
    done = lan.HEADER.pack(20, lan.NLMSG_ERROR, 0, 1, 0) + struct.pack("=i", 0)
    assert lan.answers(done) == ([], True)


def test_the_kernel_lists_the_addresses_of_this_network():
    assert lan.Assigned(1, IPv4Address("127.0.0.1"), 8) in lan.assigned()


def test_an_address_is_not_added_without_net_admin():
    with pytest.raises(PermissionError):
        lan.added(lan.Assigned(1, IPv4Address("127.0.0.77"), 8))


def test_an_announcement_asks_for_the_address_from_itself_and_answers_for_it():
    request, reply = lan.announcements(OWN_MAC, ADDRESS)
    for sent in (request, reply):
        assert sent[:6] == lan.BROADCAST and sent[6:12] == OWN_MAC
        assert sent[12:14] == b"\x08\x06"
        _, kind, _, _, _, mac, sender, _, target = lan.ARP.unpack_from(sent, 14)
        assert (kind, mac, sender, target) == (
            lan.ETH_P_IP,
            OWN_MAC,
            ADDRESS.packed,
            ADDRESS.packed,
        )
    assert lan.ARP.unpack_from(request, 14)[4] == lan.ARP_REQUEST
    assert lan.ARP.unpack_from(reply, 14)[4] == lan.ARP_REPLY


def test_a_probe_asks_from_nobody_and_only_another_machine_answers_for_the_address():
    asked = lan.probe(OWN_MAC, ADDRESS)
    assert lan.ARP.unpack_from(asked, 14)[6] == b"\0" * 4
    assert lan.holder(asked, OWN_MAC, ADDRESS) is None
    answer = lan.frame(OTHER_MAC, lan.ARP_REPLY, ADDRESS.packed, OWN_MAC, b"\0" * 4)
    assert lan.holder(answer + b"\0" * 18, OWN_MAC, ADDRESS) == OTHER_MAC
    assert lan.holder(lan.announcements(OWN_MAC, ADDRESS)[0], OWN_MAC, ADDRESS) is None
    unrelated = lan.frame(OTHER_MAC, lan.ARP_REPLY, OWN.packed, OWN_MAC, b"\0" * 4)
    assert lan.holder(unrelated, OWN_MAC, ADDRESS) is None
    assert lan.shown(OTHER_MAC) == "02:00:00:00:02:12"


class Network:
    """The host's interface and the network beyond it, as the service sees them."""

    def __init__(self, monkeypatch, answering: bytes | None = None):
        self.on = [lan.Assigned(2, OWN, 24)]
        self.answering = answering
        self.announced = 0
        network = self

        class Link:
            def __init__(self, index):
                self.index, self.mac = index, OWN_MAC

            def close(self):
                pass

            def announce(self, address):
                network.announced += 1

            def answered(self, address):
                return network.answering

        monkeypatch.setattr(lan, "Link", Link)
        monkeypatch.setattr(lan, "assigned", lambda: list(self.on))
        monkeypatch.setattr(lan, "added", lambda place: self.on.append(place))
        monkeypatch.setattr(lan, "removed", lambda place: self.on.remove(place))
        monkeypatch.setattr(socket, "if_indextoname", lambda index: f"eth{index}")

    @property
    def held(self) -> bool:
        return lan.Assigned(2, ADDRESS, 24) in self.on


def peer_is(monkeypatch, other):
    monkeypatch.setattr(standby, "asked", lambda quiet=False: other)


def test_a_primary_its_standby_vouches_for_takes_the_address_and_announces_it(
    paired, monkeypatch, own_side
):
    network = Network(monkeypatch, answering=OTHER_MAC)
    peer_is(monkeypatch, standby.Side(own_side.system, 0, True))
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert network.held and network.announced == 1
    for _ in range(lan.ANNOUNCEMENTS + 2):
        holding.looked()
    assert network.announced == lan.ANNOUNCEMENTS
    row = Standby.objects.get(pk=1)
    assert row.address_held and row.address_at and not row.address_elsewhere


def test_a_primary_whose_peer_does_not_answer_leaves_an_answered_address_alone(paired, monkeypatch):
    network = Network(monkeypatch, answering=OTHER_MAC)
    peer_is(monkeypatch, None)
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert not network.held
    row = Standby.objects.get(pk=1)
    assert not row.address_held and row.address_elsewhere == "02:00:00:00:02:12"
    assert lan.state(row)["problem"] == "address_elsewhere"
    network.answering = None
    holding.looked()
    assert network.held
    assert lan.state(Standby.objects.get(pk=1))["problem"] == ""


def test_a_primary_its_standby_was_promoted_past_lets_the_address_go_for_good(
    paired, monkeypatch, own_side
):
    network = Network(monkeypatch)
    peer_is(monkeypatch, standby.Side(own_side.system, 0, True))
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert network.held
    peer_is(monkeypatch, standby.Side(own_side.system, own_side.timeline + 1, False))
    holding.asked_at = float("-inf")
    holding.looked()
    assert not network.held
    assert Standby.objects.get(pk=1).replaced_at is not None
    peer_is(monkeypatch, None)
    holding.asked_at = float("-inf")
    holding.looked()
    assert not network.held


def test_an_installation_whose_database_does_not_answer_keeps_the_address_a_while(
    paired, monkeypatch, own_side
):
    network = Network(monkeypatch)
    peer_is(monkeypatch, None)
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert network.held

    def failing(cursor):
        from django.db import OperationalError

        raise OperationalError("gone")

    monkeypatch.setattr(standby, "side", failing)
    holding.looked()
    assert network.held
    holding.answered_at -= lan.STALE.total_seconds()
    holding.looked()
    assert not network.held


def test_a_failure_is_reported_and_the_address_let_go_as_the_service_stops(paired, monkeypatch):
    network = Network(monkeypatch)
    peer_is(monkeypatch, None)
    holding = lan.Holding(ADDRESS)
    holding.looked()
    assert network.held
    holding.released()
    assert not network.held
    network.on = []
    holding.looked()
    row = Standby.objects.get(pk=1)
    assert "network of 192.168.1.106" in row.address_error
    assert lan.state(row)["problem"] == "address_failed"


def test_an_unchanged_state_is_written_again_only_after_a_while(paired, monkeypatch):
    Network(monkeypatch)
    peer_is(monkeypatch, None)
    holding = lan.Holding(ADDRESS)
    holding.looked()
    first = Standby.objects.get(pk=1).address_at
    holding.looked()
    assert Standby.objects.get(pk=1).address_at == first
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
