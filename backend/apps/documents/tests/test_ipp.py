from apps.documents import ipp


def test_a_request_reads_back_as_it_was_written():
    body = ipp.encoded(
        ipp.PRINT_JOB,
        7,
        [
            (
                ipp.OPERATION,
                [
                    (ipp.CHARSET, "attributes-charset", "utf-8"),
                    (ipp.KEYWORD, "requested-attributes", ["a", "b"]),
                    (ipp.BOOLEAN, "flag", True),
                    (ipp.RANGE, "page-ranges", (2, 5)),
                ],
            ),
            (ipp.JOB, [(ipp.INTEGER, "copies", 3)]),
        ],
    )
    read = ipp.decoded(body + b"%PDF")
    assert read.status == ipp.PRINT_JOB
    assert read.group(ipp.OPERATION) == {
        "attributes-charset": ["utf-8"],
        "requested-attributes": ["a", "b"],
        "flag": [True],
        "page-ranges": [(2, 5)],
    }
    assert read.group(ipp.JOB) == {"copies": [3]}
    assert read.group(ipp.PRINTER) == {}
    assert read.rest == b"%PDF"


def test_a_collections_members_are_left_out_and_a_resolution_read():
    def attribute(tag: int, name: str, value: bytes) -> bytes:
        return bytes([tag]) + len(name).to_bytes(2) + name.encode() + len(value).to_bytes(2) + value

    body = (
        bytes([2, 0, 0, 0, 0, 0, 0, 1, ipp.PRINTER])
        + attribute(ipp.BEGIN, "media-col-default", b"")
        + attribute(0x4A, "", b"media-size")
        + attribute(ipp.BEGIN, "", b"")
        + attribute(0x4A, "", b"x-dimension")
        + attribute(ipp.INTEGER, "", (21000).to_bytes(4))
        + attribute(ipp.END_COLLECTION, "", b"")
        + attribute(ipp.END_COLLECTION, "", b"")
        + attribute(
            ipp.RESOLUTION, "printer-resolution-default", bytes.fromhex("0000012c0000012c03")
        )
        + bytes([ipp.END])
    )
    assert ipp.decoded(body).group(ipp.PRINTER) == {
        "printer-resolution-default": [(300, 300, ipp.DPI)]
    }
