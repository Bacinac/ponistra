"""Remote help (W10, RC33; ponistra-os `agent/API.md`, Seat → Remote help): a workstation's
manager asks to see its screen. Ponistra makes a meeting for it, ringing nobody, and asks the
machine through its link; the person at the machine allows it there and then, and their
Chromium shares the screen into that meeting. The manager's page follows the request through
the machine's API (`GET /v1/seat/help?after=`) and cancels it there (`DELETE`); the meeting ends
it as its manager leaves (`ended`)."""

import json
import logging
import uuid

from django.http import JsonResponse

from apps.chat.models import Conversation
from apps.core.api import Refused, api
from apps.core.asyncdb import database
from apps.meetings.models import Meeting
from apps.users.models import User

from . import link, seat
from .models import Computer
from .views import managed

log = logging.getLogger(__name__)

HELP = "/v1/seat/help"
NAME = 100
OPEN = ("asking", "allowed", "sharing")


def name_of(user) -> str:
    """The manager as the machine shows them to the person: 1–100 characters, none a control."""
    given = seat.CONTROL.sub(" ", user.get_full_name() or user.email)
    return " ".join(given.split())[:NAME]


@database
def _made(user, pk) -> tuple[Computer, Meeting]:
    found = managed(user, pk)
    if not seat.workstation(found):
        raise Refused(409, "not_workstation")
    if not link.connected(found):
        raise Refused(503, "computer_offline")
    made = Meeting.objects.made(found.title, user, help={"computer": str(found.pk), "by": user.pk})
    return found, made


@database
def _asked(meeting: Meeting, request: str) -> None:
    meeting.help = {**meeting.help, "id": request}
    meeting.save(update_fields=["help"])


@database
def _unmade(meeting: Meeting) -> None:
    """A meeting the machine refused leaves nothing behind, its conversation included."""
    Conversation.objects.filter(pk=meeting.conversation_id).delete()


def _answer(answer: bytes):
    try:
        return json.loads(answer)
    except ValueError:
        return None


@api("POST")
async def remote_help(request, pk):
    """Asks the workstation to show its screen to the manager in a meeting made for it: the
    machine's request (`asking`) and the meeting, or the machine's refusal as it gave it (409
    nobody signed in on the screen, or another request open)."""
    found, made = await _made(request.user, pk)
    path = f"/meet/{made.pk}"
    asked = {"name": name_of(request.user), "meeting": path}
    status, _, answer = await link.requested(found, "POST", HELP, link.account(request.user), asked)
    given = _answer(answer)
    if status != 201 or not isinstance(given, dict) or not isinstance(given.get("id"), str):
        await _unmade(made)
        error = given.get("error") if isinstance(given, dict) else None
        raise Refused(status if status >= 400 else 502, error or "computer_answer")
    await _asked(made, given["id"])
    return JsonResponse({"request": given, "meeting": str(made.pk)}, status=201)


@database
def _helped(meeting: uuid.UUID) -> tuple[Computer, dict, str] | None:
    found = Meeting.objects.filter(pk=meeting, help__isnull=False).first()
    if found is None or "id" not in found.help:
        return None
    computer = Computer.objects.filter(pk=found.help["computer"], left_at__isnull=True).first()
    manager = User.objects.filter(pk=found.help["by"]).first()
    if computer is None or manager is None:
        return None
    return computer, found.help, link.account(manager)


async def ended(meeting: uuid.UUID) -> None:
    """Ends the machine's request of a help meeting its manager left, while that request is
    still the open one: nothing goes on showing the screen once the manager is gone."""
    helped = await _helped(meeting)
    if helped is None:
        return
    found, given, account = helped
    status, _, answer = await link.requested(found, "GET", HELP, account)
    state = _answer(answer) if status == 200 else None
    if not isinstance(state, dict):
        log.error(
            "computer %s did not give its help (%s) to end meeting %s", found.pk, status, meeting
        )
        return
    asked = state.get("request") or {}
    if asked.get("id") != given["id"] or asked.get("state") not in OPEN:
        return
    status, _, answer = await link.requested(found, "DELETE", HELP, account)
    if status not in (204, 404):
        log.error("computer %s did not end help %s: %s", found.pk, given["id"], status)
