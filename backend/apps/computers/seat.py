"""What Ponistra sets on a workstation through its link (D21, ponistra-os `agent/API.md`, Seat):
the apps its taskbar pins, sent when they change and each time the machine links, so a machine
that was off catches up; the machine keeps the last list it got."""

import asyncio
import base64
import json
import logging
import re
from typing import get_args
from urllib.parse import urlsplit

from django.conf import settings
from django.db import transaction

from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.documents import links

from . import contract, link
from .models import Computer, Manager, Taskbar

log = logging.getLogger(__name__)

TASKBAR = "/v1/seat/taskbar"
# The machine opens its own browser; Ponistra pins no such app.
KINDS = tuple(kind for kind in get_args(contract.AppKind.__value__) if kind != "browser")
# The kinds that open a site, whose icon the machine is sent.
SITES = ("url", "player")
# The most of an icon the machine takes (its `maxIcon`).
ICON_BYTES = 64 * 1024
MOST = 12
ID = re.compile(r"[a-z0-9-]{1,32}")
CONTROL = re.compile(r"[\x00-\x1f\x7f]")
# The machine's own list until Ponistra sends one, named in the installation's language.
PINNED = (
    ("files", "Files", "Datoteke"),
    ("mail", "Mail", "Pošta"),
    ("calendar", "Calendar", "Kalendar"),
    ("chat", "Chat", "Razgovori"),
)


def default() -> list[dict]:
    return [
        {"id": "ponistra", "name": "Ponistra", "kind": "ponistra-path", "target": "/"},
        *[
            {
                "id": key,
                "name": hr if settings.LANGUAGE_CODE == "hr" else en,
                "kind": "ponistra-path",
                "target": f"/{key}",
            }
            for key, en, hr in PINNED
        ],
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


def checked(given, held: list[dict]) -> list[dict]:
    """The list as the machine takes it (its own rules, which refuse the whole list on one wrong
    app), or 400 `invalid_taskbar`; a site keeps the icon found for it in `held`."""
    if not isinstance(given, list) or len(given) > MOST:
        raise Refused(400, "invalid_taskbar")
    icons = {app["target"]: app["icon"] for app in held if app.get("icon")}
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
        if app["kind"] in SITES and target in icons:
            apps[-1]["icon"] = icons[target]
    if sum(app["kind"] == "player" for app in apps) > 1:
        raise Refused(400, "invalid_taskbar")
    return apps


def office() -> list[dict]:
    found = Taskbar.objects.filter(pk=1).first()
    return found.apps if found else default()


def infra(user) -> bool:
    """Whether the person may open Infra, whose window the workstation then offers: as the rail
    shows it, to whom manages a machine or may add one."""
    return user.is_staff or Computer.objects.managed(user).exists()


def workstation(computer: Computer) -> bool:
    os = (computer.facts.get("machine") or {}).get("os") or {}
    return isinstance(os, dict) and os.get("variant") == "desktop"


def _state(pk) -> tuple[Computer, list[dict], str] | None:
    """The machine, its apps and whom Ponistra sends them as when nobody acts: its
    longest-standing manager."""
    found = Computer.objects.filter(pk=pk, left_at__isnull=True).first()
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
        link.account(manager.user) if manager else "",
    )


def _refused(status: int, answer: bytes) -> str:
    try:
        return json.loads(answer).get("error") or str(status)
    except ValueError, AttributeError:
        return str(status)


def icon_of(png: bytes | None) -> str:
    """A PNG as the data: URL the machine takes, empty for none or one larger than it takes."""
    if not png or len(png) > ICON_BYTES:
        return ""
    return "data:image/png;base64," + base64.b64encode(png).decode()


def _icon(target: str) -> str:
    """The site's icon as the machine takes it, empty where none is found."""
    icon = icon_of(links.site_icon(target))
    if not icon:
        log.error("taskbar: no icon found for %s", target)
    return icon


@database
def _kept(pk, icons: dict[str, str]) -> None:
    """Keeps the icons found with the list they were found for: the computer's own, else the
    office's."""
    with transaction.atomic():
        rows = Computer.objects.filter(pk=pk) if pk else Taskbar.objects.filter(pk=1)
        found = rows.select_for_update().first()
        field = "taskbar" if pk else "apps"
        apps = getattr(found, field) if found else None
        for app in apps or []:
            if app["kind"] in SITES and not app.get("icon") and app["target"] in icons:
                app["icon"] = icons[app["target"]]
        if apps:
            found.save(update_fields=[field])


async def iconed(apps: list[dict], computer: Computer | None = None) -> list[dict]:
    """The apps with the icons of the sites they open, each found once and kept with the list
    (the computer's own, else the office's); one not found is logged, left to the machine's icon
    of its kind and looked for again at the next send."""
    missing = list({app["target"] for app in apps if app["kind"] in SITES and not app.get("icon")})
    looked = await asyncio.gather(*(database(_icon, own_thread=True)(each) for each in missing))
    found = {target: icon for target, icon in zip(missing, looked, strict=True) if icon}
    if not found:
        return apps
    own = computer is not None and computer.taskbar is not None
    await _kept(computer.pk if own else None, found)
    return [
        {**app, "icon": found[app["target"]]}
        if app["kind"] in SITES and not app.get("icon") and app["target"] in found
        else app
        for app in apps
    ]


async def sent(computer: Computer, apps: list[dict], account: str) -> str:
    """Sends the machine its apps as `account`: empty when it took them or is not linked (it gets
    them when it links), else what it refused with."""
    if not link.connected(computer) or not workstation(computer):
        return ""
    status, _, answer = await link.requested(computer, "PUT", TASKBAR, account, {"apps": apps})
    if status in (204, 503):
        return ""
    error = _refused(status, answer)
    log.error("computer %s refused its taskbar: %s", computer.pk, error)
    return error


async def caught_up(pk) -> None:
    """On every link: the machine gets what Ponistra holds for it."""
    state = await database(_state)(pk)
    if state is None:
        return
    found, apps, account = state
    if not account:
        log.error("computer %s has no manager to send its taskbar as", pk)
        return
    await sent(found, await iconed(apps, found), account)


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
    errors = await asyncio.gather(*(sent(each, apps, account) for each in following))
    return [each.title for each, error in zip(following, errors, strict=True) if error]
