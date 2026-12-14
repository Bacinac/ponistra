"""Reading back what `raster` codes, for the tests: each page's header and pixels."""

import struct


def lines(data: bytes, at: int, width: int, height: int, pixel: int) -> tuple[bytes, int]:
    out = bytearray()
    while len(out) < width * height * pixel:
        repeats = data[at] + 1
        at += 1
        line = bytearray()
        while len(line) < width * pixel:
            code = data[at]
            at += 1
            if code < 128:
                line += data[at : at + pixel] * (code + 1)
                at += pixel
            else:
                count = (257 - code) * pixel
                line += data[at : at + count]
                at += count
        assert len(line) == width * pixel
        out += bytes(line) * repeats
    return bytes(out), at


def urf(data: bytes) -> list[tuple[tuple, bytes]]:
    assert data[:8] == b"UNIRAST\x00"
    count = struct.unpack(">I", data[8:12])[0]
    at, pages = 12, []
    for _ in range(count):
        header = struct.unpack(">BBBBIIIIIII", data[at : at + 32])
        at += 32
        pixel = header[0] // 8
        pixels, at = lines(data, at, header[6], header[7], pixel)
        pages.append((header, pixels))
    assert at == len(data)
    return pages


def pwg(data: bytes) -> list[tuple[dict, bytes]]:
    assert data[:4] == b"RaS2"
    at, pages = 4, []
    while at < len(data):
        header = data[at : at + 1796]
        at += 1796

        def get(offset: int, header: bytes = header) -> int:
            return struct.unpack(">I", header[offset : offset + 4])[0]

        said = {
            "class": header[:64].rstrip(b"\0"),
            "duplex": get(272),
            "dpi": (get(276), get(280)),
            "size": (get(352), get(356)),
            "width": get(372),
            "height": get(376),
            "bits": (get(384), get(388)),
            "line": get(392),
            "space": get(400),
            "colours": get(420),
            "total": get(452),
            "name": header[1732:1796].rstrip(b"\0"),
        }
        pixels, at = lines(data, at, said["width"], said["height"], said["bits"][1] // 8)
        pages.append((said, pixels))
    return pages
