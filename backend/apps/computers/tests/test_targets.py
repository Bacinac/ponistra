import json
import uuid

import pytest
from anyio import create_task_group, fail_after, sleep
from asgiref.sync import sync_to_async
from django.test import AsyncClient

from apps.access.tests.test_access import JSON, person
from apps.computers import link
from apps.computers.tests.test_computers import DESKTOP, Agent, administrator, enrolled

TARGET = {"name": "dev", "addresses": ["10.0.0.2"], "joined_at": "2026-12-11T10:00:00Z"}


async def _linked(made: dict, tg, said: dict, facts: dict | None = None) -> list[dict]:
    """The machine linked, answering each request with what `said` holds for its method and path
    and 200 for the rest; the requests it was sent."""
    agent = Agent(link.PATH, made["token"], tg)
    assert (await agent.message())["type"] == "websocket.accept"
    agent.say({"type": "hello", "agent": "1.1", "facts": facts or {}})
    asked = []

    async def answering():
        while True:
            frame = await agent.from_server.receive()
            if frame["type"] != "websocket.send":
                return
            frame = json.loads(frame["text"])
            asked.append(frame)
            status, body = said.get((frame["method"], frame["path"]), (200, {}))
            agent.say(
                {
                    "type": "response",
                    "id": frame["id"],
                    "status": status,
                    "content_type": "application/json",
                    "body": body,
                }
            )

    tg.start_soon(answering)
    with fail_after(10):
        while not link.connected(made["id"]):
            await sleep(0.01)
    return asked


def _transfers(asked: list[dict]) -> list[dict]:
    return [each for each in asked if each["path"].startswith("/v1/transfer/")]


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_ponistra_joins_a_server_it_offers_as_the_keeper_of_copies_and_carries_its_token():
    staff = await sync_to_async(administrator)()
    source = await sync_to_async(enrolled)(staff, "prd")
    target = await sync_to_async(enrolled)(staff, "dev")
    desk = await sync_to_async(enrolled)(staff, "desk")
    await sync_to_async(enrolled)(staff, "away")
    ana = await sync_to_async(person)("ana@example.com")
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    path = f"/api/computers/{source['id']}/targets"
    receive = {("POST", "/v1/transfer/receive"): (200, {"token": "T", "expires_at": "soon"})}
    async with create_task_group() as tg:
        for each in (source, target, desk):
            each["id"] = uuid.UUID(each["id"])
        sent = await _linked(source, tg, {("POST", "/v1/transfer/targets"): (200, TARGET)})
        kept = await _linked(target, tg, receive)
        await _linked(desk, tg, {}, DESKTOP)

        offered = await browser.get(path)
        assert (offered.status_code, offered.json()) == (
            200,
            [{"id": str(target["id"]), "name": "dev", "title": "Dev"}],
        )

        answer = await browser.post(path, {"computer": str(target["id"])}, content_type=JSON)
        assert (answer.status_code, answer.json()) == (200, TARGET)
        (asked,) = _transfers(kept)
        assert (asked["method"], asked["path"], asked["account"]) == (
            "POST",
            "/v1/transfer/receive",
            "admin@example.com",
        )
        (given,) = _transfers(sent)
        assert (given["method"], given["path"], given["body"]) == (
            "POST",
            "/v1/transfer/targets",
            {"token": "T"},
        )

        for unknown in (source["id"], desk["id"]):
            refused = await browser.post(path, {"computer": str(unknown)}, content_type=JSON)
            assert refused.status_code == 404

        stranger = AsyncClient()
        await stranger.aforce_login(ana.user)
        assert (await stranger.get(path)).status_code == 404
        assert len(_transfers(kept)) == len(_transfers(sent)) == 1

        receive[("POST", "/v1/transfer/receive")] = (409, {"error": "a transfer runs"})
        refused = await browser.post(path, {"computer": str(target["id"])}, content_type=JSON)
        assert (refused.status_code, refused.json()) == (409, {"error": "a transfer runs"})
        assert len(_transfers(sent)) == 1
        tg.cancel_scope.cancel()


def _guest(name: str, *addresses: str) -> dict:
    return {
        "name": name,
        "status": "Running",
        "addresses": [{"address": each, "interface": "eth0"} for each in addresses],
    }


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_the_guests_that_carry_the_pair_are_named_with_their_roles(monkeypatch):
    monkeypatch.setenv("PONISTRA_ADDRESS", "10.0.0.9")
    monkeypatch.setenv("PONISTRA_PEER", "10.0.0.20:5433")
    staff = await sync_to_async(administrator)()
    server = await sync_to_async(enrolled)(staff, "prd")
    ana = await sync_to_async(person)("ana@example.com")
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    path = f"/api/computers/{server['id']}/installations"
    guests = [
        _guest("app", "10.0.0.5/24"),
        _guest("standby", "10.0.0.20/24", "fd00::20/64"),
        _guest("ponistra", "10.0.0.10/24", "10.0.0.9/32"),
        _guest("stopped"),
    ]
    said = {("GET", "/v1/guests"): (200, guests)}
    async with create_task_group() as tg:
        server["id"] = uuid.UUID(server["id"])
        await _linked(server, tg, said)

        answer = await browser.get(path)
        assert (answer.status_code, answer.json()) == (
            200,
            [{"guest": "standby", "role": "standby"}, {"guest": "ponistra", "role": "primary"}],
        )

        stranger = AsyncClient()
        await stranger.aforce_login(ana.user)
        assert (await stranger.get(path)).status_code == 404

        said[("GET", "/v1/guests")] = (500, {"error": "incus is down"})
        assert (await browser.get(path)).status_code == 500

        monkeypatch.delenv("PONISTRA_ADDRESS")
        monkeypatch.delenv("PONISTRA_PEER")
        alone = await browser.get(path)
        assert (alone.status_code, alone.json()) == (200, [])
        tg.cancel_scope.cancel()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_guest_deleted_with_force_reaches_the_machine_with_its_body():
    staff = await sync_to_async(administrator)()
    server = await sync_to_async(enrolled)(staff, "dev")
    browser = AsyncClient()
    await browser.aforce_login(staff.user)
    path = f"/api/computers/{server['id']}/agent/v1/guests/dida"
    async with create_task_group() as tg:
        server["id"] = uuid.UUID(server["id"])
        asked = await _linked(server, tg, {})
        answer = await browser.delete(path, {"force": True}, content_type=JSON)
        assert answer.status_code == 200
        (sent,) = [each for each in asked if each["path"] == "/v1/guests/dida"]
        assert (sent["method"], sent["body"]) == ("DELETE", {"force": True})
        tg.cancel_scope.cancel()
