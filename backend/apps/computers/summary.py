"""What the first page of Infrastructure shows of each linked computer (RC42): asked of every
machine at once, with the shares, sums and counts made here, so the page only reads them. What a
machine did not say is null, never a zero."""

import asyncio
import json
import logging
from datetime import datetime
from functools import wraps

from django.http import JsonResponse

from apps.backups import lan, standby
from apps.core.api import api
from apps.core.asyncdb import database

from . import alerts, link, seat
from .models import Computer

log = logging.getLogger(__name__)

# How long the page waits for one answer of a machine before it shows none.
WAIT = 10
NOW = "/v1/pressure"
HISTORY = "/v1/pressure/history?span=90m"
RESOURCES = "/v1/resources"
POOLS = "/v1/pools"
GUESTS = "/v1/guests"
BACKUP = "/v1/backup"
STANDBY = "/v1/transfer/standby"
COPIES = "/v1/transfer/copies"
EVERY = {NOW: dict, HISTORY: dict, RESOURCES: dict}
# A workstation has no pools, guests or backups, and answers these 404.
SERVER = {POOLS: list, GUESTS: list, BACKUP: dict, STANDBY: list, COPIES: list}
# `/boot` is left out: small and nearly full by design, and the machine alerts on it.
DATA = "/var"
# From this share on a disk is shown as full, as the machine's own pages draw it.
FULL = 90
# A guest in one of these is still being made, and does not run yet by design.
UNDERWAY = ("Creating", "Setting up", "Importing")


@database
def _linked(user) -> list[Computer]:
    return [each for each in Computer.objects.managed(user) if link.connected(each)]


async def _said(found: Computer, path: str, account: str, kind: type):
    try:
        async with asyncio.timeout(WAIT):
            status, _, answer = await link.requested(found, "GET", path, account)
    except TimeoutError:
        return None
    if status != 200:
        return None
    try:
        said = json.loads(answer)
    except ValueError:
        return None
    if said is None and kind is list:
        # An empty list of the agent's, which Go may write as null.
        return []
    return said if isinstance(said, kind) else None


def _read(made):
    """A part made of what the machine said, null where it said none of it. An answer of another
    shape, an older agent's, costs that machine this part and not everyone the page."""

    @wraps(made)
    def part(*said):
        if any(each is None for each in said):
            return None
        try:
            return made(*said)
        except (ArithmeticError, AttributeError, KeyError, TypeError, ValueError) as error:
            log.warning("a computer's answer does not read as %s: %r", made.__name__, error)
            return None

    return part


def _share(part: float, whole: float) -> float:
    return round(100 * part / whole, 1)


def _traffic(values: dict) -> int:
    return round(values["receive"] + values["send"])


@_read
def _cores(facts: dict) -> int:
    return int(facts["machine"]["hardware"]["cpus"])


@_read
def _causes(now: dict) -> list:
    return now["causes"] or []


@_read
def _cpu(now: dict, cores: int) -> float:
    return _share(now["machine"]["cpu"], cores)


@_read
def _network(now: dict) -> int:
    return _traffic(now["machine"])


@_read
def _memory(resources: dict) -> dict:
    """What the memory holds and what it has, in bytes, as every other page says it."""
    memory = resources["memory"]
    return {"used": memory["total"] - memory["available"], "total": memory["total"]}


def _points(history: dict) -> list[dict]:
    return [each["values"] for each in history["points"] or []]


@_read
def _cpu_history(history: dict, cores: int) -> list[float]:
    return [_share(each["cpu"], cores) for each in _points(history)]


@_read
def _memory_history(history: dict, resources: dict) -> list[float]:
    return [_share(each["memory"], resources["memory"]["total"]) for each in _points(history)]


@_read
def _network_history(history: dict) -> list[int]:
    return [_traffic(each) for each in _points(history)]


@_read
def _disk(resources: dict, pools: list) -> dict | None:
    """The fullest of the machine's data disk and its pools, what it holds and has in bytes."""
    held = [
        {"name": each["path"], "used": each["size"] - each["avail"], "size": each["size"]}
        for each in resources["filesystems"]
        if each["path"] == DATA
    ]
    held += [
        {"name": each["name"], "used": each["allocated"], "size": each["size"]} for each in pools
    ]
    if not held:
        return None
    fullest = max(held, key=lambda each: each["used"] / each["size"])
    share = _share(fullest["used"], fullest["size"])
    return {**fullest, "share": share, "full": share >= FULL}


@_read
def _guests(guests: list) -> dict:
    """The guests that are the machine's to run: neither one a restore put aside nor another
    machine's copy, unless it runs."""
    running = sum(each["status"] == "Running" for each in guests)
    stopped = sum(
        each["status"] != "Running" and not each.get("replaced_at") and not each.get("standby_copy")
        for each in guests
    )
    return {"running": running, "total": running + stopped}


@_read
def _backup(backup: dict) -> dict:
    """The newest backup and how many guests and datasets failed their last one."""
    if backup["rule"] is None:
        return {"set": False, "last": None, "failed": 0}
    guests = [each for each in backup["guests"] or [] if each["backup"] != "never"]
    lasts = [each["last"] for each in [*guests, *(backup["datasets"] or [])] if each.get("last")]
    # Go writes a time that was never set as the year 1.
    made = [each["ok_at"] for each in lasts if not each["ok_at"].startswith("0001-")]
    return {
        "set": True,
        "last": max(made, key=datetime.fromisoformat, default=None),
        "failed": sum(bool(each.get("error")) for each in lasts),
    }


@_read
def _copies(standby: list, kept: list) -> dict:
    """The guest copies: how many guests have one on another machine and when the stalest was
    made (null while one never was), how many of other machines' are kept here, which guests
    another machine leads, which copies run or ran here and which guests are held stopped."""
    made = [each.get("last_ok") for each in standby]
    return {
        "standby": len(standby),
        "last": min(made, key=datetime.fromisoformat) if made and all(made) else None,
        "kept": len(kept),
        "away": [
            {"guest": each["guest"], "target": each["target"]}
            for each in standby
            if each.get("copy") in ("runs", "ran")
        ],
        "leads": [each["guest"] for each in kept if each.get("running") or each.get("started_at")],
        "held": [
            {"guest": each["guest"], "why": each["held"]}
            for each in [*standby, *kept]
            if each.get("held")
        ],
    }


def _down(guest: dict) -> bool:
    """Whether a guest should run and does not: one that does not start with the machine was
    stopped on purpose, and one a restore replaced only waits to be deleted."""
    status = guest["status"]
    if status == "Error":
        return True
    return (
        bool(guest.get("autostart"))
        and status != "Running"
        and status not in UNDERWAY
        and not guest.get("replaced_at")
    )


@_read
def _guests_down(guests: list) -> int:
    return sum(_down(each) for each in guests)


def _status(found: Computer, down: int | None, alone: str | None) -> list[dict]:
    """The machine's state in one line, the gravest first: Ponistra that would go down with it, the
    alerts its managers hear by level, and the guests that should run and do not; empty while
    all of it is well. A part the machine did not say is left out."""
    heard = alerts.heard(found)
    critical = sum(each["severity"] == "critical" for each in heard)
    parts = [
        ("alone", int(bool(alone))),
        ("critical", critical),
        ("warning", len(heard) - critical),
        ("down", down or 0),
    ]
    return [{"part": part, "count": count} for part, count in parts if count]


@database
def _pair() -> dict | None:
    """The address this installation's pair has and why its standby would not take over."""
    address, state = lan.configured(), standby.state()
    if address is None or state is None:
        return None
    return {"address": str(address), "problem": state["problem"]}


@_read
def _alone(guests: list, pair: dict) -> str:
    """Why Ponistra would go down with the machine that runs it, empty while its standby would
    take over and on every other machine."""
    held = any(
        each["address"] == pair["address"]
        for guest in guests
        for each in guest.get("addresses") or []
    )
    return pair["problem"] if held else ""


async def _summed(found: Computer, account: str, pair: dict | None) -> dict:
    workstation = seat.workstation(found)
    asked = EVERY if workstation else EVERY | SERVER
    answers = await asyncio.gather(
        *(_said(found, path, account, kind) for path, kind in asked.items())
    )
    said = dict(zip(asked, answers, strict=True))
    now, history, resources = said[NOW], said[HISTORY], said[RESOURCES]
    cores = _cores(found.facts)
    alone = _alone(said.get(GUESTS), pair)
    return {
        "causes": _causes(now),
        "cpu": _cpu(now, cores),
        "memory": _memory(resources),
        "network": _network(now),
        "disk": _disk(resources, [] if workstation else said[POOLS]),
        "history": {
            "cpu": _cpu_history(history, cores),
            "memory": _memory_history(history, resources),
            "network": _network_history(history),
        },
        "guests": _guests(said.get(GUESTS)),
        "backup": _backup(said.get(BACKUP)),
        "copies": _copies(said.get(STANDBY), said.get(COPIES)),
        "alone": alone,
        "status": _status(found, _guests_down(said.get(GUESTS)), alone),
    }


@api("GET")
async def summary(request):
    """Each linked computer the person manages at a glance, by its id: what slows it down this
    minute, its CPU, memory and network now and over the last 90 minutes, its fullest disk, its
    guests, last backup and guest copies, why Ponistra would go down with it, and its state in
    one line."""
    linked = await _linked(request.user)
    account = link.account(request.user)
    pair = await _pair()
    summed = await asyncio.gather(*(_summed(each, account, pair) for each in linked))
    return JsonResponse({str(each.pk): given for each, given in zip(linked, summed, strict=True)})
