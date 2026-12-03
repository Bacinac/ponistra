import json

import pytest
from anyio import create_task_group
from asgiref.sync import sync_to_async
from django.test import AsyncClient

from apps.access.tests.test_access import person
from apps.chat.models import Conversation
from apps.computers import help
from apps.computers.models import Computer
from apps.computers.tests.test_computers import (
    DESKTOP,
    FACTS,
    _answered,
    _linked,
    administrator,
    enrolled,
)
from apps.meetings.models import Meeting
from apps.users.models import User

pytestmark = pytest.mark.django_db(transaction=True)

ASKING = {"id": "h1", "state": "asking", "account": "admin@example.com"}


async def _caught_up(agent) -> None:
    """The taskbar and the user every workstation is sent as it links."""
    await _answered(agent)
    await _answered(agent)


async def _browser(user) -> AsyncClient:
    browser = AsyncClient()
    await browser.aforce_login(user)
    return browser


@pytest.mark.anyio
async def test_the_manager_asks_for_the_screen_in_a_meeting_made_for_it():
    staff = await sync_to_async(administrator)()
    await sync_to_async(User.objects.filter(pk=staff.user.pk).update)(
        first_name="Ivo\x07", last_name="Bošković"
    )
    made = await sync_to_async(enrolled)(staff)
    browser = await _browser(await sync_to_async(User.objects.get)(pk=staff.user.pk))
    address = f"/api/computers/{made['id']}/help"
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg, DESKTOP)
        await _caught_up(agent)

        async def answering():
            frame = await agent.frame()
            assert (frame["method"], frame["path"]) == ("POST", help.HELP)
            assert frame["account"] == "admin@example.com"
            assert frame["body"]["name"] == "Ivo Bošković"
            meeting = frame["body"]["meeting"]
            assert meeting.startswith("/meet/")
            agent.say(
                {
                    "type": "response",
                    "id": frame["id"],
                    "status": 201,
                    "content_type": "application/json",
                    "body": {**ASKING, "meeting": meeting},
                }
            )

        tg.start_soon(answering)
        answer = await browser.post(address)
        assert answer.status_code == 201, answer.json()
        given = answer.json()
        assert given["request"]["state"] == "asking"
        meeting = await sync_to_async(Meeting.objects.get)(pk=given["meeting"])
        assert given["request"]["meeting"] == f"/meet/{meeting.pk}"
        assert meeting.help == {"computer": made["id"], "by": staff.user.pk, "id": "h1"}
        assert meeting.title == "thinkpad-e14-bc1x"

        async def refusing():
            frame = await agent.frame()
            agent.say(
                {
                    "type": "response",
                    "id": frame["id"],
                    "status": 409,
                    "content_type": "application/json",
                    "body": {"error": "nobody is signed in on the screen"},
                }
            )

        tg.start_soon(refusing)
        refused = await browser.post(address)
        assert refused.status_code == 409
        assert refused.json() == {"error": "nobody is signed in on the screen"}
        assert await sync_to_async(Meeting.objects.count)() == 1
        assert await sync_to_async(Conversation.objects.count)() == 1
        agent.close()


@pytest.mark.anyio
async def test_only_a_linked_workstation_is_asked_and_only_by_its_manager():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    ana = await sync_to_async(person)("ana@example.com")
    address = f"/api/computers/{made['id']}/help"
    stranger = await _browser(ana.user)
    assert (await stranger.post(address)).status_code == 404
    browser = await _browser(staff.user)
    await sync_to_async(Computer.objects.update)(facts=DESKTOP)
    offline = await browser.post(address)
    assert (offline.status_code, offline.json()) == (503, {"error": "computer_offline"})
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg, FACTS)
        server = await browser.post(address)
        assert (server.status_code, server.json()) == (409, {"error": "not_workstation"})
        agent.close()
    assert not await sync_to_async(Meeting.objects.exists)()


async def _helped(staff, made) -> Meeting:
    return await sync_to_async(Meeting.objects.made)(
        "thinkpad-e14-bc1x",
        staff.user,
        help={"computer": made["id"], "by": staff.user.pk, "id": "h1"},
    )


@pytest.mark.anyio
async def test_the_meeting_ends_the_open_request_it_asked_and_no_other():
    staff = await sync_to_async(administrator)()
    made = await sync_to_async(enrolled)(staff)
    meeting = await _helped(staff, made)
    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg, DESKTOP)
        await _caught_up(agent)

        async def answering(asked: dict, ends: bool):
            frame = await agent.frame()
            assert (frame["method"], frame["path"]) == ("GET", help.HELP)
            state = {"version": 3, "request": asked}
            agent.say(
                {
                    "type": "response",
                    "id": frame["id"],
                    "status": 200,
                    "content_type": "application/json",
                    "body": state,
                }
            )
            if ends:
                frame = await _answered(agent)
                assert (frame["method"], frame["path"]) == ("DELETE", help.HELP)
                assert frame["account"] == "admin@example.com"

        tg.start_soon(answering, {"id": "h1", "state": "sharing"}, True)
        await help.ended(meeting.pk)

        tg.start_soon(answering, {"id": "h2", "state": "asking"}, False)
        await help.ended(meeting.pk)

        tg.start_soon(answering, {"id": "h1", "state": "declined"}, False)
        await help.ended(meeting.pk)
        agent.close()


def test_the_name_the_machine_shows_is_one_line_of_at_most_100():
    class Someone:
        email = "ana@example.com"

        def __init__(self, name: str):
            self.name = name

        def get_full_name(self):
            return self.name

    assert help.name_of(Someone("")) == "ana@example.com"
    assert help.name_of(Someone("Ana\n\tHorvat")) == "Ana Horvat"
    assert len(help.name_of(Someone("A" * 300))) == 100
    assert json.dumps(help.name_of(Someone("Ana\x00"))) == '"Ana"'
