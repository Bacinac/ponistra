"""The one place every module's faults come to (AL1). A module registers a source as its app
starts; the source is read again and again for all that is wrong now, and what changed since is
told: a fault that began, one of another severity, one that lasts, every REMIND, and one that is
over. Browsers hear of each, Telegram only of the critical ones."""

import asyncio
import hashlib
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from logging import getLogger

from django.db import connection, transaction
from django.utils import timezone

from apps.core.asyncdb import database
from apps.journal import entries
from apps.journal.entries import Kind
from apps.push import notices, telegram, webpush
from apps.push.models import Notice
from apps.users.models import User

from .models import Problem

log = getLogger(__name__)

WARNING, CRITICAL = Problem.Severity.WARNING, Problem.Severity.CRITICAL
MINUTE = timedelta(minutes=1)
REMIND = timedelta(hours=12)
# The journal is the installation's own: its faults are written there, not those of what it watches.
JOURNALED = "health"
LOCK = 0x6E4C7A11


@dataclass(frozen=True)
class Fault:
    """Something wrong now. `key` is its own within the source and stays while it lasts; `kind` is
    its text among the source's words, filled from `detail`; `name` is what is faulty, as the
    title gives it (empty for the installation itself); `users` are the ids of those told. It is
    told once it has held for `grace` since `since`, or since it was first read where the source
    does not know."""

    key: str
    kind: str
    users: Iterable[int]
    name: str = ""
    severity: str = WARNING
    detail: dict = field(default_factory=dict)
    url: str = "/health"
    since: datetime | None = None
    grace: timedelta = timedelta(0)


@dataclass(frozen=True)
class Held:
    """Nothing can be told now of the faults whose keys begin with `prefix`: those known and not
    read stay as they are, neither over nor reminded of."""

    prefix: str = ""


Read = Callable[[], Awaitable[Iterable[Fault | Held]]]


@dataclass
class Source:
    name: str
    read: Read
    every: timedelta
    woken: asyncio.Event = field(default_factory=asyncio.Event)
    # The event loop's time of the last reading that went through.
    passed: float | None = None

    def passes(self, now: float) -> bool:
        late = (2 * self.every + MINUTE).total_seconds()
        return self.passed is not None and now - self.passed < late


SOURCES: dict[str, Source] = {}


def source(
    name: str,
    read: Read,
    words: dict[str, dict[str, str | Callable[[dict], str]]],
    every: timedelta = MINUTE,
) -> None:
    """Registers a module's faults, from its app's `ready`: `read` gives all that is wrong now,
    `words` the text of each kind in each language."""
    SOURCES[name] = Source(name, read, every)
    notices.FAULTS[name] = words


def woken(name: str) -> None:
    """The source's facts changed, so it is read now; called on the event loop."""
    SOURCES[name].woken.set()


def administrators() -> list[int]:
    return list(User.objects.filter(is_staff=True, is_active=True).values_list("pk", flat=True))


def _tag(problem: Problem) -> str:
    """One notification per fault, a newer one in the place of the older."""
    digest = hashlib.sha256(f"{problem.source} {problem.key}".encode()).digest()
    return "f-" + webpush.b64(digest[:16])


def _told(problem: Problem, event: str, outside: bool) -> None:
    said = {
        "source": problem.source,
        "kind": problem.kind,
        "name": problem.name,
        "severity": problem.severity,
        "detail": problem.detail,
        "event": event,
        "url": problem.url,
    }
    urgent = event != "over" and problem.severity == CRITICAL
    notices.tell(
        problem.users,
        Notice.Kind.FAULT,
        said,
        tag=_tag(problem),
        urgency=Notice.Urgency.HIGH if urgent else Notice.Urgency.NORMAL,
    )
    if outside:
        telegram.tell(said)


def _taken(problem: Problem, fault: Fault, now: datetime) -> None:
    """The fault as read now, told where it is due."""
    was = problem.severity
    problem.kind, problem.name, problem.url = fault.kind, fault.name, fault.url
    problem.severity, problem.detail = fault.severity, fault.detail
    problem.users = sorted(set(fault.users))
    if problem.raised_at is None:
        problem.since = fault.since or problem.since
        if now - problem.since < fault.grace:
            return
        problem.raised_at = problem.told_at = now
        if problem.source == JOURNALED:
            entries.wrote(Kind.PROBLEM, problem=problem.key, **problem.detail)
        _told(problem, "raised", problem.severity == CRITICAL)
    elif problem.severity != was:
        problem.told_at = now
        _told(problem, "severity", True)
    elif now - problem.told_at >= REMIND:
        problem.told_at = now
        _told(problem, "lasts", problem.severity == CRITICAL)


def settle(name: str, read: Iterable[Fault | Held]) -> None:
    """What the source read against what is known of it."""
    read = list(read)
    current = {each.key: each for each in read if isinstance(each, Fault)}
    held = tuple(each.prefix for each in read if isinstance(each, Held))
    now = timezone.now()
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", [LOCK])
        known = {problem.key: problem for problem in Problem.objects.filter(source=name)}
        for key, fault in current.items():
            problem = known.get(key) or Problem(
                source=name, key=key, since=now, severity=fault.severity
            )
            _taken(problem, fault, now)
            problem.save()
        for key, problem in known.items():
            if key in current or key.startswith(held):
                continue
            if problem.raised_at is not None:
                if name == JOURNALED:
                    entries.wrote(Kind.RESOLVED, problem=key)
                _told(problem, "over", problem.severity == CRITICAL)
            problem.delete()


def forgotten(name: str, key: str) -> None:
    """Forgets one fault without a word, as its managers chose to ignore it."""
    Problem.objects.filter(source=name, key=key).delete()


def dropped(name: str, prefix: str) -> None:
    """Forgets the faults whose keys begin with `prefix` without a word, as what they were of was
    removed or is no longer watched."""
    Problem.objects.filter(source=name, key__startswith=prefix).delete()


async def _follow(found: Source) -> None:
    while True:
        found.woken.clear()
        try:
            read = list(await found.read())
            await database(settle, own_thread=True)(found.name, read)
            found.passed = asyncio.get_running_loop().time()
        except Exception:
            log.exception("faults: %s cannot be read", found.name)
        try:
            async with asyncio.timeout(found.every.total_seconds()):
                await found.woken.wait()
        except TimeoutError:
            pass


async def follow() -> None:
    """Reads each source on its own, so a slow one delays no other."""
    async with asyncio.TaskGroup() as group:
        for found in SOURCES.values():
            group.create_task(_follow(found))


def passing() -> bool:
    """Whether every source was read lately."""
    now = asyncio.get_running_loop().time()
    return all(found.passes(now) for found in SOURCES.values())
