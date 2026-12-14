import io
import random

import pikepdf
import pytest

from apps.documents import raster

from .unrastered import lines, pwg, urf

A4 = raster.Raster(raster.URF, 100, False, "iso_a4_210x297mm", *raster.media("iso_a4_210x297mm"))


def _pdf(*sizes: tuple[float, float]) -> bytes:
    document = pikepdf.new()
    for size in sizes:
        document.add_blank_page(page_size=size)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


@pytest.mark.parametrize("pixel", [1, 3])
def test_lines_pack_and_unpack_alike(pixel):
    chance = random.Random(7)
    width, rows = 300, []
    for row in range(600):
        if row % 3 == 0 and rows:
            rows.append(rows[-1])
            continue
        kind = row % 4
        if kind == 0:
            line = bytes([255]) * width * pixel
        elif kind == 1:
            line = bytes(chance.randrange(256) for _ in range(width * pixel))
        else:
            line = b"".join(
                bytes(chance.randrange(256) for _ in range(pixel)) * chance.randrange(1, 200)
                for _ in range(width)
            )[: width * pixel]
        rows.append(line)
    rows += [rows[0]] * 400
    data = b"".join(rows)
    coded = raster.packed(data, width, pixel)
    assert lines(coded, 0, width, len(rows), pixel) == (data, len(coded))
    assert len(raster.packed(bytes([255]) * width * 1000, width, 1)) == 4 * 7


def test_media_and_resolution():
    assert raster.media("na_letter_8.5x11in") == (612, 792)
    assert raster.media("iso_a4_210x297mm") == pytest.approx((595.28, 841.89), abs=0.01)
    assert raster.media("custom") is None
    assert raster.resolution([150, 300, 600]) == 300
    assert raster.resolution([360, 720]) == 360
    assert raster.resolution([150, 200]) == 200


def test_urf_draws_every_page_on_the_media_its_way_round():
    drawn = urf(raster.rastered(_pdf((595, 842), (842, 595)), A4, copies=2))
    assert len(drawn) == 4
    for header, pixels in drawn:
        assert header[:4] == (8, 0, 1, 4)
        assert (header[6], header[7], header[8]) == (827, 1169, 100)
        assert set(pixels) == {255}


def test_pwg_heads_each_page_for_the_printer():
    colour = raster.Raster(raster.PWG, 100, True, "na_letter_8.5x11in", 612, 792)
    drawn = pwg(raster.rastered(_pdf((612, 792)), colour, copies=3, two_sided=True))
    assert len(drawn) == 3
    said, pixels = drawn[0]
    assert said == {
        "class": b"PwgRaster",
        "duplex": 1,
        "dpi": (100, 100),
        "size": (612, 792),
        "width": 850,
        "height": 1100,
        "bits": (8, 24),
        "line": 2550,
        "space": raster.SRGB,
        "colours": 3,
        "total": 3,
        "name": b"na_letter_8.5x11in",
    }
    assert set(pixels) == {255}
