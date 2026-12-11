"""The watched addresses, tunnels, jobs and servers as an administrator sets them up and reads
them."""

from statistics import median

from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from apps.core.api import Refused, api, body
from apps.health import faults

from . import checks, heard, report, state, tunnels
from .follow import ASKED, POLLED
from .models import Outage, Watch
from .wrong import SOURCE

# The least and the most of each number, seconds but for `status`, `retries` and the milliseconds
# of `slow`.
RANGES = {
    "every": (20, 24 * 3600),
    "timeout": (1, 300),
    "retries": (0, 10),
    "status": (100, 599),
    "slow": (0, 300_000),
    "silence": (60, 31 * 24 * 3600),
}
FIELDS = {
    Watch.Kind.ADDRESS: {
        "target",
        "status",
        "word",
        "verified",
        "every",
        "timeout",
        "retries",
        "slow",
    },
    Watch.Kind.TUNNEL: {"target", "every", "retries"},
    Watch.Kind.JOB: {"silence"},
    Watch.Kind.SERVER: set(),
}
# A server reports every minute: two reports in a row did not come.
SILENCE = 150
OUTAGES = 50
# A tunnel's keeper tells of it within half a minute.
TUNNEL_EVERY = 30


def _administrator(user) -> None:
    if not user.is_staff:
        raise Refused(403, "forbidden")


def _line(given: dict, field: str, most: int) -> str:
    value = given[field]
    if not isinstance(value, str) or len(value.strip()) > most or "\0" in value or "\n" in value:
        raise Refused(400, f"invalid_{field}")
    return value.strip()


def _set(watch: Watch, given: dict) -> None:
    if not given.keys() <= {"name", "paused"} | FIELDS[watch.kind]:
        raise Refused(400, "invalid_field")
    if "name" in given:
        watch.name = _line(given, "name", 100)
    if "target" in given:
        watch.target = _line(given, "target", 2000)
    if "word" in given:
        watch.word = _line(given, "word", 200)
    for field in given.keys() & {"paused", "verified"}:
        if type(given[field]) is not bool:
            raise Refused(400, f"invalid_{field}")
        setattr(watch, field, given[field])
    for field in given.keys() & RANGES.keys():
        least, most = RANGES[field]
        if type(given[field]) is not int or not least <= given[field] <= most:
            raise Refused(400, f"invalid_{field}")
        setattr(watch, field, given[field])
    if not watch.name:
        raise Refused(400, "invalid_name")
    if watch.kind == Watch.Kind.ADDRESS:
        if checks.parsed(watch.target) is None:
            raise Refused(400, "invalid_target")
        if watch.timeout > watch.every:
            raise Refused(400, "invalid_timeout")
    if watch.kind == Watch.Kind.TUNNEL:
        if not watch.target:
            raise Refused(400, "invalid_target")
        if "target" in given:
            tunnels.placed(watch)


def _course(watch: Watch) -> dict:
    samples = list(watch.samples.filter(at__gte=timezone.now() - heard.COURSE))
    return {
        each: [value for sample in samples if (value := getattr(sample, each)) is not None]
        for each in ("cpu", "memory", "network")
    }


def _disk(read: dict) -> dict | None:
    held = [each for each in [*(read["disks"] or []), *(read["pools"] or [])] if each["share"]]
    if not held:
        return None
    fullest = max(held, key=lambda each: each["share"])
    full = fullest["share"] >= report.DISK[0]
    return {"name": fullest["name"], "share": fullest["share"], "full": full}


def _counts(containers: list[dict]) -> dict:
    return {
        "total": len(containers),
        "running": sum(each["state"] in ("running", "unhealthy") for each in containers),
        "failed": sum(each["failed"] for each in containers),
    }


def _dockers(containers: list[dict]) -> list[dict]:
    """The containers by whose Docker runs them, root's under no name, each with what it takes."""
    whose: dict[str, list[dict]] = {}
    for each in containers:
        user, _, name = each["name"].rpartition("/")
        whose.setdefault(user, []).append({"cpu": None, "memory": None, **each, "name": name})

    def taken(held: list[dict], key: str) -> float | None:
        known = [each[key] for each in held if each[key] is not None]
        return sum(known) if known else None

    return [
        {
            "user": user,
            **_counts(held),
            "cpu": taken(held, "cpu"),
            "memory": taken(held, "memory"),
            "containers": held,
        }
        for user, held in sorted(whose.items())
    ]


def _server(watch: Watch) -> dict:
    read = {key: value for key, value in watch.report.items() if key != "counters"}
    if read:
        containers = read.pop("containers")
        read["disk"] = _disk(read)
        read["history"] = _course(watch)
        read["counts"] = None if containers is None else _counts(containers)
        read["dockers"] = _dockers(containers or [])
    wrong = {} if watch.paused else report.raised(watch.faults, timezone.now())
    return {"report": read or None, "faults": [{"key": key, **each} for key, each in wrong.items()]}


def _times(watch: Watch) -> dict:
    """The milliseconds of an address's last answer and what is usual of its last ones."""
    return {"took": watch.took, "usual": round(median(watch.times)) if watch.times else None}


def described(watch: Watch) -> dict:
    return {
        "id": watch.pk,
        "kind": watch.kind,
        "name": watch.name,
        "paused": watch.paused,
        "state": watch.state,
        "since": watch.since,
        "error": watch.error,
        "detail": watch.detail,
        "heard_at": watch.heard_at,
        **{field: getattr(watch, field) for field in sorted(FIELDS[watch.kind])},
        **(_times(watch) if watch.kind == Watch.Kind.ADDRESS else {}),
        **(_server(watch) if watch.kind == Watch.Kind.SERVER else {}),
    }


def _outage(outage: Outage) -> dict:
    return {
        "id": outage.pk,
        "began_at": outage.began_at,
        "ended_at": outage.ended_at,
        "error": outage.error,
        "detail": outage.detail,
    }


def _whole(watch: Watch) -> dict:
    return {
        **described(watch),
        "address": heard.address(watch),
        "outages": [_outage(each) for each in watch.outages.all()[:OUTAGES]],
    }


@api("GET", "POST")
def watches(request):
    _administrator(request.user)
    if request.method == "GET":
        return JsonResponse({"watches": [described(each) for each in Watch.objects.all()]})
    given = body(request)
    kind = given.pop("kind", None)
    if kind not in Watch.Kind.values:
        raise Refused(400, "invalid_kind")
    watch = Watch(kind=kind, created_by=request.user)
    if kind == Watch.Kind.TUNNEL:
        watch.provider, watch.every = tunnels.PROVIDER, TUNNEL_EVERY
    _set(watch, given)
    if kind not in POLLED:
        heard.given(watch)
    if kind == Watch.Kind.SERVER:
        watch.silence = SILENCE
    watch.save()
    return JsonResponse(_whole(watch), status=201)


@api("GET", "PATCH", "DELETE")
def watch(request, pk: int):
    _administrator(request.user)
    with transaction.atomic():
        found = Watch.objects.select_for_update().filter(pk=pk).first()
        if found is None:
            raise Refused(404, "not_found")
        if request.method == "DELETE":
            found.delete()
            faults.dropped(SOURCE, f"{pk}/")
            return HttpResponse(status=204)
        if request.method == "PATCH":
            before = [getattr(found, field) for field in ASKED]
            _set(found, body(request))
            if before != [getattr(found, field) for field in ASKED]:
                state.reset(found, timezone.now())
                faults.dropped(SOURCE, f"{pk}/")
            found.save()
    return JsonResponse(_whole(found))
