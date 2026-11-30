"""Which meetings are in progress, as LiveKit holds their rooms: its webhook tells as a room
starts or finishes, and each time every meeting is set by the rooms LiveKit lists, so one whose
end was never told, LiveKit stopped or the backend away, is set right by the next. While a
meeting is in progress the list is read again every minute for the same reason."""

import uuid
from logging import getLogger

from anyio import sleep

from apps.chat import conversations
from apps.collab import live
from apps.core.asyncdb import database

from . import livekit
from .models import Meeting

log = getLogger(__name__)

LOOK = 60
TOLD = {"room_started", "room_finished"}


def _meetings(names: set[str]) -> set[uuid.UUID]:
    found = set()
    for each in names:
        try:
            found.add(uuid.UUID(each))
        except ValueError:
            continue
    return found


def settled(names: set[str]) -> None:
    """Marks in progress exactly the meetings whose room LiveKit holds."""
    held = _meetings(names)
    _marked(Meeting.objects.filter(pk__in=held, live=False), True)
    _marked(Meeting.objects.filter(live=True).exclude(pk__in=held), False)


def _marked(meetings, marked: bool) -> None:
    """Marks the meetings, waking the members of each."""
    changed = list(meetings.values_list("pk", "conversation_id"))
    Meeting.objects.filter(pk__in=[pk for pk, _ in changed]).update(live=marked)
    for _, conversation in changed:
        live.tell(*conversations.concerned(str(conversation)))


async def heard(event: dict) -> None:
    """A webhook's event: a room started or finished sets every meeting by the rooms LiveKit
    lists, but for the one finished, which LiveKit may list a moment longer; with LiveKit's list
    out of reach, that one meeting alone."""
    kind = event.get("event")
    if kind not in TOLD:
        return
    room = str((event.get("room") or {}).get("name") or "")
    started = kind == "room_started"
    try:
        names = await livekit.rooms()
    except livekit.Unavailable as unavailable:
        log.warning("meetings: %s", unavailable)
        await database(_marked)(
            Meeting.objects.filter(pk__in=_meetings({room}), live=not started), started
        )
        return
    if started:
        names.add(room)
    else:
        names.discard(room)
    await database(settled)(names)


async def follow() -> None:
    """Sets the meetings by LiveKit's rooms as the server starts, then every LOOK while any is in
    progress; LiveKit not answering leaves them as they are until the next look."""
    looked = False
    while True:
        try:
            if not looked or await database(_running, own_thread=True)():
                await database(settled, own_thread=True)(await livekit.rooms())
                looked = True
        except livekit.Unavailable as unavailable:
            log.warning("meetings: %s", unavailable)
        except Exception:
            log.exception("meetings: the meetings in progress could not follow LiveKit's rooms")
        await sleep(LOOK)


def _running() -> bool:
    return Meeting.objects.filter(live=True).exists()
