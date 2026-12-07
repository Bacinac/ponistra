"""The secret address a job or a server reports to. A job's report has the form of Uptime Kuma's
push (`?status=up|down&msg=`), so a sender made for that only changes its address; a server posts
its state there, and its install script is read from below it."""

import hashlib
import secrets
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from apps.core.sealed import opened, seal

from . import report, state
from .models import Sample, Watch

PURPOSE = "watch address"
SCRIPT = Path(__file__).with_name("server.sh")
LARGEST = 512 * 1024
# The course a server's line draws, as a computer's does.
COURSE = timedelta(minutes=90)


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


def _server(watch: Watch, sent: str, now) -> None:
    watch.report = report.read(sent, watch.report)
    watch.faults = report.judged(watch.report, watch.faults, now)
    state.up(watch, now)
    watch.samples.filter(at__lt=now - COURSE).delete()
    Sample.objects.create(
        watch=watch, at=now, **{each: watch.report[each] for each in ("cpu", "memory", "network")}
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
        now = timezone.now()
        watch.heard_at = now
        if not watch.paused:
            if server:
                _server(watch, sent, now)
            else:
                _job(watch, request, now)
        watch.save(update_fields=[*state.WRITTEN, "report", "faults"])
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
