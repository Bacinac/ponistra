import asyncio
import json

import pytest
from anyio import create_memory_object_stream, create_task_group, fail_after
from asgiref.sync import sync_to_async
from django.test import AsyncClient

from apps.computers import link
from apps.computers.models import Computer, Manager
from apps.containers import reach
from apps.locations.remote import Failed
from apps.users.models import User
from apps.workspace import docker

OWNER = "ivo@example.com"
TOKEN = "token"
BEARER = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture
def linked(settings):
    settings.WORKSPACE = OWNER
    settings.WORKSPACE_TOKEN = TOKEN


def machines(agent: str = "0.2.215") -> Computer:
    """The owner, who manages `office`, and `prd`, which only someone else manages."""
    owner = User.objects.create_user(OWNER, "Kamen-Most-Rijeka-71")
    other = User.objects.create_user("ana@example.com", "Kamen-Most-Rijeka-71")
    office = Computer.objects.create(name="office", agent=agent)
    Manager.objects.create(computer=office, user=owner)
    prd = Computer.objects.create(name="prd", agent=agent)
    Manager.objects.create(computer=prd, user=other)
    return office


def asked(monkeypatch, status: int, answer: dict) -> list[tuple]:
    calls = []

    async def requested(computer, method, path, account, body=None):
        calls.append((computer.name, method, path, account))
        return status, "application/json", json.dumps(answer).encode()

    monkeypatch.setattr(link, "requested", requested)
    return calls


async def named(given, headers=BEARER) -> tuple[int, dict]:
    answer = await AsyncClient().post(
        "/api/workspace/docker",
        json.dumps({"guest": given}),
        content_type="application/json",
        headers=headers,
    )
    return answer.status_code, answer.json()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_guest_is_named_by_its_machines_hostname_once_the_owner_manages_it(
    linked, monkeypatch
):
    office = await sync_to_async(machines)()
    calls = asked(monkeypatch, 200, {"name": "web", "status": "Running", "owner": ""})
    assert await named("Office/web") == (
        200,
        {"computer": str(office.pk), "machine": "office", "guest": "web"},
    )
    assert calls == [("office", "GET", "/v1/guests/web", OWNER)]
    assert await named(f"{office.pk}/web") == (
        200,
        {"computer": str(office.pk), "machine": "office", "guest": "web"},
    )


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize(
    ("given", "status", "answer", "refused"),
    [
        ("prd/web", 200, {"status": "Running"}, (403, "machine_not_managed")),
        ("nowhere/web", 200, {"status": "Running"}, (404, "machine_missing")),
        ("office", 200, {"status": "Running"}, (400, "invalid_guest")),
        ("office/-x", 200, {"status": "Running"}, (404, "guest_missing")),
        ("office/web", 200, {"status": "Stopped"}, (409, "docker_guest_not_running")),
        (
            "office/web",
            200,
            {"status": "Running", "owner": "ana@example.com"},
            (403, "docker_guest_owned"),
        ),
        ("office/web", 404, {"error": "no such guest"}, (404, "guest_missing")),
        ("office/web", 503, {"error": "computer_offline"}, (503, "computer_offline")),
        ("office/web", 504, {"error": "computer_timeout"}, (504, "computer_timeout")),
    ],
)
async def test_a_guest_is_refused_with_why(linked, monkeypatch, given, status, answer, refused):
    await sync_to_async(machines)()
    asked(monkeypatch, status, answer)
    code, said = await named(given)
    assert (code, said["error"]) == refused


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_machine_whose_agent_cannot_end_stdin_is_refused_up_front(linked, monkeypatch):
    await sync_to_async(machines)("0.2.214-nightly.202612260435")
    calls = asked(monkeypatch, 200, {"status": "Running"})
    assert await named("office/web") == (409, {"error": "docker_agent_without_eof"})
    assert calls == []


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_only_the_workspaces_token_names_a_guest(linked, monkeypatch):
    await sync_to_async(machines)()
    asked(monkeypatch, 200, {"status": "Running"})
    assert (await named("office/web", {"Authorization": "Bearer other"}))[0] == 403
    assert (await named("office/web", {}))[0] == 403


class Echo:
    """A guest's `cat` behind dial-stdio: what comes in goes back out, until stdin ends."""

    def __init__(self) -> None:
        self.ended: tuple[int, str] | None = None
        self.texts: list[str] = []
        self.closed = False
        self._answers: asyncio.Queue[bytes] = asyncio.Queue()

    def write(self, data: bytes) -> None:
        self._answers.put_nowait(data)

    def write_text(self, text: str) -> None:
        self.texts.append(text)
        self.fall(1000)

    def fall(self, code: int, reason: str = "") -> None:
        self.ended = (code, reason)
        self._answers.put_nowait(b"")

    async def drain(self) -> None:
        pass

    async def read(self) -> bytes:
        return await self._answers.get()

    async def close(self, code: int = 1000, reason: str = "") -> None:
        self.closed = True


class Workspace:
    """The workspace's service at one end of the socket."""

    def __init__(self, path: str, task_group, token: str = TOKEN):
        self.to_server, received = create_memory_object_stream[dict](100)
        sent, self.from_server = create_memory_object_stream[dict](100)
        scope = {
            "type": "websocket",
            "path": path,
            "headers": [(b"authorization", f"Bearer {token}".encode())],
        }
        self.to_server.send_nowait({"type": "websocket.connect"})
        task_group.start_soon(docker.socket, scope, received.receive, sent.send)

    async def message(self) -> dict:
        with fail_after(10):
            return await self.from_server.receive()

    def send(self, **message) -> None:
        self.to_server.send_nowait({"type": "websocket.receive", **message})


def opening(monkeypatch, stream=None, refused: Failed | None = None) -> list[tuple]:
    calls = []

    async def opened(computer, path, account):
        calls.append((computer.name, path, account))
        if refused is not None:
            raise refused
        return stream

    monkeypatch.setattr(reach, "carried_stream", opened)
    return calls


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_the_socket_carries_the_bytes_and_the_end_of_stdin(linked, monkeypatch):
    office = await sync_to_async(machines)()
    echo = Echo()
    calls = opening(monkeypatch, echo)
    async with create_task_group() as tg:
        workspace = Workspace(f"/api/workspace/docker/{office.pk}/web", tg)
        assert await workspace.message() == {"type": "websocket.accept"}
        workspace.send(bytes=b"x")
        assert await workspace.message() == {"type": "websocket.send", "bytes": b"x"}
        workspace.send(text=docker.EOF)
        assert await workspace.message() == {"type": "websocket.close", "code": 1000, "reason": ""}
        workspace.to_server.send_nowait({"type": "websocket.disconnect", "code": 1000})
    assert calls == [("office", "/v1/guests/web/docker", OWNER)]
    assert echo.texts == [docker.EOF]
    assert echo.closed


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_an_agent_without_the_end_of_stdin_fails_loud(linked, monkeypatch):
    office = await sync_to_async(machines)("0.2.214")
    echo = Echo()
    opening(monkeypatch, echo)
    async with create_task_group() as tg:
        workspace = Workspace(f"/api/workspace/docker/{office.pk}/web", tg)
        assert await workspace.message() == {"type": "websocket.accept"}
        workspace.send(text=docker.EOF)
        assert await workspace.message() == {
            "type": "websocket.close",
            "code": docker.FAILED,
            "reason": "docker_agent_without_eof",
        }
    assert echo.texts == []


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_refusal_or_a_fallen_link_closes_with_why(linked, monkeypatch):
    office = await sync_to_async(machines)()
    opening(monkeypatch, refused=Failed("docker_guest_not_running"))
    async with create_task_group() as tg:
        workspace = Workspace(f"/api/workspace/docker/{office.pk}/web", tg)
        assert await workspace.message() == {"type": "websocket.accept"}
        assert await workspace.message() == {
            "type": "websocket.close",
            "code": docker.FAILED,
            "reason": "docker_guest_not_running",
        }

    echo = Echo()
    opening(monkeypatch, echo)
    async with create_task_group() as tg:
        workspace = Workspace(f"/api/workspace/docker/{office.pk}/web", tg)
        assert await workspace.message() == {"type": "websocket.accept"}
        echo.fall(1001)
        assert await workspace.message() == {
            "type": "websocket.close",
            "code": docker.FAILED,
            "reason": "location_unreachable",
        }
        workspace.to_server.send_nowait({"type": "websocket.disconnect", "code": 1000})


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_the_socket_opens_only_for_the_workspace_on_a_machine_the_owner_manages(
    linked, monkeypatch
):
    await sync_to_async(machines)()
    prd = await sync_to_async(Computer.objects.get)(name="prd")
    calls = opening(monkeypatch, Echo())
    async with create_task_group() as tg:
        stranger = Workspace(f"/api/workspace/docker/{prd.pk}/web", tg, token="other")
        assert await stranger.message() == {"type": "websocket.accept"}
        assert (await stranger.message())["code"] >= 4400
        workspace = Workspace(f"/api/workspace/docker/{prd.pk}/web", tg)
        assert await workspace.message() == {"type": "websocket.accept"}
        assert await workspace.message() == {
            "type": "websocket.close",
            "code": docker.FAILED,
            "reason": "not_found",
        }
    assert calls == []
