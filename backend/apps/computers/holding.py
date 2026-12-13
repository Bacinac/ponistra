"""While a meeting runs, Ponistra holds every server it links (ponistra-os `agent/API.md`,
`PUT /v1/machine/hold`): nothing a machine starts by itself, the network going back to its
preferred side or a guest back from its copy, cuts the call. The hold is renewed at each reading
of the machines' faults, every minute, for HOLD, so one Ponistra no longer renews lapses by itself,
and ended as the last meeting ends."""

import json
import uuid

from apps.meetings.models import Meeting

from . import link
from .models import Computer

PATH = "/v1/machine/hold"
HOLD = 180
REASON = "A meeting runs in Ponistra"
UNSUPPORTED = "unsupported"

# The machines held from here, by the link they were held over, so that a meeting's end lets each
# go once.
_held: dict[uuid.UUID, link.Link] = {}
# Whether each machine's agent knows the hold, by the link it was asked over.
_known: dict[uuid.UUID, tuple[link.Link, bool]] = {}


def meeting() -> bool:
    return Meeting.objects.filter(live=True).exists()


def _error(status: int, answer: bytes) -> str:
    if status == 404:
        return UNSUPPORTED
    if status < 300:
        return ""
    try:
        said = json.loads(answer)
    except ValueError:
        return str(status)
    return str(said.get("error") or status) if isinstance(said, dict) else str(status)


async def kept(computer: Computer, account: str, running: bool) -> str:
    """The machine held while a meeting runs and let go once none does: empty, UNSUPPORTED for an
    agent without the hold, or why the machine refused."""
    held = link.current(computer)
    if held is None or not account:
        return ""
    if running:
        status, _, answer = await link.requested(
            computer, "PUT", PATH, account, {"seconds": HOLD, "reason": REASON}
        )
        error = _error(status, answer)
        if not error:
            _held[computer.pk] = held
        _known[computer.pk] = (held, error != UNSUPPORTED)
        return error
    if _held.get(computer.pk) is held:
        status, _, answer = await link.requested(computer, "DELETE", PATH, account)
        if status < 300 or status == 404:
            _held.pop(computer.pk, None)
        return _error(status, answer)
    _held.pop(computer.pk, None)
    known = _known.get(computer.pk)
    if known is None or known[0] is not held:
        status, _, _ = await link.requested(computer, "GET", PATH, account)
        if status in (200, 404):
            known = (held, status == 200)
            _known[computer.pk] = known
    return "" if known is None or known[1] else UNSUPPORTED
