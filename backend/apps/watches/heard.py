"""The secret address a job or a server reports to. A job's report has the form of Uptime Kuma's
push (`?status=up|down&msg=`), so a sender made for that only changes its address; a server posts
its state there, and its install script is read from below it."""

import hashlib
import secrets
from datetime import timedelta
from pathlib import Path
from time import monotonic

from anyio import sleep
from django.conf import settings
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from apps.core.asyncdb import database
from apps.core.sealed import opened, seal

from . import commands, ignoring, report, state
from .models import Sample, Watch

PURPOSE = "watch address"
SCRIPT = Path(__file__).with_name("server.sh")
LARGEST = 512 * 1024
# The course a server's line draws, as a computer's does.
COURSE = timedelta(minutes=90)
# The version of `server.sh` this Ponistra installs; a server reporting an older one lacks parts.
RELEASE = 3
# A server reports every minute: two reports in a row did not come.
SILENCE = 150
SAVED = [*state.WRITTEN, "report", "faults", "ignored"]
SAMPLED = ("cpu", "memory", "network", "receive", "send", "read", "write")


def digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def given(watch: Watch) -> None:
    """A new secret address for the watch, not saved yet."""
    secret = secrets.token_urlsafe(24)
    watch.digest, watch.secret = digest(secret), seal(PURPOSE, secret)


def address(watch: Watch) -> str | None:
    secret = opened(PURPOSE, watch.secret) if watch.secret else None
    return secret and f"{settings.PUBLIC_URL}/api/heard/{secret}"


def _unknown() -> JsonResponse:
    return JsonResponse({"ok": False, "msg": "unknown_address"}, status=404)


def _refused(status: int, error: str) -> JsonResponse:
    return JsonResponse({"ok": False, "msg": error}, status=status)


def _job(watch: Watch, request, now) -> None:
    said = request.GET.get("msg", "")
    if request.GET.get("status", "up") == "up":
        state.up(watch, now, said)
    else:
        state.down(watch, now, "reported", said)


def taken(watch: Watch, sent: str, now) -> None:
    """A server's report read into its watch, which the caller holds locked and then saves."""
    watch.report = report.read(sent, watch.report)
    watch.faults = report.judged(watch.report, watch.faults, now)
    watch.ignored = ignoring.kept(watch)
    state.up(watch, now)
    watch.samples.filter(at__lt=now - COURSE).delete()
    gpus = {}
    for card in watch.report.get("gpus") or []:
        values = dict(card.get("total", {}))
        if "vram" not in values and "vram" in card.get("observed", {}):
            values["private_vram"] = card["observed"]["vram"]
        if values:
            gpus[card["pci"]] = values
    Sample.objects.create(
        watch=watch, at=now, gpus=gpus or None, **{each: watch.report.get(each) for each in SAMPLED}
    )


@csrf_exempt
def heard(request, secret: str):
    found = Watch.objects.filter(digest=digest(secret)).first()
    if found is None:
        return _unknown()
    server = found.kind == Watch.Kind.SERVER
    if request.method not in (("POST",) if server else ("GET", "POST")):
        return _refused(405, "method_not_allowed")
    sent = ""
    if server:
        if int(request.META.get("CONTENT_LENGTH") or 0) > LARGEST:
            return _refused(413, "too_large")
        sent = request.body.decode("utf-8", "replace")
        if not report.parts(sent):
            return _refused(400, "no_report")
    with transaction.atomic():
        watch = Watch.objects.select_for_update().filter(pk=found.pk).first()
        if watch is None:
            return _unknown()
        if watch.computer_id is not None:
            # Its agent reports through the link now, and a server never reports twice.
            return _refused(410, "replaced")
        now = timezone.now()
        watch.heard_at = now
        if not watch.paused:
            if server:
                taken(watch, sent, now)
            else:
                _job(watch, request, now)
        watch.save(update_fields=SAVED)
    return JsonResponse({"ok": True})


# How long a listener's ask waits for a command, and how often it looks meanwhile.
WAIT = 25
STEP = 1


def _listener(secret: str) -> Watch | None:
    return Watch.objects.filter(
        digest=digest(secret), kind=Watch.Kind.SERVER, computer__isnull=True
    ).first()


@csrf_exempt
async def listened(request, secret: str):
    """A server's listener asks for its next command: one line as `commands.line` writes it, or
    no content once none came due within `WAIT` seconds."""
    found = await database(_listener, own_thread=True)(secret)
    if found is None:
        return _unknown()
    if request.method != "GET":
        return _refused(405, "method_not_allowed")
    take = database(commands.taken, own_thread=True)
    until, first = monotonic() + WAIT, True
    while True:
        command = await take(found.pk, first)
        if command is not None:
            return HttpResponse(commands.line(command), content_type="text/plain; charset=utf-8")
        if monotonic() >= until:
            return HttpResponse(status=204)
        first = False
        await sleep(STEP)


@csrf_exempt
def answered(request, secret: str, pk: int):
    """How a command ended, `?code=` its exit status, and what it printed as the body."""
    found = _listener(secret)
    if found is None:
        return _unknown()
    if request.method != "POST":
        return _refused(405, "method_not_allowed")
    if int(request.META.get("CONTENT_LENGTH") or 0) > commands.LARGEST + 1024:
        return _refused(413, "too_large")
    try:
        code = int(request.GET.get("code", ""))
    except ValueError:
        return _refused(400, "invalid_code")
    if not -32768 <= code <= 32767:
        return _refused(400, "invalid_code")
    if not commands.ended(found, pk, code, request.body.decode("utf-8", "replace")):
        return _refused(404, "unknown_command")
    return JsonResponse({"ok": True})


def install(request, secret: str):
    found = Watch.objects.filter(digest=digest(secret), kind=Watch.Kind.SERVER).first()
    if request.method != "GET" or found is None:
        return _unknown()
    script = SCRIPT.read_text().replace("@ADDRESS@", address(found) or "")
    return HttpResponse(
        script,
        content_type="text/x-shellscript; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )
