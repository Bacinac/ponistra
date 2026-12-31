import json
from uuid import UUID

import pytest
from anyio import create_task_group, fail_after, sleep
from asgiref.sync import sync_to_async
from django.test import AsyncClient, Client

from apps.access.tests.test_access import JSON
from apps.computers import faults, link
from apps.computers.models import Computer
from apps.computers.tests.test_computers import Agent, administrator, code_of, signed
from apps.watches.models import Command, Sample, Watch
from apps.watches.tests.test_watches import told

SERVER = {"mode": "server", "machine": {"hostname": "web"}, "agent": {"platform": "linux/amd64"}}
LATER = {
    "uptime": "1060.00 3000.00",
    "cpu": "cpu  130 0 130 860 0 0 0 0 0 0\ncpu0 65 0 65 430 0 0 0 0 0 0\n"
    "cpu1 65 0 65 430 0 0 0 0 0 0",
    "version": "3",
}
# One process on both cards of a server with two alike.
CARDS = [
    {
        "pci": slot,
        "at": "2026-12-30T10:20:00Z",
        "model": "Tesla P100",
        "total": {"gpu": 32},
        "consumers": [
            {
                "guest": "",
                "container": "abc",
                "name": "llama",
                "pid": 42,
                "process": "llama-server",
                "shared": False,
                "values": {"sm": 30},
            }
        ],
    }
    for slot in ("0000:04:00.0", "0000:82:00.0")
]


@pytest.fixture
def anyio_backend():
    return "asyncio"


def enrolled(staff: Client, name: str, facts: dict = SERVER) -> dict:
    answer = Client().post(
        "/api/computers/enroll",
        {"code": code_of(staff), "name": name, "agent": "0.3.0", "facts": facts},
        content_type=JSON,
    )
    assert answer.status_code == 201, answer.json()
    return answer.json()


async def linked(made: dict, tg, facts: dict = SERVER) -> Agent:
    agent = Agent(link.PATH, made["token"], tg)
    assert (await agent.message())["type"] == "websocket.accept"
    agent.say({"type": "hello", "agent": "0.3.0", "facts": facts})
    with fail_after(10):
        while (
            not link.connected(UUID(made["id"]))
            or not await sync_to_async(
                Computer.objects.filter(pk=made["id"], agent="0.3.0").exists
            )()
        ):
            await sleep(0.01)
    return agent


async def until(found):
    with fail_after(10):
        while not (value := await sync_to_async(found)()):
            await sleep(0.01)
    return value


def reports(agent: Agent, text: str, **more) -> None:
    agent.say({"type": "report", "report": text, **more})


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_server_with_the_agent_reports_through_its_link_into_a_watch_of_its_own():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff, "web")
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    async with create_task_group() as tg:
        agent = await linked(made, tg)
        reports(agent, told(version="3"))
        await until(Sample.objects.exists)
        reports(agent, told(**LATER, gpus=json.dumps(CARDS)))
        await until(lambda: Sample.objects.count() == 2)

        listed = (await browser.get("/api/watches")).json()["watches"]
        assert [(each["kind"], each["name"], each["state"]) for each in listed] == [
            ("server", "Web", "up")
        ]
        shown = (await browser.get(f"/api/watches/{listed[0]['id']}")).json()
        assert shown["computer"] == made["id"] and shown["address"] is None
        assert (shown["listening"], shown["outdated"], shown["older"]) == (True, False, False)
        assert shown["report"]["host"] == "web" and shown["report"]["cpu"] == 50.0
        assert [each["cpu"] for each in shown["points"]] == [None, 50.0]
        assert "gpus" not in shown["points"][0]
        assert shown["points"][1]["gpus"] == {card["pci"]: card["total"] for card in CARDS}
        assert shown["report"]["gpus"] == CARDS and shown["report"]["unread"] == []
        # It is shown by its watch alone, and its silence is the watch's to tell.
        assert (await browser.get("/api/computers")).json()["computers"] == []
        assert await sync_to_async(faults._known)() == []

        restart = {"of": "container", "action": "restart", "name": "web"}
        asks = f"/api/watches/{listed[0]['id']}/commands"
        asked = (await browser.post(asks, restart, content_type=JSON)).json()
        frame = await agent.frame()
        assert (frame["type"], frame["method"], frame["path"]) == (
            "request",
            "POST",
            "/v1/server/commands",
        )
        assert frame["body"] == restart and frame["account"] == "admin@example.com"
        answer = {"code": 0, "output": "web\n"}
        agent.say({"type": "response", "id": frame["id"], "status": 200, "body": answer})
        await until(Command.objects.filter(ended_at__isnull=False).exists)
        ended = (await browser.get(f"{asks}/{asked['id']}")).json()
        assert (ended["state"], ended["code"], ended["output"]) == ("done", 0, "web\n")

        (await browser.post(asks, restart, content_type=JSON)).json()
        frame = await agent.frame()
        agent.say({"type": "response", "id": frame["id"], "status": 400, "body": {"error": "no"}})
        await until(lambda: Command.objects.filter(ended_at__isnull=False).count() == 2)
        refused = await sync_to_async(Command.objects.order_by("-pk").first)()
        assert (refused.code, refused.output) == (2, '400 {"error": "no"}')

        # Nothing was answered to a server that names no script, and nothing asked of its site.
        assert agent.from_server.statistics().current_buffer_used == 0
        agent.close()
        await until(lambda: not link.connected(UUID(made["id"])))
        assert (await browser.post(asks, restart, content_type=JSON)).json() == {
            "error": "not_listening"
        }
        tg.cancel_scope.cancel()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_the_script_is_replaced_only_by_the_server_that_holds_its_address():
    staff = await sync_to_async(administrator)()
    watch = await sync_to_async(
        lambda: staff.post("/api/watches", {"kind": "server", "name": "Rack"}, JSON).json()
    )()
    script = "/api/heard/" + watch["address"].rsplit("/", 1)[1]
    assert (await sync_to_async(staff.post)(script, told(), "text/plain")).status_code == 200
    made = await sync_to_async(enrolled)(staff, "web")
    other = await sync_to_async(enrolled)(staff, "other")
    machine = await sync_to_async(enrolled)(
        staff, "prd", {"machine": {"os": {"variant": "desktop"}}}
    )
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    async with create_task_group() as tg:
        agent = await linked(made, tg)
        # A paused watch reads nothing, so it is neither handed over nor confirmed.
        own = f"/api/watches/{watch['id']}"
        paused = {"type": "reported", "replaced": False, "error": "paused"}
        await browser.patch(own, {"paused": True}, content_type=JSON)
        reports(agent, told(**LATER), replaces=watch["address"])
        assert await agent.frame() == paused
        assert await sync_to_async(Watch.objects.filter(computer__isnull=False).count)() == 0
        assert await sync_to_async(Sample.objects.count)() == 1
        await browser.patch(own, {"paused": False}, content_type=JSON)
        reports(agent, told(**LATER), replaces=watch["address"])
        assert await agent.frame() == {"type": "reported", "replaced": True}
        shown = (await browser.get(own)).json()
        # The watch with what it kept is the computer's, measured against the script's last.
        assert (shown["computer"], shown["name"]) == (made["id"], "Rack")
        assert [each["cpu"] for each in shown["points"]] == [None, 50.0]
        assert await sync_to_async(Watch.objects.count)() == 1
        # The script is heard no more, yet the server that has not removed it is told again.
        again = await sync_to_async(staff.post)(script, told(), "text/plain")
        assert (again.status_code, again.json()["msg"]) == (410, "replaced")
        assert (await sync_to_async(staff.get)(script + "/commands")).status_code == 404
        assert await sync_to_async(Sample.objects.count)() == 2
        reports(agent, told(**LATER), replaces=watch["address"])
        assert await agent.frame() == {"type": "reported", "replaced": True}
        # Paused once it is the computer's, it still confirms no report it did not read.
        await browser.patch(own, {"paused": True}, content_type=JSON)
        reports(agent, told(host="unread"), replaces=watch["address"])
        assert await agent.frame() == paused
        await browser.patch(own, {"paused": False}, content_type=JSON)
        reports(agent, told(**LATER), replaces=watch["address"])
        assert await agent.frame() == {"type": "reported", "replaced": True}
        assert (await browser.get(own)).json()["report"]["host"] == "web"

        second = await linked(other, tg)
        reports(second, told(), replaces=watch["address"])
        assert await second.frame() == {
            "type": "reported",
            "replaced": False,
            "error": "another_server",
        }
        # Told why, it keeps its script, and its report here is a watch of its own.
        own = await until(Watch.objects.filter(computer=other["id"]).first)
        assert own.pk != watch["id"] and own.report["host"] == "web"
        reports(second, told(), replaces="https://elsewhere.example/api/heard/" + "x" * 32)
        assert (await second.frame())["error"] == "unknown_script"
        reports(agent, told(), replaces=f"/api/heard/{'y' * 32}")
        assert (await agent.frame())["error"] == "unknown_script"

        # A machine with Ponistra OS has no report, and what is no report is not read.
        third = await linked(machine, tg, {"machine": {"os": {"variant": "desktop"}}})
        await third.frame()
        reports(third, told())
        reports(agent, "nothing")
        reports(agent, json.dumps(5))
        agent.say({"type": "report", "report": 5})
        reports(agent, told(host="last"))
        await until(Watch.objects.filter(pk=watch["id"], report__host="last").exists)
        assert await sync_to_async(Watch.objects.count)() == 2

        # Once it leaves Ponistra the watch stays, the server's own to report to again.
        left = await sync_to_async(Client().delete)("/api/computers/self", **signed(made["token"]))
        assert left.status_code == 204
        shown = (await browser.get(f"/api/watches/{watch['id']}")).json()
        assert shown["computer"] is None and shown["address"] == watch["address"]
        tg.cancel_scope.cancel()
