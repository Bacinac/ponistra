"""What Ponistra sets on a workstation through its link (D21, ponistra-os `agent/API.md`, Seat):
the apps its taskbar pins and its user, the Ponistra account of the person at it. Both are sent
when they change and each time the machine links, so a machine that was off catches up; the
machine keeps the last ones it got."""

import asyncio
import json
import logging
import re
from urllib.parse import urlsplit

from django.conf import settings

from apps.core.api import Refused
from apps.core.asyncdb import database

from . import link
from .models import Computer, Manager, Taskbar

log = logging.getLogger(__name__)

TASKBAR = "/v1/seat/taskbar"
USER = "/v1/seat/files/user"
KINDS = ("ponistra-path", "guest", "url", "player")
MOST = 12
ID = re.compile(r"[a-z0-9-]{1,32}")
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
# The machine's own list until Ponistra sends one, named in the installation's language.
FILES = {"hr": "Datoteke", "en": "Files"}


def default() -> list[dict]:
    return [
        {"id": "ponistra", "name": "Ponistra", "kind": "ponistra-path", "target": "/"},
        {
            "id": "files",
            "name": FILES.get(settings.LANGUAGE_CODE, FILES["en"]),
            "kind": "ponistra-path",
            "target": "/files",
        },
    ]


def _path(target: str) -> bool:
    return (
        target.startswith("/") and not target.startswith("//") and not set(target) & set("\\\0\n")
    )


def _https(target: str) -> bool:
    try:
        parts = urlsplit(target)
    except ValueError:
        return False
    return parts.scheme == "https" and bool(parts.hostname)


def checked(given) -> list[dict]:
    """The list as the machine takes it (its own rules, which refuse the whole list on one wrong
    app), or 400 `invalid_taskbar`."""
    if not isinstance(given, list) or len(given) > MOST:
        raise Refused(400, "invalid_taskbar")
    apps, seen = [], set()
    for each in given:
        if not isinstance(each, dict):
            raise Refused(400, "invalid_taskbar")
        app = {key: each.get(key) for key in ("id", "name", "kind", "target")}
        if not all(isinstance(value, str) for value in app.values()):
            raise Refused(400, "invalid_taskbar")
        name = app["name"].strip()
        target = app["target"].strip()
        valid = (
            ID.fullmatch(app["id"])
            and app["id"] not in seen
            and 1 <= len(name) <= 40
            and not CONTROL.search(name)
            and app["kind"] in KINDS
            and (_path(target) if app["kind"] in ("ponistra-path", "guest") else _https(target))
        )
        if not valid:
            raise Refused(400, "invalid_taskbar")
        seen.add(app["id"])
        apps.append({**app, "name": name, "target": target})
    if sum(app["kind"] == "player" for app in apps) > 1:
        raise Refused(400, "invalid_taskbar")
    return apps


def office() -> list[dict]:
    found = Taskbar.objects.filter(pk=1).first()
    return found.apps if found else default()


def workstation(computer: Computer) -> bool:
    os = (computer.facts.get("machine") or {}).get("os") or {}
    return isinstance(os, dict) and os.get("variant") == "desktop"


def _state(pk) -> tuple[Computer, list[dict], str, str] | None:
    """The machine, its apps, its user's account and whom Ponistra sends them as when nobody
    acts: its longest-standing manager."""
    found = Computer.objects.filter(pk=pk, left_at__isnull=True).select_related("user").first()
    if found is None or not workstation(found):
        return None
    manager = (
        Manager.objects.filter(computer=found, user__is_active=True)
        .select_related("user")
        .order_by("added_at")
        .first()
    )
    return (
        found,
        found.taskbar if found.taskbar is not None else office(),
        link.account(found.user) if found.user else "",
        link.account(manager.user) if manager else "",
    )


def _refused(status: int, answer: bytes) -> str:
    try:
        return json.loads(answer).get("error") or str(status)
    except ValueError, AttributeError:
        return str(status)


async def sent(computer: Computer, apps: list[dict] | None, user: str | None, account: str) -> str:
    """Sends the machine its apps and its user, either left out as None, as `account`: empty
    when it took them or is not linked (it gets them when it links), else what it refused with."""
    if not link.connected(computer) or not workstation(computer):
        return ""
    sends = []
    if apps is not None:
        sends.append((TASKBAR, {"apps": apps}))
    if user is not None:
        sends.append((USER, {"account": user}))
    for path, body in sends:
        status, _, answer = await link.requested(computer, "PUT", path, account, body)
        if status == 503:
            return ""
        if status != 204:
            error = _refused(status, answer)
            log.error("computer %s refused %s: %s", computer.pk, path, error)
            return error
    return ""


async def caught_up(pk) -> None:
    """On every link: the machine gets what Ponistra holds for it."""
    state = await database(_state)(pk)
    if state is None:
        return
    found, apps, user, account = state
    if not account:
        log.error("computer %s has no manager to send its taskbar as", pk)
        return
    await sent(found, apps, user, account)


@database
def _following() -> list[Computer]:
    return [
        each
        for each in Computer.objects.filter(left_at__isnull=True, taskbar__isnull=True)
        if link.connected(each) and workstation(each)
    ]


async def spread(apps: list[dict], account: str) -> list[str]:
    """The office's list sent to every linked workstation that follows it: the names of those
    that refused it."""
    following = await _following()
    errors = await asyncio.gather(*(sent(each, apps, None, account) for each in following))
    return [each.name for each, error in zip(following, errors, strict=True) if error]
