"""The pair's address in the local network (PR5): PONISTRA_ADDRESS, an IPv4 address of the network
both servers of a standby pair stand in, at which whatever in that network leads to the
installation (forwarded ports, a proxy's origin) reaches it instead of at either server's own. The
primary holds it on the interface of that network and announces it by gratuitous ARP, so the
network's caches follow at once; a standby and a primary its standby was promoted past let it go.

Who the primary is stays what standby.py's fence says: a database not in recovery, with no note
that it was replaced, whose peer was not promoted past it. This module adds no vote of its own,
only the care not to take an address another machine answers for: a primary that does not hold it
takes it when its peer vouches for it, or when nothing in the network answers for it. An old
primary back while it cannot reach the new one therefore finds the address answered and leaves it.

The service runs in the host's network with NET_ADMIN, to add and remove the address over
netlink, and NET_RAW, for the ARP frames, and reaches its own Postgres over the socket the two
share (compose.standby.yaml)."""

import os
import signal
import socket
import struct
import threading
import time
from dataclasses import dataclass
from datetime import timedelta
from ipaddress import IPv4Address, IPv4Network, ip_address
from logging import getLogger

from django.db import DatabaseError, connection
from django.utils import timezone

from . import standby
from .models import Standby

log = getLogger(__name__)

# How often the service looks at its own side, and asks its peer.
LOOK = timedelta(seconds=2)
ASK = timedelta(seconds=10)
# An own database that does not answer for this long is no primary's any more: shorter outages, a
# pool reconnecting, leave the address where it is, since meetings do not need the database.
STALE = timedelta(seconds=30)
# Reports are written when they change and at least this often, and the health page takes one
# older than SILENT for a service that stopped.
REPORT = timedelta(minutes=1)
SILENT = timedelta(minutes=3)
# Announcements after taking the address, one a LOOK, as RFC 5227 announces; probes before it.
ANNOUNCEMENTS = 3
PROBES = 3
PROBE_WAIT = 0.3

NETLINK_ROUTE = 0
RTM_NEWADDR, RTM_DELADDR, RTM_GETADDR = 20, 21, 22
NLM_F_REQUEST, NLM_F_ACK, NLM_F_EXCL, NLM_F_CREATE, NLM_F_DUMP = 0x1, 0x4, 0x200, 0x400, 0x300
NLMSG_ERROR, NLMSG_DONE = 2, 3
IFA_ADDRESS, IFA_LOCAL = 1, 2
HEADER = struct.Struct("=IHHII")
IFADDRMSG = struct.Struct("=BBBBI")

ETH_P_ARP = 0x0806
ETH_P_IP = 0x0800
ARP_REQUEST, ARP_REPLY = 1, 2
BROADCAST = b"\xff" * 6
NOBODY = b"\x00" * 6
ARP = struct.Struct("!HHBBH6s4s6s4s")


def configured() -> IPv4Address | None:
    given = os.environ.get("PONISTRA_ADDRESS", "").strip()
    if not given:
        return None
    found = ip_address(given)
    if not isinstance(found, IPv4Address):
        raise ValueError(f"PONISTRA_ADDRESS {given} is no IPv4 address")
    return found


@dataclass(frozen=True)
class Assigned:
    """An IPv4 address on an interface, by the interface's index, with its network's prefix."""

    index: int
    address: IPv4Address
    prefix: int


def aligned(length: int) -> int:
    return (length + 3) & ~3


def attribute(kind: int, value: bytes) -> bytes:
    return (
        struct.pack("=HH", 4 + len(value), kind)
        + value
        + b"\0" * (aligned(len(value)) - len(value))
    )


def attributes(data: bytes) -> dict[int, bytes]:
    found, offset = {}, 0
    while offset + 4 <= len(data):
        length, kind = struct.unpack_from("=HH", data, offset)
        if length < 4:
            break
        found[kind] = data[offset + 4 : offset + length]
        offset += aligned(length)
    return found


def answers(data: bytes) -> tuple[list[tuple[int, bytes]], bool]:
    """The messages of one netlink datagram and whether it ended the answer, raising the error an
    acknowledgement carries."""
    found, offset = [], 0
    while offset + HEADER.size <= len(data):
        length, kind, _, _, _ = HEADER.unpack_from(data, offset)
        payload = data[offset + HEADER.size : offset + length]
        offset += aligned(length)
        if kind == NLMSG_DONE:
            return found, True
        if kind == NLMSG_ERROR:
            (code,) = struct.unpack_from("=i", payload)
            if code:
                raise OSError(-code, os.strerror(-code))
            return found, True
        found.append((kind, payload))
    return found, False


def asked(kind: int, flags: int, body: bytes) -> list[tuple[int, bytes]]:
    with socket.socket(socket.AF_NETLINK, socket.SOCK_RAW, NETLINK_ROUTE) as kernel:
        kernel.bind((0, 0))
        kernel.send(HEADER.pack(HEADER.size + len(body), kind, NLM_F_REQUEST | flags, 1, 0) + body)
        found = []
        while True:
            more, done = answers(kernel.recv(65536))
            found += more
            if done:
                return found


def assigned() -> list[Assigned]:
    found = []
    for _, payload in asked(RTM_GETADDR, NLM_F_DUMP, IFADDRMSG.pack(socket.AF_INET, 0, 0, 0, 0)):
        family, prefix, _, _, index = IFADDRMSG.unpack_from(payload)
        given = attributes(payload[IFADDRMSG.size :])
        local = given.get(IFA_LOCAL) or given.get(IFA_ADDRESS)
        if family == socket.AF_INET and local and len(local) == 4:
            found.append(Assigned(index, IPv4Address(local), prefix))
    return found


def placed(address: IPv4Address, found: list[Assigned]) -> Assigned:
    """Where the address belongs: on the interface with an address of its own in its network, with
    that network's prefix."""
    for one in found:
        if one.address != address and one.prefix < 32:
            if address in IPv4Network((one.address, one.prefix), strict=False):
                return Assigned(one.index, address, one.prefix)
    raise LookupError(f"no interface of this server stands in the network of {address}")


def changed(kind: int, flags: int, place: Assigned) -> None:
    packed = place.address.packed
    body = (
        IFADDRMSG.pack(socket.AF_INET, place.prefix, 0, 0, place.index)
        + attribute(IFA_LOCAL, packed)
        + attribute(IFA_ADDRESS, packed)
    )
    asked(kind, NLM_F_ACK | flags, body)


def added(place: Assigned) -> None:
    changed(RTM_NEWADDR, NLM_F_CREATE | NLM_F_EXCL, place)


def removed(place: Assigned) -> None:
    changed(RTM_DELADDR, 0, place)


def frame(mac: bytes, op: int, sender: bytes, target_mac: bytes, target: bytes) -> bytes:
    """An ARP frame broadcast in the network."""
    body = ARP.pack(1, ETH_P_IP, 6, 4, op, mac, sender, target_mac, target)
    return BROADCAST + mac + struct.pack("!H", ETH_P_ARP) + body


def announcements(mac: bytes, address: IPv4Address) -> list[bytes]:
    """An address announced as RFC 5227 does, by a request for itself, and as a reply as well,
    which some devices take where they ignore the request."""
    own = address.packed
    return [frame(mac, ARP_REQUEST, own, NOBODY, own), frame(mac, ARP_REPLY, own, BROADCAST, own)]


def probe(mac: bytes, address: IPv4Address) -> bytes:
    """A request for the address from nobody, as RFC 5227 probes, so it fills no cache."""
    return frame(mac, ARP_REQUEST, b"\0" * 4, NOBODY, address.packed)


def holder(data: bytes, mac: bytes, address: IPv4Address) -> bytes | None:
    """The hardware address of another machine that this ARP frame says holds the address."""
    if len(data) < 14 + ARP.size or data[12:14] != struct.pack("!H", ETH_P_ARP):
        return None
    _, _, _, _, op, sender_mac, sender, _, _ = ARP.unpack_from(data, 14)
    if op in (ARP_REQUEST, ARP_REPLY) and sender == address.packed and sender_mac != mac:
        return sender_mac
    return None


def shown(mac: bytes) -> str:
    return ":".join(f"{byte:02x}" for byte in mac)


class Link:
    """The ARP side of the interface an address belongs on."""

    def __init__(self, index: int):
        self.index = index
        self.socket = socket.socket(socket.AF_PACKET, socket.SOCK_RAW, socket.htons(ETH_P_ARP))
        self.socket.bind((socket.if_indextoname(index), ETH_P_ARP))
        self.mac = self.socket.getsockname()[4]

    def close(self) -> None:
        self.socket.close()

    def announce(self, address: IPv4Address) -> None:
        for sent in announcements(self.mac, address):
            self.socket.send(sent)

    def answered(self, address: IPv4Address) -> bytes | None:
        """The hardware address of a machine that answers for the address, none where nothing
        does within PROBES probes PROBE_WAIT apart."""
        for _ in range(PROBES):
            self.socket.send(probe(self.mac, address))
            until = time.monotonic() + PROBE_WAIT
            while (left := until - time.monotonic()) > 0:
                self.socket.settimeout(left)
                try:
                    data = self.socket.recv(2048)
                except TimeoutError:
                    break
                if found := holder(data, self.mac, address):
                    return found
        return None


@dataclass
class Holding:
    """The service's state between looks."""

    address: IPv4Address
    link: Link | None = None
    place: Assigned | None = None
    answered_at: float = 0.0
    asked_at: float = float("-inf")
    vouched: bool = False
    reachable: bool | None = None
    announcing: int = 0
    held: bool = False
    elsewhere: str = ""
    error: str = ""
    reported: tuple | None = None
    reported_at: float = float("-inf")

    def primary(self) -> bool | None:
        """Whether this installation is the primary by the fence: none while its own database has
        not answered for less than STALE, which leaves the address as it is."""
        now = time.monotonic()
        try:
            with connection.cursor() as cursor:
                own = standby.side(cursor)
            self.answered_at = now
            if own.recovering or standby.noted():
                return False
        except DatabaseError:
            connection.close()
            return None if now - self.answered_at < STALE.total_seconds() else False
        if now - self.asked_at >= ASK.total_seconds():
            self.asked_at = now
            other = standby.asked(quiet=True)
            if (other is not None) != self.reachable:
                self.reachable = other is not None
                log.warning(
                    "address: the peer %s", "answers" if self.reachable else "does not answer"
                )
            self.vouched = other is not None and not standby.replaced(own, other)
            if other is not None and standby.fenced(own, other):
                return False
        return True

    def located(self) -> Assigned:
        place = placed(self.address, assigned())
        if self.link is None or self.link.index != place.index:
            if self.link is not None:
                self.link.close()
            self.link = Link(place.index)
        self.place = place
        return place

    def present(self, place: Assigned) -> bool:
        return place in assigned()

    def looked(self) -> None:
        try:
            primary = self.primary()
            place = self.located()
            self.held = self.present(place)
            if primary and not self.held:
                self.taken(place)
            elif primary and self.announcing:
                self.link.announce(self.address)
                self.announcing -= 1
            elif primary is False and self.held:
                removed(place)
                self.held = False
                log.warning("address: %s let go, this installation is no primary", self.address)
            if primary is False:
                self.elsewhere = ""
            self.error = ""
        except Exception as failed:
            log.exception("address: holding %s failed", self.address)
            self.error = str(failed)
        self.report()

    def taken(self, place: Assigned) -> None:
        if not self.vouched and (found := self.link.answered(self.address)):
            if self.elsewhere != shown(found):
                log.warning(
                    "address: %s is answered by %s, which this installation leaves it to while "
                    "its peer does not vouch for it",
                    self.address,
                    shown(found),
                )
            self.elsewhere = shown(found)
            return
        added(place)
        self.link.announce(self.address)
        self.announcing = ANNOUNCEMENTS - 1
        self.held, self.elsewhere = True, ""
        log.warning("address: %s taken on %s", self.address, socket.if_indextoname(place.index))

    def report(self) -> None:
        """The state for the health page, in the own database while it is the primary's."""
        now = time.monotonic()
        state = (self.held, self.elsewhere, self.error)
        if state == self.reported and now - self.reported_at < REPORT.total_seconds():
            return
        try:
            with connection.cursor() as cursor:
                if standby.side(cursor).recovering:
                    return
            Standby.objects.update_or_create(
                pk=1,
                defaults={
                    "address_at": timezone.now(),
                    "address_held": self.held,
                    "address_elsewhere": self.elsewhere,
                    "address_error": self.error,
                },
            )
            self.reported, self.reported_at = state, now
        except DatabaseError:
            connection.close()

    def released(self) -> None:
        """The address let go as the service stops, since nothing holds it for a service that does
        not run."""
        try:
            place = self.place or placed(self.address, assigned())
            if self.present(place):
                removed(place)
                log.warning("address: %s let go as the service stops", self.address)
        except OSError, LookupError:
            log.exception("address: letting %s go failed", self.address)
        if self.link is not None:
            self.link.close()


def hold() -> None:
    """The service's loop, while it runs: a look every LOOK, and the address let go on SIGTERM."""
    address = configured()
    if address is None:
        raise RuntimeError("PONISTRA_ADDRESS names no address")
    if standby.peer() is None:
        raise RuntimeError("PONISTRA_PEER names no peer: the address is a pair's")
    stopping = threading.Event()
    signal.signal(signal.SIGTERM, lambda *_: stopping.set())
    signal.signal(signal.SIGINT, lambda *_: stopping.set())
    holding = Holding(address, answered_at=time.monotonic())
    try:
        while not stopping.is_set():
            holding.looked()
            stopping.wait(LOOK.total_seconds())
    finally:
        holding.released()


def state(row: Standby) -> dict | None:
    """What the health page shows of the address, none where the pair has none."""
    address = configured()
    if address is None:
        return None
    if row.address_at is None or timezone.now() - row.address_at > SILENT:
        problem = "address_silent"
    elif row.address_error:
        problem = "address_failed"
    elif not row.address_held and row.address_elsewhere:
        problem = "address_elsewhere"
    elif not row.address_held:
        problem = "address_free"
    else:
        problem = ""
    return {
        "address": str(address),
        "held": bool(row.address_held) and row.address_at is not None,
        "at": row.address_at,
        "elsewhere": row.address_elsewhere,
        "error": row.address_error,
        "problem": problem,
    }
