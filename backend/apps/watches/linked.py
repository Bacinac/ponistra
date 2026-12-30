"""A server whose agent runs in server mode (ponistra-os `agent/API.md`, Server mode) reports
through its computer's link, the frame `report` carrying the text the script posted. The report is
read into the server's one watch, so the page, the faults and the course stay those the script
fed. A server that still has the script names its address in `replaces`: whoever holds that secret
is the server the watch was made for, so the watch with all it kept becomes the computer's, and
only then is the agent told to take the script away."""

import re
from logging import getLogger

from django.db import transaction
from django.utils import timezone

from apps.computers.models import Computer

from . import heard, report
from .models import Watch

log = getLogger(__name__)

# The script's address as its `/etc/ponistra-server.conf` keeps it.
SCRIPT = re.compile(r"/api/heard/([A-Za-z0-9_-]{16,64})/?$")


def _refused(error: str) -> dict:
    return {"replaced": False, "error": error}


def _replaced(computer: Computer, own: Watch | None, replaces: str) -> tuple[dict, Watch | None]:
    """The answer to a server that still has the script, and the watch its report goes to."""
    named = SCRIPT.search(replaces)
    script = named and (
        Watch.objects.select_for_update()
        .filter(digest=heard.digest(named[1]), kind=Watch.Kind.SERVER)
        .first()
    )
    if not script:
        return _refused("unknown_script"), own
    if script.computer_id not in (None, computer.pk):
        return _refused("another_server"), own
    if own is not None and own.pk != script.pk:
        return _refused("has_record"), own
    if script.paused:
        # A paused watch reads no report, so there is none to confirm: the script stays, and the
        # report makes no other watch that the script's would later be refused for.
        return _refused("paused"), None
    if script.computer_id is None:
        script.computer = computer
        script.save(update_fields=["computer"])
        log.info("computer %s took over the watch %s of its script", computer.pk, script.pk)
    return {"replaced": True}, script


def reported(pk, sent: str, replaces: object = None) -> dict | None:
    """Reads a report a computer's link carried into its watch, made at its first one. What the
    link answers a server that named its script (`replaces`): `replaced` once the script's watch
    is this computer's and holds this report, or why it is not (`paused` while the watch is, when
    the report is not read at all); None where nothing is answered."""
    if len(sent.encode()) > heard.LARGEST or not report.parts(sent):
        log.warning("computer %s sent what is not a report", pk)
        return None
    with transaction.atomic():
        computer = Computer.objects.select_for_update().filter(pk=pk, left_at__isnull=True).first()
        if computer is None or not computer.server:
            log.warning("computer %s reports, yet is no server with the agent", pk)
            return None
        watch = Watch.objects.select_for_update().filter(computer=computer).first()
        answer = None
        if isinstance(replaces, str) and replaces:
            answer, watch = _replaced(computer, watch, replaces)
            if watch is None and answer["error"] == "paused":
                return answer
        if watch is None:
            watch = Watch.objects.create(
                kind=Watch.Kind.SERVER,
                name=computer.title[:100],
                computer=computer,
                silence=heard.SILENCE,
                created_by=computer.enrolled_by,
            )
        now = timezone.now()
        watch.heard_at = now
        if not watch.paused:
            heard.taken(watch, sent, now)
        watch.save(update_fields=heard.SAVED)
    return answer


def left(computer: Computer) -> None:
    """The computer left Ponistra: its watch stays with what it kept, the server's own again."""
    Watch.objects.filter(computer=computer).update(computer=None)
