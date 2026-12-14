"""A PDF's pages drawn for a printer that takes no PDF: PWG Raster (PWG 5102.4), which every IPP
Everywhere printer takes, or Apple Raster (URF), which AirPrint printers take. Both run-length
code each line the same way; they differ in their headers."""

import io
import re
import struct
from collections.abc import Iterator
from dataclasses import dataclass

import pypdfium2 as pdfium
from PIL import Image

PWG = "image/pwg-raster"
URF = "image/urf"
SIZE = re.compile(r"_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(mm|in)$")
# A pixel run: one pixel and its repeats, matched pixel by pixel from the line's start.
RUNS = {1: re.compile(rb"(.)\1*", re.DOTALL), 3: re.compile(rb"(...)\1*", re.DOTALL)}
WANTED_DPI = 300
SGRAY, SRGB = 18, 19


@dataclass(frozen=True)
class Raster:
    """What the pages are drawn as: the format, dots per inch, colour or grey, and the media's
    size in points with its self-describing name."""

    format: str
    dpi: int
    colour: bool
    media: str
    width: float
    height: float

    @property
    def pixel(self) -> int:
        return 3 if self.colour else 1


def media(name: str) -> tuple[float, float] | None:
    """A self-describing media name's size in points, as `iso_a4_210x297mm`."""
    found = SIZE.search(name)
    if found is None:
        return None
    per = 72 / 25.4 if found[3] == "mm" else 72
    return float(found[1]) * per, float(found[2]) * per


def resolution(supported: list[int]) -> int:
    """The finest work worth sending: 300 dpi or the nearest above it, else the finest offered."""
    above = [each for each in supported if each >= WANTED_DPI]
    return min(above) if above else max(supported)


def _line(line: bytes, pixel: int) -> bytes:
    out = bytearray()
    single: list[bytes] = []

    def flush() -> None:
        for at in range(0, len(single), 128):
            chunk = single[at : at + 128]
            out.append(0 if len(chunk) == 1 else 257 - len(chunk))
            out.extend(b"".join(chunk))
        single.clear()

    for run in RUNS[pixel].finditer(line):
        count = (run.end() - run.start()) // pixel
        if count == 1:
            single.append(run[1])
            continue
        flush()
        while count:
            taken = min(count, 128)
            out.append(taken - 1)
            out.extend(run[1])
            count -= taken
    flush()
    return bytes(out)


def packed(data: bytes, width: int, pixel: int) -> bytes:
    """A page's pixels, line after line, each line once with how often it repeats."""
    stride = width * pixel
    out = bytearray()
    at, end = 0, len(data)
    while at < end:
        line = data[at : at + stride]
        repeats = 0
        while (
            repeats < 255
            and data[at + stride * (repeats + 1) : at + stride * (repeats + 2)] == line
        ):
            repeats += 1
        out.append(repeats)
        out.extend(_line(line, pixel))
        at += stride * (repeats + 1)
    return bytes(out)


def _drawn(page: pdfium.PdfPage, raster: Raster) -> Image.Image:
    """The page fitted on the media at the raster's resolution, turned to the media's way, on
    white."""
    width = round(raster.width / 72 * raster.dpi)
    height = round(raster.height / 72 * raster.dpi)
    page_width, page_height = page.get_size()
    turned = (page_width > page_height) != (width > height)
    if turned:
        page_width, page_height = page_height, page_width
    scale = min(width / page_width, height / page_height)
    drawn = page.render(
        scale=scale,
        rotation=90 if turned else 0,
        grayscale=not raster.colour,
        fill_color=(255, 255, 255, 255),
    ).to_pil()
    drawn = drawn.convert("RGB" if raster.colour else "L")
    sheet = Image.new(drawn.mode, (width, height), "white")
    sheet.paste(drawn, ((width - drawn.width) // 2, (height - drawn.height) // 2))
    return sheet


def _pwg_header(raster: Raster, width: int, height: int, pages: int, two_sided: bool) -> bytes:
    header = bytearray(1796)
    header[0:9] = b"PwgRaster"

    def put(at: int, value: int) -> None:
        header[at : at + 4] = struct.pack(">I", value)

    put(272, int(two_sided))
    put(276, raster.dpi)
    put(280, raster.dpi)
    put(352, round(raster.width))
    put(356, round(raster.height))
    put(372, width)
    put(376, height)
    put(384, 8)
    put(388, 8 * raster.pixel)
    put(392, width * raster.pixel)
    put(400, SRGB if raster.colour else SGRAY)
    put(420, raster.pixel)
    put(452, pages)
    put(456, 1)
    put(460, 1)
    put(472, width)
    put(476, height)
    put(480, 0xFFFFFF)
    name = raster.media.encode()[:63]
    header[1732 : 1732 + len(name)] = name
    return bytes(header)


def _urf_header(raster: Raster, width: int, height: int) -> bytes:
    return struct.pack(
        ">BBBBIIIIIII",
        8 * raster.pixel,
        1 if raster.colour else 0,
        1,
        4,
        0,
        0,
        width,
        height,
        raster.dpi,
        0,
        0,
    )


def _pages(pdf: bytes, raster: Raster) -> Iterator[tuple[int, int, bytes]]:
    document = pdfium.PdfDocument(io.BytesIO(pdf))
    try:
        for index in range(len(document)):
            sheet = _drawn(document[index], raster)
            yield sheet.width, sheet.height, packed(sheet.tobytes(), sheet.width, raster.pixel)
    finally:
        document.close()


def rastered(pdf: bytes, raster: Raster, copies: int = 1, two_sided: bool = False) -> bytes:
    """The PDF's pages as the raster's format, the whole run of pages `copies` times over."""
    pages = list(_pages(pdf, raster))
    total = len(pages) * copies
    out = bytearray(b"RaS2" if raster.format == PWG else b"UNIRAST\x00" + struct.pack(">I", total))
    for _ in range(copies):
        for width, height, data in pages:
            if raster.format == PWG:
                out += _pwg_header(raster, width, height, total, two_sided)
            else:
                out += _urf_header(raster, width, height)
            out += data
    return bytes(out)
