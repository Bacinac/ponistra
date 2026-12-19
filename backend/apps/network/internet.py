"""A site's internet through its active router's WAN (MR9): the traffic the WAN carries now, and
tests of its speed, each kept. Only the router whose WAN the agent manages answers; the pair's
other side and a machine without a WAN say `no_wan`, an older agent knows neither path."""

import json
from datetime import timedelta
from logging import getLogger

from anyio import sleep
from django.db.models import Max, Window
from django.db.models.functions import RowNumber
from django.utils import timezone

from apps.computers import link, seat
from apps.computers.models import Computer
from apps.core.api import Refused
from apps.core.asyncdb import database

from .models import Site, Speed
from .sites import _account, linked, refusal

RATE = "/v1/wan"
TEST = "/v1/wan/parallel"
NO_WAN = "no_wan"
OLDER = (404, 405)


def described(found: Speed | None) -> dict | None:
    if found is None:
        return None
    return {
        "computer": str(found.computer_id),
        "at": found.at,
        "down": found.down,
        "up": found.up,
        "latency": found.latency,
        "error": found.error,
        "servers": found.servers,
    }


async def _routers(site: Site) -> list[Computer]:
    """The site's linked machines with a WAN, the most preferred first."""
    model = site.model
    wan = {
        str(each.get("computer")) for each in model.get("ports", []) if each.get("role") == "wan"
    }
    priority = {
        str(each.get("computer")): each.get("priority", 0) for each in model.get("machines", [])
    }
    found = [
        each
        for each in await linked(model)
        if str(each.pk) in wan and link.connected(each) and not seat.workstation(each)
    ]
    return sorted(found, key=lambda each: -priority.get(str(each.pk), 0))


async def rate(site: Site, account: str) -> dict:
    """The traffic the active router's WAN carries now, in bytes per second, and the routers
    whose Ponistra OS is too old to tell it."""
    outdated: list[str] = []
    for each in await _routers(site):
        status, _, answer = await link.requested(each, "GET", RATE, account)
        if status in OLDER:
            outdated.append(str(each.pk))
            continue
        if status != 200:
            continue
        got = json.loads(answer)
        return {
            "rate": {
                "computer": str(each.pk),
                "down": got.get("down", 0),
                "up": got.get("up", 0),
                "at": got.get("at"),
                "parallel": got.get("parallel") is True,
            },
            "outdated": outdated,
        }
    return {"rate": None, "outdated": outdated}


@database
def _kept(site: Site, computer: Computer, **fields) -> Speed:
    """Kept at the time it ended by this installation's clock, as all tests of a site are."""
    return Speed.objects.create(site=site, computer=computer, **fields)


async def tested(site: Site, account: str | None) -> Speed:
    """A test of the site's internet by its active router, kept with what it measured or why it
    failed; refused when no router has a WAN to test or its Ponistra OS is too old."""
    outdated = False
    for each in await _routers(site):
        actor = account if account is not None else await database(_account)(each)
        if not actor:
            continue
        status, _, answer = await link.requested(each, "POST", TEST, actor)
        if status in OLDER:
            outdated = True
            continue
        if status == 409:
            error = refusal(status, answer)
            if error == NO_WAN:
                continue
            raise Refused(409, error)
        if status != 200:
            return await _kept(
                site, each, at=timezone.now(), servers=[], error=refusal(status, answer)[:500]
            )
        got = json.loads(answer)
        return await _kept(
            site,
            each,
            at=timezone.now(),
            servers=got["servers"],
            down=float(got.get("down", 0)),
            up=float(got.get("up", 0)),
            latency=float(got.get("latency_ms", 0)),
        )
    raise Refused(409, "computer_outdated" if outdated else NO_WAN)


def measurements(site: Site | None = None) -> dict:
    tests = Speed.objects.filter(error="", servers__isnull=False)
    if site:
        tests = tests.filter(site=site)
    recent = (
        tests.annotate(
            position=Window(RowNumber(), partition_by="site", order_by=["-at", "-pk"]),
            peak_down=Window(Max("down"), partition_by="site"),
            peak_up=Window(Max("up"), partition_by="site"),
        )
        .filter(position__lte=30)
        .order_by("at", "pk")
    )
    results = {}
    for test in recent:
        series = results.setdefault(
            test.site_id, {"down": test.peak_down, "up": test.peak_up, "history": []}
        )
        series["history"].append({"at": test.at, "down": test.down, "up": test.up})
    return results


@database
def schedule(site: Site, enabled: bool) -> None:
    if type(enabled) is not bool:
        raise Refused(400, "invalid_json")
    if enabled:
        Site.objects.filter(pk=site.pk, daily_at=None).update(daily_at=timezone.now())
    else:
        Site.objects.filter(pk=site.pk).update(daily_at=None)


@database
def due():
    return list(Site.objects.filter(daily_at__lte=timezone.now()))


async def daily(site: Site) -> None:
    now = timezone.now()
    claimed = Site.objects.filter(pk=site.pk, daily_at=site.daily_at)
    if not site.daily_at or site.daily_at > now:
        return
    next_run = now + timedelta(days=1)
    if not await database(claimed.update)(daily_at=next_run):
        return
    try:
        await tested(site, None)
    except Refused:
        # A disconnected router or one awaiting an update has moved no test data.
        retry = Site.objects.filter(pk=site.pk, daily_at=next_run)
        await database(retry.update)(daily_at=now + timedelta(minutes=15))


async def follow() -> None:
    log = getLogger(__name__)
    while True:
        try:
            for site in await due():
                await daily(site)
        except Exception:
            log.exception("Daily internet measurement failed")
        await sleep(60)
