"""What the containers of each Docker host take over time (RC44): every minute one sample of them
all over a pipe kept open, a day of samples held in this process alone, as a database would carry
them into every backup and standby. A container's numbers are its counters' growth since the sample
before, and they go by its name, which a container made anew keeps."""

import asyncio
import logging
from array import array
from collections import deque
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from itertools import batched
from typing import NamedTuple

from apps.core.asyncdb import database
from apps.locations.remote import Failed

from .engine import STOPPED, Engine, part, passing, path_of
from .models import Daemon

log = logging.getLogger(__name__)

EVERY = 60
# The second sample comes soon after the first, as the numbers begin with it.
FIRST = 5
KEPT = 24 * 60
# A sample this old no longer tells what the host takes now.
STALE = 3 * EVERY
# The disk is asked once in so many samples.
DISK = 5
ONCE = {"stream": "false", "one-shot": "true"}

# A container that started this often without anyone's hand, and again just now, does not hold.
LOOPS = 3
HOLDS = 120

Disk = Callable[[], Awaitable[dict | None]]


class Taken(NamedTuple):
    """`cpu` in percent of one core, `memory` in bytes, the rest in bytes a second."""

    cpu: float = 0
    memory: float = 0
    receive: float = 0
    send: float = 0
    read: float = 0
    write: float = 0


class Ailing(NamedTuple):
    """A container that should work and does not: `unhealthy`, `loops` or `ended`."""

    name: str
    why: str


WIDTH = len(Taken._fields)


class Counted(NamedTuple):
    """A container's counters since it started, and the memory it holds now."""

    at: float
    cpu: int
    memory: int
    moved: tuple[int, int, int, int]


@dataclass
class Sample:
    at: float
    places: dict[str, int]
    values: array

    def taken(self, names: Iterable[str] | None = None) -> Taken:
        """What the named containers take together, or all of them."""
        if names is None:
            return Taken(*(sum(self.values[each::WIDTH]) for each in range(WIDTH)))
        starts = [self.places[name] * WIDTH for name in names if name in self.places]
        return Taken(*(sum(self.values[at + each] for at in starts) for each in range(WIDTH)))


@dataclass
class Course:
    """A host's samples, what it has to give, and which daemon it is."""

    cpus: int
    memory: int
    daemon: tuple[str, str]
    samples: deque[Sample] = field(default_factory=lambda: deque(maxlen=KEPT))
    disk: dict | None = None
    # The containers that should work and do not, as last read, and when that was.
    ailing: list[Ailing] = field(default_factory=list)
    read_at: float = 0

    def now(self) -> Sample | None:
        if self.samples and _clock() - self.samples[-1].at < STALE:
            return self.samples[-1]
        return None

    def over(
        self, minutes: int, points: int, names: Iterable[str] | None = None
    ) -> list[tuple[float, Taken]]:
        """What they took over the last minutes, as at most so many means."""
        since = _clock() - minutes * 60
        found = [each for each in self.samples if each.at >= since]
        if not found:
            return []
        return [
            (
                group[-1].at,
                Taken(
                    *(
                        sum(each) / len(group)
                        for each in zip(*(one.taken(names) for one in group), strict=True)
                    )
                ),
            )
            for group in batched(found, -(-len(found) // points), strict=False)
        ]


_courses: dict[str, Course] = {}


def _clock() -> float:
    return datetime.now(UTC).timestamp()


def daemon_of(info: dict) -> tuple[str, str]:
    """Which daemon it is: a machine cloned with its Docker keeps the id, but not the name."""
    return info.get("ID", ""), info.get("Name", "")


def daemons() -> dict[str, tuple[str, str]]:
    """The daemon each host last was, which tells one reached by two ways when one way fails."""
    return {each.host: (each.key, each.name) for each in Daemon.objects.all()}


def _remembered(host: str, daemon: tuple[str, str]) -> None:
    key, name = daemon
    Daemon.objects.update_or_create(host=host, defaults={"key": key, "name": name})


def twinned(host: str) -> bool:
    """Whether the host's daemon is read through its machine's link instead."""
    found = _courses.get(host)
    return found is not None and _twin(host, found) is not None


def _twin(host: str, found: Course) -> Course | None:
    """The same daemon sampled through its machine's link, so it is not sampled twice."""
    if "/" in host:
        return None
    return next(
        (
            each
            for key, each in _courses.items()
            if "/" in key and each.daemon == found.daemon and each.now()
        ),
        None,
    )


def course(host: str) -> Course | None:
    found = _courses.get(host)
    return found and (_twin(host, found) or found)


def _counted(stats: dict | None) -> Counted | None:
    """None for a container that ended since it was listed."""
    memory = (stats or {}).get("memory_stats") or {}
    if "usage" not in memory:
        return None
    inside = memory.get("stats") or {}
    # Without the page cache it can give back, as `docker stats` counts it.
    cache = inside.get("total_inactive_file", inside.get("inactive_file", 0))
    networks = (stats.get("networks") or {}).values()
    blocks = (stats.get("blkio_stats") or {}).get("io_service_bytes_recursive") or []

    def done(op: str) -> int:
        return sum(each["value"] for each in blocks if each["op"].lower() == op)

    return Counted(
        datetime.fromisoformat(stats["read"]).timestamp(),
        stats["cpu_stats"]["cpu_usage"]["total_usage"],
        max(memory["usage"] - cache, 0),
        (
            sum(each["rx_bytes"] for each in networks),
            sum(each["tx_bytes"] for each in networks),
            done("read"),
            done("write"),
        ),
    )


def taken(before: Counted | None, after: Counted, since: float) -> Taken:
    """What a container took between two samples; one that started after the first (`since`)
    counts from zero, as one that restarted does."""
    passed = max(after.at - (before.at if before else since), 1)

    def grown(then: int, now: int) -> int:
        return now - then if now >= then else now

    return Taken(
        grown(before.cpu if before else 0, after.cpu) / (passed * 1e9) * 100,
        after.memory,
        *(
            grown(then, now) / passed
            for then, now in zip(before.moved if before else (0,) * 4, after.moved, strict=True)
        ),
    )


def _recent(status: str) -> bool:
    """Whether Docker's status text tells a start under two minutes old."""
    return "second" in status or "About a minute" in status


def ailment(record: dict, now: float) -> str:
    """Why a container that should work does not, by its record; empty for one that works, that
    somebody stopped, or that Docker is not told to keep running. Docker starts one of the
    policies `always` and `unless-stopped` again however it ended, so it stays ended only by hand
    or because it cannot start, which its error says."""
    state, limits = record["State"], record.get("HostConfig") or {}
    status = state.get("Status", "")
    policy = (limits.get("RestartPolicy") or {}).get("Name") or "no"
    if status == "dead":
        return "ended"
    if status in ("running", "restarting"):
        if (state.get("Health") or {}).get("Status") == "unhealthy":
            return "unhealthy"
        fresh = (
            status == "restarting"
            or now - datetime.fromisoformat(state["StartedAt"]).timestamp() < HOLDS
        )
        return "loops" if fresh and record.get("RestartCount", 0) >= LOOPS else ""
    if status not in ("exited", "created") or policy == "no":
        return ""
    if state.get("Error"):
        return "ended"
    given_up = state.get("ExitCode", 0) not in {0, *STOPPED} or state.get("OOMKilled")
    return "ended" if policy == "on-failure" and status == "exited" and given_up else ""


async def _ailing(read, found: list[dict]) -> list[Ailing]:
    """Only what Docker's list leaves in doubt is asked for its record."""
    doubted = [
        each
        for each in found
        if not passing(each)
        and (
            each["State"] != "running" or "(unhealthy)" in each["Status"] or _recent(each["Status"])
        )
    ]
    paths = [path_of(f"/containers/{part(each['Id'])}/json") for each in doubted]
    records = [each for each in (await read(paths) if paths else []) if each]
    now = _clock()
    told = [Ailing(each["Name"].lstrip("/"), ailment(each, now)) for each in records]
    return [each for each in told if each.why]


async def _read(read, course: Course) -> dict[str, tuple[str, Counted]]:
    """Each running container's name and counters by its id; those that ail kept on the course."""
    [found] = await read([path_of("/containers/json", {"all": "true"})])
    course.ailing, course.read_at = await _ailing(read, found), _clock()
    running = [each for each in found if each["State"] in ("running", "paused", "restarting")]
    paths = [path_of(f"/containers/{part(each['Id'])}/stats", ONCE) for each in running]
    stats = [_counted(each) for each in await read(paths)] if paths else []
    return {
        each["Id"]: (each["Names"][0].lstrip("/"), counted)
        for each, counted in zip(running, stats, strict=True)
        if counted
    }


def _kept(host: str, info: dict) -> Course:
    for key in [key for key, each in _courses.items() if key != host and _old(each)]:
        del _courses[key]
    found = _courses.get(host)
    if found is None or found.daemon != daemon_of(info):
        found = _courses[host] = Course(0, 0, daemon_of(info))
    found.cpus, found.memory = info.get("NCPU") or 0, info.get("MemTotal") or 0
    return found


def _old(found: Course) -> bool:
    return bool(found.samples) and _clock() - found.samples[-1].at > KEPT * EVERY


async def _sampled(host: str, read, disk: Disk | None) -> None:
    [info] = await read([path_of("/info")])
    found = _kept(host, info)
    await database(_remembered)(host, found.daemon)
    before: dict[str, tuple[str, Counted]] | None = None
    since, rounds = 0.0, 0
    while True:
        if disk and rounds % DISK == 0:
            found.disk = await disk()
        rounds += 1
        if _twin(host, found):
            before = None
            await asyncio.sleep(EVERY)
            continue
        at, after = _clock(), await _read(read, found)
        first = before is None
        if before is not None:
            values = array("f")
            for key, (_, counted) in after.items():
                values.extend(taken(before[key][1] if key in before else None, counted, since))
            places = {name: place for place, (name, _) in enumerate(after.values())}
            last = found.samples[-1].places if found.samples else None
            # One dict for as long as the same containers run, as a day is 1440 samples.
            found.samples.append(Sample(at, last if last == places else places, values))
        before, since = after, at
        await asyncio.sleep(FIRST if first else EVERY)


async def sampling(host: str, engine: Engine, disk: Disk | None = None) -> None:
    """Samples the host until cancelled, over another pipe each time one fails."""
    while True:
        try:
            async with engine.session() as read:
                await _sampled(host, read, disk)
        except (Failed, OSError, asyncio.IncompleteReadError) as error:
            log.info("docker usage of %s: %s", host, error)
        except Exception:
            log.exception("docker usage of %s", host)
        await asyncio.sleep(EVERY)
