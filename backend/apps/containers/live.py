"""What changes on a Docker host reaches the pages as it happens (D55): one stream of the daemon's
events per host, each event telling `/api/live` that the area `containers` changed; while it
lasts, what the containers take is sampled too (`course`). A host is a
location, or a running guest of a machine on its link (DT12), watched as an account that may open
it: its owner's alone where it has one. A host that cannot be reached is tried again later, waiting
longer each time it fails; a guest without Docker once it starts anew."""

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable, Hashable
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime
from functools import partial

from django.db import connection
from django.utils import timezone

from apps.computers import link
from apps.computers.models import Computer, Manager
from apps.core.asyncdb import database
from apps.locations import guests
from apps.locations import reach as locations
from apps.locations.remote import Failed

from . import course, reach
from .engine import Engine, path_of
from .models import Daemon, Host

log = logging.getLogger(__name__)

AREA = "containers"
FIRST_RETRY = 5
LAST_RETRY = 300
# How often the machines are asked which guests run; nothing tells Ponistra when one starts.
GUESTS_EVERY = 30
# Events come in bursts (a stack going up is dozens); the pages are told once per burst.
GATHERED = 0.5
# What changes a list. Every run of a health check is three events more (`exec_create`,
# `exec_start`, `exec_die`), which would have the pages read every host again without end.
EVENTS = {
    "type": ["container", "image", "volume", "network"],
    "event": [
        "create",
        "start",
        "die",
        "destroy",
        "rename",
        "pause",
        "unpause",
        "health_status: healthy",
        "health_status: unhealthy",
        "pull",
        "tag",
        "untag",
        "delete",
        "import",
        "load",
        "prune",
        "connect",
        "disconnect",
    ],
}


@dataclass
class Watch:
    """A host to watch, as the pages name it: `opening` gives its daemon, None once it is no host;
    `over` tells by an error that it is not to be tried again, `disk` how full its disk is."""

    host: str
    opening: Callable[[], Awaitable[Engine | None]]
    over: Callable[[str], bool] = lambda error: False
    disk: course.Disk | None = None
    # The account of the guest's owner, where it has one.
    owner: str = ""


# The hosts watched now by their name, and since when each that does not answer is silent.
watched: dict[str, Watch] = {}
silent: dict[str, datetime] = {}
_hosts_changed: asyncio.Event | None = None


def _told() -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_notify('changed', %s)", [f"{AREA} *"])


def followed() -> None:
    """The hosts changed: the watcher reads them again."""
    if _hosts_changed is not None:
        _hosts_changed.set()


def _hosts() -> set:
    return set(Host.objects.values_list("pk", flat=True))


def _location(pk) -> Engine | None:
    """Read again each time, as the location may have moved or changed its key since."""
    held = Host.objects.select_related("location", "location__tunnel").filter(pk=pk).first()
    return held and reach.engine(held)


async def _disk(pk) -> dict | None:
    held = await database(Host.objects.select_related("location").filter(pk=pk).first)()
    if held is None:
        return None
    try:
        remote = await locations.reached(held.location)
        try:
            return await remote.disk()
        finally:
            await remote.close()
    except (Failed, OSError) as error:
        log.info("disk of docker host %s: %s", pk, error)
        return None


def _computers() -> list[tuple[Computer, list[str]]]:
    """Every machine with the accounts that manage it."""
    accounts: dict = {}
    managers = Manager.objects.select_related("user").filter(user__is_active=True)
    for each in managers.order_by("pk"):
        accounts.setdefault(each.computer_id, []).append(link.account(each.user))
    found = Computer.objects.filter(pk__in=accounts, left_at__isnull=True)
    return [(each, accounts[each.pk]) for each in found]


def _guest(computer: Computer, guest: dict, account: str) -> Watch:
    name, started = guest["name"], guest.get("last_used_at", "")

    async def opening() -> Engine:
        return reach.guest_engine(computer, name, account)

    def over(error: str) -> bool:
        told = reach.hostless(computer.pk, name, guest.get("recipe", ""), started, error)
        return told and reach.without(computer.pk, name, started)

    return Watch(f"{computer.pk}/{name}", opening, over, owner=guest.get("owner") or "")


async def _guests(watched: dict[Hashable, Watch]) -> dict[Hashable, Watch]:
    """The running guests of the machines on their link that may have Docker, by machine, name,
    account and start, so one started anew is tried at once; a machine that did not answer keeps
    those `watched` so far."""
    computers = [each for each in await database(_computers)() if link.connected(each[0])]
    answers = await asyncio.gather(*(guests.openable(*each) for each in computers))
    found: dict[Hashable, Watch] = {}
    for (computer, _), running in zip(computers, answers, strict=True):
        if running is None:
            found |= {key: watch for key, watch in watched.items() if key[0] == computer.pk}
            continue
        for guest, account in running:
            name, started = guest["name"], guest.get("last_used_at", "")
            if not reach.without(computer.pk, name, started):
                found[computer.pk, name, account, started] = _guest(computer, guest, account)
    return found


async def _watched(engine: Engine, watch: Watch) -> None:
    """The host's events as long as its daemon sends them, its containers sampled meanwhile."""
    query = {"filters": json.dumps(EVENTS)}
    async with engine.answer("GET", path_of("/events", query)) as (answer, _):
        silent.pop(watch.host, None)
        await database(_told)()
        pending: asyncio.TimerHandle | None = None
        loop = asyncio.get_running_loop()

        def tell() -> None:
            nonlocal pending
            pending = None
            loop.create_task(database(_told)())

        sampling = asyncio.create_task(course.sampling(watch.host, engine, watch.disk))
        try:
            with suppress(OSError, ValueError, asyncio.IncompleteReadError):
                async for _ in answer.body():
                    if pending is None:
                        pending = loop.call_later(GATHERED, tell)
        finally:
            sampling.cancel()
    # The host stopped answering, which its pages show.
    await database(_told)()


async def _kept(name: Hashable, watch: Watch) -> None:
    retry = FIRST_RETRY
    while True:
        try:
            if (engine := await watch.opening()) is None:
                return
            await _watched(engine, watch)
            retry = FIRST_RETRY
        except (Failed, OSError, asyncio.IncompleteReadError, RuntimeError) as error:
            log.info("docker events of %s: %s", name, error)
            if isinstance(error, Failed) and watch.over(error.error):
                # A guest being stopped refuses as well, and is a Docker host all the same.
                if error.error == "docker_missing":
                    await database(Daemon.objects.filter(host=watch.host).delete)()
                silent.pop(watch.host, None)
                return
            silent.setdefault(watch.host, timezone.now())
        await asyncio.sleep(retry)
        retry = min(retry * 2, LAST_RETRY)


class Watching:
    """The watches of one kind of host, begun and ended as the wanted ones change."""

    def __init__(self) -> None:
        self.tasks: dict[Hashable, asyncio.Task] = {}
        self.hosts: set[str] = set()

    def only(self, wanted: dict[Hashable, Watch]) -> None:
        for key in list(self.tasks):
            if key not in wanted or self.tasks[key].done():
                self.tasks.pop(key).cancel()
        kept = {watch.host: watch for watch in wanted.values()}
        for host in self.hosts - kept.keys():
            watched.pop(host, None)
            silent.pop(host, None)
        watched.update(kept)
        self.hosts = set(kept)
        for key in wanted.keys() - self.tasks.keys():
            self.tasks[key] = asyncio.create_task(_kept(key, wanted[key]))

    async def ended(self) -> None:
        for task in self.tasks.values():
            task.cancel()
        for task in self.tasks.values():
            with suppress(asyncio.CancelledError):
                await task


async def _follow_locations() -> None:
    global _hosts_changed
    _hosts_changed = asyncio.Event()
    watching = Watching()
    try:
        while True:
            _hosts_changed.clear()
            hosts = await database(_hosts)()
            watching.only(
                {
                    pk: Watch(str(pk), partial(database(_location), pk), disk=partial(_disk, pk))
                    for pk in hosts
                }
            )
            await _hosts_changed.wait()
    finally:
        await watching.ended()


async def _follow_guests() -> None:
    watching = Watching()
    wanted: dict[Hashable, Watch] = {}
    try:
        while True:
            # A background loop that raises ends the whole server.
            try:
                wanted = await _guests(wanted)
                watching.only(wanted)
            except Exception:
                log.exception("the guests' docker events")
            await asyncio.sleep(GUESTS_EVERY)
    finally:
        await watching.ended()


async def follow() -> None:
    """Watches every host's events: the locations read again whenever they change, the machines'
    guests again and again."""
    async with asyncio.TaskGroup() as group:
        group.create_task(_follow_locations())
        group.create_task(_follow_guests())
