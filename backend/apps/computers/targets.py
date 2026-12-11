"""The machines that may keep standby copies of a server's guests (RC55; ponistra-os
`agent/API.md`, Standby): the other linked servers the person manages, and the joining of one,
where Ponistra asks it for its token and hands that to the server, so nobody carries it."""

import json

from django.http import HttpResponse, JsonResponse

from apps.core.api import Refused, api, body
from apps.core.asyncdb import database

from . import link, seat
from .models import Computer, by_title

RECEIVE = "/v1/transfer/receive"
TARGETS = "/v1/transfer/targets"


@database
def _offered(user, pk) -> tuple[Computer, list[Computer]]:
    managed = Computer.objects.managed(user).filter(left_at__isnull=True)
    found = managed.filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    others = [
        each
        for each in managed.exclude(pk=pk)
        if link.connected(each) and not seat.workstation(each)
    ]
    return found, by_title(others)


def _answered(status: int, content_type: str, answer: bytes) -> HttpResponse:
    response = HttpResponse(answer, status=status, content_type=content_type or None)
    if not answer:
        del response["Content-Type"]
    return response


@api("GET", "POST")
async def targets(request, pk):
    found, others = await _offered(request.user, pk)
    if request.method == "GET":
        return JsonResponse(
            [{"id": str(each.pk), "name": each.name, "title": each.title} for each in others],
            safe=False,
        )
    chosen = str(body(request).get("computer") or "")
    target = next((each for each in others if str(each.pk) == chosen), None)
    if target is None:
        raise Refused(404, "not_found")
    account = link.account(request.user)
    status, content_type, answer = await link.requested(target, "POST", RECEIVE, account)
    if status != 200:
        return _answered(status, content_type, answer)
    try:
        token = json.loads(answer)["token"]
    except ValueError, KeyError, TypeError:
        raise Refused(502, "computer_answer") from None
    return _answered(*await link.requested(found, "POST", TARGETS, account, {"token": token}))
