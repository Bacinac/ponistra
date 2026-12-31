import io
import json
import secrets
from email import policy
from email.message import EmailMessage
from itertools import count

import pytest
from django.utils import timezone

from apps.blobs import store
from apps.calendar import activesync, events, ical
from apps.calendar.models import Calendar, Event, Invitation
from apps.calendar.tests.test_sources import zone_blob
from apps.mail import sending, taking
from apps.mail.activesync.wbxml import element as e
from apps.mail.imap import Failed
from apps.mail.models import Account, Correspondent, Message, Source
from apps.mail.tests.eas import appointment, everything
from apps.meetings.models import Guest, Meeting
from apps.users.models import User

pytestmark = pytest.mark.django_db

ORGANIZER = "ana@example.org"
numbers = count(1)


@pytest.fixture
def inbox(owner):
    account = Account.objects.create(
        owner=owner,
        address="ivo@example.com",
        name="Ivo Bošković",
        username="ivo@example.com",
        secret=b"",
        imap_host="imap.example.com",
        smtp_host="smtp.example.com",
        default=True,
    )
    return Source.objects.create(
        account=account,
        name="INBOX",
        kind=Source.Kind.INBOX,
        folder=taking.folder(account, "inbox", ["INBOX"]),
    )


@pytest.fixture
def delivered(monkeypatch):
    sent = []

    async def fake(account, message):
        sent.append((account, message))
        return [], True

    monkeypatch.setattr(sending, "delivered", fake)
    return sent


def ics(
    method,
    uid="m-1",
    sequence=0,
    start="20261103T090000",
    end="20261103T100000",
    recurrence_id=None,
    partstat="NEEDS-ACTION",
    attendee="ivo@example.com",
    organizer=ORGANIZER,
    rrule=None,
):
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Test//EN",
        f"METHOD:{method}",
        "BEGIN:VEVENT",
        f"UID:{uid}",
        "DTSTAMP:20261027T100000Z",
        f"DTSTART;TZID=Europe/Zagreb:{start}",
        f"DTEND;TZID=Europe/Zagreb:{end}",
        "SUMMARY:Kolegij",
        f"SEQUENCE:{sequence}",
        f"ORGANIZER;CN=Ana:mailto:{organizer}",
        f"ATTENDEE;CN=Ivo;PARTSTAT={partstat};ROLE=REQ-PARTICIPANT:mailto:{attendee}",
    ]
    if rrule:
        lines.append(f"RRULE:{rrule}")
    if recurrence_id:
        lines.append(f"RECURRENCE-ID;TZID=Europe/Zagreb:{recurrence_id}")
    lines += ["END:VEVENT", "END:VCALENDAR"]
    return "\r\n".join(lines) + "\r\n"


def mailed(source, method, sender=ORGANIZER, **given):
    message = EmailMessage(policy=policy.SMTP)
    message["From"] = sender
    message["To"] = "ivo@example.com"
    message["Subject"] = f"{method}: Kolegij"
    message["Date"] = "Tue, 27 Oct 2026 10:00:00 +0100"
    message["Message-ID"] = f"<{next(numbers)}@example.org>"
    message.set_content("Dođi.")
    message.add_alternative(ics(method, **given), subtype="calendar", params={"method": method})
    return taking.took(source, message.as_bytes(), {"seen": False})


def answered(client, pk, response):
    return client.post(
        f"/api/calendar/events/{pk}/response?zone=Europe/Zagreb",
        json.dumps({"response": response, "language": "hr"}),
        content_type="application/json",
    )


def test_an_invitation_by_mail_awaits_the_users_answer_in_a_calendar_of_their_own(
    signed_in, inbox, delivered
):
    message = mailed(inbox, "REQUEST")
    held = Calendar.objects.get()
    assert (held.kind, held.name) == ("own", "ivo@example.com")
    event = Event.objects.get()
    assert (event.summary, event.response, event.organizer["email"]) == (
        "Kolegij",
        "needs-action",
        ORGANIZER,
    )
    assert Invitation.objects.get(message=message).method == "request"
    read = signed_in.get(f"/api/mail/messages/{message.pk}?zone=Europe/Zagreb").json()
    assert read["invitation"]["method"] == "request"
    assert read["invitation"]["event"]["start"] == "2026-11-03T09:00:00+01:00"
    assert read["invitation"]["held"] == {
        "id": event.pk,
        "calendar": held.pk,
        "response": "needs-action",
        "status": "confirmed",
        "day": "2026-11-03",
        "outdated": False,
    }
    answer = answered(signed_in, event.pk, "accepted")
    assert answer.status_code == 200 and answer.json()["response"] == "accepted"
    assert Event.objects.get(pk=event.pk).attendees[0]["status"] == "accepted"
    ((account, sent),) = delivered
    assert account.address == "ivo@example.com"
    assert (sent["To"], sent["Subject"]) == ("Ana <ana@example.org>", "Prihvaćeno: Kolegij")
    part = next(each for each in sent.walk() if each.get_content_type() == "text/calendar")
    assert part.get_param("method") == "REPLY"
    method, (reply,) = ical.imip(part.get_content())
    assert (method, reply.uid, reply.attendees[0]["status"]) == ("reply", "m-1", "accepted")
    copy = Invitation.objects.get(method="reply")
    assert copy.message.folder.role == "sent" and copy.attendee["email"] == "ivo@example.com"
    assert (
        signed_in.get(f"/api/mail/messages/{copy.message_id}").json()["invitation"]["held"][
            "response"
        ]
        == "accepted"
    )


def test_a_changed_invitation_moves_the_meeting_and_an_older_or_cancelled_one_is_told(
    signed_in, inbox
):
    mailed(inbox, "REQUEST")
    Event.objects.update(response="accepted")
    mailed(inbox, "REQUEST")
    assert Event.objects.get().response == "accepted"
    mailed(
        inbox,
        "REQUEST",
        sequence=1,
        start="20261104T090000",
        end="20261104T100000",
        partstat="ACCEPTED",
    )
    event = Event.objects.get()
    assert (event.starts.isoformat(), event.response, event.sequence) == (
        "2026-11-04T08:00:00+00:00",
        "accepted",
        1,
    )
    mailed(inbox, "REQUEST", sequence=0, start="20261105T090000", end="20261105T100000")
    assert Event.objects.get().starts.isoformat() == "2026-11-04T08:00:00+00:00"
    message = mailed(inbox, "CANCEL", sequence=2)
    assert Event.objects.get().status == "cancelled"
    read = signed_in.get(f"/api/mail/messages/{message.pk}").json()["invitation"]
    assert (read["method"], read["held"]["status"]) == ("cancel", "cancelled")


def test_one_occurrence_cancelled_leaves_the_series_whole(signed_in, inbox):
    mailed(inbox, "REQUEST", rrule="FREQ=WEEKLY;COUNT=4")
    mailed(inbox, "CANCEL", recurrence_id="20261110T090000")
    master = Event.objects.get(master__isnull=True)
    (override,) = master.overrides.all()
    assert (override.status, override.starts.isoformat()) == (
        "cancelled",
        "2026-11-10T08:00:00+00:00",
    )
    listed = signed_in.get(
        "/api/calendar/events?from=2026-11-03&to=2026-11-17&zone=Europe/Zagreb"
    ).json()
    assert [each["status"] for each in listed["events"]] == ["confirmed", "cancelled", "confirmed"]


def test_an_attendees_answer_reaches_the_meeting_the_user_called(signed_in, inbox, own):
    called = ical.Found(uid="ours-1", summary="Naš sastanak")
    called.organizer = {"email": "ivo@example.com", "name": "Ivo"}
    called.attendees = [
        {"email": ORGANIZER, "name": "Ana", "role": "required", "status": "needs-action"}
    ]
    called.response = "organizer"
    event = events.made(own, called)
    message = mailed(
        inbox,
        "REPLY",
        uid="ours-1",
        partstat="ACCEPTED",
        attendee=ORGANIZER,
        organizer="ivo@example.com",
    )
    assert Event.objects.get(pk=event.pk).attendees[0]["status"] == "accepted"
    read = signed_in.get(f"/api/mail/messages/{message.pk}").json()["invitation"]
    assert (read["method"], read["attendee"]["email"], read["attendee"]["status"]) == (
        "reply",
        ORGANIZER,
        "accepted",
    )
    refused = answered(signed_in, event.pk, "accepted")
    assert (refused.status_code, refused.json()["error"]) == (400, "not_invited")


def test_a_meeting_of_the_organisations_calendar_is_answered_through_its_server(
    signed_in, account, box
):
    server_id = box.put(
        "4",
        appointment(
            UID="trav-9",
            Subject="Kolegij",
            TimeZone=zone_blob(),
            StartTime="20261102T080000Z",
            EndTime="20261102T090000Z",
            AllDayEvent="0",
            BusyStatus="2",
            MeetingStatus="3",
            ResponseType="5",
            OrganizerEmail=ORGANIZER,
            OrganizerName="Ana",
        ),
    )
    everything(account)
    event = Event.objects.get()
    assert (event.response, event.calendar.read_only) == ("needs-action", True)
    answer = answered(signed_in, event.pk, "tentative")
    assert answer.status_code == 200 and answer.json()["response"] == "tentative"
    assert box.responses == [{"UserResponse": "2", "CollectionId": "4", "RequestId": server_id}]
    assert Event.objects.get().response == "tentative"


def meeting(box, uid, **more):
    return box.put(
        "4",
        appointment(
            UID=uid,
            Subject="Kolegij",
            TimeZone=zone_blob(),
            StartTime="20261102T080000Z",
            EndTime="20261102T090000Z",
            AllDayEvent="0",
            BusyStatus="2",
            MeetingStatus="3",
            ResponseType="3",
            OrganizerEmail=ORGANIZER,
            OrganizerName="Ana",
            **more,
        ),
    )


@pytest.mark.django_db(transaction=True)
def test_a_meeting_of_the_organisations_calendar_is_deleted_on_its_server_for_the_user_alone(
    signed_in, account, box, delivered
):
    server_id = meeting(box, "trav-10")
    kept = meeting(box, "trav-11")
    everything(account)
    event = Event.objects.get(uid="trav-10")
    shown = signed_in.get(f"/api/calendar/events/{event.pk}?zone=Europe/Zagreb").json()
    assert (shown["read_only"], shown["removable"]) == (True, True)
    gone = signed_in.delete(f"/api/calendar/events/{event.pk}?zone=Europe/Zagreb")
    assert gone.status_code == 204
    assert box.removed == [("4", server_id)] and list(box.items["4"]) == [kept]
    assert box.responses == [] and delivered == []
    assert [each.uid for each in Event.objects.all()] == ["trav-11"]
    everything(account)
    assert [each.uid for each in Event.objects.all()] == ["trav-11"]
    changed = signed_in.patch(
        f"/api/calendar/events/{Event.objects.get().pk}?zone=Europe/Zagreb",
        json.dumps({"summary": "Drugo"}),
        content_type="application/json",
    )
    assert (changed.status_code, changed.json()["error"]) == (403, "read_only")


@pytest.mark.django_db(transaction=True)
def test_a_series_of_the_organisations_calendar_is_deleted_whole_from_any_occurrence(
    signed_in, account, box
):
    server_id = meeting(
        box,
        "trav-12",
        Recurrence=[
            e("Calendar:Type", "1"),
            e("Calendar:Interval", "1"),
            e("Calendar:DayOfWeek", "2"),
            e("Calendar:Occurrences", "4"),
        ],
        Exceptions=[
            e(
                "Calendar:Exception",
                e("Calendar:ExceptionStartTime", "20261116T080000Z"),
                e("Calendar:StartTime", "20261116T130000Z"),
                e("Calendar:EndTime", "20261116T140000Z"),
            ),
        ],
    )
    everything(account)
    moved = Event.objects.get(master__isnull=False)
    gone = signed_in.delete(
        f"/api/calendar/events/{moved.pk}?zone=Europe/Zagreb&scope=this"
        "&recurrence_id=2026-11-16T09:00"
    )
    assert gone.status_code == 204
    assert box.removed == [("4", server_id)] and Event.objects.count() == 0


@pytest.mark.django_db(transaction=True)
def test_a_meeting_the_server_dropped_or_whose_key_it_forgot_is_still_deleted(
    signed_in, account, box
):
    meeting(box, "trav-13")
    forgotten = meeting(box, "trav-14")
    everything(account)
    dropped = Event.objects.get(uid="trav-13")
    del box.items["4"][activesync.server_id_of(dropped.href)]
    box.told["4"][1].pop(activesync.server_id_of(dropped.href))
    assert signed_in.delete(f"/api/calendar/events/{dropped.pk}").status_code == 204
    assert box.removed == []
    box.told.pop("4")
    other = Event.objects.get(uid="trav-14")
    assert signed_in.delete(f"/api/calendar/events/{other.pk}").status_code == 204
    assert box.removed == [("4", forgotten)] and Event.objects.count() == 0


def test_a_server_that_refuses_the_delete_leaves_the_meeting_where_it_is(
    signed_in, account, box, monkeypatch
):
    meeting(box, "trav-15")
    everything(account)
    event = Event.objects.get()

    def refused(*_):
        raise Failed("activesync_refused")

    monkeypatch.setattr(activesync, "removed", refused)
    gone = signed_in.delete(f"/api/calendar/events/{event.pk}")
    assert (gone.status_code, gone.json()["error"]) == (502, "activesync_refused")
    assert Event.objects.filter(pk=event.pk).exists()


def test_what_a_message_carries_of_a_meeting_is_read_as_mail_gives_it():
    with pytest.raises(ical.Malformed):
        ical.imip("[B@3d210bb6-----atllgmuqdh2383s23bd2a_0_852894--\r\n")
    method, found = ical.imip(ics("CANCEL", recurrence_id="20261110T090000"))
    assert method == "cancel" and found[0].recurrence_id is not None
    with pytest.raises(ical.Malformed):
        ical.parsed(ics("CANCEL", recurrence_id="20261110T090000"))
    assert ical.imip(ics("PUBLISH"))[0] == ""


def kept_event(client, pk=None, scope=None, **data):
    query = "zone=Europe/Zagreb" + (f"&scope={scope}" if scope else "")
    body = json.dumps({"language": "hr", **data})
    if pk is None:
        return client.post(f"/api/calendar/events?{query}", body, content_type="application/json")
    return client.patch(f"/api/calendar/events/{pk}?{query}", body, content_type="application/json")


def carried(message):
    for part in message.walk():
        if part.get_content_type() == "text/calendar":
            return part.get_content(), part.get_param("method")
    raise AssertionError("no calendar part")


def test_the_user_calls_a_meeting_and_the_attendees_are_told_of_what_matters(
    signed_in, owner, inbox, own, delivered
):
    made = kept_event(
        signed_in,
        calendar=own.pk,
        summary="Kolegij",
        start="2026-11-03T09:00",
        end="2026-11-03T10:00",
        location="Ured",
        attendees=[{"email": ORGANIZER, "name": "Ana"}, {"email": "Ivo@Example.com"}],
    )
    assert made.status_code == 201, made.content
    event = Event.objects.get(pk=made.json()["id"])
    assert (event.response, event.organizer["email"]) == ("organizer", "ivo@example.com")
    assert [each["email"] for each in event.attendees] == [ORGANIZER]
    assert len(delivered) == 1
    message = delivered[0][1]
    text, method = carried(message)
    assert (message["Subject"], message["To"]) == ("Poziv: Kolegij", "Ana <ana@example.org>")
    assert method == "REQUEST"
    assert "METHOD:REQUEST" in text and "ORGANIZER;CN=" in text
    assert "03.11.2026. 09:00 – 10:00" in message.get_body(("plain",)).get_content()
    assert Invitation.objects.filter(method="request", uid=event.uid).exists()

    delivered.clear()
    assert kept_event(signed_in, event.pk, reminders=[10]).status_code == 200
    assert delivered == []

    kept_event(signed_in, event.pk, start="2026-11-03T10:00", end="2026-11-03T11:00")
    assert [each[1]["Subject"] for each in delivered] == ["Ažurirano: Kolegij"]
    assert "SEQUENCE:2" in carried(delivered[0][1])[0]

    delivered.clear()
    link = "https://ponistra.example/meet/0b7f6b3e-0000-4000-8000-000000000001"
    kept_event(signed_in, event.pk, conference=link)
    assert [each[1]["Subject"] for each in delivered] == ["Ažurirano: Kolegij"]
    assert link in delivered[0][1].get_body(("plain",)).get_content()
    assert "CONFERENCE;FEATURE=AUDIO,VIDEO;VALUE=URI:https:" in carried(delivered[0][1])[0]

    delivered.clear()
    kept_event(
        signed_in,
        event.pk,
        attendees=[
            {"email": ORGANIZER, "name": "Ana"},
            {"email": "iva@example.org", "name": "Iva"},
        ],
    )
    assert [(each[1]["Subject"], each[1]["To"]) for each in delivered] == [
        ("Poziv: Kolegij", "Iva <iva@example.org>")
    ]

    delivered.clear()
    kept_event(signed_in, event.pk, attendees=[{"email": "iva@example.org", "name": "Iva"}])
    assert [(each[1]["Subject"], each[1]["To"]) for each in delivered] == [
        ("Otkazano: Kolegij", "Ana <ana@example.org>")
    ]
    text, method = carried(delivered[0][1])
    assert method == "CANCEL" and "STATUS:CANCELLED" in text and "iva@example.org" not in text

    delivered.clear()
    gone = signed_in.delete(f"/api/calendar/events/{event.pk}?zone=Europe/Zagreb&language=hr")
    assert gone.status_code == 204
    assert [(each[1]["Subject"], each[1]["To"]) for each in delivered] == [
        ("Otkazano: Kolegij", "Iva <iva@example.org>")
    ]


def test_a_meeting_needs_an_account_to_send_from(signed_in, own, delivered):
    refused = kept_event(
        signed_in,
        calendar=own.pk,
        summary="Kolegij",
        start="2026-11-03T09:00",
        end="2026-11-03T10:00",
        attendees=[{"email": ORGANIZER}],
    )
    assert (refused.status_code, refused.json()["error"]) == (400, "no_account")
    assert Event.objects.count() == 0 and delivered == []
    refused = kept_event(
        signed_in,
        calendar=own.pk,
        summary="Kolegij",
        start="2026-11-03T09:00",
        end="2026-11-03T10:00",
        attendees=[{"email": "nobody"}],
    )
    assert (refused.status_code, refused.json()["error"]) == (400, "invalid_attendee")


def test_one_occurrence_of_the_series_called_is_changed_and_another_taken_back(
    signed_in, inbox, own, delivered
):
    made = kept_event(
        signed_in,
        calendar=own.pk,
        summary="Kolegij",
        start="2026-11-03T09:00",
        end="2026-11-03T10:00",
        rrule="FREQ=WEEKLY",
        attendees=[{"email": ORGANIZER, "name": "Ana"}],
    )
    event = made.json()["id"]
    delivered.clear()
    moved = kept_event(
        signed_in,
        event,
        scope="this",
        recurrence_id="2026-11-10T09:00",
        start="2026-11-10T11:00",
        end="2026-11-10T12:00",
    )
    assert moved.status_code == 200, moved.content
    text, method = carried(delivered[0][1])
    assert (delivered[0][1]["Subject"], method) == ("Ažurirano: Kolegij", "REQUEST")
    assert "RECURRENCE-ID;TZID=Europe/Zagreb:20261110T090000" in text
    assert text.count("BEGIN:VEVENT") == 1

    delivered.clear()
    gone = signed_in.delete(
        f"/api/calendar/events/{event}?zone=Europe/Zagreb&scope=this"
        "&recurrence_id=2026-11-17T09:00&language=hr"
    )
    assert gone.status_code == 204
    text, method = carried(delivered[0][1])
    assert (method, "RECURRENCE-ID;TZID=Europe/Zagreb:20261117T090000" in text) == ("CANCEL", True)
    assert "STATUS:CANCELLED" in text


def test_a_guest_is_invited_in_the_account_and_language_of_their_mail_with_a_link_of_their_own(
    signed_in, owner, inbox, own, delivered, settings
):
    settings.PUBLIC_URL = "https://ponistra.example"
    work = Account.objects.create(
        owner=owner,
        address="ivo@tvrtka.test",
        username="ivo@tvrtka.test",
        secret=b"",
        imap_host="imap.tvrtka.test",
        smtp_host="smtp.tvrtka.test",
    )
    key = secrets.token_hex(8)
    Message.objects.create(
        owner=owner,
        folder=taking.folder(work, "sent", ["Sent"]),
        account=work,
        key=key,
        raw=store.put(io.BytesIO(key.encode())),
        message_id=f"<{key}@tvrtka.test>",
        subject="Kratki sastanak sutra",
        sender={"name": "Ivo", "address": "ivo@tvrtka.test"},
        to=[{"name": "Max", "address": "Max@Moneo.test"}],
        date=timezone.now(),
        text="Pozdrav,\n\nnemam ništa fiksno zakazano za sutra, tako da može u bilo koje vrijeme. "
        "Ako možete samo poslati natuknice o te dvije teme s kojima bismo se bavili.\n\nlp,",
    )
    Correspondent.objects.create(
        owner=owner, address="max@moneo.test", written=1, last=timezone.now(), sent_from=work
    )
    User.objects.create_user("ana@kolege.test", "Kamen-Most-Rijeka-72", first_name="Ana")
    meeting = Meeting.objects.made("Moneo", owner)
    made = kept_event(
        signed_in,
        language="en",
        calendar=own.pk,
        summary="Moneo",
        start="2026-12-02T10:15",
        end="2026-12-02T10:30",
        conference=meeting.link,
        attendees=[{"email": "max@moneo.test", "name": "Max"}, {"email": "ana@kolege.test"}],
    )
    assert made.status_code == 201, made.content
    assert Event.objects.get(pk=made.json()["id"]).organizer["email"] == "ivo@tvrtka.test"
    guest = Guest.objects.get(meeting=meeting)
    assert (guest.address, guest.state) == ("max@moneo.test", Guest.State.ADMITTED)
    told = {message["To"]: (account, message) for account, message in delivered}
    assert sorted(told) == ["Max <max@moneo.test>", "ana@kolege.test"]

    account, message = told["Max <max@moneo.test>"]
    body = message.get_body(("plain",)).get_content()
    assert (account, message["Subject"]) == (work, "Poziv: Moneo")
    assert "vas poziva na sastanak" in body and guest.link in body
    assert guest.link in carried(message)[0].replace("\r\n ", "")

    account, message = told["ana@kolege.test"]
    body = message.get_body(("plain",)).get_content()
    assert (account, message["Subject"]) == (work, "Invitation: Moneo")
    assert meeting.link in body and "guest=" not in body
    assert "guest=" not in carried(message)[0].replace("\r\n ", "")
