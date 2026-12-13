"""The installation watched while it runs (U7), as a source of `faults`: every few minutes the same
checks an administrator reads on the health page, and a problem that holds is written to the
journal and told to the administrators, rather than found later in the log."""

import asyncio
from collections.abc import Callable
from datetime import timedelta

from django.db.models import QuerySet
from django.utils import timezone

from apps.actions.models import ActionRun, RunItem
from apps.backups import backups, offsite, standby
from apps.identity.models import Provider
from apps.jobs.models import Job
from apps.push import telegram
from apps.search import extraction, ocr
from apps.search.models import BlobText, PdfOcr

from . import beacon, faults, views
from .faults import CRITICAL, WARNING, Fault, Held

EVERY = timedelta(minutes=5)
# A queue stalls when it has work waiting and none of it finished for this long.
STALL = timedelta(hours=1)
# How long a problem holds before the administrators hear of it: a service restarting or a
# queue between two long items is not one, nor snapshots waiting for the base an update takes.
GRACE = {
    "service": timedelta(minutes=10),
    "queue": STALL,
    "snapshots": timedelta(hours=1),
    "archive": timedelta(hours=1),
    "standby": timedelta(minutes=10),
    "replaced": timedelta(minutes=10),
    "address": timedelta(minutes=2),
    # A standby being updated is on another release, and its report is SILENT only after 3 min.
    "takeover": timedelta(minutes=10),
    "source": timedelta(hours=2),
    "telegram": timedelta(minutes=10),
}
# Data without its copy, or the installation out of reach.
GRAVE = {"disk", "snapshots", "snapshot", "repository", "archive", "offsite", "standby", "address"}
WORDS = {
    "hr": {
        "disk": "Disk je gotovo pun",
        "snapshots": "Snimke kasne",
        "snapshot": "Sigurnosna kopija nije uspjela: {error}",
        "repository": "Spremište sigurnosnih kopija je oštećeno: {error}",
        "archive": "Arhiviranje izmjena baze kasni",
        "offsite": "Kopija izvan poslužitelja kasni",
        "standby": "Pričuvna instalacija zaostaje",
        "replaced": "Stara glavna instalacija čeka da postane pričuvna",
        "address": "Adresa instalacije nije na glavnoj",
        "takeover": "Pričuvna instalacija ne bi preuzela sama",
        "source": "Izvor korisnika se ne može pročitati: {name}",
        "telegram": "Telegram ne prima poruke: {error}",
        "service:converter": "Ne odgovara: pretvarač dokumenata",
        "service:printer": "Ne odgovara: ispis u PDF",
        "service:ocr": "Ne odgovara: prepoznavanje teksta",
        "service:meetings": "Ne odgovara: sastanci",
        "service:relay": "Ne odgovara: relej sastanaka",
        "service:outside": "Ne odgovara: sastanci izvan lokalne mreže",
        "service:dns": "Ne odgovara: DNS zapisi javne adrese",
        "queue:jobs": "Red stoji: poslovi",
        "queue:ocr": "Red stoji: prepoznavanje teksta",
        "queue:text": "Red stoji: čitanje teksta datoteka",
        "queue:batches": "Red stoji: skupne radnje",
    },
    "en": {
        "disk": "A disk is almost full",
        "snapshots": "Snapshots are late",
        "snapshot": "The snapshot failed: {error}",
        "repository": "The snapshots repository is damaged: {error}",
        "archive": "Archiving the database's changes is late",
        "offsite": "The off-site copy is late",
        "standby": "The standby installation is behind",
        "replaced": "The old primary waits to become the standby",
        "address": "The installation's address is not on the primary",
        "takeover": "The standby installation would not take over by itself",
        "source": "The user source cannot be read: {name}",
        "telegram": "Telegram does not take messages: {error}",
        "service:converter": "Not answering: document converter",
        "service:printer": "Not answering: PDF printing",
        "service:ocr": "Not answering: text recognition",
        "service:meetings": "Not answering: meetings",
        "service:relay": "Not answering: meeting relay",
        "service:outside": "Not answering: meetings from outside the local network",
        "service:dns": "Not answering: DNS records of the public address",
        "queue:jobs": "Queue stalled: jobs",
        "queue:ocr": "Queue stalled: text recognition",
        "queue:text": "Queue stalled: reading the text of files",
        "queue:batches": "Queue stalled: batch actions",
    },
}
# The least share of a disk left free.
FREE = 0.1

QUEUES: dict[str, tuple[Callable[[], QuerySet], Callable[[], QuerySet]]] = {
    "jobs": (
        lambda: Job.objects.filter(state=Job.State.WAITING),
        lambda: Job.objects.filter(finished_at__gte=timezone.now() - STALL),
    ),
    "ocr": (
        ocr.waiting,
        lambda: PdfOcr.objects.filter(finished_at__gte=timezone.now() - STALL),
    ),
    "text": (
        extraction.waiting,
        lambda: BlobText.objects.filter(extracted_at__gte=timezone.now() - STALL),
    ),
    "batches": (
        lambda: RunItem.objects.filter(
            state=RunItem.State.WAITING, run__state=ActionRun.State.RUNNING
        ),
        lambda: RunItem.objects.filter(finished_at__gte=timezone.now() - STALL),
    ),
}


def found() -> dict[str, dict]:
    """What is wrong now, by its key, with what the administrator is told of it."""
    problems: dict[str, dict] = {}
    for name, answers in views.services().items():
        if not answers:
            problems[f"service:{name}"] = {}
    local = views.snapshots()
    if local["late"]:
        problems["snapshots"] = {"error": local.get("error", "")}
    problems.update(backups.troubles(local.get("newest")))
    archived = views.archive()
    if archived["late"]:
        problems["archive"] = {"error": archived["error"]}
    setting = offsite.describe(offsite.offsite(), local.get("newest"))
    if setting is not None and (setting["late"] or setting["lost"]):
        problems["offsite"] = {"error": setting["error"]}
    following = standby.state()
    if following is not None and following["problem"] == "replaced":
        problems["replaced"] = {}
    elif following is not None and following["problem"]:
        problems["standby"] = {"error": following["problem"]}
    if following is not None and following["address"] and following["address"]["problem"]:
        problems["address"] = {"error": following["address"]["problem"]}
    unready = following.get("takeover") if following is not None else None
    # Without witnesses the standby is promoted by hand, as the pair was set up to be.
    if unready is not None and unready["problem"] not in ("", "closed", "no_witnesses"):
        problems["takeover"] = {"error": unready["problem"]}
    for disk in views.disks():
        if disk["free"] < disk["total"] * FREE:
            problems[f"disk:{'+'.join(disk['holds'])}"] = {
                "free": disk["free"],
                "total": disk["total"],
            }
    for name, (waiting, finished) in QUEUES.items():
        if waiting().exists() and not finished().exists():
            problems[f"queue:{name}"] = {}
    for source in Provider.objects.filter(enabled=True).exclude(error=""):
        problems[f"source:{source.name}"] = {"error": source.error}
    outside = telegram.setting()
    if outside.on and outside.error:
        problems["telegram"] = {"error": outside.error}
    return problems


def grace(key: str) -> timedelta:
    return GRACE.get(key.split(":")[0], timedelta(0))


def _fault(key: str, detail: dict, told: list[int]) -> Fault:
    part, _, name = key.partition(":")
    since = detail.pop("since", None)
    return Fault(
        key,
        kind=key if key in WORDS["hr"] else part,
        users=told,
        severity=CRITICAL if part in GRAVE else WARNING,
        detail={"name": name, **detail} if part == "source" else detail,
        url="/computers/alarms" if part == "telegram" else "/health",
        since=since,
        grace=grace(key),
    )


def read() -> list[Fault | Held]:
    # A primary that sees neither its witnesses nor its standby takes no writes, a fault's among
    # them: what is known stays as it is until Postgres is open again.
    if standby.peer() is not None and standby.shut():
        return [Held()]
    told = faults.administrators()
    return [_fault(key, detail, told) for key, detail in found().items()]


async def watch() -> None:
    """Every source of faults read, what is critical sent to Telegram, and the outside monitor
    called while the reading goes."""
    async with asyncio.TaskGroup() as group:
        group.create_task(faults.follow())
        group.create_task(telegram.deliver())
        group.create_task(beacon.follow())
