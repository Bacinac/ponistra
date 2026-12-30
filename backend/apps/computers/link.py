"""The link each enrolled machine dials and keeps up (ponistra-os `agent/API.md`, Ponistra): text
frames of one JSON object each. The agent says `hello` and sends its `alerts`; Ponistra sends a
`request` of the machine's API as the account of the person acting and waits for its `response`,
or a `stream`, which the agent opens as a connection of its own (`streams`).

Every machine's link is held in this process, the one uvicorn runs, so a request finds it here."""

import asyncio
import hashlib
import ipaddress
import json
import logging
import secrets
import uuid
from contextlib import suppress
from typing import Protocol
from weakref import WeakSet

from django.utils import timezone

from apps.core.asyncdb import database

from .models import Computer

log = logging.getLogger(__name__)

PATH = "/api/computers/link"
SUBPROTOCOL = "ponistra-link.v1"
# What the agent reads at most in one frame.
MOST = 16 << 20
ANSWER = 120
GONE = 4403
METHODS = ("GET", "POST", "PUT", "DELETE")

_links: dict[uuid.UUID, Link] = {}


class LinkDown(Exception):
    pass


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def bearer(headers) -> str:
    scheme, _, secret = headers.partition(" ")
    return secret.strip() if scheme.lower() == "bearer" else ""


@database
def machine(token: str) -> Computer | None:
    """The computer whose token this is, none for one unknown or gone."""
    if not token:
        return None
    return Computer.objects.filter(token=digest(token), left_at__isnull=True).first()


def scoped(scope) -> str:
    given = next((value for key, value in scope["headers"] if key == b"authorization"), b"")
    return bearer(given.decode("latin-1"))


class Joined(Protocol):
    def fell(self) -> None: ...


class Link:
    def __init__(self, computer: uuid.UUID, send) -> None:
        self.computer = computer
        self._send = send
        self._sending = asyncio.Lock()
        self.answers: dict[str, asyncio.Future] = {}
        self.streams: dict[str, asyncio.Future] = {}
        self.tasks: set[asyncio.Task] = set()
        self.fallen = False
        # The open streams that end with the link.
        self.joined: WeakSet[Joined] = WeakSet()

    async def sent(self, message: dict) -> None:
        async with self._sending:
            await self._send(message)

    async def frame(self, data: dict) -> None:
        text = json.dumps(data, separators=(",", ":"))
        if len(text.encode()) > MOST:
            raise ValueError("frame_too_large")
        try:
            await self.sent({"type": "websocket.send", "text": text})
        except OSError as error:
            raise LinkDown from error

    async def closed(self, code: int) -> None:
        with suppress(OSError, RuntimeError):
            await self.sent({"type": "websocket.close", "code": code})

    def started(self, work) -> None:
        """Work that asks the machine, run beside the loop that reads its answers."""
        task = asyncio.create_task(work)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)

    def joins(self, stream: Joined) -> None:
        """The stream ends with the link, at once where that fell while the stream opened."""
        if self.fallen:
            stream.fell()
        else:
            self.joined.add(stream)

    def ended(self) -> None:
        """The link fell, and with it what waits on it and its streams: an agent up to 0.2.80
        dials again only once every one of them has ended."""
        self.fallen = True
        for stream in list(self.joined):
            stream.fell()
        self.joined.clear()
        for task in self.tasks:
            task.cancel()
        for waiting in (*self.answers.values(), *self.streams.values()):
            if not waiting.done():
                waiting.set_exception(LinkDown())


def account(user) -> str:
    """Whom the machine runs a request as: the person's address, which it takes in lower case."""
    return user.email.lower()


def current(computer) -> Link | None:
    return _links.get(getattr(computer, "pk", computer))


def connected(computer) -> bool:
    return current(computer) is not None


def _error(status: int, error: str) -> tuple[int, str, bytes]:
    return status, "application/json", json.dumps({"error": error}).encode()


def answer_of(frame: dict) -> tuple[int, str, bytes]:
    status = frame.get("status")
    if type(status) is not int:
        return _error(502, "computer_answer")
    content_type = frame.get("content_type") or ""
    if "body" not in frame or frame["body"] is None:
        return status, content_type, b""
    given = frame["body"]
    if content_type.split(";")[0].strip() == "application/json":
        return status, content_type, json.dumps(given).encode()
    if isinstance(given, str):
        return status, content_type, given.encode()
    return status, content_type or "application/json", json.dumps(given).encode()


async def requested(
    computer, method: str, path: str, account: str, body=None, wait: int = ANSWER
) -> tuple[int, str, bytes]:
    """One request of the machine's API through its link, as `account`: the machine's status,
    content type and body; 503 while the machine is not connected, 504 when it did not answer
    within `wait` seconds."""
    held = current(computer)
    if held is None:
        return _error(503, "computer_offline")
    if method not in METHODS or not path.startswith("/v1/"):
        return _error(400, "invalid_request")
    key = secrets.token_urlsafe(12)
    frame = {"type": "request", "id": key, "method": method, "path": path, "account": account}
    if body is not None:
        frame["body"] = body
    waiting = asyncio.get_running_loop().create_future()
    held.answers[key] = waiting
    try:
        await held.frame(frame)
        async with asyncio.timeout(wait):
            return answer_of(await waiting)
    except ValueError:
        return _error(413, "request_too_large")
    except LinkDown:
        return _error(503, "computer_offline")
    except TimeoutError:
        return _error(504, "computer_timeout")
    finally:
        held.answers.pop(key, None)


async def networks(computer, account: str) -> list[ipaddress.IPv4Interface]:
    """The machine's own IPv4 addresses with their networks, as its resources list them; none
    while it does not answer."""
    status, _, answer = await requested(computer, "GET", "/v1/resources", account)
    try:
        said = json.loads(answer) if status == 200 else {}
    except ValueError:
        said = {}
    found = []
    for interface in (said.get("interfaces") or []) if isinstance(said, dict) else []:
        for given in interface.get("addresses") or []:
            try:
                address = ipaddress.ip_interface(given)
            except ValueError:
                continue
            if address.version == 4 and address.network.prefixlen < 32 and not address.is_loopback:
                found.append(address)
    return found


async def dropped(computer) -> None:
    """Ends the link of a computer Ponistra removed; the agent's next dial is refused."""
    if (held := current(computer)) is not None:
        await held.closed(GONE)


def _boot(facts: dict) -> str | None:
    machine = facts.get("machine")
    return machine.get("boot_id") if isinstance(machine, dict) else None


@database
def _hello(pk: uuid.UUID, frame: dict) -> None:
    agent = frame.get("agent")
    facts = frame.get("facts")
    facts = facts if isinstance(facts, dict) else {}
    before = Computer.objects.filter(pk=pk).values_list("facts", flat=True).first() or {}
    # A link dialled again within the same start of the machine is not yet the restart awaited.
    restarted = {} if _boot(facts) == _boot(before) else {"restart_at": None}
    Computer.objects.filter(pk=pk).update(
        agent=agent[:64] if isinstance(agent, str) else "", facts=facts, **restarted
    )


@database
def _up(pk: uuid.UUID) -> None:
    now = timezone.now()
    Computer.objects.filter(pk=pk).update(connected_at=now, seen_at=now)


@database
def _down(pk: uuid.UUID) -> None:
    Computer.objects.filter(pk=pk).update(connected_at=None, seen_at=timezone.now())


async def _heard(held: Link, text: str) -> None:
    try:
        frame = json.loads(text)
    except ValueError:
        log.warning("computer %s sent what is not a frame", held.computer)
        return
    if not isinstance(frame, dict):
        return
    match frame.get("type"):
        case "hello":
            await _hello(held.computer, frame)
            # These send through this module, so they are imported where used.
            from apps.network import sites

            from . import faults, seat

            facts = frame.get("facts")
            # A Linux server with the agent has no seat and runs no site's network.
            if not (isinstance(facts, dict) and facts.get("mode") == "server"):
                held.started(seat.caught_up(held.computer))
                held.started(sites.caught_up(held.computer))
            faults.changed()
        case "alerts":
            given = frame.get("alerts")
            if isinstance(given, list):
                from . import alerts, faults

                await database(alerts.received)(held.computer, given)
                faults.changed()
        case "report":
            said = frame.get("report")
            if isinstance(said, str):
                from apps.watches import linked

                answer = await database(linked.reported)(held.computer, said, frame.get("replaces"))
                if answer is not None:
                    with suppress(LinkDown, ValueError):
                        await held.frame({"type": "reported", **answer})
        case "response":
            waiting = held.answers.get(frame.get("id"))
            if waiting is not None and not waiting.done():
                waiting.set_result(frame)


async def socket(scope, receive, send) -> None:
    if (await receive())["type"] != "websocket.connect":
        return
    found = await machine(scoped(scope))
    if found is None:
        # Closed before it is accepted, the handshake is answered 403: the agent then holds the
        # machine revoked until it enrolls again.
        await send({"type": "websocket.close", "code": GONE})
        return
    if SUBPROTOCOL not in scope.get("subprotocols", ()):
        await send({"type": "websocket.close", "code": 4400})
        return
    await send({"type": "websocket.accept", "subprotocol": SUBPROTOCOL})
    held = Link(found.pk, send)
    if (before := _links.get(found.pk)) is not None:
        before.ended()
        await before.closed(1000)
    _links[found.pk] = held
    await _up(found.pk)
    log.info("computer %s linked", found.pk)
    try:
        while (message := await receive())["type"] == "websocket.receive":
            if (text := message.get("text")) is not None:
                await _heard(held, text)
    finally:
        held.ended()
        if _links.get(found.pk) is held:
            del _links[found.pk]
            with suppress(Exception):
                await _down(found.pk)
        log.info("computer %s unlinked", found.pk)
