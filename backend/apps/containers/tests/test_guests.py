import asyncio
import json
import shlex
import uuid
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import pytest
from asgiref.sync import async_to_sync, sync_to_async
from django.db import connections
from django.test import AsyncClient
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.collab.server import Signed
from apps.computers import streams
from apps.computers.models import Computer, Manager
from apps.containers import shell, views
from apps.containers.engine import DIAL, Process
from apps.locations import sftp
from apps.locations.models import Location
from apps.locations.tests.test_streamed import Piped
from apps.users.models import User
from apps.users.sessions import CONFIRMED

from .test_containers import _on_server, _target, _text, confirmed

pytestmark = pytest.mark.django_db

STACK = """services:
  app:
    image: ponistra/test:1
    pull_policy: never
    command: ["sh", "-c", "echo zdravo; exec sleep 3600"]
    stop_grace_period: 1s
"""
ARGS = {
    "up": "up -d --remove-orphans",
    "ps": "ps --all --format json",
    "pull": "pull",
    "start": "start",
    "stop": "stop",
    "restart": "restart",
    "down": "down",
}


class Agent:
    """The machine's end of a stream as ponistra-os's agent serves Guest Docker: the test
    Docker host's `dial-stdio`, compose with its output and errors as one stream, then its
    status, or the refusal set for it."""

    def __init__(self, process: Process, compose: bool):
        self.process = process
        self.compose = compose
        self.ended: tuple[int, str] | None = None
        self.told = False

    async def message(self) -> bytes | str | None:
        if self.ended is not None:
            return None
        if data := await self.process.reader.read(4096):
            return data
        status = await self.process.ended()
        if self.compose and not self.told:
            self.told = True
            return json.dumps({"status": status})
        self.ended = (
            (1000, "") if status == 0 or self.compose else (1011, self.process.said.decode())
        )
        return None

    def write(self, data: bytes) -> None:
        self.process.writer.write(data)

    async def drain(self) -> None:
        await self.process.writer.drain()

    async def close(self) -> None:
        self.process.close()
        self.ended = self.ended or (1000, "")


@pytest.fixture
def agent(monkeypatch):
    asked: list[tuple] = []
    refusal: list[streams.Refused] = []

    async def opened(computer, method, path, account):
        asked.append((method, path, account))
        if refusal:
            raise refusal[0]
        found = urlsplit(path)
        if found.path.endswith("/sftp"):
            return await Piped(_target("")).opened()
        if found.path.endswith("/docker"):
            return Agent(await Process(_target(), DIAL).open(), False)
        query = parse_qs(found.query)
        command = f"cd -- {shlex.quote(query['dir'][0])} && docker compose {ARGS[query['verb'][0]]}"
        return Agent(await Process(_target(), f"{command} 2>&1").open(), True)

    monkeypatch.setattr(streams, "opened", opened)
    return asked, refusal


def _machine(user) -> Computer:
    found = Computer.objects.create(name="ured", token=uuid.uuid4().hex * 2)
    Manager.objects.create(computer=found, user=user)
    return found


async def _stack_folder() -> str:
    name = f"g{uuid.uuid4().hex[:12]}"

    async def made(server):
        await server.mkdir(f"stacks/{name}")
        await server.put(f"stacks/{name}/compose.yaml", _text(STACK))

    await _on_server(made)
    return name


@pytest.mark.xdist_group("docker")
@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_guests_stack_is_brought_up_watched_stopped_and_taken_down_without_a_key(agent):
    asked, _ = agent
    user = await sync_to_async(User.objects.create_user)("ivo@example.com", "Kamen-Most-Rijeka-71")
    machine = await sync_to_async(_machine)(user)
    browser = AsyncClient()
    await browser.aforce_login(user)
    session = await browser.asession()
    await session.aset(CONFIRMED, timezone.now().isoformat())
    await session.asave()
    name = await _stack_folder()
    path = f"home/dock/stacks/{name}"
    base = f"/api/containers/guests/{machine.pk}/web"
    try:
        host = (await browser.get(base)).json()
        assert (host["computer"], host["guest"], host["name"]) == (
            str(machine.pk),
            "web",
            "ured / web",
        )
        assert host["version"] and "public_key" not in host
        assert asked[0] == ("GET", "/v1/guests/web/docker", "ivo@example.com")

        empty = (await browser.get(f"{base}/stack", {"path": "home/dock"})).json()
        assert empty == {"file": None, "containers": [], "said": []}
        found = (await browser.get(f"{base}/stack", {"path": path})).json()
        assert (found["file"], found["containers"]) == ("compose.yaml", [])
        folder = f"/home/dock/stacks/{name}"
        assert (
            "GET",
            f"/v1/guests/web/compose?verb=ps&dir={folder.replace('/', '%2F')}",
            "ivo@example.com",
        ) in asked

        up = await browser.post(f"{base}/stack?path={path}", {"verb": "up"}, content_type=JSON)
        said = [
            json.loads(line)
            for line in b"".join([each async for each in up.streaming_content]).splitlines()
        ]
        assert said[-1] == {"status": 0}, said
        running = (await browser.get(f"{base}/stack", {"path": path})).json()["containers"]
        assert [(each["service"], each["state"]) for each in running] == [("app", "running")]
        container = running[0]["id"]
        everything = (await browser.get(f"{base}/containers")).json()["containers"]
        assert any(
            each["id"].startswith(container) and each["project"] == name for each in everything
        )

        stopped = await browser.post(f"{base}/containers/{container}/stop")
        assert stopped.status_code == 204
        logs = await browser.get(f"{base}/containers/{container}/logs", {"tail": "50"})
        assert "zdravo" in b"".join([each async for each in logs.streaming_content]).decode()

        down = await browser.post(f"{base}/stack?path={path}", {"verb": "down"}, content_type=JSON)
        assert b'{"status": 0}' in b"".join([each async for each in down.streaming_content])
        assert (await browser.get(f"{base}/stack", {"path": path})).json()["containers"] == []
        forgotten = await browser.delete(base)
        assert forgotten.status_code == 405
    finally:
        down = await browser.post(f"{base}/stack?path={path}", {"verb": "down"}, content_type=JSON)
        [each async for each in down.streaming_content]
        sftp.ended("")
        await sync_to_async(connections.close_all)()


def test_only_a_manager_of_the_machine_reaches_its_guests_docker(api, agent):
    machine = _machine(api.user)
    theirs = person("ana@example.com")
    assert theirs.get(f"/api/containers/guests/{machine.pk}/web").json() == {"error": "not_found"}
    assert theirs.get(f"/api/containers/guests/{machine.pk}/web/containers").status_code == 404
    assert api.get(f"/api/containers/guests/{machine.pk}/a_b").status_code == 404
    assert agent[0] == []


@pytest.mark.parametrize(
    ("sentence", "error", "status"),
    [
        ("no Docker in the guest", "docker_missing", 404),
        ("not for this account", "docker_guest_owned", 403),
        ("not possible in the guest's current state", "docker_guest_not_running", 409),
        ("no such guest", "guest_missing", 404),
    ],
)
def test_the_agents_refusal_says_why(api, agent, sentence, error, status):
    machine = _machine(api.user)
    agent[1].append(streams.Refused(502, sentence))
    answer = api.get(f"/api/containers/guests/{machine.pk}/web/containers")
    assert (answer.status_code, answer.json()) == (status, {"error": error})


def test_a_change_waits_on_a_fresh_confirmation(api, agent):
    machine = _machine(api.user)
    session = api.session
    session[CONFIRMED] = (timezone.now() - timedelta(days=1)).isoformat()
    session.save()
    answer = api.post(f"/api/containers/guests/{machine.pk}/web/containers/abc/stop")
    assert answer.json() == {"error": "confirm_required"}
    confirmed(api)
    agent[1].append(streams.Refused(502, "no such guest"))
    assert (
        api.post(f"/api/containers/guests/{machine.pk}/web/containers/abc/stop").status_code == 404
    )
    assert api.post("/api/containers/confirm").status_code == 204


def test_who_manages_no_machine_and_is_no_administrator_confirms_no_docker(api):
    confirmed(api)
    assert api.post("/api/containers/confirm").status_code == 403


def test_a_daemon_that_does_not_answer_is_docker_down(api, monkeypatch):
    machine = _machine(api.user)

    class Down:
        ended = None

        async def message(self):
            self.ended = (
                1011,
                "Cannot connect to the Docker daemon at unix:///var/run/docker.sock",
            )
            return None

        def write(self, data):
            pass

        async def drain(self):
            pass

        async def close(self):
            pass

    async def opened(computer, method, path, account):
        await asyncio.sleep(0)
        return Down()

    monkeypatch.setattr(streams, "opened", opened)
    answer = api.get(f"/api/containers/guests/{machine.pk}/web")
    assert (answer.status_code, answer.json()["error"]) == (409, "docker_down")


def test_a_shell_in_a_guests_container_opens_for_its_machines_manager_freshly_confirmed(api):
    machine = _machine(api.user)
    confirmed(api)
    signed = Signed(user=api.user.pk, session=api.session.session_key)
    host = f"{machine.pk}/web"
    assert async_to_sync(shell._admitted)(signed, host) is not None
    theirs = person("ana@example.com")
    confirmed(theirs)
    other = Signed(user=theirs.user.pk, session=theirs.session.session_key)
    assert async_to_sync(shell._admitted)(other, host) is None
    assert async_to_sync(shell._admitted)(other, "not-a-location") is None


def test_every_host_is_listed_and_one_that_cannot_be_reached_is_a_line_with_its_error(
    api, agent, monkeypatch
):
    machine = _machine(api.user)

    async def listed(user):
        if user != api.user:
            return []
        return [
            {
                "id": str(machine.pk),
                "name": "ured",
                "guests": [
                    {"name": "web", "kind": "lxc", "status": "running", "recipe": "docker"},
                    {"name": "plain", "kind": "lxc", "status": "running", "recipe": ""},
                ],
            }
        ]

    monkeypatch.setattr(views.guests, "listed", listed)
    agent[1].append(streams.Refused(503, "offline"))
    assert api.get("/api/containers/all").json() == {
        "hosts": [{"host": f"{machine.pk}/web", "name": "ured / web", "error": "guest_offline"}]
    }
    location = Location.objects.create(
        owner=api.user,
        name="Docker",
        kind="sftp",
        host="dockerhost.invalid",
        port=22,
        username="dock",
        auth="password",
        secret=b"",
    )
    api.user.is_staff = True
    api.user.save()
    confirmed(api)
    api.post("/api/containers/hosts", {"location": str(location.pk)}, content_type=JSON)
    found = api.get("/api/containers/all").json()["hosts"]
    assert [(each["host"], each["name"]) for each in found] == [
        (str(location.pk), "Docker"),
        (f"{machine.pk}/web", "ured / web"),
    ]
    assert all("containers" not in each and each["error"] for each in found)
    theirs = person("ana@example.com")
    assert theirs.get("/api/containers/all").json() == {"hosts": []}
