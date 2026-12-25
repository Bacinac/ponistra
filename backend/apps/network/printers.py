"""The sites' printers (F4-9): the devices of a site's network that answer IPP with a format a
document can be made into, found by asking each device with a fixed address, and a document
handed to one of them and followed until it is printed. A device once found a printer is
remembered, and one that stops answering is a fault until it answers again."""

import asyncio
import io
import logging
import re
import time
from dataclasses import dataclass
from datetime import timedelta

import pikepdf

from apps.core.api import Refused
from apps.core.asyncdb import database, waited
from apps.documents import ipp, raster

from .devices import Device, known
from .models import Printer as Remembered
from .models import Site

log = logging.getLogger(__name__)

PDF = "application/pdf"
# How long one look over the sites' devices stands before the next asks them again.
KEPT = 600
REACH = 1.0
ASKED = 5
FOLLOWED = 900
EVERY = 2
NAMED = re.compile(r"([0-9]+):([a-z0-9-]{1,63})")
URF_DPI = re.compile(r"RS([0-9]+(?:-[0-9]+)*)")
# What a printer's state reasons say, by the error a job ends with.
REASONS = {
    "media-empty": "printer_paper",
    "media-needed": "printer_paper",
    "media-jam": "printer_jam",
    "toner-empty": "printer_toner",
    "marker-supply-empty": "printer_toner",
    "door-open": "printer_open",
    "cover-open": "printer_open",
}


class Failed(Exception):
    """The printer did not print the job: `code` says why, for the reader."""

    def __init__(self, code: str, detail: str = ""):
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code


@dataclass(frozen=True)
class Made:
    """What a printer gets of a document: a format, the raster drawn for it, and whether it
    prints both sides of a sheet."""

    format: str
    raster: raster.Raster | None
    two_sided: bool


def _media(said: dict) -> tuple[str, float, float] | None:
    for name in (*(said.get("media-ready") or []), *(said.get("media-default") or [])):
        size = raster.media(name) if isinstance(name, str) else None
        if size:
            return name, *size
    return None


def made(said: dict) -> Made | None:
    """What a document becomes for a printer, from its attributes; None for one that takes
    nothing a document can be made into."""
    formats = said.get("document-format-supported") or []
    sides = "two-sided-long-edge" in (said.get("sides-supported") or [])
    if PDF in formats:
        return Made(PDF, None, sides)
    media = _media(said)
    if media is None:
        return None
    if raster.PWG in formats:
        types = said.get("pwg-raster-document-type-supported") or []
        dpis = [
            x if unit == ipp.DPI else round(x * 2.54)
            for x, y, unit in said.get("pwg-raster-document-resolution-supported") or []
            if x == y and unit in (ipp.DPI, ipp.DPCM)
        ]
        if dpis and ({"srgb_8", "sgray_8"} & set(types)):
            back = (said.get("pwg-raster-document-sheet-back") or ["normal"])[0]
            drawn = raster.Raster(raster.PWG, raster.resolution(dpis), "srgb_8" in types, *media)
            return Made(raster.PWG, drawn, sides and back == "normal")
    if raster.URF in formats:
        keys = said.get("urf-supported") or []
        dpis = [
            int(each)
            for key in keys
            if (found := URF_DPI.fullmatch(key))
            for each in found[1].split("-")
        ]
        if dpis and ({"SRGB24", "W8"} & set(keys)):
            drawn = raster.Raster(raster.URF, raster.resolution(dpis), "SRGB24" in keys, *media)
            return Made(raster.URF, drawn, False)
    return None


@dataclass(frozen=True)
class Printer:
    id: str
    title: str
    site: str
    address: str
    made: Made
    site_id: int
    mac: str


_seen: dict = {"key": None, "at": 0.0, "printers": []}


async def _reaches(address: str) -> bool:
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(address, ipp.PORT), REACH)
    except OSError, TimeoutError:
        return False
    writer.close()
    return True


async def _asked(device: Device) -> Printer | None:
    if not await _reaches(device.address):
        return None
    try:
        said = await waited(lambda: ipp.attributes(device.address, ASKED))
    except ipp.Unreached, ipp.Refused:
        return None
    found = made(said)
    if found is None:
        return None
    return Printer(
        f"{device.site}:{device.name}",
        device.title or device.name,
        device.site_name,
        device.address,
        found,
        device.site,
        device.mac,
    )


@database
def _remember(printers: list[Printer]) -> None:
    Remembered.objects.bulk_create(
        [Remembered(site_id=each.site_id, mac=each.mac) for each in printers],
        ignore_conflicts=True,
    )


async def listed() -> list[dict]:
    """The sites' printers a document can be printed on, by title."""
    devices = [each for each in await known() if each.address and each.name]
    key = sorted({(each.site, each.revision) for each in devices})
    if _seen["key"] != key or time.monotonic() - _seen["at"] > KEPT:
        answered = [each for each in await asyncio.gather(*map(_asked, devices)) if each]
        await _remember(answered)
        _seen.update(
            key=key,
            at=time.monotonic(),
            printers=sorted(answered, key=lambda each: each.title),
        )
    return [
        {"id": each.id, "title": each.title, "site": each.site, "two_sided": each.made.two_sided}
        for each in _seen["printers"]
    ]


def wanted(given) -> str:
    """The printer asked for, as `<site>:<device>`, among the sites' devices with an address."""
    found = NAMED.fullmatch(given) if isinstance(given, str) else None
    site = Site.objects.filter(pk=found[1]).only("model").first() if found else None
    if site is None or not any(
        isinstance(each, dict) and each.get("name") == found[2] and each.get("address")
        for each in site.model.get("devices") or []
    ):
        raise Refused(404, "printer_not_found")
    return given


def _address(printer: str) -> str:
    site, name = printer.split(":", 1)
    found = Site.objects.filter(pk=site).only("model").first()
    for each in found.model.get("devices") or [] if found else []:
        if isinstance(each, dict) and each.get("name") == name and each.get("address"):
            return each["address"]
    raise Failed("printer_not_found")


def _cut(pdf: bytes, first: int, last: int) -> tuple[bytes, int]:
    """The run of pages asked for, from `first` to `last` counted from one, and how many."""
    with pikepdf.open(io.BytesIO(pdf)) as document:
        count = len(document.pages)
        last = min(last, count)
        if first > last:
            raise Failed("no_pages")
        if first == 1 and last == count:
            return pdf, count
        del document.pages[last:]
        del document.pages[: first - 1]
        out = io.BytesIO()
        document.save(out)
        return out.getvalue(), last - first + 1


def _reason(address: str) -> str:
    try:
        reasons = ipp.attributes(address, ASKED).get("printer-state-reasons") or []
    except ipp.Unreached, ipp.Refused:
        return "printer_failed"
    for each in reasons:
        bare = re.sub(r"-(error|warning|report)$", "", str(each))
        if bare in REASONS:
            return REASONS[bare]
    return "printer_failed"


def _followed(address: str, job: int, user: str) -> None:
    until = time.monotonic() + FOLLOWED
    while True:
        try:
            state = (ipp.job(address, job, user).get("job-state") or [0])[0]
        except ipp.Refused as error:
            # A printer keeps no history of a job past its end.
            if error.status == ipp.NOT_FOUND:
                return
            raise Failed("printer_failed", str(error)) from error
        except ipp.Unreached as error:
            raise Failed("printer_unreachable", str(error)) from error
        if state == ipp.COMPLETED:
            return
        if state in (ipp.CANCELED, ipp.ABORTED) or time.monotonic() > until:
            raise Failed(_reason(address), f"job {job} in state {state}")
        time.sleep(EVERY)


def printed(
    printer: str,
    pdf: bytes,
    *,
    user: str,
    title: str,
    copies: int,
    first: int,
    last: int,
    two_sided: bool,
) -> int:
    """Prints the PDF's pages from `first` to `last` on the printer, `copies` times over, and
    waits until the printer has printed them; how many pages it was given."""
    address = _address(printer)
    try:
        found = made(ipp.attributes(address))
    except ipp.Unreached as error:
        raise Failed("printer_unreachable", str(error)) from error
    except ipp.Refused as error:
        raise Failed("printer_failed", str(error)) from error
    if found is None:
        raise Failed("printer_format")
    pdf, pages = _cut(pdf, first, last)
    sides = [(ipp.KEYWORD, "sides", "two-sided-long-edge")] if two_sided and found.two_sided else []
    if found.raster is None:
        data = pdf
        job = [*([(ipp.INTEGER, "copies", copies)] if copies > 1 else []), *sides]
    else:
        data = raster.rastered(pdf, found.raster, copies, bool(sides))
        job = sides
    try:
        sent = ipp.printed(address, data, format=found.format, user=user, title=title, job=job)
    except ipp.Unreached as error:
        raise Failed("printer_unreachable", str(error)) from error
    except ipp.Refused as error:
        raise Failed("printer_failed", str(error)) from error
    log.info("Printed %d pages ×%d on %s (%s) as job %d", pages, copies, printer, address, sent)
    _followed(address, sent, user)
    return pages * copies


SOURCE = "network_printers"
GRACE = timedelta(minutes=5)
WORDS = {
    "hr": {"printer_offline": "Pisač {name} ne javlja se na mreži."},
    "en": {"printer_offline": "The printer {name} does not answer on the network."},
}


@database
def _known_printers() -> tuple[list[Remembered], list[int]]:
    from apps.health.faults import administrators

    return list(Remembered.objects.all()), administrators()


@database
def _forget(gone: list[int]) -> None:
    Remembered.objects.filter(pk__in=gone).delete()


async def faults():
    """The remembered printers that do not answer, for `health`; looking over the sites' devices
    as the printing menu does finds new ones, and one no longer a device with an address is
    forgotten."""
    from apps.health.faults import CRITICAL, Fault

    await listed()
    devices = {(each.site, each.mac): each for each in await known() if each.address}
    remembered, told = await _known_printers()
    gone = [each.pk for each in remembered if (each.site_id, each.mac) not in devices]
    if gone:
        await _forget(gone)
    present = [
        (each, devices[each.site_id, each.mac])
        for each in remembered
        if (each.site_id, each.mac) in devices
    ]
    answers = await asyncio.gather(*(_reaches(device.address) for _, device in present))
    return [
        Fault(
            key=f"{device.site}/{device.mac}",
            kind="printer_offline",
            users=told,
            severity=CRITICAL,
            name=device.title or device.name,
            detail={"name": device.title or device.name},
            url=f"/computers/sites/{device.site}",
            grace=GRACE,
        )
        for (_, device), answered in zip(present, answers, strict=True)
        if not answered
    ]
