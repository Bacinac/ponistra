"""The pair's address in the local network (PR5): PONISTRA_ADDRESS, an IPv4 address of the network
both servers of a standby pair stand in, at which whatever in that network leads to the
installation (forwarded ports, a proxy's origin) reaches it instead of at either server's own. The
primary holds it on the interface of that network and announces it by gratuitous ARP, so the
network's caches follow at once; a standby and a primary its standby was promoted past let it go.

Who the primary is stays what standby.py's fence says: a database not in recovery, with no note
that it was replaced, whose peer was not promoted past it. This module has no network code:
ponistra-pair, the program Ponistra OS's agent holds a site's floating addresses with, runs as a
child and gets each look of the fence as a line, answering with the state of the address. It takes
an address only when its peer vouches for it or when nothing in the network answers for it, so an
old primary back while it cannot reach the new one finds the address answered and leaves it.

With witnesses (Standby.witnesses: addresses of the pair's network that answer while it works,
its switches and its router) the service is also what makes a standby the primary when the
primary is lost without a word, and the child asks them at each look. A side sees its network
while most of them answer, so two sides cut from each other cannot both see it. A standby
promotes its database once, for TAKE on end, the primary's Postgres did not answer, nothing
answered for the pair's address and it saw its network at every look. A primary that sees
neither its network nor its standby for CLOSE stops taking writes, well before TAKE: Postgres
turns read-only and every open connection ends (standby.closed). It takes writes again when its
standby vouches for it, or when it sees its network and takes the address, which a promoted
standby holds. Without witnesses nothing closes and nothing is promoted but by hand.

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

from apps.core.views import shipped

from . import standby
from .models import Standby

log = getLogger(__name__)

# How often the service looks at its own side, and asks its peer.
LOOK = timedelta(seconds=2)
ASK = timedelta(seconds=10)
# An own database that does not answer for this long is no primary's any more: shorter outages, a
# pool reconnecting, leave the address where it is, since meetings do not need the database.
STALE = timedelta(seconds=30)
# A primary blind for CLOSE takes no more writes; a standby whose primary is gone for TAKE takes
# over. Between the two lie a look of each side, an asking of the peer and the closing itself.
CLOSE = timedelta(seconds=10)
TAKE = timedelta(seconds=30)
# How long a standby waits for one answer of a primary that stopped answering for its address.
QUICK = 2
# Reports are written when they change and at least this often, and the health page takes one
# older than SILENT for a service that stopped.
REPORT = timedelta(minutes=1)
SILENT = timedelta(minutes=3)
# A look takes the child three probes of 0.3 s at most; one that takes this long hangs.
ANSWER = 10.0
# The child lets the address go once its stdin ends (compose.standby.yaml gives 20 s to stop).
STOP = 15.0

PROGRAM = "ponistra-pair"
WITNESS = "--witness"
# How ponistra-pair ends when it does not know an argument: one from before it asked witnesses.
USAGE = 2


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

    def __init__(self, address: IPv4Address, witnesses: tuple[str, ...] = ()):
        self.witnesses = witnesses
        self.process = subprocess.Popen(
            [PROGRAM, "hold", str(address), *(part for w in witnesses for part in (WITNESS, w))],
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
    # The witnesses the child asks, how many answered its last look (none while it has not said,
    # or cannot: `plain`, a ponistra-pair from before it asked any) and who else answered for
    # the address.
    witnesses: tuple[str, ...] = ()
    plain: bool = False
    seen: int | None = None
    answering: str = ""
    # A primary: when it last saw its network or its standby, whether its database came back
    # from a silence, and whether Postgres takes writes as far as this service left it.
    sighted_at: float = float("-inf")
    lost: bool = False
    closed: bool | None = None
    looked_at: float | None = None
    # A standby: whether it has seen its primary since the service started, whether its database
    # streamed when it last did, since when the primary is gone, and why it would not take over.
    met: bool = False
    current: bool = False
    absent_at: float | None = None
    unready: str = ""
    told: tuple | None = None
    told_at: float = float("-inf")

    def sees(self) -> bool:
        """Whether most of the witnesses answered the last look."""
        return self.seen is not None and self.seen * 2 > len(self.witnesses)

    def guarded(self) -> bool:
        return bool(self.witnesses) and not self.plain

    def learnt(self) -> None:
        """The witnesses as the database names them now, the last known while it does not."""
        try:
            found = Standby.objects.filter(pk=1).values_list("witnesses", flat=True).first()
        except DatabaseError:
            connection.close()
            return
        self.witnesses = tuple(str(ip_address(w)) for w in found or ())

    def primary(self) -> bool | None:
        """Whether this installation is the primary by the fence: none while its own database has
        not answered for less than STALE, or while a primary with witnesses has not heard of them
        yet, which leaves the address as it is."""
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
            if now - self.answered_at < STALE.total_seconds():
                return None
            self.lost = True
            return False
        if self.following:
            # Promoted since the last look: no peer was promoted past it, and one that just went
            # down would hold the address back for as long as it takes to ask it.
            self.following = False
            self.sighted_at = now
            return True
        if self.lost:
            self.lost = False
            self.stalled("its database was silent")
        with connection.cursor() as cursor:
            standby.writing(cursor)
        unsure = self.guarded() and not self.sees()
        if unsure or self.closed or now - self.asked_at >= ASK.total_seconds():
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
        if not unsure or self.vouched:
            self.sighted_at = now
            return True
        if self.seen is None:
            # The child has not said, or failed: an open primary stays as it is, and one that is
            # not waits for its word.
            if self.closed is False:
                self.sighted_at = now
                return True
            return None
        return None if now - self.sighted_at < CLOSE.total_seconds() else False

    def verdict(self) -> str:
        """The line the child is told: what the fence says of this installation."""
        primary = self.primary()
        if primary is None:
            return "unknown"
        if not primary:
            return "standby"
        return "primary vouched" if self.vouched else "primary"

    def looked(self) -> None:
        now = time.monotonic()
        if self.looked_at is not None and now - self.looked_at >= CLOSE.total_seconds():
            self.stalled("the service stood still")
        verdict = "unknown"
        try:
            self.learnt()
            witnesses = () if self.plain else self.witnesses
            if self.child is not None and self.child.witnesses != witnesses:
                self.child.close()
                self.child, self.seen = None, None
            if self.child is None:
                self.child = Child(self.address, witnesses)
            verdict = self.verdict()
            answer = self.child.look(verdict)
            self.held = bool(answer.get("held"))
            self.elsewhere = str(answer.get("elsewhere") or "")
            self.error = str(answer.get("error") or "")
            self.answering = str(answer.get("answered") or "")
            seen = answer.get("witnesses")
            self.seen = seen if isinstance(seen, int) and witnesses else None
            if witnesses and not isinstance(seen, int):
                self.plain = True
        except Exception as failed:
            log.exception("address: holding %s failed", self.address)
            self.error = str(failed)
            if self.child is not None and self.child.witnesses:
                if self.child.process.poll() == USAGE:
                    self.plain = True
            self.seen, self.answering = None, ""
            self.dropped()
        try:
            if self.following:
                self.followed()
            elif verdict != "unknown":
                self.settled(verdict)
        except DatabaseError:
            log.exception("address: the database did not take what the look found")
            connection.close()
            self.closed = None
        self.report()
        self.looked_at = time.monotonic()

    def stalled(self, why: str) -> None:
        """The service stood still for CLOSE or longer, a guest frozen or starved, or its database
        was silent for STALE: what it knew is old, and its standby may have taken over meanwhile,
        so a primary takes no writes until it has looked again."""
        log.critical("address: %s, and it looks anew before anything is written", why)
        self.seen, self.absent_at = None, None
        self.sighted_at = self.asked_at = float("-inf")
        if self.following or not self.guarded():
            return
        try:
            standby.closed(True)
            self.closed = True
        except DatabaseError:
            connection.close()
            self.closed = None

    def settled(self, verdict: str) -> None:
        """Whether Postgres takes writes, on a database out of recovery: a primary's does while
        its standby vouches for it or it holds the address, and no other's."""
        if self.lost:
            return
        if verdict == "standby":
            shut = self.guarded() or bool(standby.noted())
        elif self.vouched or self.held or not self.guarded():
            shut = False
        elif self.elsewhere:
            shut = True
        else:
            return
        if shut == self.closed:
            if shut:
                # Whoever got in between the reload and the first ending.
                standby.closed(True)
            return
        if shut:
            log.critical(
                "address: this installation sees neither its network nor its standby, or was "
                "replaced, and takes no more writes"
            )
        elif self.closed:
            log.critical("address: this installation takes writes again")
        standby.closed(shut)
        self.closed = shut

    def followed(self) -> None:
        """A standby's look: it promotes its database once the primary has been gone for TAKE
        while it saw its own network at every look, and tells the primary why it would not."""
        now = time.monotonic()
        if self.closed is not False:
            # A primary that closed and then became this one's standby brought the setting along.
            standby.closed(False)
            self.closed = False
        present = bool(self.answering)
        if not present or now - self.asked_at >= ASK.total_seconds():
            self.asked_at = now
            present = standby.asked(quiet=True, timeout=QUICK) is not None or present
        self.unready = self.unreadiness()
        if present:
            self.met, self.current, self.absent_at = True, standby.streaming(), None
            self.tell()
            return
        if self.unready or not self.sees() or standby.held():
            self.absent_at = None
            return
        if not (self.met and self.current):
            if self.absent_at is None:
                log.critical(
                    "address: the primary is gone, but this standby %s, so it is promoted by hand",
                    "did not follow it then" if self.met else "has not seen it since it started",
                )
                self.absent_at = float("inf")
            return
        if self.absent_at is None:
            self.absent_at = now
            log.critical("address: the primary does not answer, nor anything for %s", self.address)
        if now - self.absent_at >= TAKE.total_seconds():
            log.critical(
                "address: the primary has been gone for %g s while this network answers: "
                "taking over",
                now - self.absent_at,
            )
            standby.taken_over()
            self.absent_at = None

    def unreadiness(self) -> str:
        """Why this standby would not take over if its primary went now, empty when it would."""
        if not self.witnesses:
            return "no_witnesses"
        if self.plain:
            return "old_pair"
        if self.seen is not None and not self.sees():
            return "blind"
        if not standby.kept_by():
            return "no_keeper"
        if standby.migrated() != shipped():
            return "other_release"
        return ""

    def tell(self) -> None:
        """What the primary's health page shows of this standby's readiness, written there."""
        now = time.monotonic()
        state = (self.unready,)
        if state == self.told and now - self.told_at < REPORT.total_seconds():
            return
        if standby.told(self.unready):
            self.told, self.told_at = state, now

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
                standby.writing(cursor)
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


def witnessed(given: list[str]) -> list[str]:
    """The witnesses written down, each an IPv4 address other than the pair's own."""
    found = []
    for one in given:
        witness = ip_address(one.strip())
        if not isinstance(witness, IPv4Address) or witness == configured():
            raise ValueError(f"{one} is no IPv4 address of a witness")
        if str(witness) not in found:
            found.append(str(witness))
    Standby.objects.update_or_create(pk=1, defaults={"witnesses": found})
    return found


def readiness(row: Standby) -> dict | None:
    """What the health page shows of the standby taking over by itself, none where the pair has
    no address, whose service is what would do it: the witnesses, and why it would not."""
    if configured() is None:
        return None
    if standby.shut():
        problem = "closed"
    elif not row.witnesses:
        problem = "no_witnesses"
    elif row.takeover_at is None or timezone.now() - row.takeover_at > SILENT:
        problem = "takeover_silent"
    else:
        problem = "" if row.takeover == standby.TAKEN else row.takeover
    return {"witnesses": list(row.witnesses), "problem": problem}
