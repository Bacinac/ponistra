"""A guest of a Ponistra OS machine as a source of Files (DT7): its SFTP session comes over the
machine's link (ponistra-os `agent/API.md`, Guest files) and acts as root in the guest, so it is
offered only to who manages the machine, and a guest with an owner only to that owner."""

import asyncio
import json
import logging
import re
import uuid
from urllib.parse import urlsplit

from django.conf import settings

from apps.computers import link, streams
from apps.computers.models import Computer, by_title
from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.network.sites import addresses_of, statics_of

from . import devices, reach, sftp
from .models import Location
from .remote import Failed

log = logging.getLogger(__name__)

# Incus's instance names.
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,62}")
RUNNING = "Running"
# Guests still being made or that failed to be have no files to open yet.
MAKING = {"Creating", "Setting up", "Importing", "Error"}
# The link carries a refusal before the session as the agent's error alone, whose sentences
# (guests.ErrForbidden, ErrNotFound, ErrConflict, ErrIncusDown) still tell its status.
REFUSALS = [
    ("not for this account", "guest_owned", 403),
    ("no such guest", "guest_missing", 404),
    ("not possible in the guest's current state", "guest_not_running", 409),
    ("guests are unavailable", "guest_unavailable", 503),
    ("no Docker in the guest", "docker_missing", 404),
]
# Why a machine lists no guests, by the status its link answered.
LISTING = {503: "guest_offline", 504: "location_unreachable"}


def _managed(user):
    return Computer.objects.managed(user).filter(left_at__isnull=True)


def managed(user, pk: object) -> Computer:
    """The machine the request names, where the user manages it."""
    try:
        key = uuid.UUID(str(pk))
    except ValueError:
        raise Refused(404, "not_found") from None
    found = _managed(user).filter(pk=key).first()
    if found is None:
        raise Refused(404, "not_found")
    return found


def named(guest: object) -> str:
    if not isinstance(guest, str) or not NAME.fullmatch(guest):
        raise Refused(404, "not_found")
    return guest


def _offered(guest: dict, account: str) -> bool:
    owner = guest.get("owner") or ""
    return guest.get("status") not in MAKING and owner in ("", account)


async def listed(user, computer: object = None) -> list[dict]:
    """Every machine the user manages, or the one named, with the guests it offers them, as each
    machine answers now; one off its link says so and the rest are listed all the same. A guest
    `aside` is one a restore replaced or another machine's copy."""
    account = link.account(user)
    if computer is None:
        computers = await database(lambda: by_title(_managed(user)))()
    else:
        computers = [await database(managed)(user, computer)]
    found = []
    for computer in computers:
        shown = {"id": str(computer.pk), "name": computer.title, "guests": []}
        status, _, body = await link.requested(computer, "GET", "/v1/guests", account)
        if status != 200:
            shown["error"] = LISTING.get(status, "guest_refused")
            if status not in LISTING:
                log.warning("%s did not list its guests: %s %s", computer.name, status, body[:200])
        else:
            shown["guests"] = [
                {
                    "name": guest["name"],
                    "title": guest.get("title", ""),
                    "kind": guest.get("kind", ""),
                    "status": guest["status"],
                    "recipe": guest.get("recipe", ""),
                    "started": guest.get("last_used_at", ""),
                    "aside": bool(guest.get("replaced_at") or guest.get("standby_copy")),
                    "addresses": _addresses(guest),
                }
                for guest in sorted(json.loads(body), key=lambda guest: guest["name"])
                if _offered(guest, account)
            ]
        found.append(shown)
    return found


def _addresses(guest: dict) -> list[str]:
    """A guest's own addresses on the site's network, and those written into a stopped one."""
    now = addresses_of(guest)
    return now + [each["address"] for each in statics_of(guest) if each["address"] not in now]


@database
def _reached(user) -> list[Location]:
    return list(Location.objects.filter(pk__in=reach.roles(user)).order_by("name", "pk"))


@database
def _remember(moved: list[Location]) -> None:
    Location.objects.bulk_update(moved, ["computer", "guest", "site", "device"])


def _guest(computer: dict, name: str) -> dict | None:
    return next((each for each in computer["guests"] if each["name"] == name), None)


async def _claimed(user) -> tuple[list[dict], dict[str, list[tuple[dict, dict, str]]]]:
    """`listed`, and by each address the machines and guests at it: the place, its machine and
    the guest's name, or nothing for the machine itself."""
    computers = await listed(user)
    account = link.account(user)
    machines = await database(
        lambda: list(Computer.objects.filter(pk__in=[each["id"] for each in computers]))
    )()
    networks = await asyncio.gather(*(link.networks(each, account) for each in machines))
    own = {
        str(machine.pk): [str(each.ip) for each in found]
        for machine, found in zip(machines, networks, strict=True)
    }
    claimed: dict[str, list[tuple[dict, dict, str]]] = {}
    for computer in computers:
        computer["locations"] = []
        for address in own.get(computer["id"], []):
            claimed.setdefault(address, []).append((computer, computer, ""))
        for guest in computer["guests"]:
            guest["locations"] = []
            for address in guest.pop("addresses"):
                claimed.setdefault(address, []).append((guest, computer, guest["name"]))
    return computers, claimed


async def addresses(user) -> set[str]:
    """The addresses of the machines the user manages and of their guests."""
    return set((await _claimed(user))[1])


async def placed(user) -> dict:
    """`listed`, each machine and guest naming the user's locations that lie on it and, for the
    workspace's owner, whether the workspace runs on it, and the devices of the sites' networks
    with the locations that lie on them, so that Files shows every place once, under what it lies
    on (DT14, DT17). A location lies where its address is now, else where it was last found, so a
    stopped guest keeps its own; an address two machines or devices claim places nothing, nor
    does a tunnel. Where it lies now is remembered on the location."""
    from apps.workspace.views import owns

    computers, claimed = await _claimed(user)
    by_id = {each["id"]: each for each in computers}
    known = await devices.known()
    lying: dict[tuple[int, str], dict] = {}
    moved = []
    for location in await _reached(user):
        if location.tunnel_id:
            continue
        pk = str(location.pk)
        was = (location.computer_id, location.guest, location.site_id, location.device)
        at = claimed.get(devices.literal(location.host), [])
        computer = by_id.get(str(location.computer_id))
        device = devices.at(known, location.host)
        if len(at) == 1:
            place, computer, guest = at[0]
            location.computer_id, location.guest = uuid.UUID(computer["id"]), guest
            place["locations"].append(pk)
        elif computer is not None:
            (_guest(computer, location.guest) or computer)["locations"].append(pk)
        elif device or (device := devices.remembered(known, location.site_id, location.device)):
            location.site_id, location.device = device.site, device.mac
            lying.setdefault((device.site, device.mac), device.shown() | {"locations": []})[
                "locations"
            ].append(pk)
        if (location.computer_id, location.guest, location.site_id, location.device) != was:
            moved.append(location)
    if moved:
        await _remember(moved)
    workspace = devices.literal(urlsplit(settings.WORKSPACE_URL).hostname or "")
    if owns(user) and len(claimed.get(workspace, [])) == 1:
        claimed[workspace][0][0]["workspace"] = True
    return {"computers": computers, "devices": list(lying.values())}


async def on_machine(user, host: str) -> str | None:
    """Where the host is the address of a machine the user manages or of one of its guests, the
    place Files opens for it, `computer:<machine>/<guest>` or `computers:<machine>`: a location
    there would be the same files twice (DT16)."""
    address = devices.literal(host)
    if not address:
        return None
    _, claimed = await _claimed(user)
    at = claimed.get(address, [])
    if len(at) != 1:
        return None
    _, computer, guest = at[0]
    return f"computer:{computer['id']}/{guest}" if guest else f"computers:{computer['id']}"


async def openable(computer: Computer, accounts: list[str]) -> list[tuple[dict, str]] | None:
    """The machine's running guests, each with the one of its managers' `accounts` that may open
    it: its owner where it has one, else the first. None when it did not list them."""
    status, _, body = await link.requested(computer, "GET", "/v1/guests", accounts[0])
    if status != 200:
        return None
    found = [(guest, guest.get("owner") or accounts[0]) for guest in json.loads(body)]
    return [
        (guest, account)
        for guest, account in found
        if guest.get("status") == RUNNING and account in accounts
    ]


def _sentence(said: str) -> Failed | None:
    for sentence, error, status in REFUSALS:
        if sentence in said:
            return Failed(error, status)
    return None


def refused(error: streams.Refused) -> Failed:
    if error.status == 503:
        return Failed("guest_offline", 503)
    if error.status == 504:
        return Failed("location_unreachable")
    if failed := _sentence(error.error):
        return failed
    log.warning("a guest's files were refused: %s %s", error.status, error.error)
    return Failed("guest_refused")


def why(stream: streams.Stream) -> Failed:
    """The session's end as the location's error: the machine's side ended, failed (Incus for a
    guest), or the link broke."""
    code, reason = stream.ended or (1006, "")
    if code == 1000:
        return Failed("location_closed")
    if code == 1003:
        return Failed("location_garbled")
    if code == 1011:
        log.warning("files over a machine's link failed: %s", reason)
        return Failed("location_failed")
    return Failed("location_unreachable")


def ended(stream: streams.Stream) -> Failed:
    """Why a guest's stream ended: the agent's refusal, which may come only after
    `streams.opened` stopped waiting for one, or as `why` tells."""
    code, reason = stream.ended or (1006, "")
    return (_sentence(reason) if code == 1011 else None) or why(stream)


def carrier(computer: Computer, guest: str, account: str) -> sftp.Streamed:
    async def opening() -> streams.Stream:
        try:
            return await streams.opened(computer, "GET", f"/v1/guests/{guest}/sftp", account)
        except streams.Refused as error:
            raise refused(error) from None

    return sftp.Streamed(f"{computer.name}/{guest}", opening, ended)


async def reached(computer: Computer, guest: str, user) -> sftp.Sftp:
    """The guest's files over a session of the user's own, as the owner rule asks of each
    account; kept open for their next request, as a location's connection is."""
    account = link.account(user)
    key = f"guest:{computer.pk}/{guest}:{account}"
    carried = carrier(computer, guest, account)
    return sftp.Sftp(await sftp.connection(key, lambda: sftp.Connection(carried, "/")))
