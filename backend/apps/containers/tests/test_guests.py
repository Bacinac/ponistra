import asyncio
import json
import shlex
import uuid
from contextlib import asynccontextmanager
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
from apps.containers import course, live, reach, shell, views
from apps.containers.engine import DIAL, Process, failed
from apps.containers.models import Host
from apps.health.models import Problem
from apps.locations import guests, sftp
from apps.locations.models import Location
from apps.locations.remote import Failed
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
    "config": "config --hash '*'",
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


@pytest.fixture(autouse=True)
def asked_anew():
    reach._without.clear()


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
        if query["verb"][0] not in ARGS:
            raise streams.Refused(400, "invalid: compose's verb is one of up, ps, pull")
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
async def test_a_guests_stack_is_brought_up_watched_stopped_and_taken_down_without_a_key(
    agent, monkeypatch
):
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
            "Ured / web",
        )
        assert host["version"] and "public_key" not in host
        assert asked[0] == ("GET", "/v1/guests/web/docker", "ivo@example.com")

        empty = (await browser.get(f"{base}/stack", {"path": "home/dock"})).json()
        assert empty == {"file": None, "containers": [], "said": [], "changed": None}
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
        brought = (await browser.get(f"{base}/stack", {"path": path})).json()
        running = brought["containers"]
        assert [(each["service"], each["state"]) for each in running] == [("app", "running")]
        assert brought["changed"] is False
        assert (await browser.get(f"{base}/stacks/{name}")).json() == {"changed": False}
        with monkeypatch.context() as older:
            older.delitem(ARGS, "config")
            assert (await browser.get(f"{base}/stacks/{name}")).json() == {"changed": None}
        container = running[0]["id"]

        async def stack() -> dict:
            stacks = (await browser.get(f"{base}/containers")).json()["stacks"]
            return next(each for each in stacks if each["name"] == name)

        mine = await stack()
        assert mine["containers"][0]["id"].startswith(container)
        assert (mine["counts"], mine["usage"]) == ({"total": 1, "running": 1, "failed": 0}, None)
        volumes = await browser.get(f"{base}/volumes")
        networks = (await browser.get(f"{base}/networks")).json()["networks"]
        assert volumes.status_code == 200
        assert next(each for each in networks if each["project"] == name)["used"]

        told: list[None] = []
        monkeypatch.setattr(live, "_told", lambda: told.append(None))

        async def heard(more_than: int) -> None:
            async with asyncio.timeout(20):
                while len(told) <= more_than:
                    await asyncio.sleep(0.05)

        engine = reach.guest_engine(machine, "web", "ivo@example.com")
        monkeypatch.setattr(course, "FIRST", 1)
        watch = live.Watch(f"{machine.pk}/web", opening=None)
        watching = asyncio.create_task(live._watched(engine, watch))
        await heard(0)
        async with asyncio.timeout(20):
            while (usage := (await stack())["usage"]) is None:
                await asyncio.sleep(0.2)
        assert usage["cpu"] >= 0 and usage["memory"] > 0
        one = (await browser.get(f"{base}/containers/{container}")).json()
        assert (one["state"], one["project"], len(one["history"])) == ("running", name, 1)
        checked = await engine.post(
            f"/containers/{container}/exec", {"Cmd": ["true"], "AttachStdout": True}
        )
        await engine.post(f"/exec/{checked['Id']}/start", {"Detach": True})
        await asyncio.sleep(1.5)
        assert len(told) == 1
        stopped = await browser.post(f"{base}/containers/{container}/stop")
        await heard(1)
        watching.cancel()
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

    async def listed(user, computer=None):
        if user != api.user:
            return []
        return [
            {
                "id": str(machine.pk),
                "name": "Ured",
                "guests": [
                    {
                        "name": "web",
                        "title": "Trgovina",
                        "kind": "lxc",
                        "status": "Running",
                        "recipe": "",
                        "started": "",
                        "aside": False,
                    },
                ],
            }
        ]

    monkeypatch.setattr(views.guests, "listed", listed)
    agent[1].append(streams.Refused(503, "offline"))
    assert api.get("/api/containers/all").json() == {
        "hosts": [
            {
                "host": f"{machine.pk}/web",
                "name": "Ured / Trgovina",
                "computer": str(machine.pk),
                "guest": "web",
                "error": "guest_offline",
            }
        ]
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
        (f"{machine.pk}/web", "Ured / Trgovina"),
    ]
    assert all("counts" not in each and each["error"] for each in found)
    of_one = api.get("/api/containers/all", {"computer": str(machine.pk)}).json()["hosts"]
    assert [each["host"] for each in of_one] == [f"{machine.pk}/web"]
    theirs = person("ana@example.com")
    assert theirs.get("/api/containers/all").json() == {"hosts": []}


def _listing(monkeypatch, guests_of_machine: list[dict]) -> None:
    async def requested(computer, method, path, account, body=None):
        await asyncio.sleep(0)
        return 200, "application/json", json.dumps(guests_of_machine).encode()

    monkeypatch.setattr(guests.link, "requested", requested)


def test_a_docker_host_someone_stopped_is_no_failure_and_its_location_is_known_for_it(
    api, monkeypatch
):
    machine = _machine(api.user)
    api.user.is_staff = True
    api.user.save()
    places = {}
    for name in ("web", "gone", "nas"):
        place = Location.objects.create(
            owner=api.user, name=name, kind="sftp", host="dockerhost.invalid", port=22,
            username="dock", auth="password", secret=b"",
        )  # fmt: skip
        Host.objects.create(location=place, secret=b"", public_key="")
        places[name] = str(place.pk)
        course._remembered(places[name], (name, name))
    for name in ("web", "gone", "copy", "fell"):
        course._remembered(f"{machine.pk}/{name}", (name, name))
    Problem.objects.create(
        source="computers", key=f"{machine.pk}/guest/fell/", kind="guest", users=[],
        since=timezone.now(),
    )  # fmt: skip
    stopped = {"kind": "lxc", "status": "Stopped"}
    _listing(
        monkeypatch,
        [
            {"name": "web"} | stopped,
            {"name": "fell"} | stopped,
            {"name": "plain"} | stopped,
            {"name": "copy", "standby_copy": {"of": "other"}} | stopped,
        ],
    )

    async def unreachable(user, where):
        await asyncio.sleep(0)
        raise OSError

    monkeypatch.setattr(reach, "reached", unreachable)
    found = api.get("/api/containers/all").json()["hosts"]
    assert {each["host"]: each.get("stopped") or each["error"] for each in found} == {
        places["nas"]: "location_unreachable",
        f"{machine.pk}/fell": "docker_guest_not_running",
        places["gone"]: True,
        f"{machine.pk}/web": True,
    }
    assert ["stopped" in each for each in found] == [False, False, True, True]


def test_a_guest_is_a_docker_host_by_its_docker_not_its_recipe(api, monkeypatch):
    _machine(api.user)
    refusals = {
        "plain": "no Docker in the guest",
        "windows": "not possible in the guest's current state",
        "silent": "not possible in the guest's current state",
        "broken": "Incus said something else",
    }
    running = {"kind": "vm", "status": "Running"}
    _listing(
        monkeypatch,
        [
            {"name": name, "recipe": "docker" if name == "silent" else ""} | running
            for name in refusals
        ]
        + [{"name": "imported", "recipe": ""} | running],
    )
    listed = [
        {"Id": "a", "Names": ["/a"], "State": "running", "Status": "Up 2 hours (healthy)"},
        {"Id": "b", "Names": ["/b"], "State": "running", "Status": "Up 2 hours (unhealthy)"},
        {"Id": "c", "Names": ["/c"], "State": "exited", "Status": "Exited (0) 2 hours ago"},
    ]

    listed += [
        {"Id": name, "Names": [f"/{name}"], "State": "exited", "Status": "Exited (137) 1 hour ago"}
        for name in ("d", "e")
    ]

    class Daemon:
        @asynccontextmanager
        async def session(self):
            async def read(paths):
                await asyncio.sleep(0)
                return [answer(path) for path in paths]

            yield read

    def answer(path):
        if "/containers/json" in path:
            return listed
        if path.endswith("/info"):
            return {"ID": "daemon", "Name": "imported"}
        return {"State": {"OOMKilled": "/d/" in path}}

    def engine(computer, guest, account):
        if guest == "imported":
            return Daemon()
        return real(computer, guest, account)

    async def opened(computer, method, path, account):
        await asyncio.sleep(0)
        raise streams.Refused(502, refusals[path.split("/")[3]])

    real = reach.guest_engine
    monkeypatch.setattr(reach, "guest_engine", engine)
    monkeypatch.setattr(streams, "opened", opened)
    found = {each["guest"]: each for each in api.get("/api/containers/all").json()["hosts"]}
    assert {name: each.get("error") for name, each in found.items()} == {
        "imported": None,
        "silent": "docker_guest_not_running",
        "broken": "guest_refused",
    }
    assert found["imported"]["counts"] == {"total": 5, "running": 2, "failed": 2}
    assert [each["name"] for each in found["imported"]["failed"]] == ["b", "d"]


@pytest.mark.parametrize(
    ("state", "status", "fails"),
    [
        ("running", "Up 2 minutes", False),
        ("running", "Up 2 minutes (health: starting)", False),
        ("running", "Up 2 minutes (unhealthy)", True),
        ("restarting", "Restarting (1) 3 seconds ago", True),
        ("dead", "Dead", True),
        ("created", "Created", False),
        ("exited", "Exited (0) 2 days ago", False),
        ("exited", "Exited (1) 2 days ago", True),
        ("exited", "Exited (143) 2 days ago", False),
        ("exited", "Exited (137) 2 days ago", False),
    ],
)
def test_a_container_that_did_its_work_or_was_stopped_has_not_failed(state, status, fails):
    assert failed(state, status) is fails


def test_a_guests_events_are_watched_as_an_account_that_may_open_it(api, monkeypatch):
    machine = _machine(api.user)
    ana = person("ana@example.com").user
    Manager.objects.create(computer=machine, user=ana)
    running = {"status": "Running"}
    _listing(
        monkeypatch,
        [
            {"name": "web"} | running,
            {"name": "anin", "owner": "ana@example.com"} | running,
            {"name": "tudi", "owner": "iva@example.com"} | running,
            {"name": "off", "status": "Stopped"},
        ],
    )
    assert async_to_sync(live._guests)({}) == {}
    monkeypatch.setattr(live.link, "connected", lambda computer: True)
    wanted = async_to_sync(live._guests)({})
    assert wanted.keys() == {
        (machine.pk, "web", api.user.email.lower(), ""),
        (machine.pk, "anin", "ana@example.com", ""),
    }

    async def silent(computer, method, path, account, body=None):
        await asyncio.sleep(0)
        return 504, "application/json", b"{}"

    monkeypatch.setattr(guests.link, "requested", silent)
    assert async_to_sync(live._guests)(wanted) == wanted


class Ending:
    """A stream the agent ends only after `streams.opened` stopped waiting for a refusal."""

    def __init__(self, reason: str):
        self.reason = reason
        self.ended: tuple[int, str] | None = None

    async def message(self):
        await asyncio.sleep(0)
        self.ended = (1011, self.reason)

    def write(self, data):
        pass

    async def drain(self):
        pass

    async def close(self):
        pass


@pytest.mark.parametrize("late", [False, True])
@pytest.mark.parametrize(
    "sentence", ["no Docker in the guest", "not possible in the guest's current state"]
)
def test_a_guest_without_docker_is_asked_once_until_it_starts_anew(
    api, monkeypatch, sentence, late
):
    machine = _machine(api.user)
    monkeypatch.setattr(live.link, "connected", lambda computer: True)
    asked: list[str] = []

    async def opened(computer, method, path, account):
        await asyncio.sleep(0)
        asked.append(path)
        if late:
            return Ending(sentence)
        raise streams.Refused(502, sentence)

    monkeypatch.setattr(streams, "opened", opened)

    def started(ago: timedelta) -> None:
        guest = {
            "name": "web",
            "status": "Running",
            "last_used_at": f"{timezone.now() - ago:%FT%TZ}",
        }
        _listing(monkeypatch, [guest])

    def hosts() -> list:
        return api.get("/api/containers/all").json()["hosts"]

    async def watched() -> None:
        for key, watch in (await live._guests({})).items():
            async with asyncio.timeout(10):
                await live._kept(key, watch)

    # One that has just started is asked again, as its agent may still be coming up.
    started(timedelta(minutes=1))
    assert (hosts(), hosts(), len(asked)) == ([], [], 2)
    started(timedelta(hours=2))
    assert (hosts(), hosts(), len(asked)) == ([], [], 3)
    async_to_sync(watched)()
    assert len(asked) == 3
    started(timedelta(hours=1))
    async_to_sync(watched)()
    assert (hosts(), len(asked)) == ([], 4)
    reach.answered({"computer": machine.pk, "guest": "web"})
    assert (hosts(), len(asked)) == ([], 5)


def test_a_host_is_tried_again_ever_more_rarely_and_at_once_after_it_answered(monkeypatch):
    waited: list[float] = []
    answers = iter([Failed("docker_down")] * 3 + [None, Failed("docker_down")])

    class Enough(Exception):
        pass

    async def watched(engine, watch):
        answer = next(answers, Enough())
        if answer:
            raise answer

    async def sleep(seconds):
        waited.append(seconds)

    async def opening():
        return object()

    monkeypatch.setattr(live, "_watched", watched)
    monkeypatch.setattr(live.asyncio, "sleep", sleep)
    with pytest.raises(Enough):
        asyncio.run(live._kept("web", live.Watch("web", opening)))
    assert waited == [5, 10, 20, 5, 10]
