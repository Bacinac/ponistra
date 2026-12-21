import base64
import json
from datetime import timedelta
from urllib.parse import parse_qs, urlencode, urlsplit

import pytest
from anyio import create_memory_object_stream, create_task_group, fail_after, sleep
from asgiref.sync import sync_to_async
from django.test import AsyncClient, Client
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.computers import faults, holding, link, seat, streams, summary
from apps.computers.contract import CONTRACT
from apps.computers.models import Code, Computer, Opening, Taskbar
from apps.documents import links
from apps.health.faults import settle
from apps.identity import tokens
from apps.identity.models import Application
from apps.push.models import Notice, Subscription
from apps.users.models import User
from apps.users.sessions import CONFIRMED

FACTS = {"machine": {"hostname": "thinkpad-e14-bc1x"}, "image": {"follows": "stable"}}
DESKTOP = {"machine": {"os": {"variant": "desktop"}}, "image": {"role": "workstation"}}
MAIL = {"id": "mail", "name": "Pošta", "kind": "ponistra-path", "target": "/mail"}
PLAYER = {"id": "player", "name": "Player", "kind": "player", "target": "https://opus.example"}


def confirmed(client: Client, ago: timedelta = timedelta(0)) -> None:
    session = client.session
    session[CONFIRMED] = (timezone.now() - ago).isoformat()
    session.save()


def administrator() -> Client:
    client = person("admin@example.com", is_staff=True)
    confirmed(client)
    return client


def code_of(client: Client) -> str:
    answer = client.post("/api/computers")
    assert answer.status_code == 201, answer.json()
    return answer.json()["code"]


def enrolled(client: Client, name: str = "thinkpad-e14-bc1x") -> dict:
    answer = Client().post(
        "/api/computers/enroll",
        {"code": code_of(client), "name": name, "agent": "1.0", "facts": FACTS},
        content_type=JSON,
    )
    assert answer.status_code == 201, answer.json()
    return answer.json()


def signed(token: str) -> dict:
    return {"HTTP_AUTHORIZATION": f"Bearer {token}"}


@pytest.mark.django_db
def test_an_administrator_alone_makes_a_code_and_only_once_confirmed():
    plain = person("ana@example.com")
    confirmed(plain)
    assert plain.post("/api/computers").status_code == 403
    staff = person("admin@example.com", is_staff=True)
    confirmed(staff, timedelta(hours=1))
    assert staff.post("/api/computers").json() == {"error": "confirm_required"}
    confirmed(staff)
    made = staff.post("/api/computers").json()
    assert len(made["code"]) == 19 and made["hint"] == made["code"][-4:]
    assert staff.get("/api/computers").json()["codes"] == [
        {key: made[key] for key in ("id", "hint", "made_at", "expires_at")}
    ]
    assert Code.objects.get().digest != made["code"]


@pytest.mark.django_db
def test_a_machine_enrolls_once_with_a_code_and_its_maker_manages_it():
    staff = administrator()
    code = code_of(staff)
    body = {"code": code.lower(), "name": "Ideapad-5", "agent": "1.0", "facts": FACTS}
    made = Client().post("/api/computers/enroll", body, content_type=JSON)
    assert made.status_code == 201
    found = Computer.objects.get()
    assert str(found.pk) == made.json()["id"] and found.name == "ideapad-5"
    assert found.token == link.digest(made.json()["token"]) and found.facts == FACTS
    assert list(Computer.objects.managed(staff.user)) == [found]
    again = Client().post("/api/computers/enroll", body, content_type=JSON)
    assert (again.status_code, again.json()) == (410, {"error": "code_used"})
    unknown = Client().post(
        "/api/computers/enroll", {**body, "code": "ABCD-EFGH"}, content_type=JSON
    )
    assert (unknown.status_code, unknown.json()) == (404, {"error": "code_unknown"})
    bad = Client().post("/api/computers/enroll", {**body, "code": "ab"}, content_type=JSON)
    assert bad.status_code == 400
    taken = {**body, "code": code_of(staff), "name": "IDEAPAD-5"}
    answer = Client().post("/api/computers/enroll", taken, content_type=JSON)
    assert (answer.status_code, answer.json()) == (409, {"error": "name_taken"})


@pytest.mark.django_db
def test_an_expired_code_is_refused():
    staff = administrator()
    code = code_of(staff)
    Code.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    answer = Client().post("/api/computers/enroll", {"code": code, "name": "pc"}, content_type=JSON)
    assert (answer.status_code, answer.json()) == (410, {"error": "code_expired"})


@pytest.mark.django_db
def test_the_machine_renames_hands_over_its_secrets_and_leaves():
    staff = administrator()
    first = enrolled(staff, "first")
    enrolled(staff, "second")
    machine = Client(**signed(first["token"]))
    clash = machine.put("/api/computers/self", {"name": "second"}, content_type=JSON)
    assert (clash.status_code, clash.json()) == (409, {"error": "name_taken"})
    assert (
        machine.put("/api/computers/self", {"name": "third"}, content_type=JSON).status_code == 204
    )
    put = machine.put("/api/computers/self/recovery-key", {"key": "1234-5678"}, content_type=JSON)
    assert put.status_code == 204
    password = {"password": "restic-secret"}
    assert (
        machine.put("/api/computers/self/backup-password", password, content_type=JSON).status_code
        == 204
    )
    assert Client().put("/api/computers/self", {"name": "x"}, content_type=JSON).status_code == 401

    other = person("ana@example.com")
    confirmed(other)
    secrets = f"/api/computers/{first['id']}/secrets"
    assert other.post(f"{secrets}/recovery-key").status_code == 404
    opened = staff.post(f"{secrets}/recovery-key").json()
    assert opened["value"] == "1234-5678"
    assert staff.post(f"{secrets}/backup-password").json()["value"] == "restic-secret"
    assert list(Opening.objects.values_list("secret", "by")) == [
        ("backup_password", staff.user.pk),
        ("recovery_key", staff.user.pk),
    ]

    assert machine.delete("/api/computers/self").status_code == 204
    assert machine.put("/api/computers/self", {"name": "y"}, content_type=JSON).status_code == 401
    left = Computer.objects.get(name="third")
    assert left.left_at and left.recovery_key
    assert staff.post(f"{secrets}/recovery-key").json()["value"] == "1234-5678"
    # The name is free again for a machine that joins anew.
    enrolled(staff, "third")


DISK = "0b7c4a5e-2f3d-4c1b-9a8e-6d5f4e3c2b1a"
OTHER_DISK = "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b1a"


@pytest.mark.django_db
def test_the_key_names_the_disk_it_opens_which_the_machine_asks_after():
    staff = administrator()
    made = enrolled(staff)
    machine = Client(**signed(made["token"]))
    assert machine.get("/api/computers/self").json() == {"recovery_key_disk": ""}
    old = machine.put("/api/computers/self/recovery-key", {"key": "1111"}, content_type=JSON)
    assert old.status_code == 204
    # A key from an agent that does not send the disk yet is renewed once it does.
    assert machine.get("/api/computers/self").json() == {"recovery_key_disk": ""}
    for wrong in ("sda2", 7, ["x"]):
        sent = {"key": "2222", "disk": wrong}
        answer = machine.put("/api/computers/self/recovery-key", sent, content_type=JSON)
        assert (answer.status_code, answer.json()) == (400, {"error": "invalid_disk"}), wrong
    sent = {"key": "3333", "disk": DISK.upper()}
    assert (
        machine.put("/api/computers/self/recovery-key", sent, content_type=JSON).status_code == 204
    )
    assert machine.get("/api/computers/self").json() == {"recovery_key_disk": DISK}
    assert Client().get("/api/computers/self").status_code == 401
    detail = staff.get(f"/api/computers/{made['id']}").json()
    assert (detail["recovery_key_disk"], detail["replaced_by"]) == (DISK, None)


def _installed(client: Client, name: str, disk: str, serial: str = "PF4ABCDE") -> Computer:
    made = enrolled(client, name)
    hardware = {"vendor": "LENOVO", "product": "21JK", "serial": serial}
    Computer.objects.filter(pk=made["id"]).update(
        facts={**DESKTOP, "machine": {**DESKTOP["machine"], "hardware": hardware}}
    )
    machine = Client(**signed(made["token"]))
    sent = {"key": "1234", "disk": disk}
    assert (
        machine.put("/api/computers/self/recovery-key", sent, content_type=JSON).status_code == 204
    )
    return Computer.objects.get(pk=made["id"])


@pytest.mark.django_db
def test_a_machine_installed_anew_shows_its_old_record_replaced():
    staff = administrator()
    old = _installed(staff, "old-office-pc", DISK)
    new = _installed(staff, "office-pc", OTHER_DISK)
    _installed(staff, "other-pc", DISK, serial="To Be Filled By O.E.M.")
    _installed(staff, "twin-pc", OTHER_DISK, serial="To Be Filled By O.E.M.")
    listed = {
        each["name"]: each["replaced_by"]
        for each in staff.get("/api/computers").json()["computers"]
    }
    assert listed == {
        "office-pc": None,
        "other-pc": None,
        "old-office-pc": "Office-pc",
        "twin-pc": None,
    }
    assert staff.get(f"/api/computers/{old.pk}").json()["replaced_by"] == "Office-pc"
    assert staff.get(f"/api/computers/{new.pk}").json()["replaced_by"] is None
    # The same disk again is the same install that renewed its key, not another.
    Computer.objects.filter(pk=new.pk).update(recovery_key_disk=DISK)
    assert staff.get(f"/api/computers/{old.pk}").json()["replaced_by"] is None


def _sign_in_of(token: str, *hosts: str):
    callbacks = [f"https://{host}/api/session/ponistra/callback" for host in hosts]
    return Client(**signed(token)).put(
        "/api/computers/self/sign-in", {"redirect_uris": callbacks}, content_type=JSON
    )


def _asked(client: Client, given: dict, host: str):
    query = urlencode(
        {
            "response_type": "code",
            "client_id": given["client_id"],
            "redirect_uri": f"https://{host}/api/session/ponistra/callback",
            "scope": "openid email profile",
            "state": "s",
            "nonce": "n",
        }
    )
    return client.post(f"/api/identity/authorize?{query}")


def _exchanged(given: dict, answer, host: str):
    code = parse_qs(urlsplit(answer.json()["redirect"]).query)["code"][0]
    pair = base64.b64encode(f"{given['client_id']}:{given['client_secret']}".encode()).decode()
    return Client().post(
        "/api/identity/token",
        {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": f"https://{host}/api/session/ponistra/callback",
        },
        HTTP_AUTHORIZATION=f"Basic {pair}",
    )


@pytest.mark.django_db
def test_a_machine_signs_its_managers_alone_in_with_a_client_of_its_own():
    staff = administrator()
    machine = enrolled(staff, "pc")
    refused = _sign_in_of(machine["token"], "pc", "elsewhere.example")
    assert (refused.status_code, refused.json()) == (400, {"error": "invalid_redirect_uris"})
    first = _sign_in_of(machine["token"], "pc", "pc.local").json()
    assert first["issuer"] == tokens.issuer()
    again = _sign_in_of(machine["token"], "pc").json()
    assert (
        again["client_id"] == first["client_id"]
        and again["client_secret"] != first["client_secret"]
    )
    application = Application.objects.get()
    assert (application.name, application.redirect_uris, application.everyone) == (
        "pc",
        ["https://pc/api/session/ponistra/callback"],
        False,
    )

    answer = _asked(staff, again, "pc")
    assert answer.status_code == 200, answer.json()
    assert _exchanged(first, answer, "pc").status_code == 401
    token = _exchanged(again, answer, "pc").json()["access_token"]
    userinfo = Client(HTTP_AUTHORIZATION=f"Bearer {token}")
    assert userinfo.get("/api/identity/userinfo").json()["email"] == "admin@example.com"
    # An administrator who does not manage it is turned away, and so is a manager no longer one.
    other = person("ana@example.com", is_staff=True)
    confirmed(other)
    assert _asked(other, again, "pc").json() == {"error": "not_allowed"}
    found = Computer.objects.get(name="pc")
    found.managers.add(other.user)
    assert _asked(other, again, "pc").status_code == 200
    found.managers.remove(staff.user)
    assert userinfo.get("/api/identity/userinfo").status_code == 401

    listed = staff.get("/api/identity/applications").json()["applications"]
    assert [each["computer"] for each in listed] == [True]
    changed = staff.patch(
        f"/api/identity/applications/{application.pk}",
        {"name": "x", "redirect_uris": ["https://x/"]},
        content_type=JSON,
    )
    assert (changed.status_code, changed.json()) == (409, {"error": "computer_application"})
    assert staff.delete(f"/api/identity/applications/{application.pk}").status_code == 409

    desk = Client(**signed(machine["token"]))
    assert desk.put("/api/computers/self", {"name": "desk-2"}, content_type=JSON).status_code == 204
    assert Application.objects.get().name == "desk-2"
    assert desk.delete("/api/computers/self").status_code == 204
    assert not Application.objects.exists()

    kept = enrolled(staff, "kept")
    assert _sign_in_of(kept["token"], "kept").status_code == 200
    removed = staff.delete(f"/api/computers/{Computer.objects.get(name='kept').pk}")
    assert removed.status_code == 204
    assert not Application.objects.exists()


@pytest.mark.django_db
def test_managers_are_added_and_the_last_stays():
    staff = administrator()
    made = enrolled(staff)
    ana = person("ana@example.com")
    base = f"/api/computers/{made['id']}"
    assert ana.get(base).status_code == 404
    assert (
        staff.post(f"{base}/managers", {"user": ana.user.pk}, content_type=JSON).status_code == 204
    )
    assert [each["email"] for each in ana.get(base).json()["managers"]] == [
        "admin@example.com",
        "ana@example.com",
    ]
    assert ana.delete(f"{base}/managers/{staff.user.pk}").status_code == 204
    last = ana.delete(f"{base}/managers/{ana.user.pk}")
    assert (last.status_code, last.json()) == (409, {"error": "last_manager"})


@pytest.mark.django_db
def test_an_administrator_takes_over_a_computer_nobody_manages():
    staff = administrator()
    made = enrolled(staff)
    other = person("boss@example.com", is_staff=True)
    confirmed(other)
    assert other.post(f"/api/computers/{made['id']}/take").status_code == 404
    User.objects.filter(pk=staff.user.pk).update(is_active=False)
    assert [each["id"] for each in other.get("/api/computers").json()["orphaned"]] == [made["id"]]
    assert other.post(f"/api/computers/{made['id']}/take").status_code == 204
    assert other.get(f"/api/computers/{made['id']}").status_code == 200


@pytest.mark.django_db
def test_a_workstation_gets_a_taskbar_of_its_own_or_the_offices(monkeypatch, caplog):
    looked = []

    def site_icon(href):
        looked.append(href)
        return None if "dark" in href else b"\x89PNG"

    monkeypatch.setattr(links, "site_icon", site_icon)
    staff = administrator()
    made = enrolled(staff)
    ana = person("Ana@Example.com")
    address = f"/api/computers/{made['id']}"
    assert staff.patch(address, {"taskbar": None}, content_type=JSON).json() == {
        "error": "not_workstation"
    }
    Computer.objects.update(facts=DESKTOP)
    assert staff.patch(address, {"taskbar": None}, content_type=JSON).json() == {"unsent": []}
    assert staff.patch(address, {"user": ana.user.pk}, content_type=JSON).status_code == 400
    listed = staff.get("/api/computers").json()
    assert "user" not in listed["computers"][0]
    assert listed["computers"][0]["taskbar"] is None
    assert listed["taskbar"] == seat.default()
    assert [app["target"] for app in listed["taskbar"]] == [
        "/",
        "/files",
        "/mail",
        "/calendar",
        "/chat",
    ]

    for wrong in (
        [MAIL, MAIL],
        [{**MAIL, "target": "//elsewhere"}],
        [{**MAIL, "name": ""}],
        [{**PLAYER, "target": "http://opus.example"}],
        [PLAYER, {**PLAYER, "id": "player-2"}],
        [{**MAIL, "id": f"app-{n}"} for n in range(13)],
    ):
        answer = staff.patch(address, {"taskbar": wrong}, content_type=JSON)
        assert answer.json() == {"error": "invalid_taskbar"}, wrong
    dark = {"id": "dark", "name": "Dark", "kind": "url", "target": "https://dark.example"}
    icon = "data:image/png;base64," + base64.b64encode(b"\x89PNG").decode()
    for _ in range(2):
        staff.patch(address, {"taskbar": [MAIL, PLAYER, dark]}, content_type=JSON)
        assert Computer.objects.get().taskbar == [MAIL, {**PLAYER, "icon": icon}, dark]
    assert sorted(looked) == [dark["target"], dark["target"], PLAYER["target"]]
    assert caplog.messages.count("taskbar: no icon found for https://dark.example") == 2
    staff.patch(address, {"taskbar": None}, content_type=JSON)
    assert Computer.objects.get().taskbar is None

    ana.patch(address, {"taskbar": [MAIL]}, content_type=JSON)
    assert ana.put("/api/computers/taskbar", {"apps": [MAIL]}, content_type=JSON).status_code == 403
    answer = staff.put("/api/computers/taskbar", {"apps": [MAIL]}, content_type=JSON)
    assert answer.json() == {"unsent": []}
    assert Taskbar.objects.get().apps == [MAIL]
    assert staff.get("/api/computers").json()["taskbar"] == [MAIL]


@pytest.mark.django_db
def test_each_person_keeps_an_order_of_their_own():
    staff = administrator()
    ana = person("ana@example.com")

    def put(*ids):
        return staff.put("/api/computers/order", {"ids": ids}, content_type=JSON).status_code

    assert put("a", "b", "c") == 204
    assert put("c", "b") == 204
    assert staff.get("/api/computers").json()["order"] == ["c", "b", "a"]
    assert ana.get("/api/computers").json()["order"] == []
    assert put(1) == 400


class Agent:
    """The machine's end of a link or of a stream."""

    def __init__(self, path: str, token: str, task_group, subprotocols=(link.SUBPROTOCOL,)):
        self.to_server, received = create_memory_object_stream[dict](100)
        sent, self.from_server = create_memory_object_stream[dict](100)
        headers = [(b"authorization", f"Bearer {token}".encode())]
        scope = {
            "type": "websocket",
            "path": path,
            "headers": headers,
            "subprotocols": list(subprotocols),
        }
        self.to_server.send_nowait({"type": "websocket.connect"})
        handler = streams.socket if path.startswith("/api/computers/streams/") else link.socket
        task_group.start_soon(handler, scope, received.receive, sent.send)

    async def message(self) -> dict:
        with fail_after(10):
            return await self.from_server.receive()

    async def frame(self) -> dict:
        message = await self.message()
        assert message["type"] == "websocket.send", message
        return json.loads(message["text"])

    def say(self, frame: dict) -> None:
        self.to_server.send_nowait({"type": "websocket.receive", "text": json.dumps(frame)})

    def send_bytes(self, data: bytes) -> None:
        self.to_server.send_nowait({"type": "websocket.receive", "bytes": data})

    def close(self, code: int = 1000, reason: str = "") -> None:
        self.to_server.send_nowait({"type": "websocket.disconnect", "code": code, "reason": reason})


async def _linked(token: str, tg, facts: dict = FACTS) -> Agent:
    agent = Agent(link.PATH, token, tg)
    assert await agent.message() == {"type": "websocket.accept", "subprotocol": link.SUBPROTOCOL}
    agent.say({"type": "hello", "agent": "1.1", "facts": facts})
    with fail_after(10):
        while not link.connected((await sync_to_async(Computer.objects.get)()).pk):
            await sleep(0.01)
    if facts is FACTS:
        forgets = await _answered(agent, 200)
        assert (forgets["method"], forgets["path"]) == ("DELETE", "/v1/site")
    return agent


@pytest.mark.parametrize(
    ("facts", "title"),
    [
        ({}, "Prd"),
        ({"machine": None}, "Prd"),
        ({"machine": {"title": ""}}, "Prd"),
        ({"machine": {"title": 5}}, "Prd"),
        ({"machine": {"title": "Glavni poslužitelj"}}, "Glavni poslužitelj"),
    ],
)
def test_a_computer_goes_by_the_name_the_machine_keeps_or_its_hostname(facts, title):
    assert Computer(name="prd", facts=facts).title == title


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_request_goes_over_the_link_as_the_person_and_its_answer_comes_back():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    ana = await sync_to_async(person)("Ana@Example.com")
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg)

        async def answering():
            frame = await agent.frame()
            assert frame == {
                "type": "request",
                "id": frame["id"],
                "method": "GET",
                "path": "/v1/pressure?span=90m",
                "account": "admin@example.com",
            }
            agent.say(
                {
                    "type": "response",
                    "id": frame["id"],
                    "status": 200,
                    "content_type": "application/json",
                    "body": {"cpu": 0.5},
                }
            )

        tg.start_soon(answering)
        answer = await browser.get(f"/api/computers/{made['id']}/agent/v1/pressure?span=90m")
        assert (answer.status_code, answer.json()) == (200, {"cpu": 0.5})

        stranger = AsyncClient()
        await stranger.aforce_login(ana.user)
        forbidden = await stranger.get(f"/api/computers/{made['id']}/agent/v1/pressure")
        assert forbidden.status_code == 403

        found = await sync_to_async(Computer.objects.get)()
        assert found.agent == "1.1" and found.connected_at is not None

        await sync_to_async(Subscription.objects.create)(
            user=staff.user, endpoint="https://push.example/1", p256dh=b"", auth=b""
        )
        alert = {"id": "units", "severity": "critical", "text": "failed units", "kind": "units"}
        agent.say({"type": "alerts", "alerts": [alert]})
        with fail_after(10):
            while not (await sync_to_async(Computer.objects.get)()).alerts:
                await sleep(0.01)

        async def left_alone():
            for path, body in (
                ("/v1/watch", {"targets": []}),
                (holding.PATH, None),
                ("/v1/guests", []),
            ):
                frame = await agent.frame()
                assert (frame["method"], frame["path"]) == ("GET", path)
                agent.say({"type": "response", "id": frame["id"], "status": 200, "body": body})

        tg.start_soon(left_alone)
        await sync_to_async(settle)(faults.SOURCE, await faults.read())
        notice = await sync_to_async(Notice.objects.get)()
        assert notice.kind == Notice.Kind.FAULT and notice.data["event"] == "raised"
        assert notice.urgency == Notice.Urgency.HIGH

        await sync_to_async(confirmed)(browser, timedelta(hours=1))
        assert (await browser.delete(f"/api/computers/{made['id']}")).status_code == 403
        await sync_to_async(confirmed)(browser)
        assert (await browser.delete(f"/api/computers/{made['id']}")).status_code == 204
        assert await agent.message() == {"type": "websocket.close", "code": link.GONE}
        agent.close(link.GONE)


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_page_before_the_keep_contract_is_refused_a_newer_policy_and_writes_none():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    newer = {"Agent-Contract": str(CONTRACT)}
    base = f"/api/computers/{made['id']}/agent"
    keep = {"hourly": 0, "daily": 7, "weekly": 0, "monthly": 0}
    held = {"name": "web", "snapshots": 3, "snapshot_policy": "daily=7"}
    kept = {"name": "web", "snapshots": 3, "keep": keep}
    seen = []
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg)

        async def answering(*bodies):
            for body in bodies:
                frame = await agent.frame()
                seen.append((frame["method"], frame["path"]))
                agent.say({"type": "response", "id": frame["id"], "status": 200, "body": body})

        tg.start_soon(
            answering, held, kept, kept, [kept], {"default_keep": keep}, kept, {"title": "Data"}, {}
        )
        assert (await browser.get(f"{base}/v1/guests/web")).json() == held
        refused = await browser.get(f"{base}/v1/guests/web")
        assert (refused.status_code, refused.json()["error"]) == (409, "agent_contract")
        assert (await browser.get(f"{base}/v1/guests/web", headers=newer)).json() == kept
        assert (await browser.get(f"{base}/v1/guests")).json() == [kept]
        assert (await browser.get(f"{base}/v1/backup")).status_code == 409
        assert (await browser.get(f"{base}/v1/guests/web", headers=newer)).status_code == 200
        for path, body in [
            ("/v1/guests/web/backup", {"snapshots": "", "backup": "6h"}),
            ("/v1/datasets/tank%2Fdata", {"keep": None}),
        ]:
            written = await browser.put(f"{base}{path}", body, content_type=JSON)
            assert (written.status_code, written.json()["error"]) == (409, "agent_contract")
        titled = {"title": "Data"}
        renamed = await browser.put(f"{base}/v1/datasets/tank%2Fdata", titled, content_type=JSON)
        assert renamed.status_code == 200
        written = await browser.put(
            f"{base}/v1/guests/web/backup", {"snapshots": None}, content_type=JSON, headers=newer
        )
        assert written.status_code == 200
        assert seen == [
            ("GET", "/v1/guests/web"),
            ("GET", "/v1/guests/web"),
            ("GET", "/v1/guests/web"),
            ("GET", "/v1/guests"),
            ("GET", "/v1/backup"),
            ("GET", "/v1/guests/web"),
            ("PUT", "/v1/datasets/tank/data"),
            ("PUT", "/v1/guests/web/backup"),
        ]
        agent.close()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_an_unknown_machine_is_refused_before_the_link_opens():
    async with create_task_group() as tg:
        agent = Agent(link.PATH, "unknown", tg)
        assert await agent.message() == {"type": "websocket.close", "code": link.GONE}


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_stream_carries_bytes_both_ways_and_a_refusal_raises():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    found = await sync_to_async(Computer.objects.get)()
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg)
        opening = []

        async def opened():
            opening.append(
                await streams.opened(found, "GET", "/v1/guests/web/sftp", "ana@example.com")
            )

        tg.start_soon(opened)
        frame = await agent.frame()
        assert frame["type"] == "stream" and frame["path"] == "/v1/guests/web/sftp"
        stream = Agent(f"/api/computers/streams/{frame['id']}", made["token"], tg)
        assert (await stream.message())["type"] == "websocket.accept"
        with fail_after(10):
            while not opening:
                await sleep(0.01)
        opening[0].write(b"init")
        assert await stream.message() == {"type": "websocket.send", "bytes": b"init"}
        stream.send_bytes(b"version")
        assert await opening[0].read() == b"version"
        stream.close(1000)
        assert await opening[0].read() == b"" and opening[0].ended == (1000, "")

        async def refused():
            with pytest.raises(streams.Refused) as caught:
                await streams.opened(found, "GET", "/v1/consoles/x", "ana@example.com")
            opening.append(caught.value)

        tg.start_soon(refused)
        frame = await agent.frame()
        stream = Agent(f"/api/computers/streams/{frame['id']}", made["token"], tg)
        assert (await stream.message())["type"] == "websocket.accept"
        stream.close(1011, "not your ticket")
        with fail_after(10):
            while len(opening) < 2:
                await sleep(0.01)
        assert (opening[1].status, opening[1].error) == (502, "not your ticket")

        async def chunks():
            yield b"iso-1"
            yield b"iso-2"

        async def upload():
            opening.append(
                await streams.uploaded(
                    found, "POST", "/v1/isos?name=a", "ana@example.com", chunks()
                )
            )

        tg.start_soon(upload)
        frame = await agent.frame()
        stream = Agent(f"/api/computers/streams/{frame['id']}", made["token"], tg)
        assert (await stream.message())["type"] == "websocket.accept"
        assert (await stream.message())["bytes"] == b"iso-1"
        assert (await stream.message())["bytes"] == b"iso-2"
        assert (await stream.message())["text"] == streams.END
        stream.say(
            {
                "type": "response",
                "id": frame["id"],
                "status": 201,
                "content_type": "application/json",
                "body": {"name": "a"},
            }
        )
        assert (await stream.message())["type"] == "websocket.close"
        stream.close(1000)
        with fail_after(10):
            while len(opening) < 3:
                await sleep(0.01)
        assert opening[2] == (201, "application/json", b'{"name": "a"}')
        agent.close()


async def _answered(agent: Agent, status: int = 204) -> dict:
    frame = await agent.frame()
    agent.say({"type": "response", "id": frame["id"], "status": status})
    return frame


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_workstation_catches_up_when_it_links_and_hears_every_change(monkeypatch):
    monkeypatch.setattr(links, "site_icon", lambda href: b"\x89PNG")
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg, DESKTOP)
        taskbar = await _answered(agent)
        assert (taskbar["method"], taskbar["path"]) == ("PUT", seat.TASKBAR)
        assert taskbar["body"] == {"apps": seat.default()}
        assert taskbar["account"] == "admin@example.com"

        async def refusing():
            await _answered(agent, 400)

        tg.start_soon(refusing)
        answer = await browser.put("/api/computers/taskbar", {"apps": [MAIL]}, content_type=JSON)
        assert answer.json() == {"unsent": ["Thinkpad-e14-bc1x"]}

        async def answering():
            frame = await agent.frame()
            icon = "data:image/png;base64," + base64.b64encode(b"\x89PNG").decode()
            assert frame["body"] == {"apps": [{**PLAYER, "icon": icon}]}
            agent.say({"type": "response", "id": frame["id"], "status": 204})

        tg.start_soon(answering)
        address = f"/api/computers/{made['id']}"
        answer = await browser.patch(address, {"taskbar": [PLAYER]}, content_type=JSON)
        assert answer.json() == {"unsent": []}
        agent.close()


CORES = {"machine": {"os": {"variant": "base"}, "hardware": {"cpus": 4}}}


def _values(cpu: float, memory: int, receive: int, send: int) -> dict:
    return {"cpu": cpu, "memory": memory, "receive": receive, "send": send}


SAID = {
    "/v1/pressure": {
        "machine": _values(1, 50, 100, 20),
        "causes": [{"resource": "cpu", "level": "busy", "text": "CPU waits"}],
    },
    "/v1/resources": {
        "memory": {"total": 200, "available": 50},
        "filesystems": [
            {"path": "/var", "size": 100, "avail": 70},
            {"path": "/boot", "size": 100, "avail": 5},
        ],
    },
    "/v1/pools": [{"name": "tank", "size": 1000, "allocated": 625}],
    "/v1/guests": [
        {"name": "web", "status": "Running"},
        {"name": "db", "status": "Stopped", "autostart": True},
        {"name": "db-before", "status": "Stopped", "replaced_at": "2026-12-01T08:00:00Z"},
        {"name": "mail", "status": "Stopped", "standby_copy": {"source": "b"}},
    ],
    "/v1/backup": {
        "rule": {"repository": "r"},
        "guests": [
            # 02:30 at +02:00 is before 01:15 at +01:00, though it reads later.
            {"guest": "web", "backup": "1d", "last": {"ok_at": "2026-10-25T02:30:00+02:00"}},
            {
                "guest": "db",
                "backup": "1d",
                "last": {"ok_at": "0001-01-01T00:00:00Z", "error": "boom"},
            },
            {"guest": "old", "backup": "never", "last": {"ok_at": "2026-11-01T00:00:00Z"}},
        ],
        "datasets": [{"name": "work", "last": {"ok_at": "2026-10-25T01:45:00+01:00"}}],
    },
    "/v1/transfer/standby": [
        {"guest": "web", "target": "b", "last_ok": "2026-12-07T08:00:00Z", "copy": "ran"},
        {"guest": "db", "target": "b", "last_ok": "2026-12-07T07:00:00Z", "held": "it ran on b"},
    ],
    "/v1/transfer/copies": [{"guest": "mail", "source": "b", "running": True}],
}


async def _summary(browser: AsyncClient, agent: Agent, said: dict, tg) -> dict:
    """The summary while the machine answers each path with what `said` holds, 503 for the rest."""

    async def answering():
        for _ in SAID:
            frame = await agent.frame()
            answer = {"type": "response", "id": frame["id"], "status": 503}
            if frame["path"] in said:
                answer |= {"status": 200, "body": said[frame["path"]]}
                answer["content_type"] = "application/json"
            agent.say(answer)

    tg.start_soon(answering)
    (summed,) = (await browser.get("/api/computers/summary")).json().values()
    return summed


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_the_summary_says_how_a_computer_stands_and_null_for_what_it_did_not_say():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg, CORES)
        assert (await _answered(agent, 200))["path"] == "/v1/site"
        assert await _summary(browser, agent, SAID, tg) == {
            "causes": [{"resource": "cpu", "level": "busy", "text": "CPU waits"}],
            "cpu": 25.0,
            "memory": {"used": 150, "total": 200},
            "network": 120,
            "disk": {"name": "tank", "used": 625, "size": 1000, "share": 62.5, "full": False},
            "guests": {"running": 1, "total": 2, "down": 1},
            "backup": {"set": True, "last": "2026-10-25T01:45:00+01:00", "failed": 1},
            "copies": {
                "standby": 2,
                "last": "2026-12-07T07:00:00Z",
                "kept": 1,
                "away": [{"guest": "web", "target": "b"}],
                "leads": ["mail"],
                "held": [{"guest": "db", "why": "it ran on b"}],
            },
            "alone": None,
        }

        # Nothing of the pools, so nothing of the fullest disk; a guest of an unknown shape.
        partly = {"/v1/resources": SAID["/v1/resources"], "/v1/guests": [{"name": "web"}]}
        assert await _summary(browser, agent, partly, tg) == {
            "causes": None,
            "cpu": None,
            "memory": {"used": 150, "total": 200},
            "network": None,
            "disk": None,
            "guests": None,
            "backup": None,
            "copies": None,
            "alone": None,
        }
        agent.close()


def test_the_server_whose_guest_holds_the_pairs_address_takes_ponistra_down_with_it():
    pair = {"address": "192.0.2.10", "problem": "disconnected"}
    other = {"name": "web", "addresses": None}
    ours = {"name": "ponistra", "addresses": [{"interface": "eth0", "address": "192.0.2.10"}]}
    assert summary._alone([other, ours], pair) == "disconnected"
    assert summary._alone([other, ours], pair | {"problem": ""}) == ""
    assert summary._alone([other], pair) == ""
    assert summary._alone([ours], None) is None
