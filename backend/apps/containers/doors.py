"""Where a guest's containers are reached from its site (IF6): each port Docker opens in the guest
at the guest's address, with the names under which the site's network publishes it; a port no
publication names stays listed, opened all the same."""

import json
from collections.abc import Callable

from apps.computers import link
from apps.core.asyncdb import database
from apps.locations import guests
from apps.network.models import Site
from apps.network.sites import addresses_of

Doors = Callable[[dict], dict]


def _published(computer: str) -> dict[tuple[str, int], list[dict]]:
    """The publications of the site the machine belongs to, by the address and port they lead to,
    a device named as a target standing for its address."""
    site = Site.objects.filter(model__machines__contains=[{"computer": computer}]).first()
    if site is None:
        return {}
    doc = site.model
    devices = {
        str(each.get("name", "")).lower(): each.get("address", "")
        for each in doc.get("devices") or []
    }
    found: dict[tuple[str, int], list[dict]] = {}
    for each in doc.get("services") or []:
        target = str(each.get("target", "")).lower()
        address = devices.get(target) or target
        found.setdefault((address, each.get("port")), []).append(
            {"name": each.get("name", ""), "scheme": each.get("scheme", "")}
        )
    return found


def _door(addresses: list[str], published: dict, opened: dict) -> dict:
    bound, port = opened["bound"], opened["port"]
    held = [bound] if bound else addresses
    names = [
        each
        for address in held
        for each in published.get((address, port), [])
        if opened["protocol"] == "tcp"
    ]
    return {
        "address": bound or (addresses[0] if addresses else ""),
        "port": port,
        "protocol": opened["protocol"],
        "published": [each["name"] for each in names],
        "scheme": next((each["scheme"] for each in names if each["scheme"]), ""),
    }


async def of_guest(user, computer: object, guest: str) -> Doors:
    """What adds its doors to each container of the guest; a guest whose machine does not say its
    addresses gives each port without one."""
    machine = await database(guests.managed)(user, computer)
    status, _, body = await link.requested(
        machine, "GET", f"/v1/guests/{guests.named(guest)}", link.account(user)
    )
    try:
        addresses = addresses_of(json.loads(body)) if status == 200 else []
    except ValueError, TypeError, KeyError, AttributeError:
        addresses = []
    published = await database(_published)(str(machine.pk))

    def doors(container: dict) -> dict:
        opened = container.get("opened") or []
        return container | {"doors": [_door(addresses, published, each) for each in opened]}

    return doors
