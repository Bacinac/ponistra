"""Passkey confirmation on Ponistra's origin for a workstation with no passkey of its own."""

import secrets
from datetime import timedelta

from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from apps.core.api import Refused, api
from apps.users import ceremony, factors
from apps.users.models import policy

from . import link, seat
from .models import Person, SeatApproval


def begin(person: Person) -> dict:
    now = timezone.now()
    SeatApproval.objects.filter(expires_at__lte=now).delete()
    secret = secrets.token_urlsafe(32)
    reference = "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(12))
    SeatApproval.objects.update_or_create(
        person=person,
        defaults={
            "digest": link.digest(secret),
            "reference": reference,
            "expires_at": now + timedelta(minutes=2),
            "approved_by": None,
        },
    )
    return {"reference": reference, "secret": secret}


@transaction.atomic
def consume(person: Person, secret: str) -> str:
    pending = (
        SeatApproval.objects.select_for_update()
        .filter(person=person, digest=link.digest(secret), expires_at__gt=timezone.now())
        .first()
    )
    if pending is None:
        return "expired"
    if not pending.approved_by_id:
        return "pending"
    pending.delete()
    return "approved"


def _pending(reference: str) -> SeatApproval:
    pending = (
        SeatApproval.objects.select_related("person__computer", "person__user")
        .filter(
            reference=reference,
            approved_by__isnull=True,
            expires_at__gt=timezone.now(),
            person__computer__left_at__isnull=True,
            person__user__is_active=True,
        )
        .first()
    )
    if pending is None or not seat.workstation(pending.person.computer):
        raise Refused(400, "seat_expired")
    if not factors.passkey_second(pending.person.user, policy()):
        raise Refused(400, "seat_expired")
    return pending


@api("GET", "POST", signed_in=False)
def confirm(request, reference: str):
    pending = _pending(reference)
    if request.method == "GET":
        return JsonResponse(
            {"computer": pending.person.computer.name}, headers={"Cache-Control": "no-store"}
        )
    key = f"seat_{reference}"
    # A passkey for a different workstation request must never answer this one.
    if request.session.get("seat_request") != reference:
        raise Refused(400, "invalid_passkey")
    credential = ceremony.answered(request, key)
    if credential.user_id != pending.person.user_id:
        raise Refused(400, "invalid_passkey")
    if not SeatApproval.objects.filter(
        pk=pending.pk, reference=reference, approved_by__isnull=True, expires_at__gt=timezone.now()
    ).update(approved_by=credential):
        raise Refused(400, "seat_expired")
    request.session.pop("seat_request", None)
    request.session.pop(key, None)
    return HttpResponse(status=204)


@api("POST", signed_in=False)
def options(request, reference: str):
    _pending(reference)
    previous = request.session.get("seat_request")
    if previous and previous != reference:
        request.session.pop(f"seat_{previous}", None)
    request.session["seat_request"] = reference
    return ceremony.asking(request, f"seat_{reference}")
