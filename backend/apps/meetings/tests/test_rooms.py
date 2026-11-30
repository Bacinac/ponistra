import base64
import hashlib
import json
import time

import anyio
import jwt
import pytest

from apps.chat import conversations
from apps.chat.models import Member
from apps.collab import live
from apps.meetings import livekit, rooms
from apps.meetings.livekit import KEY
from apps.meetings.models import Meeting

pytestmark = pytest.mark.django_db(transaction=True)

HOOK = "/api/meetings/livekit"


@pytest.fixture
def held(monkeypatch):
    """The rooms LiveKit lists; None as LiveKit out of reach."""
    names: dict[str, set[str] | None] = {"now": set()}

    async def listed():
        if names["now"] is None:
            raise livekit.Unavailable("LiveKit at livekit:7880: refused")
        return set(names["now"])

    monkeypatch.setattr(livekit, "rooms", listed)
    return names


@pytest.fixture
def woken(monkeypatch):
    told: list[int] = []
    monkeypatch.setattr(live, "tell", lambda *users: told.extend(users))
    return told


def signature(body: bytes, secret: str, **claims) -> str:
    digest = base64.b64encode(hashlib.sha256(body).digest()).decode()
    return jwt.encode(
        {"iss": KEY, "exp": int(time.time()) + 300, "sha256": digest, **claims},
        secret,
        algorithm="HS256",
    )


def hooked(client, settings, event: str, room: str, secret: str | None = None, **claims):
    body = json.dumps({"event": event, "room": {"name": room}, "id": "EV_1"}).encode()
    return client.post(
        HOOK,
        body,
        content_type="application/webhook+json",
        HTTP_AUTHORIZATION=signature(body, secret or settings.LIVEKIT_SECRET, **claims),
    )


def calls(user) -> dict[str, str | None]:
    return {each["id"]: each["call"] for each in conversations.summaries(user.pk)}


def test_a_meeting_started_on_one_device_stands_in_conversations_for_every_member_till_it_ends(
    client, settings, owner, ana, meeting, held, woken
):
    assert str(meeting.conversation_id) not in calls(owner)
    held["now"] = {str(meeting.id)}
    assert hooked(client, settings, "room_started", str(meeting.id)).status_code == 204
    assert Meeting.objects.get().live
    assert calls(owner) == {str(meeting.conversation_id): str(meeting.id)}
    assert calls(ana) == {str(meeting.conversation_id): str(meeting.id)}
    assert sorted(woken) == sorted([owner.pk, ana.pk])
    hooked(client, settings, "room_finished", str(meeting.id))
    assert not Meeting.objects.get().live
    assert calls(owner) == {}


def test_a_conversation_with_a_call_in_progress_comes_first_and_names_it(
    client, settings, owner, ana, meeting, held, woken
):
    talk, _ = conversations.started(owner, [ana], "")
    conversations.written(Member.objects.get(conversation=talk, user=owner), "Jesi tu?")
    in_talk = Meeting.objects.made("", owner, talk)
    held["now"] = {str(in_talk.id)}
    hooked(client, settings, "room_started", str(in_talk.id))
    first = conversations.summaries(owner.pk)[0]
    assert (first["id"], first["call"]) == (str(talk.pk), str(in_talk.id))


def test_the_webhook_takes_only_livekit_signing_this_very_body(
    client, settings, meeting, held, woken
):
    body = json.dumps({"event": "room_started", "room": {"name": str(meeting.id)}}).encode()
    for authorization in [
        "",
        "Bearer nonsense",
        signature(body, "not-the-secret-of-this-installation"),
        signature(b"another body", settings.LIVEKIT_SECRET),
        signature(body, settings.LIVEKIT_SECRET, iss="someone"),
        signature(body, settings.LIVEKIT_SECRET, exp=int(time.time()) - 60),
    ]:
        answer = client.post(
            HOOK, body, content_type="application/webhook+json", HTTP_AUTHORIZATION=authorization
        )
        assert (answer.status_code, answer.json()) == (401, {"error": "invalid"})
    assert client.get(HOOK).status_code == 405
    assert not Meeting.objects.get().live
    assert woken == []


def test_any_room_told_sets_right_a_meeting_whose_end_was_never_told(
    client, settings, owner, meeting, held, woken
):
    other = Meeting.objects.made("", owner)
    Meeting.objects.filter(pk=meeting.pk).update(live=True)
    held["now"] = {str(other.id), "a room of no meeting"}
    hooked(client, settings, "room_started", str(other.id))
    assert {each.pk: each.live for each in Meeting.objects.all()} == {
        meeting.pk: False,
        other.pk: True,
    }
    hooked(client, settings, "participant_joined", str(meeting.id))
    assert not Meeting.objects.get(pk=meeting.pk).live


def test_a_room_finished_is_not_in_progress_though_livekit_still_lists_it(
    client, settings, meeting, held, woken
):
    Meeting.objects.filter(pk=meeting.pk).update(live=True)
    held["now"] = {str(meeting.id)}
    hooked(client, settings, "room_finished", str(meeting.id))
    assert not Meeting.objects.get().live


def test_with_livekit_list_out_of_reach_the_webhook_sets_its_own_meeting_alone(
    client, settings, owner, meeting, held, woken
):
    other = Meeting.objects.made("", owner)
    Meeting.objects.filter(pk=other.pk).update(live=True)
    held["now"] = None
    assert hooked(client, settings, "room_started", str(meeting.id)).status_code == 204
    assert set(Meeting.objects.filter(live=True)) == {meeting, other}


class Looked(Exception):
    pass


def follow_once(monkeypatch) -> None:
    async def stop(_seconds):
        raise Looked

    monkeypatch.setattr(rooms, "sleep", stop)
    with pytest.raises(Looked):
        anyio.run(rooms.follow)


def test_as_the_server_starts_the_meetings_follow_livekit_rooms_and_its_absence_changes_none(
    monkeypatch, owner, meeting, held, woken
):
    other = Meeting.objects.made("", owner)
    Meeting.objects.filter(pk=meeting.pk).update(live=True)
    held["now"] = None
    follow_once(monkeypatch)
    assert set(Meeting.objects.filter(live=True)) == {meeting}
    held["now"] = {str(other.id)}
    follow_once(monkeypatch)
    assert set(Meeting.objects.filter(live=True)) == {other}
