"""What a server watches while Ponistra cannot (AL4, ponistra-os `agent/API.md`, Watch): Ponistra
itself and other servers, told straight to the Telegram chat. Ponistra hands each linked server
its targets and the bot on every link and whenever any of them changes."""

import ipaddress
import json
import uuid
from logging import getLogger
from urllib.parse import urlsplit

from django.conf import settings
from django.http import JsonResponse

from apps.core.api import Refused, api, body
from apps.core.asyncdb import database
from apps.journal import entries
from apps.journal.entries import Kind
from apps.push import telegram

from . import link, seat
from .models import Computer

log = getLogger(__name__)

WATCH = "/v1/watch"
# The machine's own page, which every server answers on; its certificate is its own, so the port
# is all another server can check.
PAGE = 443
UNSUPPORTED = "unsupported"

# What each link's server was last handed, so it is handed over again only once it changed.
_handed: dict[uuid.UUID, tuple[link.Link, dict | None, str]] = {}


def ping() -> str | None:
    """Where Ponistra answers while it runs, None at an address no server can check."""
    url = settings.PUBLIC_URL.rstrip("/")
    return f"{url}/api/ping" if urlsplit(url).scheme == "https" else None


def _others(computer: Computer) -> list[Computer]:
    found = Computer.objects.filter(left_at__isnull=True).exclude(pk=computer.pk)
    return [each for each in found if not seat.workstation(each)]


def wanted(computer: Computer) -> dict | None:
    """What the server is to watch and whom it tells; None for nothing, as without Telegram."""
    outside = telegram.setting()
    token = telegram.opened(outside) if outside.on else None
    if not computer.watches or token is None:
        return None
    targets = []
    if computer.watches.get("ponistra") and (url := ping()):
        targets.append({"name": "Ponistra", "url": url})
    addresses = computer.watches.get("computers", {})
    for each in _others(computer):
        if address := addresses.get(str(each.pk)):
            host = f"[{address}]" if ":" in address else address
            targets.append({"name": each.title, "url": f"tcp://{host}:{PAGE}"})
    if not targets:
        return None
    return {"targets": targets, "telegram": {"token": token, "chat": outside.chat}}


def _read(answer: bytes) -> dict:
    try:
        said = json.loads(answer)
    except ValueError:
        return {}
    return said if isinstance(said, dict) else {}


async def _sent(computer: Computer, account: str, config: dict | None) -> str:
    """Empty once the server watches as told, else why not."""
    if config is None:
        status, _, answer = await link.requested(computer, "GET", WATCH, account)
        # A server that never watched is left alone: each change is a task in its log.
        if status == 404 or (status == 200 and not _read(answer).get("targets")):
            return ""
        status, _, answer = await link.requested(computer, "DELETE", WATCH, account)
    else:
        status, _, answer = await link.requested(computer, "PUT", WATCH, account, config)
        if status == 404:
            return UNSUPPORTED
    return "" if status < 300 else str(_read(answer).get("error") or status)


async def handed(computer: Computer, account: str) -> str:
    """Hands the linked server what it is to watch where that changed since, or failed."""
    held = link.current(computer)
    if held is None or not account:
        return ""
    config = await database(wanted)(computer)
    last = _handed.get(computer.pk)
    if last and last[0] is held and last[1] == config and last[2] in ("", UNSUPPORTED):
        return last[2]
    error = await _sent(computer, account, config)
    if error:
        log.warning("computer %s does not watch as told: %s", computer.name, error)
    _handed[computer.pk] = (held, config, error)
    return error


async def kept(computer: Computer, account: str) -> str:
    """As `handed`, the fault to tell of: an image without the watch is shown on its page."""
    error = await handed(computer, account)
    return "" if error == UNSUPPORTED else error


async def _networks(computer: Computer, account: str) -> list[ipaddress.IPv4Interface]:
    """The server's own IPv4 addresses with their networks."""
    status, _, answer = await link.requested(computer, "GET", "/v1/resources", account)
    found = []
    for interface in (_read(answer).get("interfaces") or []) if status == 200 else []:
        for given in interface.get("addresses") or []:
            try:
                address = ipaddress.ip_interface(given)
            except ValueError:
                continue
            if address.version == 4 and address.network.prefixlen < 32 and not address.is_loopback:
                found.append(address)
    return found


def _addressed(mine: list[ipaddress.IPv4Interface], other: list[ipaddress.IPv4Interface]) -> str:
    """The other server's address in a network both are in. Guests' bridges, which each server
    has under the same network, hold the same address on both, or none of the other's."""
    own = {each.ip for each in mine}
    return next(
        (
            str(each.ip)
            for each in other
            if each.ip not in own and any(each.ip in network.network for network in mine)
        ),
        "",
    )


@database
def _server(user, pk) -> tuple[Computer, list[Computer]]:
    # The bot's token goes to the server, so only who set the bot decides where.
    if not user.is_staff:
        raise Refused(403, "forbidden")
    found = Computer.objects.managed(user).filter(pk=pk, left_at__isnull=True).first()
    if found is None:
        raise Refused(404, "not_found")
    if seat.workstation(found):
        raise Refused(409, "not_server")
    managed = set(Computer.objects.managed(user).values_list("pk", flat=True))
    chosen = found.watches.get("computers", {})
    return found, [each for each in _others(found) if each.pk in managed or str(each.pk) in chosen]


async def _described(user, found: Computer, others: list[Computer]) -> dict:
    account = link.account(user)
    chosen = found.watches.get("computers", {})
    mine = await _networks(found, account) if link.connected(found) else []
    computers = []
    for each in others:
        address = chosen.get(str(each.pk), "")
        if not address and link.connected(each):
            address = _addressed(mine, await _networks(each, account))
        computers.append(
            {
                "id": str(each.pk),
                "name": each.title,
                "address": address,
                "on": str(each.pk) in chosen,
            }
        )
    status, _, answer = await link.requested(found, "GET", WATCH, account)
    said = _read(answer)
    return {
        "telegram": (await database(telegram.setting)()).on,
        "ponistra": bool(found.watches.get("ponistra")),
        "reachable": ping() is not None,
        "computers": computers,
        "state": {200: "ok", 404: UNSUPPORTED, 503: "offline"}.get(status, "failed"),
        "targets": said.get("targets") or [] if status == 200 else [],
        "error": str(said.get("telegram_error") or "") if status == 200 else "",
    }


def _chosen(given: dict, others: list[Computer]) -> dict:
    ponistra, computers = given.get("ponistra"), given.get("computers")
    if not isinstance(ponistra, bool) or not isinstance(computers, dict):
        raise Refused(400, "invalid_request")
    if ponistra and ping() is None:
        raise Refused(409, "watch_no_address")
    known = {str(each.pk) for each in others}
    if not computers.keys() <= known:
        raise Refused(400, "invalid_request")
    addresses = {}
    for key, address in computers.items():
        try:
            addresses[key] = str(ipaddress.ip_address(str(address).strip()))
        except ValueError:
            raise Refused(400, "watch_address") from None
    if len(set(addresses.values())) < len(addresses):
        raise Refused(400, "watch_address")
    return {"ponistra": ponistra, "computers": addresses} if ponistra or addresses else {}


@database
def _saved(request, found: Computer, others: list[Computer]) -> None:
    watches = _chosen(body(request), others)
    if watches and not telegram.setting().on:
        raise Refused(409, "telegram_unset")
    found.watches = watches
    found.save(update_fields=["watches"])
    entries.wrote(
        Kind.SETTING_CHANGED,
        request=request,
        setting="watch",
        enabled=bool(watches),
        name=found.name,
    )


@api("GET", "PUT", confirmed=("PUT",))
async def watch(request, pk):
    """What the server watches and how each target answers it now; the other servers with the
    address it reaches them at."""
    found, others = await _server(request.user, pk)
    if request.method == "PUT":
        await _saved(request, found, others)
        await handed(found, link.account(request.user))
    return JsonResponse(await _described(request.user, found, others))
