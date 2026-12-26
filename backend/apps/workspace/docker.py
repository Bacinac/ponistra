"""The Docker of a guest on a Ponistra OS machine for the workspace's shell (`ponistra-docker`): the
workspace's service, which holds the workspace's token, names the guest here once and then opens a
socket here for each connection the stock `docker` CLI makes, which Ponistra carries as a stream of
the machine's link to `docker system dial-stdio` in the guest (ponistra-os `agent/API.md`, Guest
Docker), as the workspace's owner with their rights on the machine. The token stands for the
owner's fresh confirmation (D33), as the chats' key to Ponistra does: the owner alone runs the
workspace and gave it the token. The machine records each session that changes something as its
task `guest.docker`, by the owner's account."""

import asyncio
import json
import re
import uuid
from contextlib import suppress

from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from apps.collab.server import refuse
from apps.computers import link, streams
from apps.computers.models import Computer
from apps.containers import reach
from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.locations import guests

from .views import from_workspace, workspace_owner

PATTERN = re.compile(
    r"/api/workspace/docker/(?P<computer>[0-9a-f-]{36})/(?P<guest>[A-Za-z0-9][A-Za-z0-9-]{0,62})"
)
# What ends the client's half of the stream while the daemon's answer goes on: a pipe into
# `docker run -i` that ended. Agents before 0.2.215 end the session on any text message.
EOF = '{"type":"eof"}'
HALF_CLOSE = (0, 2, 215)
# A close the workspace reads as a refusal or failure, its reason the error's code.
FAILED = 4000
RUNNING = "Running"


def _knows_eof(computer: Computer) -> bool:
    found = re.match(r"(\d+)\.(\d+)\.(\d+)", computer.agent)
    return found is not None and tuple(map(int, found.groups())) >= HALF_CLOSE


def _owner():
    owner = workspace_owner()
    if owner is None:
        raise Refused(404, "workspace_owner_missing")
    return owner


@database
def machine(name: str) -> tuple[Computer, str]:
    """The machine the owner manages by its hostname or id, and the account it runs them as."""
    owner = _owner()
    living = Computer.objects.filter(left_at__isnull=True)
    try:
        named = living.filter(pk=uuid.UUID(name))
    except ValueError:
        named = living.filter(name__iexact=name)
    found = list(named)
    if not found:
        raise Refused(404, "machine_missing")
    managed = list(Computer.objects.managed(owner).filter(pk__in=[each.pk for each in found]))
    if not managed:
        raise Refused(403, "machine_not_managed")
    if len(managed) > 1:
        raise Refused(409, "machine_ambiguous")
    return managed[0], link.account(owner)


@csrf_exempt
async def named(request):
    """POST {"guest": "<machine>/<guest>"}: the machine's id and the guest's name, once the owner
    manages the machine and the guest is there, runs and opens for them."""
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    if not from_workspace(request.headers.get("Authorization", "")):
        return JsonResponse({"error": "refused"}, status=403)
    try:
        given = json.loads(request.body or b"{}").get("guest")
    except ValueError, AttributeError:
        given = None
    if not isinstance(given, str) or given.count("/") != 1:
        return JsonResponse({"error": "invalid_guest"}, status=400)
    name, _, guest = given.partition("/")
    try:
        guest = guests.named(guest)
        found, account = await machine(name)
        # A deploy pipes into `docker run -i`, which an older agent would leave waiting for ever.
        if not _knows_eof(found):
            raise Refused(409, "docker_agent_without_eof")
        status, _, answer = await link.requested(found, "GET", f"/v1/guests/{guest}", account)
        if status != 200:
            raise _guest_refused(status, answer)
        said = json.loads(answer)
        if said.get("owner") not in (None, "", account):
            raise Refused(403, "docker_guest_owned")
        if said.get("status") != RUNNING:
            raise Refused(409, "docker_guest_not_running")
    except Refused as refused:
        error = "guest_missing" if refused.error == "not_found" else refused.error
        return JsonResponse({"error": error}, status=refused.status)
    return JsonResponse({"computer": str(found.pk), "machine": found.name, "guest": guest})


def _guest_refused(status: int, answer: bytes) -> Refused:
    try:
        error = json.loads(answer).get("error") or ""
    except ValueError, AttributeError:
        error = ""
    if error in ("computer_offline", "computer_timeout"):
        return Refused(status, error)
    if status == 404:
        return Refused(404, "guest_missing")
    if status == 403:
        return Refused(403, "docker_guest_owned")
    if status == 503:
        return Refused(503, "guest_unavailable")
    return Refused(status, error or "guest_refused")


@database
def _admitted(computer: str, guest: str) -> tuple[Computer, str, bool]:
    owner = _owner()
    found = guests.managed(owner, computer)
    return found, link.account(owner), _knows_eof(found)


async def _carried(receive, send, stream: streams.Stream, eof: bool) -> tuple[int, str]:
    async def given() -> tuple[int, str]:
        while (message := await receive())["type"] == "websocket.receive":
            if (data := message.get("bytes")) is not None:
                stream.write(data)
            elif message.get("text") == EOF:
                if not eof:
                    return FAILED, "docker_agent_without_eof"
                stream.write_text(EOF)
            else:
                return 1003, "the stream comes in binary messages"
            await stream.drain()
        return 1000, ""

    async def answered() -> tuple[int, str]:
        while data := await stream.read():
            await send({"type": "websocket.send", "bytes": data})
        code, _ = stream.ended or (1006, "")
        return (1000, "") if code == 1000 else (FAILED, reach.ended(stream).error)

    tasks = {asyncio.create_task(given()), asyncio.create_task(answered())}
    done, waiting = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    for task in waiting:
        task.cancel()
    for task in waiting:
        with suppress(asyncio.CancelledError, OSError):
            await task
    return next(iter(done)).result()


async def socket(scope, receive, send) -> None:
    if (await receive())["type"] != "websocket.connect":
        return
    headers = dict(scope.get("headers") or ())
    if not from_workspace(headers.get(b"authorization", b"").decode("latin-1")):
        await refuse(send)
        return
    matched = PATTERN.fullmatch(scope["path"])
    await send({"type": "websocket.accept"})
    try:
        found, account, eof = await _admitted(matched["computer"], matched["guest"])
        stream = await reach.carried_stream(found, f"/v1/guests/{matched['guest']}/docker", account)
    except Refused as refused:
        with suppress(OSError):
            await send({"type": "websocket.close", "code": FAILED, "reason": refused.error[:120]})
        return
    try:
        code, reason = await _carried(receive, send, stream, eof)
    finally:
        await stream.close()
    with suppress(OSError, RuntimeError):
        await send({"type": "websocket.close", "code": code, "reason": reason[:120]})
