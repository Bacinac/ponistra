"""What the workspace's chats took of Anthropic (PJ3): the tokens of their answers as the workspace
counted them from the transcripts, by month and, in one month, by day, project, model, round and
chat, beside what PONISTRA's own model runs cost in that month and the plan's limits as they were
measured. A plan's tokens cost nothing each, so each sum also says what they would have cost at the
API's prices (`worth`, in dollars, of the models with a price; `unpriced` names the others), which
weighs the tokens as the plan's limits roughly do. `rate` is the weekly window's percent per dollar
of worth spent in it so far, by which a round's or a chat's worth reads as a share of the week.

The same tokens read by week too (PJ14), the weeks the plan's weekly window ran, each project's
share of the window as it was measured at the week's end, and a week above the average of those
before it marked with what carried most of the difference: a chat, a round or a project. One
project's analysis says, by week, how large a context its answers read (median and p90), how many
answers each of the owner's prompts took and what the first answer of its chats read, and what
each step of its plan and each commit cost in tokens and time."""

from collections import defaultdict
from datetime import datetime, timedelta
from decimal import Decimal
from statistics import median

from django.db.models import Count, F, Max, Min, Q, Sum
from django.db.models.functions import TruncDay, TruncMonth
from django.utils import timezone

from apps.actions.models import ActionRun
from apps.ai.model import CACHE_WRITE, PRICES

from . import plans
from .models import Commit, Limits, Prompts, Spend, Stretch, Transcript
from .worked import BUCKETS, blocks, joined, seconds

TOKENS = ("turns", "input", "output", "cache_read", "cache_write")
CHATS = 50
WEEK = timedelta(days=7)
HOUR = timedelta(hours=1)
WEEKS = 12
# The weeks before one its average is taken over, and how many of them must have any spend.
BEFORE = 4
BEFORE_LEAST = 2
# How far above that average a week is marked.
ABOVE = 1.2
# The share of the difference a chat or a round carries to stand as its cause before its project.
CARRIES = 0.5
COMMITS = 30


def _price(model: str, sums: dict) -> Decimal | None:
    price = PRICES.get(model)
    if price is None:
        return None
    return (
        sums["input"] * price.input
        + sums["output"] * price.output
        + sums["cache_read"] * price.cached
        + sums["cache_write"] * price.input * CACHE_WRITE
    ) / 1_000_000


def _grouped(rows, **by: str) -> list[dict]:
    """The rows' tokens summed by the fields `by` names, each with its worth over its models."""
    found: dict[tuple, dict] = {}
    for row in rows.values(*by.values(), "model").annotate(**{name: Sum(name) for name in TOKENS}):
        key = tuple(row[column] for column in by.values())
        held = found.setdefault(
            key,
            {
                **{name: row[column] for name, column in by.items()},
                **dict.fromkeys(TOKENS, 0),
                "worth": Decimal(0),
                "unpriced": [],
            },
        )
        for name in TOKENS:
            held[name] += row[name]
        worth = _price(row["model"], row)
        if worth is None:
            held["unpriced"].append(row["model"])
        else:
            held["worth"] += worth
    return [{**each, "worth": float(each["worth"])} for each in found.values()]


def _month_of(moment: datetime) -> str:
    return timezone.localtime(moment).strftime("%Y-%m")


def _bounds(month: str) -> tuple[datetime, datetime]:
    year, number = map(int, month.split("-"))
    zone = timezone.get_current_timezone()
    began = datetime(year, number, 1, tzinfo=zone)
    ended = datetime(year + number // 12, number % 12 + 1, 1, tzinfo=zone)
    return began, ended


def _limits(began: datetime, ended: datetime) -> list[dict]:
    """The five-hour and the weekly window at each measure in the month."""
    shown = []
    for at, windows in Limits.objects.filter(at__gte=began, at__lt=ended).values_list(
        "at", "windows"
    ):
        named = {each["kind"]: each["percent"] for each in windows if each["kind"] != "model"}
        shown.append(
            {"at": at.isoformat(), "session": named.get("session"), "week": named.get("week")}
        )
    return shown


def _rate() -> float | None:
    latest = Limits.objects.order_by("-at").first()
    windows = latest.windows if latest else []
    week = next((each for each in windows if each["kind"] == "week"), None)
    if week is None:
        return None
    began = datetime.fromisoformat(week["resets"]) - WEEK
    worth = sum(each["worth"] for each in _grouped(Spend.objects.filter(hour__gte=began)))
    return week["percent"] / worth if worth > 0 else None


def summed(month: str | None = None) -> dict:
    """The tokens of each month, and of one month, the latest unless named, in detail."""
    zone = timezone.get_current_timezone()
    months = {
        _month_of(each.pop("at")): each
        for each in _grouped(Spend.objects.annotate(at=TruncMonth("hour", tzinfo=zone)), at="at")
    }
    runs = ActionRun.objects.filter(cost__gt=0)
    costs = {
        _month_of(each["at"]): float(each["cost"])
        for each in runs.annotate(at=TruncMonth("started_at", tzinfo=zone))
        .values("at")
        .annotate(cost=Sum("cost"))
    }
    listed = sorted(months.keys() | costs.keys(), reverse=True)
    shown = month if month in listed else (listed[0] if listed else _month_of(timezone.now()))
    began, ended = _bounds(shown)
    spent = Spend.objects.filter(hour__gte=began, hour__lt=ended)
    days = _grouped(spent.annotate(at=TruncDay("hour", tzinfo=zone)), day="at")
    for each in days:
        each["day"] = timezone.localtime(each["day"]).date().isoformat()
    in_month = runs.filter(started_at__gte=began, started_at__lt=ended)
    day_costs = {
        timezone.localtime(each["day"]).date().isoformat(): float(each["cost"])
        for each in in_month.annotate(day=TruncDay("started_at", tzinfo=zone))
        .values("day")
        .annotate(cost=Sum("cost"))
    }
    for day in days:
        day["api"] = day_costs.pop(day["day"], 0.0)
    days += [
        {"day": day, **dict.fromkeys(TOKENS, 0), "worth": 0.0, "unpriced": [], "api": cost}
        for day, cost in day_costs.items()
    ]
    chats = _grouped(spent, chat="transcript__chat", project="transcript__project")
    titles = dict(
        spent.values_list("transcript__chat")
        .annotate(title=Max("transcript__title", filter=~Q(transcript__title="")))
        .values_list("transcript__chat", "title")
    )
    chats.sort(key=lambda each: each["worth"], reverse=True)
    return {
        "months": [
            {
                "month": each,
                **months.get(each, {**dict.fromkeys(TOKENS, 0), "worth": 0.0, "unpriced": []}),
                "api": costs.get(each, 0.0),
            }
            for each in listed
        ],
        "month": shown,
        "days": sorted(days, key=lambda each: each["day"], reverse=True),
        "projects": sorted(
            _grouped(spent, project="transcript__project"), key=lambda each: -each["worth"]
        ),
        "models": sorted(_grouped(spent, name="model"), key=lambda each: -each["worth"]),
        "rounds": sorted(
            _grouped(spent.exclude(round=""), round="round"), key=lambda each: -each["worth"]
        ),
        "chats": [{**each, "title": titles.get(each["chat"]) or None} for each in chats[:CHATS]],
        "actions": sorted(
            (
                {"action": each["action"], "runs": each["runs"], "cost": float(each["cost"])}
                for each in in_month.values("action").annotate(runs=Count("id"), cost=Sum("cost"))
            ),
            key=lambda each: -each["cost"],
        ),
        "limits": _limits(began, ended),
        "rate": _rate(),
        "weeks": weekly(),
    }


def _ends_of_weeks() -> list[datetime]:
    """When the plan's weekly window reset, to the hour, as its measures said."""
    found = set()
    for windows in Limits.objects.values_list("windows", flat=True):
        for each in windows:
            if each.get("kind") == "week" and each.get("resets"):
                reset = datetime.fromisoformat(each["resets"]) + HOUR / 2
                found.add(reset.replace(minute=0, second=0, microsecond=0))
    return sorted(found)


def _weeks(count: int) -> list[tuple[datetime, datetime]]:
    """The last `count` weeks of the plan's weekly window, the latest last: each ends where it
    reset, one before any measure seven days before the next, and without any measure a week
    runs from Monday to Monday."""
    now = timezone.now()
    ends = _ends_of_weeks()
    if ends:
        end = ends[-1]
    else:
        today = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)
        end = today - timedelta(days=today.weekday())
    while end <= now:
        end += WEEK
    while end - WEEK > now:
        end -= WEEK
    windows = []
    while len(windows) < count:
        moved = [each for each in ends if end - WEEK < each < end]
        began = moved[-1] if moved else end - WEEK
        windows.append((began, end))
        end = began
    return windows[::-1]


def _worth(model: str, row: dict) -> float:
    worth = _price(model, row)
    return float(worth) if worth is not None else 0.0


def _rows(began: datetime, ended: datetime, **where) -> list[dict]:
    """The spend from `began` to `ended`, by hour, model, round, project and chat, each with its
    worth."""
    rows = (
        Spend.objects.filter(hour__gte=began, hour__lt=ended, **where)
        .values(
            "hour", "model", "round", project=F("transcript__project"), chat=F("transcript__chat")
        )
        .annotate(**{name: Sum(name) for name in TOKENS})
    )
    return [{**row, "worth": _worth(row["model"], row)} for row in rows]


def _in(windows: list[tuple[datetime, datetime]], moment: datetime) -> int | None:
    for index, (began, ended) in enumerate(windows):
        if began <= moment < ended:
            return index
    return None


def _percents(windows: list[tuple[datetime, datetime]]) -> list[float | None]:
    """The weekly window's percent as last measured in each week, the highest it reached."""
    found: list[float | None] = [None] * len(windows)
    if not windows:
        return found
    for at, listed in Limits.objects.filter(
        at__gte=windows[0][0], at__lt=windows[-1][1]
    ).values_list("at", "windows"):
        index = _in(windows, at)
        week = next((each for each in listed if each.get("kind") == "week"), None)
        if index is None or week is None:
            continue
        found[index] = max(found[index] or 0, week["percent"])
    return found


def _cause(index: int, by: dict[str, list[dict]], worth: list[float]) -> dict | None:
    """What carried most of how far a week rose above the average of the weeks before it that
    had any spend."""
    before = [each for each in range(max(0, index - BEFORE), index) if worth[each] > 0]
    if len(before) < BEFORE_LEAST:
        return None
    average = sum(worth[each] for each in before) / len(before)
    if worth[index] <= average * ABOVE:
        return None
    rise = worth[index] - average
    found = {}
    for kind in ("chat", "round", "project"):
        weeks = by[kind]
        rises = {
            key: weeks[index][key] - sum(weeks[each].get(key, 0.0) for each in before) / len(before)
            for key in weeks[index]
            if key or kind == "project"
        }
        if rises:
            key = max(rises, key=rises.get)
            found[kind] = {"kind": kind, "key": key, "share": rises[key] / rise}
    above = worth[index] / average - 1
    for kind in ("chat", "round"):
        if kind in found and found[kind]["share"] >= CARRIES:
            return {**found[kind], "above": above}
    return {**found["project"], "above": above} if "project" in found else None


def weekly() -> list[dict]:
    """The latest weeks, each with its worth and tokens, the weekly window as measured at its
    end, each project's share of it, and what carried it if it rose above those before it."""
    windows = _weeks(WEEKS + BEFORE)
    percents = _percents(windows)
    weeks = [{**dict.fromkeys(TOKENS, 0), "worth": 0.0, "unpriced": set()} for _ in windows]
    by: dict[str, list[dict]] = {
        kind: [defaultdict(float) for _ in windows] for kind in ("project", "chat", "round")
    }
    for row in _rows(windows[0][0], windows[-1][1]):
        index = _in(windows, row["hour"])
        if index is None:
            continue
        week = weeks[index]
        for name in TOKENS:
            week[name] += row[name]
        week["worth"] += row["worth"]
        if PRICES.get(row["model"]) is None:
            week["unpriced"].add(row["model"])
        for kind in by:
            by[kind][index][row[kind]] += row["worth"]
    worth = [week["worth"] for week in weeks]
    titles = dict(
        Transcript.objects.filter(
            chat__in={key for week in by["chat"] for key in week}, session=F("chat")
        ).values_list("chat", "title")
    )
    shown = []
    for index in range(BEFORE, len(windows)):
        began, ended = windows[index]
        week, percent = weeks[index], percents[index]
        cause = _cause(index, by, worth)
        if cause and cause["kind"] == "chat":
            cause["title"] = titles.get(cause["key"]) or None
        shown.append(
            {
                "began": began.isoformat(),
                "ended": ended.isoformat(),
                **week,
                "unpriced": sorted(week["unpriced"]),
                "percent": percent,
                "projects": sorted(
                    (
                        {
                            "project": project,
                            "worth": spent,
                            "share": percent * spent / week["worth"]
                            if percent is not None and week["worth"]
                            else None,
                        }
                        for project, spent in by["project"][index].items()
                    ),
                    key=lambda each: -each["worth"],
                ),
                "cause": cause,
            }
        )
    return shown[::-1]


def _middle(bucket: int) -> float:
    """The size a bucket of contexts stands for, between the sizes it holds."""
    return 512.0 if bucket == 0 else 1024 * 2 ** ((bucket - 0.5) / 4)


def _quantile(contexts: dict[int, int], part: float) -> float | None:
    total = sum(contexts.values())
    if not total:
        return None
    counted = 0
    for bucket in sorted(contexts):
        counted += contexts[bucket]
        if counted >= part * total:
            return _middle(bucket)
    return None


def _clipped(spans, began: datetime, ended: datetime) -> list:
    return [
        (max(start, began), min(end, ended))
        for start, end in spans
        if start < ended and end > began
    ]


def analysed(user, project: str) -> dict:
    """One project's spend by week, with the shape of its answers, and what each step of its plan
    and each commit cost in the same weeks."""
    windows = _weeks(WEEKS)
    began, ended = windows[0][0], windows[-1][1]
    percents = _percents(windows)
    totals = [0.0] * len(windows)
    rows = []
    for row in _rows(began, ended):
        totals[_in(windows, row["hour"])] += row["worth"]
        if row["project"] == project:
            rows.append(row)
    weeks = [
        {
            **dict.fromkeys(TOKENS, 0),
            "worth": 0.0,
            "contexts": defaultdict(int),
            "chats": set(),
            "prompts": 0,
            "openings": [],
        }
        for _ in windows
    ]
    for row in rows:
        index = _in(windows, row["hour"])
        week = weeks[index]
        for name in TOKENS:
            week[name] += row[name]
        week["worth"] += row["worth"]
        week["chats"].add(row["chat"])
    for hour, contexts in Spend.objects.filter(
        hour__gte=began, hour__lt=ended, transcript__project=project
    ).values_list("hour", "contexts"):
        for bucket, count in contexts.items():
            if int(bucket) < BUCKETS:
                weeks[_in(windows, hour)]["contexts"][int(bucket)] += count
    for hour, count in Prompts.objects.filter(
        hour__gte=began, hour__lt=ended, transcript__project=project
    ).values_list("hour", "count"):
        weeks[_in(windows, hour)]["prompts"] += count
    own = Transcript.objects.filter(project=project, session=F("chat"))
    for first, opening in (
        own.filter(opening__isnull=False)
        .annotate(first=Min("spent__hour"))
        .filter(first__gte=began, first__lt=ended)
        .values_list("first", "opening")
    ):
        weeks[_in(windows, first)]["openings"].append(opening)
    shown_weeks = []
    for index, week in enumerate(weeks):
        percent = percents[index]
        shown_weeks.append(
            {
                "began": windows[index][0].isoformat(),
                "ended": windows[index][1].isoformat(),
                **{name: week[name] for name in TOKENS},
                "worth": week["worth"],
                "share": percent * week["worth"] / totals[index]
                if percent is not None and totals[index]
                else None,
                "chats": len(week["chats"]),
                "prompts": week["prompts"],
                "per_prompt": week["turns"] / week["prompts"] if week["prompts"] else None,
                "median": _quantile(week["contexts"], 0.5),
                "p90": _quantile(week["contexts"], 0.9),
                "opening": median(week["openings"]) if week["openings"] else None,
            }
        )
    return {
        "project": project,
        "weeks": shown_weeks[::-1],
        **_planned(user, project, rows, began, ended),
        "commits": _commits(project, rows, began, ended),
    }


def _planned(user, project: str, rows: list[dict], began: datetime, ended: datetime) -> dict:
    """What each step of the project's plan cost: the tokens and own time of the chats whose
    row on the plan named it, a chat of several steps shared evenly among them; the rest stands
    without a step. Without a plan, nothing stands by step."""
    board = plans.boards(user, [project]).get(project)
    if board is None:
        return {"plan": False, "steps": [], "unplanned": None}
    by_chat: dict[str, dict] = defaultdict(lambda: {**dict.fromkeys(TOKENS, 0), "worth": 0.0})
    for row in rows:
        held = by_chat[row["chat"]]
        held["worth"] += row["worth"]
        for name in TOKENS:
            held[name] += row[name]
    steps_of = dict(
        Transcript.objects.filter(project=project, session=F("chat"), chat__in=by_chat).values_list(
            "chat", "steps"
        )
    )
    spans: dict[str, list] = defaultdict(list)
    for chat, start, end in Stretch.objects.filter(
        transcript__project=project,
        transcript__chat__in=by_chat,
        began__lt=ended,
        ended__gt=began,
    ).values_list("transcript__chat", "began", "ended"):
        spans[chat].append((start, end))
    titles = plans.titles(board)
    steps: dict[str | None, dict] = {}
    for chat, spent in by_chat.items():
        named = steps_of.get(chat) or [None]
        worked = seconds(_clipped(joined(spans[chat]), began, ended))
        for ref in named:
            held = steps.setdefault(
                ref,
                {
                    "ref": ref,
                    "title": titles.get(ref) if ref else None,
                    "worth": 0.0,
                    "seconds": 0,
                    "chats": 0,
                },
            )
            held["worth"] += spent["worth"] / len(named)
            held["seconds"] += round(worked / len(named))
            held["chats"] += 1
    unplanned = steps.pop(None, None)
    return {
        "plan": True,
        "steps": sorted(steps.values(), key=lambda each: -each["worth"]),
        "unplanned": unplanned,
    }


def _commits(project: str, rows: list[dict], began: datetime, ended: datetime) -> list[dict]:
    """What each commit of the project in the weeks cost: the tokens and the time worked on it
    since the commit before, the latest first, after what is not committed yet."""
    listed = list(
        Commit.objects.filter(project=project, at__lt=ended)
        .order_by("-at")
        .values("hash", "at", "subject")[: COMMITS + 1]
    )[::-1]
    # The oldest of one more than are shown only bounds the next; with no more, the weeks do.
    starts = [each["at"] for each in listed]
    if len(listed) <= COMMITS:
        starts.insert(0, began)
    else:
        listed.pop(0)
    worked = blocks().get(project, [])
    shown = []
    for start, commit in zip(starts, [*listed, None], strict=True):
        end = commit["at"] if commit else ended
        start = max(start, began)
        if end <= start:
            continue
        shown.append(
            {
                "hash": commit["hash"] if commit else None,
                "at": commit["at"].isoformat() if commit else None,
                "subject": commit["subject"] if commit else None,
                "worth": sum(row["worth"] for row in rows if start <= row["hour"] < end),
                "seconds": seconds(_clipped(worked, start, end)),
            }
        )
    return shown[::-1]
