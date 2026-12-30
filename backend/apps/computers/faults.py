"""What is wrong with the machines, as a source of `health.faults` (AL2): a server off its link, a
guest that went down by itself, and the alerts each machine raises. A workstation is switched off
as people please, so its absence is none; a server's guests are not told of while it is away."""

import asyncio
import json
from collections import defaultdict
from datetime import datetime, timedelta
from logging import getLogger

from django.utils import timezone

from apps.core.asyncdb import database
from apps.health.faults import CRITICAL, Fault, Held, administrators, dropped, woken

from . import alerts, holding, link, seat, watching, wording
from .models import Computer, Manager

log = getLogger(__name__)

SOURCE = "computers"
WORDS = {
    "hr": {
        "link": "Poslužitelj nije dostupan",
        "guest": "Gost ne radi: {guest}",
        "alert": lambda detail: wording.worded(detail, "hr"),
        "watch": "Poslužitelj ne prima što treba nadzirati: {error}",
        "hold": "Poslužitelj ne odgađa svoje promjene dok traje sastanak: {error}",
        "unheld": (
            "Ponistra OS poslužitelja treba ažurirati: ne odgađa promjene dok traje sastanak"
            " i ne objavljuje pričuvni cilj"
        ),
    },
    "en": {
        "link": "The server cannot be reached",
        "guest": "A guest is down: {guest}",
        "alert": lambda detail: wording.worded(detail, "en"),
        "watch": "The server does not take what it is to watch: {error}",
        "hold": "The server does not hold back its changes while a meeting runs: {error}",
        "unheld": (
            "Update the server's Ponistra OS: it cannot hold back changes during a meeting"
            " nor publish a standby target"
        ),
    },
}
AWAY = timedelta(minutes=2)
# A restart asked for here, with the firmware's own start and a new image's first one.
RESTART = timedelta(minutes=15)
# An image staged here is applied by a restart someone makes later, by hand.
STAGED = timedelta(hours=24)
# The agents dial again within a minute and a half of Ponistra's own start.
SETTLING = timedelta(minutes=3)
# A server just started still starts its guests.
STARTING = timedelta(minutes=5)
DOWN = timedelta(minutes=2)
WAIT = 20
GUESTS = "/v1/guests"
# Requests after which the server restarts, or is to be restarted.
RESTARTS = {
    ("POST", "/v1/machine/restart"),
    *(("POST", f"/v1/image/{action}") for action in ("update", "rollback", "channel", "role")),
}

_started = timezone.now()


async def asked(computer: Computer, method: str, path: str) -> None:
    """A manager's request the machine took: after one that ends in a restart its absence is told
    of only once that should be over."""
    if (method, path) in RESTARTS:
        await database(Computer.objects.filter(pk=computer.pk).update)(restart_at=timezone.now())


def changed() -> None:
    """A machine linked, left its link or sent its alerts."""
    woken(SOURCE)


def forgotten(computer: Computer) -> None:
    dropped(SOURCE, f"{computer.pk}/")


def silenced(computer: Computer) -> None:
    """What its managers no longer hear of goes without a word, rather than as over."""
    if computer.quiet:
        dropped(SOURCE, f"{computer.pk}/link")
    for each in computer.quiet_guests:
        dropped(SOURCE, f"{computer.pk}/guest/{each}/")
    for each in alerts.raised(computer.alerts):
        if each not in alerts.heard(computer):
            dropped(SOURCE, f"{computer.pk}/alert/{each['id']}")


def _known() -> list[tuple[Computer, str, list[int]]]:
    """Every machine still enrolled, with the account it is asked as, its longest-standing
    manager's, and who is told of it: its managers, or the administrators where it has none. Not
    the record of one installed anew and enrolled again, which never links."""
    # The views reach back here as they send a machine's requests.
    from .views import replaced_by

    people = defaultdict(list)
    for each in (
        Manager.objects.filter(user__is_active=True).select_related("user").order_by("added_at")
    ):
        people[each.computer_id].append(each.user)
    found = list(Computer.objects.filter(left_at__isnull=True))
    replaced = replaced_by(found)
    return [
        (
            each,
            link.account(people[each.pk][0]) if people[each.pk] else "",
            [user.pk for user in people[each.pk]] or administrators(),
        )
        for each in found
        # A Linux server with the agent is judged by its reports (`watches`), silence among them.
        if each.pk not in replaced and not each.server
    ]


def _fell(computer: Computer) -> datetime:
    """When the machine's link fell; one Ponistra's own end cut unseen, as Ponistra started."""
    if computer.connected_at is not None:
        return max(_started, computer.connected_at)
    return computer.seen_at or computer.enrolled_at


def grace(computer: Computer, since: datetime) -> timedelta:
    """How long after `since`, when its link fell, a server is told of as away."""
    asked = computer.restart_at
    wait = RESTART if asked is not None and since - asked < STAGED else AWAY
    return max(wait, _started + SETTLING - since)


async def _said(computer: Computer, path: str, account: str) -> list | None:
    try:
        async with asyncio.timeout(WAIT):
            status, _, answer = await link.requested(computer, "GET", path, account)
        said = json.loads(answer) if status == 200 else False
    except TimeoutError, ValueError:
        return None
    # An empty list of the agent's, which Go may write as null.
    return [] if said is None else said if isinstance(said, list) else None


def _booted(computer: Computer) -> datetime | None:
    """When the machine started, by its own clock; none from an agent that does not say."""
    machine = computer.facts.get("machine")
    try:
        booted = datetime.fromisoformat(machine["booted_at"])
    except KeyError, TypeError, ValueError:
        return None
    return booted if booted.tzinfo else None


def _settled(computer: Computer) -> bool:
    """Whether the machine has had the time to start its guests. A link dialled again, as after
    Ponistra's own handover, is no start: the guests ran on meanwhile, and one that fell is told of
    without that wait. A start the machine's clock puts after its dialling counts from the
    dialling, so a clock ahead holds nothing back for longer."""
    if computer.connected_at is None:
        return False
    booted = _booted(computer)
    since = min(booted, computer.connected_at) if booted else computer.connected_at
    return timezone.now() - since >= STARTING


def _ran(guest: dict) -> bool:
    return guest.get("status") == "Running"


def _meant(guest: dict) -> bool:
    """Whether the guest is the machine's to run: one that starts with it, and neither one a
    restore put aside nor another machine's copy."""
    return bool(guest.get("autostart")) and not (
        guest.get("replaced_at") or guest.get("standby_copy")
    )


async def _led_elsewhere(computer: Computer, account: str) -> set[str] | None:
    """The guests whose copy on another machine took over."""
    standby = await _said(computer, "/v1/transfer/standby", account)
    if standby is None:
        return None
    return {each["guest"] for each in standby if each.get("copy") in ("runs", "ran")}


async def _stopped(computer: Computer, guest: dict, account: str) -> bool | None:
    """Whether someone stopped the guest since it last started, None while that is not known or a
    task still works on it."""
    tasks = await _said(computer, f"/v1/tasks?target={guest['name']}&limit=50", account)
    if tasks is None or any(each["status"] == "running" for each in tasks):
        return None
    started = datetime.fromisoformat(guest["last_used_at"])
    return any(
        each["action"] == "guest.stop"
        and each["status"] == "ok"
        and datetime.fromisoformat(each["started_at"]) >= started
        for each in tasks
    )


async def _guests(computer: Computer, account: str, users: list[int]) -> list[Fault | Held]:
    prefix = f"{computer.pk}/guest/"
    if not account:
        return []
    listed = await _said(computer, GUESTS, account)
    if listed is None or not _settled(computer):
        return [Held(prefix)]
    meant = {each["name"]: each for each in listed if _meant(each)}
    running = {name for name, each in meant.items() if _ran(each)}
    down = [meant[name] for name in computer.running if name in meant and name not in running]
    found: list[Fault | Held] = []
    elsewhere = await _led_elsewhere(computer, account) if down else set()
    for guest in down:
        name = guest["name"]
        stopped = None
        if elsewhere is not None:
            stopped = name in elsewhere or await _stopped(computer, guest, account)
        if stopped:
            continue
        running.add(name)
        if stopped is None:
            found.append(Held(f"{prefix}{name}/"))
        elif name not in computer.quiet_guests:
            found.append(
                Fault(
                    f"{prefix}{name}/",
                    "guest",
                    users,
                    name=computer.title,
                    severity=CRITICAL,
                    detail={"guest": name},
                    url=f"/computers/{computer.pk}/guests/{name}",
                    grace=DOWN,
                )
            )
    if sorted(running) != computer.running:
        await database(Computer.objects.filter(pk=computer.pk).update)(running=sorted(running))
    return found


async def _of(
    computer: Computer, account: str, users: list[int], meeting: bool = False
) -> list[Fault | Held]:
    server = not seat.workstation(computer)
    if not link.connected(computer):
        found: list[Fault | Held] = [
            Held(f"{computer.pk}/{part}") for part in ("alert/", "guest/", "watch", "hold")
        ]
        since = _fell(computer)
        if server and not computer.quiet:
            found.append(
                Fault(
                    f"{computer.pk}/link",
                    "link",
                    users,
                    name=computer.title,
                    severity=CRITICAL,
                    url=f"/computers/{computer.pk}",
                    since=since,
                    grace=grace(computer, since),
                )
            )
        return found
    found = [
        Fault(
            f"{computer.pk}/alert/{each['id']}",
            "alert",
            users,
            name=computer.title,
            severity=each["severity"],
            # The alert as the machine sent it, worded as it is told; one kept before only its text.
            detail={key: each[key] for key in ("text", "kind", "subject", "detail") if key in each},
            url=f"/computers/{computer.pk}",
        )
        for each in alerts.heard(computer)
    ]
    if not server:
        return found
    if error := await watching.kept(computer, account):
        found.append(
            Fault(
                f"{computer.pk}/watch",
                "watch",
                users,
                name=computer.title,
                detail={"error": error},
                url=f"/computers/{computer.pk}/system",
                grace=timedelta(minutes=10),
            )
        )
    if error := await holding.kept(computer, account, meeting):
        outdated = error == holding.UNSUPPORTED
        found.append(
            Fault(
                f"{computer.pk}/hold",
                "unheld" if outdated else "hold",
                users,
                name=computer.title,
                detail={} if outdated else {"error": error},
                url=f"/computers/{computer.pk}/system",
                grace=timedelta(minutes=10),
            )
        )
    # An answer of another shape, an older agent's, costs that machine its guests, not all theirs.
    try:
        return found + await _guests(computer, account, users)
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        log.warning("the guests of %s do not read: %r", computer.name, error)
        return [*found, Held(f"{computer.pk}/guest/")]


async def read() -> list[Fault | Held]:
    known = await database(_known)()
    meeting = await database(holding.meeting)()
    found = await asyncio.gather(*(_of(*each, meeting) for each in known))
    return [fault for each in found for fault in each]
