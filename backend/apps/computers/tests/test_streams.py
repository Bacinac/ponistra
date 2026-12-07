import pytest
from anyio import create_task_group, fail_after, sleep
from asgiref.sync import sync_to_async

from apps.computers import link, streams
from apps.computers.models import Computer
from apps.containers import live, reach

from .test_computers import Agent, _linked, administrator, enrolled

GOING = {"type": "websocket.close", "code": 1001, "reason": ""}


async def _stream(agent: Agent, token: str, tg) -> Agent:
    frame = await agent.frame()
    assert frame["type"] == "stream"
    stream = Agent(f"/api/computers/streams/{frame['id']}", token, tg)
    assert (await stream.message())["type"] == "websocket.accept"
    return stream


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("replaced", [False, True])
async def test_a_fallen_link_ends_a_guests_docker_events(monkeypatch, replaced):
    told: list[None] = []
    monkeypatch.setattr(live, "_told", lambda: told.append(None))
    made = await sync_to_async(lambda: enrolled(administrator()))()
    found = await sync_to_async(Computer.objects.get)()
    over: list[None] = []

    async def watching():
        engine = reach.guest_engine(found, "web", "ana@example.com")
        await live._watched(engine, live.Watch(f"{found.pk}/web", None))
        over.append(None)

    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg)
        tg.start_soon(watching)
        events = await _stream(agent, made["token"], tg)
        assert b"GET /v1.44/events" in (await events.message())["bytes"]
        events.send_bytes(b"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n")
        with fail_after(10):
            while not told:
                await sleep(0.01)
        # The machine dials anew before its old connection is known to be gone.
        again = Agent(link.PATH, made["token"], tg) if replaced else agent.close(1006)
        assert await events.message() == GOING
        with fail_after(10):
            while not over:
                await sleep(0.01)
        events.close(1001)
        assert len(told) == 2
        if again:
            agent.close()
            again.close()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_fallen_link_leaves_an_upload_to_its_end():
    made = await sync_to_async(lambda: enrolled(administrator()))()
    found = await sync_to_async(Computer.objects.get)()
    answers: list[tuple] = []

    async with create_task_group() as tg:
        agent = await _linked(made["token"], tg)

        async def chunks():
            yield b"iso-1"
            agent.close(1006)
            with fail_after(10):
                while link.connected(found):
                    await sleep(0.01)
            yield b"iso-2"

        async def uploading():
            path = "/v1/isos?name=a.iso"
            answers.append(await streams.uploaded(found, "POST", path, "ana@example.com", chunks()))

        tg.start_soon(uploading)
        upload = await _stream(agent, made["token"], tg)
        assert (await upload.message())["bytes"] == b"iso-1"
        assert (await upload.message())["bytes"] == b"iso-2"
        assert (await upload.message())["text"] == streams.END
        upload.say({"type": "response", "status": 201})
        assert (await upload.message())["code"] == 1000
        upload.close(1000)
    assert answers[0][0] == 201


@pytest.mark.anyio
async def test_a_stream_opened_as_the_link_fell_ends_at_once():
    held = link.Link(None, None)
    held.ended()
    stream = streams.Stream()
    held.joins(stream)
    sent: list[dict] = []

    async def send(message):
        sent.append(message)
        await sleep(0)

    await stream._sending(send)
    assert sent == [GOING] and stream.ended == (1001, "")
