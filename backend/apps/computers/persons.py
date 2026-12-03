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

from apps.users import factors, sessions
from apps.users.models import User, policy

from . import link, seat
from .machine import Refusal, _given, answering
from .models import Computer, Person, SeatCode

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
    person = User.objects.filter(
        pk__in=Person.objects.filter(computer=computer).values("user"),
        email__iexact=account,
        is_active=True,
    ).first()
    if person is None or not seat.workstation(computer):
        raise Refusal(404, "not_a_person")
    if authenticate(request, email=person.email, password=password) != person or (
        policy().holds(person) and person.passkeys.exists()
    ):
        return JsonResponse({"verified": False})
    second_factor = factors.offered_to(person)
    if sign_in and second_factor:
        otp = given.get("otp")
        if not otp:
            return JsonResponse({"verified": False, "second_factor": True})
        found = factors.confirmed(person)
        if found is None or not factors.taken(found, otp):
            factors.failed(request, person)
            return JsonResponse({"verified": False, "second_factor": True})
    answer = {
        "verified": True,
        "account": link.account(person),
        "name": person.get_full_name() or person.email,
        "second_factor": second_factor,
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
    return HttpResponse(status=303, headers={"Location": _landing(request.GET.get("next"))})
