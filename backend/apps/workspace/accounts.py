"""Which of the owner's Claude subscriptions the workspace's chats run on (PJ17), decided here from
the limits the workspace measures of each and told to it as a command; the workspace only runs and
resumes its chats on the account it is told. The rule, the owner's of 10.12.2026:

- an account the owner chose by hand is the one, whatever its limits;
- another than the standard takes the work while it would not spend what is left of its week
  before the week resets, at the pace it was spent while chats ran on it, no faster than its
  five-hour window lets it; once it has, it keeps the work until that week resets;
- otherwise the standard account, the first unless the owner named another;
- an account whose week is full, or whose five-hour window nears full, takes no work: the next
  that has room does, and with none chats wait at their limit until one has.

An account whose pace is not known yet takes the work, as only running on it measures it."""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta
from itertools import pairwise

from asgiref.sync import async_to_sync
from django.db import transaction
from django.utils import timezone

from .models import Account, Command, Limits, Switch

logger = logging.getLogger(__name__)

FULL = 100
# A five-hour window this full takes no more work, before a turn is refused at it mid-way.
SESSION_NEAR = 95
WEEK = timedelta(days=7)
HOUR = timedelta(hours=1)
SESSION_HOURS = 5
# How much an account's week and five-hour window must have risen while chats ran on it before
# its pace, and how much of its week a five-hour window holds, are taken as known.
KNOWN_LEAST = 2.0
SESSION_KNOWN_LEAST = 20.0
# Two measures of one window name its end to the minute, a little different each time.
SAME_END = timedelta(minutes=2)
# A command telling the same account not yet carried out is not told again.
TELLING = timedelta(minutes=1)
KEY_LENGTH = 8
KNOWN_MOST = 20


@dataclass(frozen=True)
class Window:
    percent: float
    resets: datetime


@dataclass(frozen=True)
class Reading:
    at: datetime
    week: Window
    session: Window | None


def _windows(listed) -> dict[str, Window]:
    found = {}
    for each in listed or []:
        if each.get("kind") in ("week", "session") and each.get("resets"):
            found[each["kind"]] = Window(each["percent"], datetime.fromisoformat(each["resets"]))
    return found


def _reading(row: Limits) -> Reading | None:
    named = _windows(row.windows)
    return Reading(row.at, named["week"], named.get("session")) if "week" in named else None


def _same(one: Window, other: Window) -> bool:
    return abs(one.resets - other.resets) <= SAME_END


def pace(key: str, now: datetime) -> float | None:
    """The account's week in percent an hour, as it rose while chats ran on it over the last week,
    and no more than its five-hour window lets it rise; None until it rose enough to tell."""
    rows = Limits.objects.filter(account=key, at__gte=now - WEEK).order_by("at")
    rose = hours = session_rose = week_by_session = 0.0
    for before, after in pairwise(rows):
        if not (before.active and after.active):
            continue
        one, other = _reading(before), _reading(after)
        if one is None or other is None or not _same(one.week, other.week):
            continue
        if other.week.percent < one.week.percent:
            continue
        rose += other.week.percent - one.week.percent
        hours += (after.at - before.at) / HOUR
        if (
            one.session
            and other.session
            and _same(one.session, other.session)
            and other.session.percent >= one.session.percent
        ):
            session_rose += other.session.percent - one.session.percent
            week_by_session += other.week.percent - one.week.percent
    if rose < KNOWN_LEAST or hours <= 0:
        return None
    rate = rose / hours
    if session_rose >= SESSION_KNOWN_LEAST and week_by_session > 0:
        rate = min(rate, week_by_session / session_rose * FULL / SESSION_HOURS)
    return rate


def latest(keys: list[str]) -> dict[str, Reading]:
    found = {}
    for key in keys:
        row = Limits.objects.filter(account=key).order_by("-at").first()
        reading = _reading(row) if row else None
        if reading:
            found[key] = reading
    return found


def has_room(reading: Reading) -> bool:
    return reading.week.percent < FULL and (
        reading.session is None or reading.session.percent < SESSION_NEAR
    )


def urgent(key: str, reading: Reading, now: datetime) -> bool:
    """Whether the account would not spend what is left of its week before it resets, unless it
    takes the work now; once it has taken it so, it keeps it through that week."""
    if Switch.objects.filter(
        account=key, why=Switch.Why.URGENT, at__gte=reading.week.resets - WEEK
    ).exists():
        return True
    rate = pace(key, now)
    if rate is None:
        return True
    return (reading.week.resets - now) / HOUR <= (FULL - reading.week.percent) / rate


def standard_of(accounts: list[Account]) -> Account | None:
    return next((each for each in accounts if each.standard), accounts[0] if accounts else None)


def chosen(now: datetime) -> tuple[str | None, str | None]:
    """The account chats should run on now and the part of the rule that says so; none while no
    account has room."""
    kept = list(Account.objects.order_by("pk"))
    accounts = [each for each in kept if not each.off]
    if not accounts:
        return None, None
    if len(accounts) == 1 and len(kept) > 1:
        # The only one left on is the owner's choice by hand, whatever room it has.
        return accounts[0].key, Switch.Why.PINNED
    read = latest([each.key for each in accounts])
    standard = standard_of(accounts)
    ready = [each for each in accounts if each.key in read and has_room(read[each.key])]
    pressing = [
        each for each in ready if each != standard and urgent(each.key, read[each.key], now)
    ]
    if pressing:
        return min(pressing, key=lambda each: read[each.key].week.resets).key, Switch.Why.URGENT
    if standard in ready:
        return standard.key, Switch.Why.STANDARD
    if ready:
        return min(ready, key=lambda each: read[each.key].week.resets).key, Switch.Why.FULL
    return None, None


def _key(given) -> str:
    if not isinstance(given, str) or len(given) != KEY_LENGTH or not given.isalnum():
        raise ValueError
    return given


def kept(given) -> str | None:
    """The workspace's accounts and the limits it measured anew of each, kept; the account its
    chats run on now, which it says with each change, blank with none, and None for what it said
    in a shape not known."""
    if not isinstance(given, dict):
        logger.warning("the workspace told accounts of a shape not known: %r", given)
        return None
    from .views import _window

    try:
        known = given.get("known")
        if not isinstance(known, list) or len(known) > KNOWN_MOST:
            raise ValueError
        known = [_key(each) for each in known]
        active = given.get("active")
        active = None if active is None else _key(active)
        measured = given.get("measured")
        if not isinstance(measured, list) or len(measured) > KNOWN_MOST:
            raise ValueError
        rows = []
        for each in measured:
            at = datetime.fromisoformat(each["at"])
            listed = each["windows"]
            if at.tzinfo is None or not isinstance(listed, list) or len(listed) > 20:
                raise ValueError
            rows.append(
                (
                    _key(each["account"]),
                    at,
                    each.get("active") is True,
                    [_window(window) for window in listed],
                )
            )
    except TypeError, ValueError, KeyError:
        logger.warning("the workspace told accounts of a shape not known: %r", given)
        return None
    with transaction.atomic():
        Account.objects.exclude(key__in=known).delete()
        for key in known:
            Account.objects.get_or_create(key=key)
        for key, at, active_then, windows in rows:
            Limits.objects.get_or_create(
                account=key, at=at, defaults={"active": active_then, "windows": windows}
            )
    return active or ""


def active_now() -> str | None:
    """The account the workspace last said its chats run on."""
    return (
        Limits.objects.filter(active=True)
        .exclude(account="")
        .order_by("-at")
        .values_list("account", flat=True)
        .first()
    )


def steer(active: str | None) -> None:
    """Tells the workspace the account its chats run on, where the rule moved them away from the
    one they run on now."""
    now = timezone.now()
    key, why = chosen(now)
    if key is None or key == active:
        return
    if Command.objects.filter(
        kind=Command.Kind.ACCOUNT,
        text=key,
        state__in=[Command.State.SENT, Command.State.TAKEN],
        created_at__gte=now - TELLING,
    ).exists():
        return
    from .views import sent

    Switch.objects.create(account=key, why=why)
    logger.info("chats move to the account %s (%s)", key, why)
    async_to_sync(sent)(Command.objects.create(kind=Command.Kind.ACCOUNT, text=key, auto=True))


def standard_limits(**where) -> list[tuple[datetime, list]]:
    """The measures of the standard account, the plan the owner's weeks are read by, with those of
    Claude Code's own sign-in that keep its weekly schedule, as its history before it was an
    account; without accounts, the sign-in's alone."""
    standard = standard_of(list(Account.objects.order_by("pk")))
    keys = [standard.key, ""] if standard else [""]
    rows = Limits.objects.filter(account__in=keys, **where).order_by("at")
    if standard is None:
        return list(rows.values_list("at", "windows"))
    own = next(
        (
            week
            for windows in Limits.objects.filter(account=standard.key)
            .order_by("-at")
            .values_list("windows", flat=True)
            if (week := _windows(windows).get("week"))
        ),
        None,
    )

    def scheduled(windows) -> bool:
        week = _windows(windows).get("week")
        if own is None or week is None:
            return own is None
        apart = abs(week.resets - own.resets) % WEEK
        return min(apart, WEEK - apart) <= HOUR

    return [
        (at, windows)
        for key, at, windows in rows.values_list("account", "at", "windows")
        if key == standard.key or scheduled(windows)
    ]
