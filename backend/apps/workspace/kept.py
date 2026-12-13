"""The page of projects while the workspace does not answer (PJ13): its projects, its reading of the
agent's memory and the last turns of each chat it lists, kept here as it last answered; the
messages and new chats its owner wrote meanwhile, handed on once it answers again, in the order
they were written; and the memory's files it could not be given, written then. The workspace says
when what it lists changed, and is looked at every SWEEP besides.

A workspace that answers again from an older copy of itself (V3.P3: a standby copy taken some
minutes before its server fell) lacks what was said since that copy: those turns, and the chats
begun since, are kept as LOST for LOST_KEPT, shown read-only with the time they were kept."""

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
LOST = "lost:"
LOST_KEPT = timedelta(days=7)
NO_CHAT = "no_chat"


def wake() -> None:
    notify(CHANNEL)


def keep(key: str, answer: dict, mark: str = "") -> None:
    Kept.objects.update_or_create(
        key=key, defaults={"answer": answer, "mark": mark, "at": timezone.now()}
    )


def last(key: str) -> tuple[dict, datetime] | None:
    found = Kept.objects.filter(key=key).first()
    return (found.answer, found.at) if found else None


def _placed(listed: dict) -> dict[str, tuple[str, dict]]:
    """Every chat the workspace lists by its session, with the path of its project."""
    found = {}
    for project in listed.get("projects", []):
        members = [*project.get("chats", [])]
        for round in project.get("rounds", []):
            members += [round["coordinator"], *round["chats"]]
        for chat in members:
            if chat.get("id"):
                found[chat["id"]] = (project.get("path"), chat)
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
    for _path, chat in _placed(listed).values():
        _rested(chat)
    return {**listed, "restart": None, "host": None, "away": at.isoformat()}


async def chat(session: str, refused: Refused) -> dict:
    """The chat as kept while the workspace does not answer, or as lost where it has no such chat
    any more."""
    lost = await database(last)(LOST + session)
    if lost and "chat" in lost[0] and refused.error in {UNANSWERED, NO_CHAT}:
        listed = lost[0]["chat"]["listed"]
        found = {
            "id": session,
            "title": listed.get("title"),
            "state": "lost",
            "waitingFor": None,
            "questions": None,
            "from": None,
            "to": None,
            "said": [],
            "earlier": None,
        }
        return await joined(session, found)
    found = await database(last)(session)
    if refused.error != UNANSWERED or found is None:
        raise refused
    said, at = found
    _rested(said)
    said = {key: value for key, value in said.items() if key not in {"project", "listed"}}
    return await joined(session, {**said, "earlier": None, "away": at.isoformat()})


async def joined(session: str, answer: dict) -> dict:
    """The chat with what it lost put among its turns by their time, each marked `lost`, and
    `lost` the time that was kept."""
    found = await database(last)(LOST + session)
    if found is None:
        return answer
    lost, at = found
    said = list(answer.get("said") or [])
    for each in lost["said"]:
        place = next(
            (
                index
                for index, shown in enumerate(said)
                if isinstance(shown.get("at"), str) and shown["at"] > each["at"]
            ),
            len(said),
        )
        said.insert(place, {**each, "lost": True})
    return {**answer, "said": said, "lost": at.isoformat()}


def lost_into(listed: dict) -> None:
    """The chats lost whole put back into their projects as listed, at rest and marked lost."""
    known = set(_placed(listed))
    projects = listed.get("projects", [])
    for key, answer, at in Kept.objects.filter(key__startswith=LOST).values_list(
        "key", "answer", "at"
    ):
        session = key.removeprefix(LOST)
        if "chat" not in answer or session in known or not projects:
            continue
        path = answer["chat"].get("project")
        project = next((each for each in projects if each.get("path") == path), projects[0])
        chat = {
            **answer["chat"]["listed"],
            "state": "lost",
            "cut": False,
            "hosted": False,
            "compacting": None,
            "waitingFor": None,
            "questions": None,
            "lost": at.isoformat(),
        }
        chat.pop("shown", None)
        project.setdefault("chats", []).append(chat)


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


def _stale(listed: dict) -> tuple[list[tuple[str, str, str, dict]], list[str]]:
    """The listed chats whose words moved on since they were kept, a chat at work read again no
    sooner than each SWEEP, and the kept chats no longer listed; what was lost is let go once it
    has been kept LOST_KEPT."""
    chats = _placed(listed)
    Kept.objects.filter(key__startswith=LOST, at__lt=timezone.now() - LOST_KEPT).delete()
    unlisted = Kept.objects.exclude(key__in=[PROJECTS, MEMORY, *chats]).exclude(
        key__startswith=LOST
    )
    kept = {key: (mark, at) for key, mark, at in Kept.objects.values_list("key", "mark", "at")}
    since = timezone.now() - SWEEP * 0.9
    found = []
    for session, (path, each) in chats.items():
        mark = f"{each.get('at')} {each.get('state')}"
        before, at = kept.get(session, ("", None))
        if before == mark or (at and at > since and each.get("state") in WORKING):
            continue
        found.append((session, mark, path, each))
    return found, list(unlisted.values_list("key", flat=True))


def _said(entry: dict) -> tuple:
    return entry.get("at"), entry.get("role"), entry.get("text")


def _behind(before: dict, now: dict) -> list[dict]:
    """What was said in a chat as it was kept and is not in it as the workspace answers now: the
    kept turns after the last it still has, as an older copy lacks the end of a chat, though it may
    have gone on since. Where the two share no turn, every kept turn as late as the earliest it
    answers with that it does not have. The question a chat waits on stands in its form instead of
    as its last turn, so that turn is not lost thereby."""
    said = [each for each in now.get("said") or [] if isinstance(each.get("at"), str)]
    if not said:
        return []
    has = {_said(each) for each in said}
    kept = [each for each in before.get("said") or [] if isinstance(each.get("at"), str)]
    if now.get("questions") and kept and kept[-1].get("role") == "assistant":
        kept.pop()
    # The earliest time answered is no edge of what was read: words sent while the agent worked
    # bear the time they were sent and stand where it took them in, past turns the read leaves out.
    shared = [index for index, each in enumerate(kept) if _said(each) in has]
    if shared:
        return kept[shared[-1] + 1 :]
    oldest = min(each["at"] for each in said)
    return [each for each in kept if each["at"] >= oldest]


def _lose(session: str, said: list[dict], at: datetime, chat: dict | None = None) -> None:
    """Keeps what the workspace no longer has of a chat beside what was kept of it before; a
    chat lost whole is kept with how it was listed and where."""
    key = LOST + session
    found = Kept.objects.filter(key=key).first()
    earlier = found.answer if found else {"said": []}
    seen = {_said(each) for each in earlier["said"]}
    added = [each for each in said if _said(each) not in seen]
    answer = {**earlier, "said": sorted([*earlier["said"], *added], key=lambda each: each["at"])}
    if chat is not None:
        answer["chat"] = chat
    Kept.objects.update_or_create(
        key=key, defaults={"answer": answer, "at": found.at if found else at}
    )


def _lost_whole(session: str) -> None:
    found = Kept.objects.filter(key=session).first()
    if found is None:
        return
    answer = found.answer
    said = [each for each in answer.get("said") or [] if isinstance(each.get("at"), str)]
    listed = answer.get("listed") or {"id": session, "title": answer.get("title"), "at": None}
    _lose(session, said, found.at, {"project": answer.get("project"), "listed": listed})
    found.delete()


async def _let_go(unlisted: list[str]) -> None:
    """Each kept chat no longer listed is let go, with what the workspace no longer has of it kept
    as lost: a chat it has not at all, or the turns it lacks, once it answers from an older copy."""
    for session in unlisted:
        try:
            said = await remote.asked("GET", f"chats/{session}", params={"turns": TURNS})
        except Refused as refused:
            if refused.error == UNANSWERED:
                return
            if refused.error == NO_CHAT:
                await database(_lost_whole)(session)
            continue
        if (found := await database(last)(session)) and (gone := _behind(found[0], said)):
            await database(_lose)(session, gone, found[1])
        await database(Kept.objects.filter(key=session).delete)()


async def _remembered() -> None:
    found = await database(last)(MEMORY)
    if found is None or timezone.now() - found[1] > REREAD:
        with suppress(Refused):
            await database(keep)(MEMORY, await remote.asked("GET", "memory"))


async def _read(listed: dict) -> None:
    stale, unlisted = await database(_stale)(listed)
    for session, mark, path, each in stale:
        try:
            said = await remote.asked("GET", f"chats/{session}", params={"turns": TURNS})
        except Refused as refused:
            if refused.error == UNANSWERED:
                return
            continue
        if found := await database(last)(session):
            if gone := _behind(found[0], said):
                await database(_lose)(session, gone, found[1])
        await database(keep)(session, {**said, "project": path, "listed": each}, mark)
    await _let_go(unlisted)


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
