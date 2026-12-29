import json
import secrets
import uuid
from datetime import timedelta
from logging import getLogger
from urllib.parse import urlsplit

from asgiref.sync import async_to_sync
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from apps.calendar import invitations
from apps.calendar.models import Event
from apps.chat import conversations
from apps.chat.models import Conversation, Member
from apps.collab import live
from apps.core.api import Refused, api, body
from apps.core.asyncdb import database, released, waited
from apps.documents import board_data
from apps.documents.models import Node
from apps.documents.views import board_frame, board_page, file_name
from apps.mail import sending
from apps.mail.imap import Failed
from apps.push.models import Subscription
from apps.users.models import User

from . import helping, livekit, lobby, recordings, rings, rooms, stage
from .models import Guest, Meeting, Recording, Ring
from .tabs import named

log = getLogger(__name__)

TITLE = 1000
TABS = 20
TAB = 2000
WEB = {"http", "https"}
# What the people asked into a meeting from outside the installation read, in the language of the
# user's mail with them, else the one the user reads PONISTRA in.
ASKED = {
    "hr": (
        "{name} vas zove u sastanak",
        "{name} vas zove u sastanak u Ponistri:\n\n{link}\n\nZa ulaz vam ne treba račun.\n",
    ),
    "en": (
        "{name} asks you into a meeting",
        "{name} asks you into a meeting in Ponistra:\n\n{link}\n\nYou need no account to join.\n",
    ),
}
# What a colleague rung reads where nothing of PONISTRA could ring for them: no tab open and no
# browser that takes its notifications.
UNREACHED = {
    "hr": (
        "{name} vas zove u sastanak",
        "{name} vas zove u sastanak u Ponistri:\n\n{link}\n\nUđite svojim računom.\n",
    ),
    "en": (
        "{name} asks you into a meeting",
        "{name} asks you into a meeting in Ponistra:\n\n{link}\n\nSign in with your account.\n",
    ),
}
NAME = 200
# How many may wait at a meeting's door having come by its link, within the last minutes: its
# link is all it takes, and every one of them stands in the lobby of everyone in the meeting.
DOOR = 20
DOOR_WITHIN = timedelta(minutes=10)


def describe(meeting: Meeting, title: str) -> dict:
    return {
        "id": str(meeting.id),
        "title": title,
        "link": meeting.link,
        "conversation": str(meeting.conversation_id),
    }


def _found(pk: uuid.UUID) -> Meeting:
    found = Meeting.objects.filter(pk=pk).first()
    if found is None:
        raise Refused(404, "no_meeting")
    return found


def _titled(user, meeting: Meeting) -> str:
    """The meeting as the user's own calendar names it, where an event of theirs leads to it."""
    event = (
        Event.objects.filter(calendar__owner=user, conference=meeting.link, master__isnull=True)
        .order_by("-starts")
        .first()
    )
    return event.summary if event and event.summary else meeting.title


@api("POST")
def meetings(request):
    """A meeting under the title given; one made now has none, its people naming it. One made in
    a conversation of the user's takes its title and rings everyone else in it."""
    data = body(request)
    user = request.user
    if (within := data.get("conversation")) is not None:
        try:
            found = Member.objects.filter(conversation_id=uuid.UUID(str(within)), user=user)
            member = found.select_related("conversation", "user").get()
        except ValueError, Member.DoesNotExist:
            raise Refused(404, "no_conversation") from None
        conversation = member.conversation
        made = Meeting.objects.made(conversation.title, user, conversation)
        if conversation.kind == Conversation.Kind.CHANNEL:
            conversations.meeting_opened(member, made)
            return JsonResponse(describe(made, made.title), status=201)
        others = User.objects.filter(memberships__conversation=conversation).exclude(pk=user.pk)
        rings.ring(user, made, list(others))
        return JsonResponse(describe(made, made.title), status=201)
    title = " ".join(str(data.get("title") or "").split())[:TITLE]
    made = Meeting.objects.made(title, user)
    return JsonResponse(describe(made, made.title), status=201)


# As many as a list to choose from holds.
SHARED_BEFORE = 50


@api("GET")
def shared_before(request):
    """The tabs the user's meetings meant to share, the latest first, to choose from again."""
    found = Meeting.objects.filter(conversation__members__user=request.user).exclude(tabs=[])
    tabs: list[str] = []
    for each in found.order_by("-created_at").values_list("tabs", flat=True)[:SHARED_BEFORE]:
        tabs.extend(tab for tab in each if tab not in tabs)
    return JsonResponse({"tabs": named(request.user, tabs[:SHARED_BEFORE])})


def _shown(user, pk: uuid.UUID) -> dict:
    found = _found(pk)
    planned = Event.objects.filter(conference=found.link).exists()
    return {
        **describe(found, _titled(user, found)),
        "planned": planned,
        "tabs": named(user, found.tabs),
        "help": found.help is not None,
    }


def _tab(given) -> str:
    if not isinstance(given, str) or len(given) > TAB:
        raise Refused(400, "invalid_tabs")
    address = urlsplit(given)
    if address.scheme not in WEB or not address.netloc:
        raise Refused(400, "invalid_tabs")
    return given


def _tabbed(user, pk: uuid.UUID, change) -> None:
    """One tab added or taken away at a time, on the list as it stands: each device of the
    meeting changes the same list, and one writing back a whole list it read earlier would
    undo what another changed since."""
    if not isinstance(change, dict) or len(change) != 1 or not change.keys() <= {"add", "remove"}:
        raise Refused(400, "invalid_tabs")
    with transaction.atomic():
        found = Meeting.objects.select_for_update().get(pk=_member(user, pk).pk)
        if "add" in change:
            tab = _tab(change["add"])
            if tab not in found.tabs:
                if len(found.tabs) >= TABS:
                    raise Refused(400, "invalid_tabs")
                found.tabs = [*found.tabs, tab]
        else:
            found.tabs = [each for each in found.tabs if each != change["remove"]]
        found.save(update_fields=["tabs"])


@api("GET", "PATCH")
async def meeting(request, pk):
    if request.method == "PATCH":
        await database(_tabbed)(request.user, pk, body(request))
    shown = await database(_shown)(request.user, pk)
    try:
        shown["present"] = await livekit.present(shown["id"])
    except livekit.Unavailable as unavailable:
        log.warning("meetings: %s", unavailable)
        raise Refused(503, "meetings_unavailable") from unavailable
    return JsonResponse(shown)


@api("POST")
def join(request, pk):
    """The key the browser enters the room with: each joining is a participant of its own, so the
    same person may be in from the laptop and the phone at once."""
    found = _found(pk)
    user = request.user
    rings.answered(user, found, Ring.Answer.JOINED)
    conversations.added(found.conversation, [user])
    identity = f"{user.pk}.{secrets.token_hex(4)}"
    name = user.get_full_name() or user.email
    return JsonResponse({"token": livekit.joining(str(found.id), identity, name)})


@api("POST")
def decline(request, pk):
    rings.answered(request.user, _found(pk), Ring.Answer.DECLINED)
    return HttpResponse(status=204)


def _people(given) -> list:
    if not isinstance(given, list) or not given:
        raise Refused(400, "invalid_recipient")
    found = []
    for each in given:
        named, address = (
            (each.get("name", ""), each.get("address")) if isinstance(each, dict) else ("", None)
        )
        if not isinstance(named, str) or not isinstance(address, str) or len(named) > 998:
            raise Refused(400, "invalid_recipient")
        try:
            found.append(sending.address(named, address))
        except sending.Invalid:
            raise Refused(400, "invalid_recipient") from None
    return found


def _asked(user, pk: uuid.UUID, people: list, language: str) -> tuple[Meeting, dict, list]:
    """The meeting, the colleagues among the people by the address they asked, and those to write
    to, each with the link that lets them in, the account they are written from and the words
    they read in their language: everyone outside the installation, and each colleague nothing of
    PONISTRA could ring for, where the user has an account that sends."""
    found = _found(pk)
    colleagues, outside, unreached = {}, [], []
    for each in people:
        address = each.addr_spec.lower()
        colleague = User.objects.colleague(address)
        if colleague is None:
            outside.append(each)
        elif colleague.pk != user.pk:
            colleagues[address] = colleague
            unreached.append(each)
    accounts = user.mail_accounts.order_by("-default", "pk")

    def written(each, link: str, words: dict):
        read = invitations.language_for(user.pk, each.addr_spec, language, words)
        account = invitations.writer(user, [each.addr_spec], accounts)
        return each, link, account, words[read]

    reached = live.online() | set(
        Subscription.objects.filter(user__in=colleagues.values()).values_list("user_id", flat=True)
    )
    unreached = [each for each in unreached if colleagues[each.addr_spec.lower()].pk not in reached]
    if not accounts.exists():
        unreached = []
    return (
        found,
        colleagues,
        [
            *(
                written(
                    each, lobby.asked(found, user, each.display_name, each.addr_spec).link, ASKED
                )
                for each in outside
            ),
            *(written(each, found.link, UNREACHED) for each in unreached),
        ],
    )


@transaction.atomic
def _rung(user, meeting: Meeting, colleagues: list) -> None:
    """The colleagues rung are in the meeting's conversation, whether they answer or not."""
    conversations.added(meeting.conversation, colleagues)
    rings.ring(user, meeting, colleagues)


@api("POST")
async def invite(request, pk):
    """Rings the colleagues among the people asked in every PONISTRA they have open, and writes
    each of the others a link of their own that lets them in, from the user's account, before
    anyone is rung; a colleague nothing could ring for is written the meeting's link as well."""
    data = body(request)
    user = request.user
    people = _people(data.get("people"))
    language = data.get("language") if data.get("language") in ASKED else "en"
    found, colleagues, writing = await database(_asked)(user, pk, people, language)
    if writing:
        for address, link, account, (title, text) in writing:
            name = user.get_full_name() or account.name or account.address
            message = sending.composed(
                account,
                [address],
                [],
                [],
                title.format(name=name),
                text.format(name=name, link=link),
                None,
                [],
            )
            try:
                await sending.delivered(account, message)
            except Failed as failed:
                raise Refused(502, failed.code) from None
            await database(sending.recorded)(account, message, None)
    await database(_rung)(user, found, list(colleagues.values()))
    return JsonResponse(
        {
            "rung": sorted(each.get_full_name() or each.email for each in colleagues.values()),
            "written": [address.addr_spec for address, *_ in writing],
        }
    )


def _guest_of(pk: uuid.UUID, key) -> Guest:
    found = isinstance(key, str) and Guest.objects.filter(meeting_id=pk, key=key).first()
    if not found:
        raise Refused(404, "no_guest")
    return found


@api("GET", signed_in=False)
def door(request, pk):
    """What someone outside the installation sees of the meeting before they are in: its title,
    and how they were asked where their link has a key."""
    found = _found(pk)
    key = request.GET.get("guest")
    guest = found.guests.filter(key=key).first() if key else None
    return JsonResponse(
        {
            "id": str(found.id),
            "title": found.title,
            "guest": guest and {"name": guest.name, "state": guest.state},
        }
    )


@api("POST", signed_in=False)
def guests(request, pk):
    """A guest at the meeting's door under the name given: the one the key given was asked or
    came as before, or one come now, who waits until someone in the meeting lets them in."""
    data = body(request)
    name = " ".join(str(data.get("name") or "").split())[:NAME]
    if (key := data.get("key")) is None:
        if not name:
            raise Refused(400, "no_name")
        with transaction.atomic():
            meeting = Meeting.objects.select_for_update().filter(pk=pk).first()
            if meeting is None:
                raise Refused(404, "no_meeting")
            waiting = meeting.guests.filter(
                by=None,
                state=Guest.State.WAITING,
                came_at__gt=timezone.now() - DOOR_WITHIN,
            )
            if waiting.count() >= DOOR:
                raise Refused(429, "door_full")
            made = Guest.objects.create(meeting=meeting, name=name, state=Guest.State.WAITING)
        return JsonResponse({"key": made.key, "state": made.state}, status=201)
    found = _guest_of(pk, key)
    if name and name != found.name:
        found.name = name
        found.save(update_fields=["name"])
        if found.at_door:
            lobby.told(found.meeting)
    if not found.name:
        raise Refused(400, "no_name")
    return JsonResponse({"key": found.key, "state": found.state})


@api("POST", signed_in=False)
def guest_join(request, pk):
    """The key a guest let in enters the room with, each joining a participant of its own."""
    found = _guest_of(pk, body(request).get("key"))
    if found.state == Guest.State.REFUSED:
        raise Refused(403, "entry_refused")
    if found.state != Guest.State.ADMITTED:
        raise Refused(403, "not_admitted")
    identity = f"{livekit.guest_identity(found.pk)}.{secrets.token_hex(4)}"
    token = livekit.joining(str(found.meeting_id), identity, found.name, guest=True)
    return JsonResponse({"token": token})


@api("PATCH")
def guest(request, pk, guest):
    """Lets a guest at the door in or turns them away, as anyone in the meeting's conversation
    may."""
    state = body(request).get("state")
    if state not in (Guest.State.ADMITTED, Guest.State.REFUSED):
        raise Refused(400, "invalid_state")
    found = (
        Guest.objects.select_related("meeting")
        .filter(pk=guest, meeting_id=pk, meeting__conversation__members__user=request.user)
        .first()
    )
    if found is None:
        raise Refused(404, "no_guest")
    lobby.answered(found, request.user, state)
    return HttpResponse(status=204)


def _member(user, pk: uuid.UUID) -> Meeting:
    found = Meeting.objects.filter(pk=pk, conversation__members__user=user).first()
    if found is None:
        raise Refused(404, "no_meeting")
    return found


async def _inside(pk: uuid.UUID, who: str) -> None:
    """Refuses whoever is not in the call now."""
    try:
        identities = await livekit.inside(str(pk))
    except livekit.Unavailable as unavailable:
        log.warning("meetings: %s", unavailable)
        raise Refused(503, "meetings_unavailable") from unavailable
    if who not in {recordings.person(each) for each in identities}:
        raise Refused(403, "not_in_call")


def _recording_shown(user, pk: uuid.UUID) -> dict:
    found = recordings.running(_member(user, pk))
    return {
        "recording": found and recordings.describe(found),
        "asks": recordings.asks(found, str(user.pk), user),
    }


def _started(user, pk: uuid.UUID) -> dict:
    return recordings.describe(recordings.start(user, _member(user, pk)))


def _stopped(user, pk: uuid.UUID) -> dict:
    return recordings.describe(recordings.stop(_member(user, pk)))


@api("GET", "POST", "DELETE")
async def recording(request, pk):
    """Whether the meeting is being recorded, and for a member in the call, starting and
    stopping it."""
    user = request.user
    if request.method == "GET":
        return JsonResponse(await database(_recording_shown)(user, pk))
    await _inside(pk, str(user.pk))
    if request.method == "POST":
        return JsonResponse(await waited(lambda: _started(user, pk)), status=201)
    return JsonResponse(await waited(lambda: _stopped(user, pk)))


def _agreed(found: Recording | None, who: str, data: dict) -> HttpResponse:
    if found is None:
        raise Refused(409, "not_recording")
    if not isinstance(agreed := data.get("agreed"), bool):
        raise Refused(400, "invalid_consent")
    recordings.consented(found, who, agreed)
    return HttpResponse(status=204)


@api("POST")
def recording_consent(request, pk):
    """A member's answer, in the call, to their speech going to speech to text for the minutes."""
    found = recordings.running(_member(request.user, pk))
    return _agreed(found, str(request.user.pk), body(request))


def _admitted(pk: uuid.UUID, key) -> Guest:
    found = _guest_of(pk, key)
    if found.state != Guest.State.ADMITTED:
        raise Refused(403, "not_admitted")
    return found


@api("GET", "POST", signed_in=False)
def guest_recording(request, pk, key):
    """For a guest let in: whether the meeting is being recorded and whether they are asked
    about their speech, or their answer."""
    found = _admitted(pk, key)
    who = livekit.guest_identity(found.pk)
    running = recordings.running(found.meeting)
    if request.method == "POST":
        return _agreed(running, who, body(request))
    return JsonResponse({"recording": running is not None, "asks": recordings.asks(running, who)})


def _board_shown(user, pk: uuid.UUID, data: dict) -> None:
    stage.show(user, _member(user, pk), data.get("board"))


def _board_hidden(user, pk: uuid.UUID) -> None:
    stage.hide(_member(user, pk))


def _board_retold(user, pk: uuid.UUID) -> None:
    found = _member(user, pk)
    if found.board_by_id == user.pk:
        stage.announce(found)


@api("POST", "DELETE")
async def board(request, pk):
    """A member in the call showing everyone one of their boards, or a member taking down what
    is shown, as one leaving does."""
    user = request.user
    if request.method == "POST":
        await _inside(pk, str(user.pk))
        data = body(request)
        await waited(lambda: _board_shown(user, pk, data))
    else:
        await waited(lambda: _board_hidden(user, pk))
    return HttpResponse(status=204)


@api("POST")
async def board_changed(request, pk):
    """The member who shows a board telling it changed, so that everyone draws it again."""
    user = request.user
    await waited(lambda: _board_retold(user, pk))
    return HttpResponse(status=204)


def _staged(found: Meeting, who: str) -> Node:
    """The board on the stage, for whoever is in the call while the member who shows it is."""
    node = stage.shown(found)
    released()
    try:
        there = {recordings.person(each) for each in async_to_sync(livekit.inside)(str(found.pk))}
    except livekit.Unavailable as unavailable:
        log.warning("meetings: %s", unavailable)
        raise Refused(503, "meetings_unavailable") from unavailable
    if who not in there:
        raise Refused(403, "not_in_call")
    if str(found.board_by_id) not in there:
        raise Refused(404, "no_board")
    return node


def _framed(request, node: Node) -> HttpResponse:
    return board_frame(request, node.title, f"{request.path}/page", f"{request.path}/data", True)


def _paged(request, node: Node) -> HttpResponse:
    return board_page(request, node.blob, file_name(node))


def _kept(request, node: Node) -> HttpResponse:
    return JsonResponse(board_data.read(request, node))


def _member_staged(request, pk) -> Node:
    return _staged(_member(request.user, pk), str(request.user.pk))


def _guest_staged(pk, key) -> Node:
    found = _admitted(pk, key)
    return _staged(found.meeting, livekit.guest_identity(found.pk))


@api("GET")
def board_shown(request, pk):
    """The board on the stage, as a member in the call draws it: only to read, whatever their
    rights."""
    return _framed(request, _member_staged(request, pk))


@api("GET")
def board_shown_page(request, pk):
    return _paged(request, _member_staged(request, pk))


@api("GET")
def board_shown_data(request, pk):
    return _kept(request, _member_staged(request, pk))


@api("GET", signed_in=False)
def guest_board(request, pk, key):
    """The board on the stage, for a guest let in, only to read and only while it is shown."""
    return _framed(request, _guest_staged(pk, key))


@api("GET", signed_in=False)
def guest_board_page(request, pk, key):
    return _paged(request, _guest_staged(pk, key))


@api("GET", signed_in=False)
def guest_board_data(request, pk, key):
    return _kept(request, _guest_staged(pk, key))


@api("GET")
def meeting_recordings(request, pk):
    """The meeting's recordings, each with its tracks on the recording's time for playing them
    together; none for whoever came by its link and is not yet among its members."""
    found = Recording.objects.filter(
        meeting=pk, meeting__conversation__members__user=request.user
    ).order_by("-started_at")
    return JsonResponse(
        {"recordings": [{**recordings.describe(each), "tracks": each.tracks} for each in found]}
    )


@api("POST")
def recording_again(request, pk):
    """Saves again a recording whose saving failed, for whoever started it."""
    return JsonResponse(recordings.describe(recordings.again(request.user, pk)), status=202)


@csrf_exempt
@require_POST
async def told(request):
    """LiveKit's webhook, signed with the installation's key over the body it carries."""
    event = livekit.told(request.body, request.headers.get("Authorization", ""))
    if event is None:
        return JsonResponse({"error": "invalid"}, status=401)
    await rooms.heard(event)
    await helping.heard(event)
    return HttpResponse(status=204)


@csrf_exempt
@require_POST
def recorded(request):
    """The recorder telling a recording ended by itself, with the key it was given."""
    try:
        data = json.loads(request.body)
        pk, key = uuid.UUID(str(data["id"])), str(data["key"])
    except ValueError, KeyError, TypeError:
        return JsonResponse({"error": "invalid"}, status=400)
    if not recordings.ended(pk, key):
        return JsonResponse({"error": "no_recording"}, status=404)
    return HttpResponse(status=204)
