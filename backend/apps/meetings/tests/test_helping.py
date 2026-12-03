import pytest
from asgiref.sync import sync_to_async

from apps.computers import help
from apps.meetings import helping
from apps.meetings.models import Meeting

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def ended(monkeypatch):
    calls = []

    async def ending(pk):
        calls.append(pk)

    monkeypatch.setattr(help, "ended", ending)
    return calls


async def _left(meeting, identity: str) -> None:
    await helping.heard(
        {
            "event": "participant_left",
            "room": {"name": str(meeting.pk)},
            "participant": {"identity": identity},
        }
    )
    for task in list(helping._running):
        await task


@pytest.mark.anyio
async def test_the_help_ends_as_its_manager_leaves_from_the_last_device(owner, ana, present, ended):
    meeting = await sync_to_async(Meeting.objects.made)(
        "thinkpad", owner, help={"computer": "c", "by": owner.pk, "id": "h1"}
    )
    present.extend([f"{owner.pk}.bbbb", f"{ana.pk}.cccc"])
    await _left(meeting, f"{ana.pk}.cccc")
    await _left(meeting, f"{owner.pk}.aaaa")
    assert ended == []
    present.remove(f"{owner.pk}.bbbb")
    present.append(f"{owner.pk}.aaaa")
    await _left(meeting, f"{owner.pk}.aaaa")
    assert ended == [meeting.pk]


@pytest.mark.anyio
async def test_a_meeting_without_help_ends_nothing(meeting, owner, present, ended):
    await _left(meeting, f"{owner.pk}.aaaa")
    assert ended == []
