"""Who signs in at a workstation's screen (W13, ponistra-os `agent/API.md`, Workstation persons):
the machine checks a person's Ponistra password here the way Ponistra's own sign-in does, for
the people its managers named, and hands the person's browser a one-time code that opens their
Ponistra session."""

import secrets
from datetime import timedelta

from django.contrib.auth import authenticate
from django.contrib.auth import login as start_session
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from apps.blobs import store
from apps.core.api import Refused, api, body, optional_id
from apps.core.asyncdb import database
from apps.documents.models import Node
from apps.documents.views import live
from apps.users import factors, sessions
from apps.users.models import User, policy
from apps.workspace.views import owns

from . import approval, link, seat
from .machine import Refusal, _given, answering
from .models import Computer, Person, SeatApproval, SeatCode

CODE_FOR = timedelta(minutes=2)
LONGEST = 1024


def _text(given: dict, field: str) -> str:
    value = given.get(field)
    if not isinstance(value, str) or not value or len(value) > LONGEST:
        raise Refusal(400, f"invalid_{field}")
    return value


def _code(computer: Computer, user: User) -> str:
    code = secrets.token_urlsafe(32)
    now = timezone.now()
    SeatCode.objects.filter(expires_at__lte=now).delete()
    SeatCode.objects.create(
        digest=link.digest(code), computer=computer, user=user, expires_at=now + CODE_FOR
    )
    return code


@answering("POST")
def verify(request, computer: Computer):
    given = _given(request)
    account = _text(given, "account").strip().lower()
    password = _text(given, "password")
    sign_in = given.get("sign_in") is True
    assignment = (
        Person.objects.select_related("user")
        .filter(computer=computer, user__email__iexact=account, user__is_active=True)
        .first()
    )
    if assignment is None or not seat.workstation(computer):
        raise Refusal(404, "not_a_person")
    person = assignment.user
    if authenticate(request, email=person.email, password=password) != person or (
        policy().holds(person) and person.passkeys.exists()
    ):
        return JsonResponse({"verified": False})
    second_factor = factors.offered_to(person)
    if sign_in and (second_factor or "approval" in given):
        needed = {"verified": False, "second_factor": True}
        found = factors.confirmed(person)
        passkey = factors.passkey_second(person, policy())
        if "approval" in given:
            secret = _text(given, "approval")
            state = approval.consume(assignment, secret) if passkey else "expired"
            if state != "approved":
                return JsonResponse({**needed, "approval_status": state})
        elif otp := given.get("otp"):
            if found is None or not factors.taken(found, otp):
                factors.failed(request, person)
                return JsonResponse(needed)
            SeatApproval.objects.filter(person=assignment).delete()
        elif passkey:
            return JsonResponse(
                {**needed, "passkey": approval.begin(assignment), "otp": found is not None}
            )
        else:
            return JsonResponse(needed)
    answer = {
        "verified": True,
        "account": link.account(person),
        "name": person.get_full_name() or person.email,
        "second_factor": second_factor,
        "workspace": owns(person),
        "computers": seat.infra(person),
    }
    if given.get("code") is True:
        answer["code"] = _code(computer, person)
    return JsonResponse(answer)


def _landing(given: str | None) -> str:
    return given if given and seat._path(given) else "/"


@require_GET
def session(request):
    """The person's browser, signed in with the code its workstation handed it; any other code
    lands on Ponistra's sign-in at the same place."""
    code = request.GET.get("code", "")
    with transaction.atomic():
        found = (
            SeatCode.objects.select_for_update()
            .select_related("user", "computer")
            .filter(digest=link.digest(code))
            .first()
            if code
            else None
        )
        if found is not None:
            found.delete()
    if (
        found is not None
        and found.expires_at > timezone.now()
        and found.user.is_active
        and found.computer.left_at is None
        and Person.objects.filter(computer=found.computer, user=found.user).exists()
    ):
        start_session(request, found.user, backend="django.contrib.auth.backends.ModelBackend")
        sessions.started(request, "workstation", due=factors.owed(found.user))
        request.session["workstation"] = str(found.computer_id)
    return HttpResponse(status=303, headers={"Location": _landing(request.GET.get("next"))})


@database
def _shortcut(request, pk):
    computer_id = request.session.get("workstation")
    member = (
        Person.objects.select_related("computer")
        .filter(user=request.user, computer_id=computer_id, computer__left_at__isnull=True)
        .first()
    )
    if not member or not seat.workstation(member.computer):
        raise Refused(403, "forbidden")
    node, _ = live(request.user, pk)
    if node.kind != Node.Kind.LINK or not node.href.startswith("https://"):
        raise Refused(400, "invalid_link")
    icon = seat.icon_of(store.path_of(node.icon_id).read_bytes()) if node.icon_id else ""
    return member.computer, {"name": node.title[:40], "target": node.href} | (
        {"icon": icon} if icon else {}
    )


@api("POST")
async def pin(request):
    computer, shortcut = await _shortcut(request, optional_id(body(request).get("id")))
    status, _, _ = await link.requested(
        computer, "POST", "/v1/seat/taskbar/link", link.account(request.user), shortcut
    )
    if status == 422:
        raise Refused(422, "taskbar_full")
    if status != 204:
        raise Refused(409, "taskbar_unavailable")
    return JsonResponse({"pinned": True})
