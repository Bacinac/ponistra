"""The pair's address in the local network (PR5): PONISTRA_ADDRESS, an IPv4 address of the network
both servers of a standby pair stand in, at which whatever in that network leads to the
installation (forwarded ports, a proxy's origin) reaches it instead of at either server's own. The
primary holds it on the interface of that network and announces it by gratuitous ARP, so the
network's caches follow at once; a standby and a primary its standby was promoted past let it go.

Who the primary is stays what standby.py's fence says: a database not in recovery, with no note
that it was replaced, whose peer was not promoted past it. This module adds no vote of its own and
no network code: ponistra-pair, the program Ponistra OS's agent holds a site's floating addresses
with, runs as a child and gets each look of the fence as a line, answering with the state of the
address. It takes an address only when its peer vouches for it or when nothing in the network
answers for it, so an old primary back while it cannot reach the new one finds the address
answered and leaves it.

The service runs in the host's network with NET_ADMIN, to add and remove the address, and
NET_RAW, for the ARP frames, which the child uses, and reaches its own Postgres over the socket the
two share (compose.standby.yaml)."""

import json
import os
import select
import signal
import subprocess
import threading
import time
from dataclasses import dataclass
from datetime import timedelta
from ipaddress import IPv4Address, ip_address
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
# A look takes the child three probes of 0.3 s at most; one that takes this long hangs.
ANSWER = 10.0
# The child lets the address go once its stdin ends (compose.standby.yaml gives 20 s to stop).
STOP = 15.0

PROGRAM = "ponistra-pair"


def configured() -> IPv4Address | None:
    given = os.environ.get("PONISTRA_ADDRESS", "").strip()
    if not given:
        return None
    found = ip_address(given)
    if not isinstance(found, IPv4Address):
        raise ValueError(f"PONISTRA_ADDRESS {given} is no IPv4 address")
    return found


class Child:
    """One ponistra-pair holding the address: a line of the fence's look in, a line of JSON out."""

    def __init__(self, address: IPv4Address):
        self.process = subprocess.Popen(
            [PROGRAM, "hold", str(address)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            bufsize=0,
        )
        self.pending = b""

    def look(self, line: str) -> dict:
        """The child's answer to a look, raising where it exits, hangs or says what is no JSON."""
        try:
            self.process.stdin.write(line.encode() + b"\n")
        except OSError:
            raise RuntimeError(self.exited()) from None
        until = time.monotonic() + ANSWER
        while b"\n" not in self.pending:
            left = until - time.monotonic()
            if left <= 0:
                raise RuntimeError(f"{PROGRAM} did not answer within {ANSWER:g} s")
            if not select.select([self.process.stdout], [], [], left)[0]:
                continue
            more = os.read(self.process.stdout.fileno(), 4096)
            if not more:
                raise RuntimeError(self.exited())
            self.pending += more
        answer, _, self.pending = self.pending.partition(b"\n")
        found = json.loads(answer)
        if not isinstance(found, dict):
            raise ValueError(f"{PROGRAM} answered {answer!r}")
        return found

    def exited(self) -> str:
        try:
            code = self.process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            return f"{PROGRAM} closed its pipes and runs on"
        return f"{PROGRAM} exited with {code}"

    def close(self) -> None:
        """The child told to let the address go by the end of its stdin, killed where it does not
        within STOP."""
        try:
            self.process.stdin.close()
        except OSError:
            pass
        try:
            self.process.wait(timeout=STOP)
        except subprocess.TimeoutExpired:
            log.error("address: %s did not stop within %g s, killed", PROGRAM, STOP)
            self.process.kill()
            self.process.wait()
        self.process.stdout.close()


@dataclass
class Holding:
    """The service's state between looks."""

    address: IPv4Address
    child: Child | None = None
    answered_at: float = 0.0
    asked_at: float = float("-inf")
    vouched: bool = False
    following: bool = False
    reachable: bool | None = None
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
                self.following = own.recovering
                return False
        except DatabaseError:
            connection.close()
            return None if now - self.answered_at < STALE.total_seconds() else False
        if self.following:
            # Promoted since the last look: no peer was promoted past it, and one that just went
            # down would hold the address back for as long as it takes to ask it.
            self.following = False
            return True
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

    def verdict(self) -> str:
        """The line the child is told: what the fence says of this installation."""
        primary = self.primary()
        if primary is None:
            return "unknown"
        if not primary:
            return "standby"
        return "primary vouched" if self.vouched else "primary"

    def looked(self) -> None:
        try:
            if self.child is None:
                self.child = Child(self.address)
            answer = self.child.look(self.verdict())
            self.held = bool(answer.get("held"))
            self.elsewhere = str(answer.get("elsewhere") or "")
            self.error = str(answer.get("error") or "")
        except Exception as failed:
            log.exception("address: holding %s failed", self.address)
            self.error = str(failed)
            self.dropped()
        self.report()

    def dropped(self) -> None:
        """A child that failed is replaced at the next look, whether it exited or hangs."""
        if self.child is not None:
            self.child.process.kill()
            self.child.close()
            self.child = None

    def report(self) -> None:
        """The state for the health page, in the own database while it is the primary's."""
        now = time.monotonic()
        state = (self.held, self.elsewhere, self.error)
        fresh = state == self.reported and now - self.reported_at < REPORT.total_seconds()
        try:
            # A promotion drops the report (standby.promoted) and then waits for a new one.
            if fresh and Standby.objects.filter(pk=1, address_at__isnull=False).exists():
                return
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
        """The address let go as the service stops, by ending the child's stdin, since nothing
        holds it for a service that does not run."""
        if self.child is not None:
            self.child.close()
            self.child = None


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
