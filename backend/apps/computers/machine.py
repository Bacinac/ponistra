"""What a machine itself asks of Ponistra (ponistra-os `agent/API.md`, Ponistra): it enrolls with a
one-time code and from then on signs every request with the token enrolment gave it, among them
the client its page signs Ponistra's accounts in with."""

import json
import re
import secrets
import uuid
from functools import wraps

from django.db import IntegrityError, transaction
from django.db.models.functions import Lower
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from apps.core.sealed import seal
from apps.identity import tokens
from apps.identity.models import Application
from apps.identity.views import digest
from apps.watches import linked

from . import faults, link
from .models import Code, Computer, Manager

CODE = re.compile(r"[A-Za-z0-9-]{6,64}")
NAME = re.compile(r"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
RECOVERY_KEY = "computer recovery key"
BACKUP_PASSWORD = "computer backup password"
SECRET = 1024
CALLBACK = "/api/session/ponistra/callback"


class Refusal(Exception):
    def __init__(self, status: int, error: str):
        super().__init__(error)
        self.status = status
        self.error = error


def _given(request) -> dict:
    try:
        data = json.loads(request.body or b"{}")
    except ValueError:
        raise Refusal(400, "invalid_json") from None
    if not isinstance(data, dict):
        raise Refusal(400, "invalid_json")
    return data


def answering(*methods: str, signed: bool = True):
    """A view the agent calls: no browser, so no session or CSRF; signed with the machine's token
    unless it is the enrolment, which the code signs."""

    def decorate(view):
        @csrf_exempt
        @wraps(view)
        def answered(request, *args, **kwargs):
            if request.method not in methods:
                return JsonResponse({"error": "method_not_allowed"}, status=405)
            try:
                if signed:
                    token = link.bearer(request.headers.get("Authorization", ""))
                    found = Computer.objects.filter(
                        token=link.digest(token), left_at__isnull=True
                    ).first()
                    if not token or found is None:
                        return JsonResponse({"error": "unknown_computer"}, status=401)
                    return view(request, found, *args, **kwargs)
                return view(request, *args, **kwargs)
            except Refusal as refused:
                return JsonResponse({"error": refused.error}, status=refused.status)

        return answered

    return decorate


def valid_name(value) -> str:
    if not isinstance(value, str) or not NAME.fullmatch(value.lower()):
        raise Refusal(400, "invalid_name")
    return value.lower()


def taken(name: str, besides: Computer | None = None) -> bool:
    others = Computer.objects.annotate(lowered=Lower("name")).filter(
        lowered=name.lower(), left_at__isnull=True
    )
    if besides is not None:
        others = others.exclude(pk=besides.pk)
    return others.exists()


def code_digest(code: str) -> str:
    return link.digest(code.upper())


def _secret(given: dict, field: str) -> str:
    value = given.get(field)
    if not isinstance(value, str) or not value or len(value) > SECRET:
        raise Refusal(400, f"invalid_{field}")
    return value


@answering("POST", signed=False)
def enroll(request):
    given = _given(request)
    code = given.get("code")
    if not isinstance(code, str) or not CODE.fullmatch(code):
        raise Refusal(400, "invalid_code")
    name = valid_name(given.get("name"))
    agent = given.get("agent")
    facts = given.get("facts")
    token = secrets.token_urlsafe(32)
    with transaction.atomic():
        found = Code.objects.select_for_update().filter(digest=code_digest(code)).first()
        if found is None:
            raise Refusal(404, "code_unknown")
        if found.used_at is not None:
            raise Refusal(410, "code_used")
        if found.expires_at <= timezone.now():
            raise Refusal(410, "code_expired")
        if taken(name):
            raise Refusal(409, "name_taken")
        try:
            with transaction.atomic():
                made = Computer.objects.create(
                    name=name,
                    token=link.digest(token),
                    agent=agent[:64] if isinstance(agent, str) else "",
                    facts=facts if isinstance(facts, dict) else {},
                    enrolled_by=found.made_by,
                )
        except IntegrityError:
            raise Refusal(409, "name_taken") from None
        Manager.objects.create(computer=made, user=found.made_by)
        found.used_at = timezone.now()
        found.computer = made
        found.save(update_fields=["used_at", "computer"])
    return JsonResponse({"id": str(made.pk), "token": token}, status=201)


@answering("GET", "PUT", "DELETE")
def itself(request, computer: Computer):
    """GET is the disk the key Ponistra keeps opens, so the machine makes a new one when it is
    another (C3.9); PUT renames the computer, which the machine then takes as its hostname;
    DELETE is the machine leaving: its record, key and password stay for its managers."""
    if request.method == "GET":
        disk = computer.recovery_key_disk if computer.recovery_key is not None else ""
        return JsonResponse({"recovery_key_disk": disk})
    if request.method == "DELETE":
        with transaction.atomic():
            computer.left_at = timezone.now()
            computer.token = ""
            computer.save(update_fields=["left_at", "token"])
            forgotten(computer)
            linked.left(computer)
            faults.forgotten(computer)
        return HttpResponse(status=204)
    name = valid_name(_given(request).get("name"))
    with transaction.atomic():
        if taken(name, computer):
            raise Refusal(409, "name_taken")
        computer.name = name
        try:
            with transaction.atomic():
                computer.save(update_fields=["name"])
        except IntegrityError:
            raise Refusal(409, "name_taken") from None
        Application.objects.filter(pk=computer.application_id).update(name=name)
    return HttpResponse(status=204)


def forgotten(computer: Computer) -> None:
    """The computer's sign-in client gone, with the codes it was given."""
    Application.objects.filter(pk=computer.application_id).delete()


def _callbacks(computer: Computer, given) -> list[str]:
    """Only the callbacks at the names of the machine's certificate, its name and that name in
    `.local`: any other would carry its managers' sign-in elsewhere."""
    hosts = (computer.name, f"{computer.name}.local")
    allowed = {f"https://{host}{CALLBACK}" for host in hosts}
    if (
        not isinstance(given, list)
        or not given
        or not all(isinstance(each, str) and each in allowed for each in given)
    ):
        raise Refusal(400, "invalid_redirect_uris")
    return list(dict.fromkeys(given))


@answering("PUT")
def sign_in(request, computer: Computer):
    """The computer's client, made on the first request and given new callbacks and a new secret
    on every later one, so only the newest secret holds."""
    callbacks = _callbacks(computer, _given(request).get("redirect_uris"))
    secret = secrets.token_urlsafe(32)
    with transaction.atomic():
        locked = Computer.objects.select_for_update().get(pk=computer.pk)
        application = locked.application or Application(client_id=secrets.token_urlsafe(16))
        application.name = locked.name
        application.redirect_uris = callbacks
        application.everyone = False
        application.secret_digest = digest(secret)
        application.save()
        if locked.application_id != application.pk:
            locked.application = application
            locked.save(update_fields=["application"])
    return JsonResponse(
        {
            "issuer": tokens.issuer(),
            "client_id": application.client_id,
            "client_secret": secret,
        }
    )


def _disk(given: dict) -> str:
    """The LUKS UUID of the root the key opens, empty from an agent that does not send it yet."""
    value = given.get("disk")
    if value is None or value == "":
        return ""
    if isinstance(value, str):
        try:
            return str(uuid.UUID(value))
        except ValueError:
            pass
    raise Refusal(400, "invalid_disk")


@answering("PUT")
def recovery_key(request, computer: Computer):
    given = _given(request)
    computer.recovery_key = seal(RECOVERY_KEY, _secret(given, "key"))
    computer.recovery_key_disk = _disk(given)
    computer.recovery_key_at = timezone.now()
    computer.save(update_fields=["recovery_key", "recovery_key_disk", "recovery_key_at"])
    return HttpResponse(status=204)


@answering("PUT")
def backup_password(request, computer: Computer):
    computer.backup_password = seal(BACKUP_PASSWORD, _secret(_given(request), "password"))
    computer.backup_password_at = timezone.now()
    computer.save(update_fields=["backup_password", "backup_password_at"])
    return HttpResponse(status=204)
