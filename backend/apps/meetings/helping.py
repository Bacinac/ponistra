"""A meeting of a workstation's remote help (RC33) ends the help as the manager who asked leaves
it, from the last device they were in on, as LiveKit's webhook tells; the machine then stops
the share (`apps.computers.help.ended`)."""

import asyncio
import uuid
from logging import getLogger

from apps.core.asyncdb import database

from . import livekit, recordings
from .models import Meeting

log = getLogger(__name__)

# The machine may take its time to answer, longer than LiveKit waits for its webhook.
_running: set[asyncio.Task] = set()


@database
def _manager(pk: uuid.UUID) -> str | None:
    found = Meeting.objects.filter(pk=pk, help__isnull=False).values_list("help", flat=True)
    given = found.first()
    return str(given["by"]) if given else None


async def _left(pk: uuid.UUID, identity: str) -> None:
    manager = await _manager(pk)
    if manager is None or recordings.person(identity) != manager:
        return
    try:
        inside = await livekit.inside(str(pk))
    except livekit.Unavailable as unavailable:
        log.warning("meetings: %s", unavailable)
        inside = []
    # LiveKit may still list the participant that left a moment longer.
    if any(recordings.person(each) == manager for each in inside if each != identity):
        return
    # The computers reach back to meetings for their model, so the module is imported here.
    from apps.computers import help

    await help.ended(pk)


async def heard(event: dict) -> None:
    if event.get("event") != "participant_left":
        return
    try:
        pk = uuid.UUID(str((event.get("room") or {}).get("name") or ""))
    except ValueError:
        return
    identity = str((event.get("participant") or {}).get("identity") or "")
    task = asyncio.create_task(_left(pk, identity))
    _running.add(task)
    task.add_done_callback(_running.discard)
