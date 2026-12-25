import io
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pikepdf
import pytest
from asgiref.sync import async_to_sync

from apps.core.api import Refused
from apps.documents import ipp, raster
from apps.documents.tests.unrastered import urf
from apps.network import printers
from apps.network.models import Printer, Site
from apps.push import notices

pytestmark = pytest.mark.django_db(transaction=True)

URF_PRINTER = {
    "printer-make-and-model": ["HP Laser MFP 137fnw"],
    "printer-state-reasons": ["none"],
    "document-format-supported": ["application/octet-stream", "image/urf", "application/PCLm"],
    "sides-supported": ["one-sided"],
    "media-ready": ["iso_a4_210x297mm"],
    "urf-supported": ["CP255", "RS300", "V1.5", "W8"],
}
PDF_PRINTER = {
    "document-format-supported": ["application/pdf", "image/pwg-raster"],
    "sides-supported": ["one-sided", "two-sided-long-edge"],
}
MAC = "aa:00:00:00:00:01"
TAGS = {"job-state": ipp.ENUM, "job-id": ipp.INTEGER}


def _pdf(pages: int, landscape: int = 0) -> bytes:
    document = pikepdf.new()
    for index in range(pages):
        document.add_blank_page(page_size=(842, 595) if index < landscape else (595, 842))
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


class Fake:
    """A printer on the loopback: what it says of itself, the jobs it was given and how each
    ends."""

    def __init__(self):
        self.said = dict(URF_PRINTER)
        self.jobs: list[ipp.Answer] = []
        self.states = [ipp.COMPLETED]
        self.asked = 0


def _attributes(given: dict) -> list[tuple]:
    out = []
    for name, values in given.items():
        tag = TAGS.get(name, ipp.KEYWORD)
        out.append((tag, name, list(values)))
    return out


@pytest.fixture
def printer(monkeypatch):
    fake = Fake()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            asked = ipp.decoded(self.rfile.read(int(self.headers["Content-Length"])))
            groups = [(ipp.OPERATION, [(ipp.CHARSET, "attributes-charset", "utf-8")])]
            status = 0
            if asked.status == ipp.GET_PRINTER_ATTRIBUTES:
                fake.asked += 1
                groups.append((ipp.PRINTER, _attributes(fake.said)))
            elif asked.status == ipp.PRINT_JOB:
                fake.jobs.append(asked)
                groups.append((ipp.JOB, _attributes({"job-id": [len(fake.jobs)]})))
            elif asked.status == ipp.GET_JOB_ATTRIBUTES:
                state = fake.states.pop(0) if fake.states else None
                if state is None:
                    status = ipp.NOT_FOUND
                else:
                    groups.append((ipp.JOB, _attributes({"job-state": [state]})))
            body = ipp.encoded(status, 1, groups)
            self.send_response(200)
            self.send_header("Content-Type", "application/ipp")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(ipp, "PORT", server.server_address[1])
    monkeypatch.setattr(printers, "EVERY", 0)
    monkeypatch.setitem(printers._seen, "key", None)
    yield fake
    server.shutdown()


@pytest.fixture
def site():
    return Site.objects.create(
        name="Home",
        model={
            "devices": [
                {"name": "printer", "title": "Printer", "mac": MAC, "address": "127.0.0.1"},
                {"name": "tv", "title": "TV", "mac": "aa:00:00:00:00:02", "address": "127.0.0.2"},
                {"name": "phone", "title": "Phone", "mac": "aa:00:00:00:00:03", "address": ""},
            ]
        },
    )


def test_a_printer_gets_a_pdf_or_the_raster_it_takes():
    assert printers.made(PDF_PRINTER) == printers.Made(printers.PDF, None, True)
    found = printers.made(URF_PRINTER)
    assert found.format == raster.URF and not found.two_sided
    assert (found.raster.dpi, found.raster.colour, found.raster.media) == (
        300,
        False,
        "iso_a4_210x297mm",
    )
    pwg = printers.made(
        {
            "document-format-supported": ["image/pwg-raster"],
            "sides-supported": ["two-sided-long-edge"],
            "media-default": ["na_letter_8.5x11in"],
            "pwg-raster-document-resolution-supported": [(150, 150, ipp.DPI), (600, 600, ipp.DPI)],
            "pwg-raster-document-type-supported": ["black_1", "sgray_8", "srgb_8"],
            "pwg-raster-document-sheet-back": ["normal"],
        }
    )
    assert pwg.format == raster.PWG and pwg.two_sided
    assert (pwg.raster.dpi, pwg.raster.colour, pwg.raster.width, pwg.raster.height) == (
        600,
        True,
        612,
        792,
    )
    assert printers.made({"document-format-supported": ["application/PCLm"]}) is None
    assert printers.made({**URF_PRINTER, "media-ready": []}) is None


def test_the_sites_printers_are_the_devices_that_answer_ipp(printer, site):
    found = async_to_sync(printers.listed)()
    assert found == [
        {"id": f"{site.pk}:printer", "title": "Printer", "site": "Home", "two_sided": False}
    ]
    assert async_to_sync(printers.listed)() == found
    assert printer.asked == 1


def test_a_printer_that_stops_answering_is_a_fault_until_it_answers(printer, site, monkeypatch):
    monkeypatch.setattr("apps.health.faults.administrators", lambda: [1])
    assert async_to_sync(printers.faults)() == []
    assert list(Printer.objects.values_list("site", "mac")) == [(site.pk, MAC)]
    answering = ipp.PORT
    monkeypatch.setattr(ipp, "PORT", 9)
    [fault] = async_to_sync(printers.faults)()
    assert (fault.key, fault.kind, fault.severity, fault.name, list(fault.users), fault.url) == (
        f"{site.pk}/{MAC}",
        "printer_offline",
        "critical",
        "Printer",
        [1],
        f"/computers/sites/{site.pk}",
    )
    assert [
        notices.wrong(printers.SOURCE, fault.kind, fault.detail, each) for each in "hr en".split()
    ] == [
        "Pisač Printer ne javlja se na mreži.",
        "The printer Printer does not answer on the network.",
    ]
    monkeypatch.setattr(ipp, "PORT", answering)
    assert async_to_sync(printers.faults)() == []
    # The device is taken off the site's network: the printer is forgotten.
    site.model["devices"] = site.model["devices"][1:]
    site.save()
    assert async_to_sync(printers.faults)() == []
    assert not Printer.objects.exists()


def test_a_printer_is_asked_for_by_a_device_with_an_address(site):
    assert printers.wanted(f"{site.pk}:printer") == f"{site.pk}:printer"
    for given in (f"{site.pk}:phone", f"{site.pk}:nas", f"{site.pk + 1}:printer", "printer", 3):
        with pytest.raises(Refused) as refused:
            printers.wanted(given)
        assert refused.value.error == "printer_not_found"


def test_a_raster_printer_gets_the_pages_asked_for_copies_times_and_is_followed(printer, site):
    printer.states = [ipp.PROCESSING, ipp.COMPLETED]
    pages = printers.printed(
        f"{site.pk}:printer",
        _pdf(4, landscape=2),
        user="Ivo",
        title="Ponuda",
        copies=2,
        first=2,
        last=3,
        two_sided=True,
    )
    assert pages == 4
    (job,) = printer.jobs
    operation = job.group(ipp.OPERATION)
    assert operation["document-format"] == [raster.URF]
    assert (operation["job-name"], operation["requesting-user-name"]) == (["Ponuda"], ["Ivo"])
    assert job.group(ipp.JOB) == {}
    drawn = urf(job.rest)
    assert len(drawn) == 4
    header, pixels = drawn[0]
    assert header[:4] == (8, 0, 1, 4)
    assert (header[6], header[7], header[8]) == (2480, 3508, 300)
    assert set(pixels) == {255}
    assert printer.states == []


def test_a_pdf_printer_gets_the_pdf_with_copies_and_sides(printer, site):
    printer.said = PDF_PRINTER
    printers.printed(
        f"{site.pk}:printer",
        _pdf(5),
        user="Ivo",
        title="Ponuda",
        copies=3,
        first=4,
        last=9,
        two_sided=True,
    )
    (job,) = printer.jobs
    assert job.group(ipp.OPERATION)["document-format"] == [printers.PDF]
    assert job.group(ipp.JOB) == {"copies": [3], "sides": ["two-sided-long-edge"]}
    with pikepdf.open(io.BytesIO(job.rest)) as sent:
        assert len(sent.pages) == 2


def test_a_job_the_printer_forgets_after_it_ends_is_printed(printer, site):
    printer.states = []
    assert (
        printers.printed(
            f"{site.pk}:printer",
            _pdf(1),
            user="",
            title="",
            copies=1,
            first=1,
            last=1,
            two_sided=False,
        )
        == 1
    )


@pytest.mark.parametrize(
    ("reasons", "code"),
    [
        (["media-empty-error"], "printer_paper"),
        (["toner-empty-warning"], "printer_toner"),
        (["none"], "printer_failed"),
    ],
)
def test_an_aborted_job_says_what_the_printer_lacks(printer, site, reasons, code):
    printer.said = {**URF_PRINTER, "printer-state-reasons": reasons}
    printer.states = [ipp.ABORTED]
    with pytest.raises(printers.Failed) as failed:
        printers.printed(
            f"{site.pk}:printer",
            _pdf(1),
            user="",
            title="",
            copies=1,
            first=1,
            last=1,
            two_sided=False,
        )
    assert failed.value.code == code


def test_pages_past_the_end_and_a_printer_away_fail(printer, site, monkeypatch):
    with pytest.raises(printers.Failed) as failed:
        printers.printed(
            f"{site.pk}:printer",
            _pdf(2),
            user="",
            title="",
            copies=1,
            first=3,
            last=5,
            two_sided=False,
        )
    assert failed.value.code == "no_pages"
    monkeypatch.setattr(ipp, "PORT", 9)
    with pytest.raises(printers.Failed) as failed:
        printers.printed(
            f"{site.pk}:printer",
            _pdf(1),
            user="",
            title="",
            copies=1,
            first=1,
            last=1,
            two_sided=False,
        )
    assert failed.value.code == "printer_unreachable"


def test_an_unreached_device_is_no_printer(monkeypatch, site):
    monkeypatch.setattr(ipp, "PORT", 9)
    monkeypatch.setitem(printers._seen, "key", None)
    assert async_to_sync(printers.listed)() == []
