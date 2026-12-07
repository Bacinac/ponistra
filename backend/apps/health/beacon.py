"""The outside monitor (healthchecks.io or one like it) that tells when Ponistra itself is gone:
its address is called every minute, but only while every source of faults is being read."""

import asyncio
from logging import getLogger

import httpx2
from django.utils import timezone

from apps.core.asyncdb import database
from apps.users.views import describe as describe_user

from . import faults
from .models import Beacon

log = getLogger(__name__)

WAIT = httpx2.Timeout(15)

# The last call, held in this process alone: it is a minute old at most.
_last: dict = {"at": None, "error": ""}


def setting() -> Beacon:
    return Beacon.objects.filter(pk=1).first() or Beacon()


def describe(found: Beacon) -> dict:
    return {
        "url": found.url,
        "called_at": _last["at"],
        "error": _last["error"],
        "changed_by": found.changed_by and describe_user(found.changed_by),
        "changed_at": found.changed_at,
    }


def change(user, url: str) -> Beacon:
    found, _ = Beacon.objects.update_or_create(
        pk=1, defaults={"url": url, "changed_by": user, "changed_at": timezone.now()}
    )
    _last.update(at=None, error="")
    return found


async def called(url: str, transport: httpx2.AsyncBaseTransport | None = None) -> None:
    error = ""
    try:
        async with httpx2.AsyncClient(timeout=WAIT, trust_env=False, transport=transport) as client:
            answer = await client.get(url)
        if not answer.is_success:
            error = f"HTTP {answer.status_code}"
    except httpx2.HTTPError as failed:
        error = type(failed).__name__
    if error:
        log.warning("beacon: the outside monitor was not reached: %s", error)
        _last["error"] = error
    else:
        _last.update(at=timezone.now(), error="")


async def step(transport: httpx2.AsyncBaseTransport | None = None) -> None:
    if not faults.passing():
        return
    found = await database(setting)()
    if found.url:
        await called(found.url, transport)


async def follow() -> None:
    while True:
        try:
            await step()
        except Exception:
            log.exception("beacon: failed")
        await asyncio.sleep(faults.MINUTE.total_seconds())
