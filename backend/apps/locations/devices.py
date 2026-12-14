"""The devices of the installation's site networks as places of Files (DT17): a location stands
under the device at its address, and a device that takes connections on SMB or SFTP and has no
location of the user's of that kind is offered to an administrator, who adds one with an account
there alone."""

import asyncio
import ipaddress
import time

from apps.computers import link
from apps.core.asyncdb import database
from apps.network import sites
from apps.network.devices import Device, known
from apps.network.models import Site
from apps.users.models import policy

from . import reach
from .models import Location

PORTS = {Location.Kind.SMB: 445, Location.Kind.SFTP: 22}
# How long a probe's answer stands before the next look asks again, and how long one may take:
# a device that is off must not hold the column up.
KEPT = 600
WAITED = 3.0

# (site, its revision, address, port) → (when asked, whether it took the connection).
_probes: dict[tuple[int, int, str, int], tuple[float, bool]] = {}


def literal(host: str) -> str:
    """The host as an address in its one form, or nothing where it is a name."""
    try:
        return str(ipaddress.ip_address(host.strip()))
    except ValueError:
        return ""


def at(devices: list[Device], host: str) -> Device | None:
    """The one device standing at the host, by its fixed address or its name."""
    wanted = literal(host) or host.strip().lower()
    found = [each for each in devices if wanted and wanted in (each.address, each.name)]
    return found[0] if len(found) == 1 else None


def remembered(devices: list[Device], site: int | None, mac: str) -> Device | None:
    return next((each for each in devices if each.site == site and each.mac == mac), None)


@database
def _reached(user) -> list[Location]:
    return list(Location.objects.filter(pk__in=reach.roles(user)))


@database
def _offering(user) -> bool:
    return user.is_staff and policy().adds_locations(user)


@database
def _models() -> dict[int, dict]:
    return dict(Site.objects.values_list("pk", "model"))


async def _answers(device: Device, port: int, machines: list, account: str, again: bool) -> bool:
    key = (device.site, device.revision, device.address, port)
    kept = _probes.get(key)
    if kept and not again and time.monotonic() - kept[0] < KEPT:
        return kept[1]
    try:
        found = await asyncio.wait_for(
            sites.probed(machines, f"{device.address}:{port}", account), WAITED
        )
        answers = bool(found.get("answers"))
    except sites.Invalid, TimeoutError:
        answers = False
    _probes[key] = (time.monotonic(), answers)
    return answers


async def offers(user, again: bool = False) -> list[dict]:
    """For an administrator who may add locations, the devices with a fixed address that take a
    connection on SMB or SFTP where they have no location of that kind, each with those kinds;
    asked of the site's machines all at once, an answer kept `KEPT` seconds unless `again`."""
    if not await _offering(user):
        return []
    devices = [each for each in await known() if each.address]
    held: set[tuple[int, str, str]] = set()
    for location in await _reached(user):
        lying = (None if location.tunnel_id else at(devices, location.host)) or remembered(
            devices, location.site_id, location.device
        )
        if lying:
            held.add((lying.site, lying.mac, location.kind))
    asked = [
        (device, kind)
        for device in devices
        for kind in PORTS
        if (device.site, device.mac, kind) not in held
    ]
    account = link.account(user)
    machines = {pk: await sites.linked(model) for pk, model in (await _models()).items()}
    answers = await asyncio.gather(
        *(
            _answers(device, PORTS[kind], machines.get(device.site, []), account, again)
            for device, kind in asked
        )
    )
    found: dict[tuple[int, str], dict] = {}
    for (device, kind), answered in zip(asked, answers, strict=True):
        if answered:
            shown = found.setdefault(
                (device.site, device.mac), device.shown() | {"address": device.address, "kinds": []}
            )
            shown["kinds"].append(kind)
    return list(found.values())
