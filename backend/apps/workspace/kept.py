"""The page of projects while the workspace does not answer (PJ13): its projects, its reading of the
agent's memory and the last turns of each chat it lists, kept here as it last answered; the
messages and new chats its owner wrote meanwhile, handed on once it answers again, in the order
they were written; and the memory's files it could not be given, written then. The workspace says
when what it lists changed, and is looked at every SWEEP besides."""

import logging
from contextlib import suppress
from datetime import datetime, timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.api import Refused
from apps.core.asyncdb import database, drain, notify

from . import remote
from .models import Command, Held, Kept

logger = logging.getLogger(__name__)

CHANNEL = "workspace_kept"
SWEEP = timedelta(minutes=2)
# A listing read this lately, as the workspace told of a change, is not asked for again.
FRESH = timedelta(seconds=20)
# The memory is read whenever its page opens, and at least this often for one nobody opened.
REREAD = timedelta(hours=1)
PROJECTS = "projects"
MEMORY = "memory"
# As many of the owner's turns of a chat as are kept.
TURNS = 30
WORKING = {"working", "background"}
AT_WORK = {*WORKING, "waiting"}
UNANSWERED = "workspace_unreachable"


def wake() -> None:
    notify(CHANNEL)


def keep(key: str, answer: dict, mark: str = "") -> None:
    Kept.objects.update_or_create(
        key=key, defaults={"answer": answer, "mark": mark, "at": timezone.now()}
    )


def last(key: str) -> tuple[dict, datetime] | None:
    found = Kept.objects.filter(key=key).first()
    return (found.answer, found.at) if found else None


def _members(listed: dict) -> list[dict]:
    """Every chat the workspace lists, those of its rounds too."""
    found = []
    for project in listed.get("projects", []):
        found += project.get("chats", [])
        for round in project.get("rounds", []):
            found += [round["coordinator"], *round["chats"]]
    return found


def _rested(chat: dict) -> None:
    """The chat as it is while its workspace is away: nothing in it runs or can be answered."""
    if chat.get("state") in AT_WORK:
        chat["state"] = "idle"
    if chat.get("shown") in AT_WORK:
        chat["shown"] = "idle"
    chat.update(waitingFor=None, questions=None, compacting=None)


async def projects(refused: Refused) -> dict:
    """The projects as last listed, `away` since when; the refusal where none were kept."""
    found = await database(last)(PROJECTS)
    if refused.error != UNANSWERED or found is None:
        raise refused
    listed, at = found
    for chat in _members(listed):
        _rested(chat)
    return {**listed, "restart": None, "host": None, "away": at.isoformat()}


async def chat(session: str, refused: Refused) -> dict:
    found = await database(last)(session)
    if refused.error != UNANSWERED or found is None:
        raise refused
    said, at = found
    _rested(said)
    return {**said, "earlier": None, "away": at.isoformat()}


def hold(command: Command, carried: dict | None) -> None:
    with transaction.atomic():
        Held.objects.create(command=command, carried=carried or {})
        Command.objects.filter(pk=command.pk).update(
            state=Command.State.WAITING, error="", changed_at=timezone.now()
        )


def holds(command: Command) -> bool:
    """Whether the command may wait for the workspace: words for a chat and a new chat, which mean
    the same later; what acts on the moment is refused."""
    return command.kind == Command.Kind.SAY or (
        command.kind == Command.Kind.CHAT and bool(command.folder)
    )


@transaction.atomic
def taken(pk: int) -> tuple[Command, dict] | None:
    """The held command and what goes with it, for the one who asks first: whoever hands it on or
    withdraws it."""
    held = Held.objects.select_for_update().select_related("command").filter(pk=pk).first()
    if held is None:
        return None
    command, carried = held.command, held.carried
    held.delete()
    command.state = Command.State.SENT
    command.save(update_fields=["state", "changed_at"])
    return command, carried


def _waiting() -> list[int]:
    return list(Held.objects.order_by("pk").values_list("pk", flat=True))


def _listed() -> dict | None:
    found = last(PROJECTS)
    return found[0] if found and timezone.now() - found[1] < FRESH else None


def _stale(listed: dict) -> list[tuple[str, str]]:
    """The listed chats whose words moved on since they were kept, a chat at work read again no
    sooner than each SWEEP; the chats no longer listed are let go."""
    chats = {each["id"]: each for each in _members(listed) if each.get("id")}
    Kept.objects.exclude(key__in=[PROJECTS, MEMORY, *chats]).delete()
    kept = {key: (mark, at) for key, mark, at in Kept.objects.values_list("key", "mark", "at")}
    since = timezone.now() - SWEEP * 0.9
    found = []
    for session, each in chats.items():
        mark = f"{each.get('at')} {each.get('state')}"
        before, at = kept.get(session, ("", None))
        if before == mark or (at and at > since and each.get("state") in WORKING):
            continue
        found.append((session, mark))
    return found


async def _remembered() -> None:
    found = await database(last)(MEMORY)
    if found is None or timezone.now() - found[1] > REREAD:
        with suppress(Refused):
            await database(keep)(MEMORY, await remote.asked("GET", "memory"))


async def _read(listed: dict) -> None:
    for session, mark in await database(_stale)(listed):
        try:
            said = await remote.asked("GET", f"chats/{session}", params={"turns": TURNS})
        except Refused as refused:
            if refused.error == UNANSWERED:
                return
            continue
        await database(keep)(session, said, mark)


async def _handed_on() -> None:
    from .views import sent

    for pk in await database(_waiting)():
        found = await database(taken)(pk)
        if found and (await sent(*found)).state == Command.State.WAITING:
            return


async def step() -> bool:
    from apps.memory.entry import written_again

    if not settings.WORKSPACE or not settings.WORKSPACE_TOKEN:
        return False
    listed = await database(_listed)()
    if listed is None:
        try:
            listed = await remote.asked("GET", "projects")
        except Refused:
            return False
        await database(keep)(PROJECTS, listed)
    await _handed_on()
    await _read(listed)
    await _remembered()
    await database(written_again, own_thread=True)()
    return False


async def follow() -> None:
    await drain(CHANNEL, step, SWEEP, logger)
