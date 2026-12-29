"""An audit of a project the owner works on, started by itself from what a Claude account's week
would leave unspent (PJ18), decided after each measure of the accounts' limits.

The workspace runs all its chats on one account, which the rule of `accounts.py` makes one whose
week would otherwise go to waste as soon as it would, and whose pace is measured only while it
runs them. What would still be left of its week at its reset, at that pace, is therefore what
the regular work will not take: (100 − week %) − pace × hours to the reset, its five-hour window
holding the pace as there. An audit starts while that is at least what an audit costs, on the
account the rule keeps chats on, itself not switched off, and is closed once its account
has spent that remainder, once chats move to another account, or once the week resets, so it
never takes what the regular work needs of either account.

It audits the project worked on in the last week, by its chats' tokens, that has a plan, no round
open and no audit finished this week, the one scored longest ago first; on the strongest model
whose own share of the week has room. One audit at a time; it is a chat of the project begun as
the owner's are, and the skill `audit` in its mode `auto` says what it does."""

import logging
from datetime import datetime, timedelta

from asgiref.sync import async_to_sync
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Sum
from django.utils import timezone

from . import accounts, kept, plans
from .models import Account, Audit, Command, Limits, Spend

logger = logging.getLogger(__name__)

# What one audit takes of a week, in percent: the first one measured took 0.4, and the week is
# read in whole percent, so less than one could never be told apart from nothing.
COST = 1.0
WEEK = timedelta(days=7)
# A listing of the workspace older than this says it is away.
LISTED_WITHIN = timedelta(minutes=10)
# A chat begun this lately may not be listed yet.
SETTLING = timedelta(minutes=3)
# After an audit that failed or was cut short, the next waits this long.
RETRY = timedelta(hours=1)
# The models an audit runs on, the strongest first, each while its own window has room.
STRONGEST = ("fable", "opus")
SCORES = "scores"
# The row an audit keeps on its project's plan among the sessions working on it, as a round's chat
# does, so that a round is not opened beside it; removed here whichever way it ends.
ROW = "audit"
PROMPT = (
    "**Audit.** Pokreni skill `audit` u načinu `auto` nad ovim projektom: pokrenut je sam od sebe "
    "iz tjednog limita koji bi inače propao (PJ18). Ništa ne pitaj i ništa ne popravljaj; ocjenu "
    "upiši u `scores/`, a nalaze kao korake sa `severity` na plan projekta (skill `plan`)."
)


def left(reading: accounts.Reading, rate: float, now: datetime) -> float:
    """What would be left of the account's week at its reset at the pace it is spent."""
    return accounts.FULL - reading.week.percent - rate * (reading.week.resets - now) / accounts.HOUR


def _owner():
    return (
        get_user_model()
        .objects.filter(email__iexact=settings.WORKSPACE, is_active=True)
        .order_by("pk")
        .first()
    )


def _listed(now: datetime) -> dict | None:
    found = kept.last(kept.PROJECTS)
    if found is None or now - found[1] > LISTED_WITHIN:
        return None
    return found[0]


def _busy(board) -> bool:
    """Whether a round works on the project, as its chats' rows on its plan say."""
    from apps.documents.models import BoardEntry

    return any(
        isinstance(data, dict) and data.get("round")
        for data in BoardEntry.objects.filter(node=board, collection=plans.SESSIONS).values_list(
            "data", flat=True
        )
    )


def _scored(board) -> str:
    """The day of the project's latest score, blank before the first."""
    from apps.documents.models import BoardEntry

    return (
        BoardEntry.objects.filter(node=board, collection=SCORES)
        .order_by("-key")
        .values_list("key", flat=True)
        .first()
        or ""
    )


def _project(listed: dict, now: datetime) -> dict | None:
    """The project to audit: worked on in the last week, planned, with no round open and no audit
    finished this week; the one scored longest ago, and of those the one worked on most."""
    worked = dict(
        Spend.objects.filter(hour__gte=now - WEEK)
        .exclude(transcript__project="")
        .values_list("transcript__project")
        .annotate(output=Sum("output"))
        .values_list("transcript__project", "output")
    )
    audited = set(
        Audit.objects.filter(began__gte=now - WEEK, end=Audit.End.FINISHED).values_list(
            "project", flat=True
        )
    )
    candidates = {
        project["name"]: project
        for project in listed.get("projects", [])
        if project.get("name")
        and project.get("path")
        and worked.get(project["name"])
        and not project.get("rounds")
        and project["name"] not in audited
    }
    owner = _owner()
    if owner is None or not candidates:
        return None
    boards = plans.boards(owner, list(candidates))
    ranked = sorted(
        (
            (_scored(board), -worked[name], name)
            for name, board in boards.items()
            if not _busy(board)
        ),
    )
    return candidates[ranked[0][2]] if ranked else None


def _model(listed: dict, windows: list) -> str | None:
    """The strongest of Claude's models whose own share of the account's week has room."""
    offered = {
        each.get("value"): each
        for each in listed.get("models") or []
        if isinstance(each, dict) and each.get("engine") == "claude"
    }
    for value in STRONGEST:
        model = offered.get(value)
        if model is None:
            continue
        name = str(model.get("name") or value).lower()
        full = any(
            each.get("kind") == "model"
            and str(each.get("name") or "").lower() in name
            and each.get("percent", 0) >= accounts.SESSION_NEAR
            for each in windows
        )
        if not full:
            return value
    return None


def _close(audit: Audit, end: str) -> None:
    from .views import sent

    audit.ended, audit.end = timezone.now(), end
    audit.save(update_fields=["ended", "end"])
    logger.info("the audit of %s ended: %s", audit.project, end)
    owner = _owner()
    board = plans.boards(owner, [audit.project]).get(audit.project) if owner else None
    if board:
        from apps.documents import board_data

        board_data.written(
            board, [{"op": "delete", "collection": plans.SESSIONS, "key": ROW}], owner, ROW
        )
    session = audit.command.session
    if session and end not in (Audit.End.FINISHED, Audit.End.CUT, Audit.End.FAILED):
        async_to_sync(sent)(
            Command.objects.create(kind=Command.Kind.CLOSE, session=session, auto=True)
        )


def _chat(listed: dict | None, session: str) -> dict | None:
    for project in (listed or {}).get("projects", []):
        for chat in project.get("chats", []):
            if chat.get("id") == session:
                return chat
    return None


def _watched(audit: Audit, now: datetime) -> None:
    """Ends the audit running once it is done, or closes it once its account must not take it."""
    command = audit.command
    if command.state == Command.State.FAILED:
        _close(audit, Audit.End.FAILED)
        return
    reading = accounts.latest([audit.account]).get(audit.account)
    if now >= audit.resets or (
        reading and abs(reading.week.resets - audit.resets) > accounts.SAME_END
    ):
        _close(audit, Audit.End.RESET)
    elif accounts.chosen(now)[0] != audit.account or accounts.active_now() != audit.account:
        _close(audit, Audit.End.ACCOUNT)
    elif reading and reading.week.percent >= audit.stop:
        _close(audit, Audit.End.LIMIT)
    elif command.session and now - audit.began > SETTLING:
        # A workspace that is away says nothing of its chats: the audit may still be at work.
        if (listed := _listed(now)) is None:
            return
        chat = _chat(listed, command.session)
        if chat is None or chat.get("state") not in kept.AT_WORK:
            _close(audit, Audit.End.CUT if chat and chat.get("cut") else Audit.End.FINISHED)


def _begun(now: datetime) -> None:
    """Starts an audit where the account chats run on would leave enough of its week unspent."""
    if not Account.objects.exists():
        return
    active = accounts.active_now()
    if active is None or accounts.chosen(now)[0] != active:
        return
    if Audit.objects.filter(
        ended__gte=now - RETRY, end__in=[Audit.End.FAILED, Audit.End.CUT]
    ).exists():
        return
    reading = accounts.latest([active]).get(active)
    if reading is None or not accounts.has_room(reading):
        return
    rate = accounts.pace(active, now)
    if rate is None:
        return
    remainder = left(reading, rate, now)
    if remainder < COST:
        return
    listed = _listed(now)
    project = _project(listed, now) if listed else None
    if project is None:
        return
    windows = (
        Limits.objects.filter(account=active).order_by("-at").values_list("windows", flat=True)
    ).first() or []
    model = _model(listed, windows)
    from .views import sent

    command = Command.objects.create(
        kind=Command.Kind.CHAT, folder=project["path"], text=PROMPT, auto=True
    )
    Audit.objects.create(
        account=active,
        project=project["name"],
        model=model or "",
        command=command,
        stop=reading.week.percent + remainder,
        resets=reading.week.resets,
    )
    logger.info(
        "an audit of %s starts on %s (%s), %.1f %% of its week left",
        project["name"],
        active,
        model,
        remainder,
    )
    async_to_sync(sent)(command, {"model": model} if model else None)


def considered() -> None:
    """After each measure of the accounts: the audit running watched, or one started."""
    now = timezone.now()
    running = Audit.objects.filter(ended=None).select_related("command").first()
    if running:
        _watched(running, now)
    else:
        _begun(now)
