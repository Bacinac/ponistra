"""IPP (RFC 8010, 8011) as far as printing a PDF on a driverless printer takes it: asking the
printer what it takes and how it is, handing it a job and following the job to its end."""

import http.client
import struct
from dataclasses import dataclass, field

from apps.core.asyncdb import released

PORT = 631
PATH = "/ipp/print"
TIMEOUT = 20

PRINT_JOB = 0x0002
GET_JOB_ATTRIBUTES = 0x0009
GET_PRINTER_ATTRIBUTES = 0x000B

OPERATION, JOB, END, PRINTER = 0x01, 0x02, 0x03, 0x04
INTEGER, BOOLEAN, ENUM = 0x21, 0x22, 0x23
RESOLUTION, RANGE, BEGIN, END_COLLECTION = 0x32, 0x33, 0x34, 0x37
DPI, DPCM = 3, 4
TEXT, NAME, KEYWORD, URI, CHARSET, LANGUAGE, MIME = 0x41, 0x42, 0x44, 0x45, 0x47, 0x48, 0x49

NOT_FOUND = 0x0406

# Job states (RFC 8011 5.3.7).
PENDING, HELD, PROCESSING, STOPPED, CANCELED, ABORTED, COMPLETED = 3, 4, 5, 6, 7, 8, 9


class Unreached(Exception):
    """The printer did not answer as a printer does."""


class Refused(Exception):
    """The printer answered with a status that is no success."""

    def __init__(self, status: int):
        super().__init__(f"IPP status 0x{status:04x}")
        self.status = status


@dataclass
class Answer:
    status: int
    groups: list[tuple[int, dict[str, list]]] = field(default_factory=list)
    # What follows the attributes: a request's document.
    rest: bytes = b""

    def group(self, tag: int) -> dict[str, list]:
        """The first group of attributes of that tag, empty without one."""
        return next((attributes for each, attributes in self.groups if each == tag), {})


def _value(tag: int, value) -> bytes:
    if tag in (INTEGER, ENUM):
        return struct.pack(">i", value)
    if tag == BOOLEAN:
        return b"\x01" if value else b"\x00"
    if tag == RANGE:
        return struct.pack(">ii", *value)
    return value.encode()


def encoded(operation: int, request: int, groups: list[tuple[int, list[tuple]]]) -> bytes:
    """A request: each group a tag with its attributes as (value tag, name, value or values)."""
    out = bytearray(struct.pack(">BBHI", 2, 0, operation, request))
    for tag, attributes in groups:
        out.append(tag)
        for value_tag, name, value in attributes:
            values = value if isinstance(value, list) else [value]
            for index, each in enumerate(values):
                given = b"" if index else name.encode()
                raw = _value(value_tag, each)
                out += struct.pack(">BH", value_tag, len(given)) + given
                out += struct.pack(">H", len(raw)) + raw
    out.append(END)
    return bytes(out)


def _decoded_value(tag: int, raw: bytes):
    if tag in (INTEGER, ENUM) and len(raw) == 4:
        return struct.unpack(">i", raw)[0]
    if tag == BOOLEAN and len(raw) == 1:
        return raw != b"\x00"
    if tag == RANGE and len(raw) == 8:
        return struct.unpack(">ii", raw)
    if tag == RESOLUTION and len(raw) == 9:
        return struct.unpack(">iib", raw)
    if 0x40 <= tag <= 0x5F:
        return raw.decode(errors="replace")
    return raw


def decoded(data: bytes) -> Answer:
    """A response's status and its groups of attributes; a collection's members are left out."""
    if len(data) < 9:
        raise Unreached(f"an IPP answer of {len(data)} bytes")
    answer = Answer(struct.unpack(">H", data[2:4])[0])
    at, attributes, name, depth = 8, None, "", 0
    try:
        while at < len(data):
            tag = data[at]
            at += 1
            if tag == END:
                answer.rest = data[at:]
                break
            if tag < 0x10:
                attributes = {}
                answer.groups.append((tag, attributes))
                continue
            size = struct.unpack(">H", data[at : at + 2])[0]
            given = data[at + 2 : at + 2 + size].decode(errors="replace")
            at += 2 + size
            size = struct.unpack(">H", data[at : at + 2])[0]
            raw = data[at + 2 : at + 2 + size]
            at += 2 + size
            if tag == BEGIN:
                depth += 1
                if depth == 1 and given:
                    name = given
                continue
            if tag == END_COLLECTION:
                depth -= 1
                continue
            if depth or attributes is None:
                continue
            if given:
                name = given
                attributes[name] = []
            if tag >= 0x20:
                attributes.setdefault(name, []).append(_decoded_value(tag, raw))
    except struct.error as error:
        raise Unreached("a cut IPP answer") from error
    return answer


def uri(address: str) -> str:
    return f"ipp://{address}:{PORT}{PATH}"


def _operation(address: str, user: str = "") -> list[tuple]:
    attributes = [
        (CHARSET, "attributes-charset", "utf-8"),
        (LANGUAGE, "attributes-natural-language", "en"),
        (URI, "printer-uri", uri(address)),
    ]
    if user:
        attributes.append((NAME, "requesting-user-name", user[:255]))
    return attributes


def requested(address: str, body: bytes, timeout: float = TIMEOUT) -> Answer:
    released()
    connection = http.client.HTTPConnection(address, PORT, timeout=timeout)
    try:
        connection.request("POST", PATH, body, {"Content-Type": "application/ipp"})
        response = connection.getresponse()
        data = response.read()
    except (OSError, http.client.HTTPException) as error:
        raise Unreached(str(error) or type(error).__name__) from error
    finally:
        connection.close()
    if response.status != 200 or not response.getheader("Content-Type", "").startswith(
        "application/ipp"
    ):
        raise Unreached(f"HTTP {response.status}")
    answer = decoded(data)
    if answer.status >= 0x0100:
        raise Refused(answer.status)
    return answer


WANTED = [
    "printer-make-and-model",
    "printer-state-reasons",
    "document-format-supported",
    "sides-supported",
    "media-ready",
    "media-default",
    "pwg-raster-document-resolution-supported",
    "pwg-raster-document-type-supported",
    "pwg-raster-document-sheet-back",
    "urf-supported",
]


def attributes(address: str, timeout: float = TIMEOUT) -> dict[str, list]:
    """What the printer says of itself: its model, state, and what a job may ask of it."""
    body = encoded(
        GET_PRINTER_ATTRIBUTES,
        1,
        [(OPERATION, [*_operation(address), (KEYWORD, "requested-attributes", WANTED)])],
    )
    return requested(address, body, timeout).group(PRINTER)


def printed(
    address: str, document: bytes, *, format: str, user: str, title: str, job: list[tuple]
) -> int:
    """Hands the printer a document in a format it takes, with the job's attributes; the job's
    id."""
    body = encoded(
        PRINT_JOB,
        1,
        [
            (
                OPERATION,
                [
                    *_operation(address, user),
                    (NAME, "job-name", title[:255] or "-"),
                    (MIME, "document-format", format),
                ],
            ),
            *([(JOB, job)] if job else []),
        ],
    )
    found = requested(address, body + document, timeout=300).group(JOB).get("job-id")
    if not found or not isinstance(found[0], int):
        raise Unreached("a job without its id")
    return found[0]


def job(address: str, job_id: int, user: str) -> dict[str, list]:
    """The job's state and the reasons for it."""
    body = encoded(
        GET_JOB_ATTRIBUTES,
        1,
        [
            (
                OPERATION,
                [
                    *_operation(address, user),
                    (INTEGER, "job-id", job_id),
                    (KEYWORD, "requested-attributes", ["job-state", "job-state-reasons"]),
                ],
            )
        ],
    )
    return requested(address, body).group(JOB)
