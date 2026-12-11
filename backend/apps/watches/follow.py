"""The addresses and tunnels asked when their time comes, and the jobs and servers that fell
silent."""

import asyncio
import time
from datetime import timedelta
from logging import getLogger

from django.db import transaction
from django.db.models import DurationField, ExpressionWrapper, F, Q, Value
from django.utils import timezone

from apps.core.asyncdb import database
from apps.health import faults

from . import checks, state, tunnels
from .models import Watch
from .wrong import SOURCE

log = getLogger(__name__)

TICK = 5
AT_ONCE = 50
# What an ask was made of: changed meanwhile, its answer is of something else.
ASKED = ("paused", "target", "status", "word", "verified")
POLLED = (Watch.Kind.ADDRESS, Watch.Kind.TUNNEL)


def due() -> list[Watch]:
    age = ExpressionWrapper(F("every") * Value(timedelta(seconds=1)), DurationField())
    return list(
        Watch.objects.filter(kind__in=POLLED, paused=False).filter(
            Q(checked_at=None) | Q(checked_at__lte=timezone.now() - age)
        )
    )


def answered(asked: Watch, failure: checks.Failure | None, at, took: int | None = None) -> bool:
    """Writes what the address answered and, of an address that did, in how many milliseconds;
    whether it went down or came back by it. An answer slower than the watch allows fails as one
    that did not come."""
    with transaction.atomic():
        watch = Watch.objects.select_for_update().filter(pk=asked.pk).first()
        if watch is None or any(getattr(watch, each) != getattr(asked, each) for each in ASKED):
            return False
        was, watch.checked_at = watch.state, at
        if failure is None and took is not None:
            watch.took, watch.times = took, [*watch.times, took][-state.TIMES :]
            if 0 < watch.slow < took:
                failure = "slow", f"{took} ms"
        if failure is None:
            state.up(watch, timezone.now())
        else:
            watch.failures += 1
            spent = watch.failures > watch.retries or failure[0] in tunnels.AT_ONCE
            if spent or watch.state == Watch.State.DOWN:
                state.down(watch, timezone.now(), *failure)
        watch.save(update_fields=state.WRITTEN)
        return watch.state != was


def silences() -> None:
    reporting = Watch.objects.filter(paused=False, heard_at__isnull=False).exclude(kind__in=POLLED)
    for each in reporting.exclude(state=Watch.State.DOWN):
        if not state.silent(each, timezone.now()):
            continue
        with transaction.atomic():
            watch = reporting.select_for_update().filter(pk=each.pk).first()
            now = timezone.now()
            if watch is not None and state.silent(watch, now):
                state.down(watch, now, "silent")
                watch.save(update_fields=state.WRITTEN)


async def _ask(watch: Watch, slots: asyncio.Semaphore) -> None:
    try:
        async with slots:
            at, began = timezone.now(), time.monotonic()
            if watch.kind == Watch.Kind.TUNNEL:
                failure, took = await tunnels.asked(watch), None
            else:
                failure = await checks.asked(watch)
                took = round((time.monotonic() - began) * 1000)
        if await database(answered)(watch, failure, at, took):
            faults.woken(SOURCE)
    except Exception:
        log.exception("watches: asking %s failed", watch.pk)


async def follow() -> None:
    asking: dict[int, asyncio.Task] = {}
    slots = asyncio.Semaphore(AT_ONCE)
    try:
        while True:
            try:
                await database(silences)()
                asking = {pk: task for pk, task in asking.items() if not task.done()}
                for watch in await database(due)():
                    if watch.pk not in asking:
                        asking[watch.pk] = asyncio.create_task(_ask(watch, slots))
            except Exception:
                log.exception("watches: the round failed")
            await asyncio.sleep(TICK)
    finally:
        for task in asking.values():
            task.cancel()
