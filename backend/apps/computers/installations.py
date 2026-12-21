"""Which guests of a server carry this installation's standby pair (V3.P4): the one that holds
the pair's address is the primary and the one at the peer's address its standby, so the
machine's page sets them apart with the role each has now. Only a pair can be told apart: a
lone installation names nothing by which its guest is known."""

import asyncio
import ipaddress
import json

from django.http import JsonResponse

from apps.backups import lan, standby
from apps.core.api import Refused, api
from apps.core.asyncdb import database

from . import link, seat
from .contract import Guest
from .models import Computer

GUESTS = "/v1/guests"


@database
def _found(user, pk) -> Computer:
    found = Computer.objects.managed(user).filter(pk=pk, left_at__isnull=True).first()
    if found is None:
        raise Refused(404, "not_found")
    return found


async def _peer() -> set[str]:
    """The addresses the peer's Postgres is named by, its host name looked up."""
    found = standby.peer()
    if found is None:
        return set()
    host = found[0]
    try:
        return {str(ipaddress.ip_address(host))}
    except ValueError:
        pass
    try:
        answers = await asyncio.get_running_loop().getaddrinfo(host, None)
    except OSError:
        return set()
    return {each[4][0] for each in answers}


def roles(guests: list[Guest], address: str, peer: set[str]) -> list[dict]:
    """The guests that carry the pair with the role of each, the address's holder first among
    two that would claim both."""
    found = []
    for guest in guests:
        own = {each["address"].split("/")[0] for each in guest.get("addresses") or []}
        if address and address in own:
            role = "primary"
        elif own & peer:
            role = "standby"
        else:
            continue
        found.append({"guest": guest["name"], "role": role})
    return found


@api("GET")
async def installations(request, pk):
    found = await _found(request.user, pk)
    configured = lan.configured()
    address = str(configured) if configured else ""
    peer = await _peer()
    if (not address and not peer) or seat.workstation(found):
        return JsonResponse([], safe=False)
    status, _, answer = await link.requested(found, "GET", GUESTS, link.account(request.user))
    if status != 200:
        raise Refused(502 if status < 500 else status, "computer_answer")
    try:
        guests = json.loads(answer) or []
        return JsonResponse(roles(guests, address, peer), safe=False)
    except ValueError, KeyError, TypeError, AttributeError:
        raise Refused(502, "computer_answer") from None
