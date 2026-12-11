"""How a watch goes down and comes back, each outage kept with when it began and ended. The
functions here take a watch locked by their caller."""

from datetime import datetime, timedelta

from django.utils import timezone

from .models import Outage, Watch

STARTED = timezone.now()
# What reported while Ponistra itself was down was not heard: after a start, silence counts only
# once this much has passed, or the watch's own time where that is shorter.
MISSED = timedelta(minutes=15)
KEPT = timedelta(days=90)
# How many of an address's last answers keep their time, for what is usual of it.
TIMES = 30
WRITTEN = [
    "state",
    "since",
    "error",
    "detail",
    "heard_at",
    "checked_at",
    "failures",
    "took",
    "times",
]


def text(value: str) -> str:
    """As a column takes it: PostgreSQL refuses a NUL."""
    return value.replace("\0", "").strip()[:250]


def up(watch: Watch, now: datetime, detail: str = "") -> None:
    if watch.state != Watch.State.UP:
        watch.state, watch.since = Watch.State.UP, now
        watch.outages.filter(ended_at=None).update(ended_at=now)
    watch.error, watch.detail, watch.failures = "", text(detail), 0


def down(watch: Watch, now: datetime, error: str, detail: str = "") -> None:
    if watch.state != Watch.State.DOWN:
        watch.state, watch.since = Watch.State.DOWN, now
        watch.outages.filter(ended_at__lt=now - KEPT).delete()
        Outage.objects.create(watch=watch, began_at=now, error=error, detail=text(detail))
    watch.error, watch.detail = error, text(detail)


def reset(watch: Watch, now: datetime) -> None:
    """Nothing is known of it any more: it was paused, resumed or asks something else."""
    watch.outages.filter(ended_at=None).update(ended_at=now)
    watch.state, watch.since = Watch.State.WAITING, now
    watch.error, watch.detail, watch.failures = "", "", 0
    watch.checked_at, watch.took, watch.times = None, None, []


def silent(watch: Watch, now: datetime) -> bool:
    """Whether a job or a server has been silent too long. One never heard of is not yet set up."""
    if watch.heard_at is None:
        return False
    allowed = timedelta(seconds=watch.silence)
    # Resumed from a pause, its time counts anew.
    heard = watch.heard_at
    if watch.state == Watch.State.WAITING and watch.since is not None:
        heard = max(heard, watch.since)
    return now > max(heard + allowed, STARTED + min(allowed, MISSED))
