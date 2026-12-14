import json
import uuid
from datetime import timedelta

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.computers import alerts, faults, holding, link, watching
from apps.computers.models import Computer, Manager
from apps.computers.tests.test_computers import DESKTOP, confirmed
from apps.health.faults import CRITICAL, Fault, Held, settle
from apps.health.models import Problem
from apps.journal.models import Entry
from apps.meetings.models import Meeting
from apps.push import telegram

pytestmark = pytest.mark.django_db(transaction=True)

TOKEN = "123456:" + "a" * 35
NOW = timezone.now


class Machines:
    """The linked machines: what each path answers, and what was asked of them."""

    def __init__(self):
        self.linked: dict[uuid.UUID, object] = {}
        self.answers: dict[str, object] = {}
        self.asked: list[tuple] = []

    async def requested(self, computer, method, path, account, body=None):
        self.asked.append((computer.name, method, path, body))
        if computer.pk not in self.linked:
            return 503, JSON, b'{"error": "computer_offline"}'
        for key in (f"{computer.name} {path}", f"{method} {path}", path.partition("?")[0]):
            if key in self.answers:
                answer = self.answers[key]
                if isinstance(answer, int):
                    return answer, JSON, b'{"error": "refused"}'
                return 200, JSON, json.dumps(answer).encode()
        # Every agent these tests stand for knows the hold unless one says otherwise.
        if path == holding.PATH:
            return 200, JSON, b"{}" if method != "GET" else b"null"
        return 404, JSON, b'{"error": "not_found"}'


@pytest.fixture
def machines(monkeypatch):
    found = Machines()
    monkeypatch.setattr(link, "requested", found.requested)
    monkeypatch.setattr(link, "connected", lambda each: getattr(each, "pk", each) in found.linked)
    monkeypatch.setattr(link, "current", lambda each: found.linked.get(each.pk))
    monkeypatch.setattr(faults, "_started", NOW() - timedelta(days=2))
    watching._handed.clear()
    holding._held.clear()
    holding._known.clear()
    return found


@pytest.fixture
def staff():
    client = person("admin@example.com", is_staff=True)
    confirmed(client)
    return client


def server(user, name="srv", **given) -> Computer:
    found = Computer.objects.create(name=name, token=uuid.uuid4().hex * 2, **given)
    Manager.objects.create(computer=found, user=user)
    return found


def read() -> list:
    return async_to_sync(faults.read)()


def told() -> list[str]:
    """The faults told of once what is wrong now is settled."""
    settle(faults.SOURCE, read())
    return sorted(
        each.key.partition("/")[2] for each in Problem.objects.filter(raised_at__isnull=False)
    )


def ago(**given) -> str:
    return (NOW() - timedelta(**given)).isoformat()


def guest(name: str, status: str = "Running", **given) -> dict:
    return {
        "name": name,
        "status": status,
        "last_used_at": ago(hours=1),
        "autostart": True,
        **given,
    }


def linked(machines, computer: Computer) -> None:
    machines.linked[computer.pk] = object()
    Computer.objects.filter(pk=computer.pk).update(connected_at=NOW() - timedelta(hours=1))


def test_a_server_away_two_minutes_is_critical_and_a_workstation_is_none(machines, staff):
    found = server(staff.user, seen_at=NOW() - timedelta(minutes=1))
    server(staff.user, "desk", facts=DESKTOP, seen_at=NOW() - timedelta(days=1))
    assert told() == []
    Computer.objects.filter(pk=found.pk).update(seen_at=NOW() - timedelta(minutes=3))
    assert told() == ["link"]
    problem = Problem.objects.get()
    assert (problem.severity, problem.users) == (CRITICAL, [staff.user.pk])
    linked(machines, found)
    assert told() == []


def test_a_restart_asked_for_here_is_told_of_only_once_it_should_be_over(machines, staff):
    found = server(staff.user, seen_at=NOW() - timedelta(minutes=10))
    async_to_sync(faults.asked)(found, "POST", "/v1/guests/web/stop")
    found.refresh_from_db()
    assert found.restart_at is None
    async_to_sync(faults.asked)(found, "POST", "/v1/machine/restart")
    Computer.objects.update(restart_at=NOW() - timedelta(minutes=11))
    assert told() == []
    Computer.objects.update(seen_at=NOW() - timedelta(minutes=16))
    assert told() == ["link"]


def test_ponistras_own_restart_is_no_servers_fault(machines, staff, monkeypatch):
    server(staff.user, connected_at=NOW() - timedelta(days=1))
    server(staff.user, "gone", seen_at=NOW() - timedelta(minutes=30))
    monkeypatch.setattr(faults, "_started", NOW() - timedelta(minutes=2, seconds=30))
    assert told() == []
    monkeypatch.setattr(faults, "_started", NOW() - timedelta(minutes=4))
    assert told() == ["link", "link"]


def down_for(minutes: int) -> None:
    Problem.objects.update(since=NOW() - timedelta(minutes=minutes))


def test_a_guest_that_went_down_by_itself_is_a_fault_until_it_runs_or_is_stopped(machines, staff):
    found = server(staff.user)
    linked(machines, found)
    machines.answers = {
        "/v1/guests": [
            guest("web"),
            guest("old", "Stopped"),
            guest("anin", owner="ana@example.com", autostart=False),
            guest("lab", autostart=False),
        ],
        "/v1/transfer/standby": [],
        "/v1/tasks": [],
    }
    assert told() == []
    found.refresh_from_db()
    assert found.running == ["web"]
    machines.answers["/v1/guests"] = [
        guest("web", "Stopped"),
        guest("old", "Stopped"),
        guest("lab", "Stopped", autostart=False),
    ]
    assert told() == []
    down_for(3)
    assert told() == ["guest/web/"]
    # Away, the server is told of, not its guests.
    link_of = machines.linked.pop(found.pk)
    Computer.objects.update(connected_at=None, seen_at=NOW() - timedelta(minutes=3))
    assert told() == ["guest/web/", "link"]
    machines.linked[found.pk] = link_of
    Computer.objects.update(connected_at=NOW())
    assert told() == ["guest/web/"]
    Computer.objects.update(connected_at=NOW() - timedelta(hours=1))
    stop = {"action": "guest.stop", "status": "ok", "started_at": ago(minutes=1)}
    machines.answers["/v1/tasks"] = [stop]
    assert told() == []
    found.refresh_from_db()
    assert found.running == []


@pytest.mark.parametrize(
    ("booted", "connected", "held"),
    [
        # The link dialled again, as after Ponistra's handover: the machine ran on all the while.
        ({"hours": 1}, {"seconds": 5}, False),
        ({"minutes": 1}, {"seconds": 5}, True),
        ({"minutes": 6}, {"minutes": 4}, False),
        # A clock ahead of Ponistra's holds nothing back for longer than the dialling does.
        ({"hours": -3}, {"minutes": 6}, False),
        ({"hours": -3}, {"minutes": 1}, True),
        # An agent that does not say when the machine started.
        (None, {"minutes": 6}, False),
        (None, {"minutes": 1}, True),
    ],
)
def test_guests_are_not_judged_while_the_machine_starts_but_are_once_its_link_is_dialled_again(
    machines, staff, booted, connected, held
):
    found = server(staff.user, running=["web"])
    machines.linked[found.pk] = object()
    facts = {"machine": {"boot_id": "b", "booted_at": ago(**booted)}} if booted else {}
    Computer.objects.update(connected_at=NOW() - timedelta(**connected), facts=facts)
    machines.answers = {
        "/v1/guests": [guest("web", "Stopped")],
        "/v1/transfer/standby": [],
        "/v1/tasks": [],
    }
    (answer,) = read()
    if held:
        assert answer == Held(f"{found.pk}/guest/")
    else:
        assert isinstance(answer, Fault) and answer.key == f"{found.pk}/guest/web/"


@pytest.mark.parametrize(
    ("tasks", "standby", "expected"),
    [
        ([{"action": "guest.stop", "status": "ok", "started_at": ago(hours=2)}], [], Fault),
        ([{"action": "guest.stop", "status": "failed", "started_at": ago(minutes=1)}], [], Fault),
        ([{"action": "guest.backup", "status": "running", "started_at": ago(hours=0)}], [], Held),
        ([], [{"guest": "web", "copy": "runs"}], None),
        (504, [], Held),
        ([], 504, Held),
    ],
)
def test_why_a_guest_does_not_run_is_read_from_the_servers_tasks(
    machines, staff, tasks, standby, expected
):
    linked(machines, server(staff.user, running=["web"]))
    machines.answers = {
        "/v1/guests": [guest("web", "Stopped")],
        "/v1/transfer/standby": standby,
        "/v1/tasks": tasks,
    }
    assert [type(each) for each in read()] == ([expected] if expected else [])


def test_a_silenced_server_or_guest_goes_without_a_word(machines, staff):
    found = server(staff.user, seen_at=NOW() - timedelta(minutes=3))
    assert told() == ["link"]
    address = f"/api/computers/{found.pk}"
    assert staff.patch(address, {"quiet": 1}, content_type=JSON).status_code == 400
    given = {"quiet": True, "quiet_guests": ["web"]}
    assert staff.patch(address, given, content_type=JSON).status_code == 204
    assert not Problem.objects.exists() and told() == []
    shown = staff.get(address).json()
    assert (shown["quiet"], shown["quiet_guests"]) == (True, ["web"])
    linked(machines, found)
    Computer.objects.update(running=["web"])
    machines.answers = {
        "/v1/guests": [guest("web", "Stopped")],
        "/v1/transfer/standby": [],
        "/v1/tasks": [],
    }
    assert read() == []


def test_an_ignored_alert_is_heard_again_once_it_says_otherwise_or_comes_back(machines, staff):
    disk = {"id": "disk-a", "severity": "warning", "text": "51 media errors"}
    port = {"id": "port-b", "severity": "critical", "text": "lost its carrier"}
    found = server(staff.user, alerts=[disk, port])
    linked(machines, found)
    machines.answers = {"/v1/guests": [], "/v1/transfer/standby": [], "/v1/tasks": []}

    def alerted() -> list[str]:
        return [each for each in told() if each.startswith("alert/")]

    assert alerted() == ["alert/disk-a", "alert/port-b"]
    address = f"/api/computers/{found.pk}"
    assert staff.patch(address, {"ignored": "disk-a"}, content_type=JSON).status_code == 400
    given = {"ignored": ["disk-a", "gone"]}
    assert staff.patch(address, given, content_type=JSON).status_code == 204
    assert staff.get(address).json()["ignored"] == {"disk-a": "51 media errors"}
    assert alerted() == ["alert/port-b"]
    assert not Problem.objects.filter(key__endswith="alert/disk-a").exists()

    alerts.received(found.pk, [{**disk, "text": "52 media errors"}, port])
    assert alerted() == ["alert/disk-a", "alert/port-b"]
    assert staff.patch(address, given, content_type=JSON).status_code == 204
    assert staff.get(address).json()["ignored"] == {"disk-a": "52 media errors"}
    assert alerted() == ["alert/port-b"]

    assert staff.patch(address, {"ignored": ["port-b"]}, content_type=JSON).status_code == 204
    alerts.received(found.pk, [disk, {**port, "cleared_at": ago(minutes=1)}])
    assert Computer.objects.get(pk=found.pk).ignored == {}
    alerts.received(found.pk, [disk, port])
    assert alerted() == ["alert/disk-a", "alert/port-b"]


def resources(*addresses: str) -> dict:
    return {"interfaces": [{"addresses": list(addresses)}]}


def test_a_server_is_handed_what_it_watches_and_again_once_that_changes(machines, staff, settings):
    settings.PUBLIC_URL = "https://ured.example"
    found, other = server(staff.user), server(staff.user, "drugi")
    linked(machines, found)
    linked(machines, other)
    machines.answers = {
        "srv /v1/resources": resources("127.0.0.1/8", "10.0.0.1/24", "192.168.1.10/24"),
        "drugi /v1/resources": resources("10.0.0.1/24", "192.168.1.20/24"),
        "GET /v1/watch": {"targets": []},
        "PUT /v1/watch": {},
        "/v1/guests": [],
    }
    address = f"/api/computers/{found.pk}/watch"
    shown = staff.get(address).json()
    assert shown["computers"] == [
        {"id": str(other.pk), "name": "Drugi", "address": "192.168.1.20", "on": False}
    ]
    given = {"ponistra": True, "computers": {str(other.pk): "192.168.1.20"}}
    assert staff.put(address, given, content_type=JSON).json() == {"error": "telegram_unset"}
    telegram.change(None, True, TOKEN, "-100", "hr")
    wrong = {"ponistra": True, "computers": {str(other.pk): "nowhere"}}
    assert staff.put(address, wrong, content_type=JSON).json() == {"error": "watch_address"}
    answer = staff.put(address, given, content_type=JSON)
    assert answer.json()["state"] == "ok" and TOKEN not in answer.content.decode()

    def put() -> list:
        sent = [body for _, method, path, body in machines.asked if (method, path) == PUT]
        machines.asked.clear()
        return sent

    config = {
        "targets": [
            {"name": "Ponistra", "url": "https://ured.example/api/ping"},
            {"name": "Drugi", "url": "tcp://192.168.1.20:443"},
        ],
        "telegram": {"token": TOKEN, "chat": "-100"},
    }
    assert put() == [config]
    read()
    assert put() == []
    machines.linked[found.pk] = object()
    read()
    assert put() == [config]
    telegram.change(None, True, None, "-200", "hr")
    read()
    assert [each["telegram"]["chat"] for each in put()] == ["-200"]


PUT = ("PUT", "/v1/watch")


def test_an_image_without_the_watch_shows_as_one_and_a_refusal_is_a_fault(
    machines, staff, settings
):
    settings.PUBLIC_URL = "https://ured.example"
    telegram.change(None, True, TOKEN, "-100", "hr")
    found = server(staff.user)
    linked(machines, found)
    machines.answers = {"/v1/guests": []}
    address = f"/api/computers/{found.pk}/watch"
    given = {"ponistra": True, "computers": {}}
    assert staff.put(address, given, content_type=JSON).json()["state"] == "unsupported"
    assert read() == []
    machines.linked[found.pk] = object()
    machines.answers["PUT /v1/watch"] = 400
    assert [each.kind for each in read()] == ["watch"]


def test_only_an_administrator_says_what_a_server_watches(machines, staff):
    ana = person("ana@example.com")
    confirmed(ana)
    found = server(ana.user)
    assert ana.get(f"/api/computers/{found.pk}/watch").status_code == 403
    assert staff.get(f"/api/computers/{found.pk}/watch").status_code == 404
    desk = server(staff.user, "desk", facts=DESKTOP)
    assert staff.get(f"/api/computers/{desk.pk}/watch").json() == {"error": "not_server"}


def test_an_order_to_a_machine_is_journalled_with_who_gave_it(machines, staff):
    found = server(staff.user)
    linked(machines, found)
    machines.answers = {
        "POST /v1/machine/restart": {},
        "POST /v1/image/update": {},
        "POST /v1/pair/take": {},
        "POST /v1/transfer/copies/web 1/start": {},
        "POST /v1/transfer/standby/web/return": {},
        "POST /v1/guests/web/stop": {},
        "POST /v1/image/check": 409,
        "/v1/pair": {},
    }
    agent = f"/api/computers/{found.pk}/agent/v1"
    for path in (
        "/machine/restart",
        "/image/update",
        "/pair/take",
        "/transfer/copies/web 1/start",
        "/transfer/standby/web/return",
        "/guests/web/stop",
        "/image/check",
    ):
        staff.post(agent + path, {}, content_type=JSON)
    assert staff.get(agent + "/pair").status_code == 200
    written = Entry.objects.filter(kind=Entry.Kind.MACHINE_ORDERED).order_by("pk")
    assert [(each.actor, each.detail) for each in written] == [
        (staff.user, {"computer": "Srv", "order": "machine.restart"}),
        (staff.user, {"computer": "Srv", "order": "image.update"}),
        (staff.user, {"computer": "Srv", "order": "pair.take"}),
        (staff.user, {"computer": "Srv", "order": "copy.start", "guest": "web 1"}),
        (staff.user, {"computer": "Srv", "order": "copy.return", "guest": "web"}),
    ]
    found.refresh_from_db()
    assert found.restart_at is not None


HOLD = ("PUT", holding.PATH, {"seconds": holding.HOLD, "reason": holding.REASON})


def asked_hold(machines) -> list[tuple]:
    return [each[1:] for each in machines.asked if each[2] == holding.PATH]


def test_a_meeting_holds_each_server_every_reading_and_its_end_lets_them_go_once(machines, staff):
    found = server(staff.user)
    linked(machines, found)
    linked(machines, server(staff.user, "desk", facts=DESKTOP))
    machines.answers = {"/v1/guests": []}
    meeting = Meeting.objects.made("Tjedni", staff.user)
    Meeting.objects.filter(pk=meeting.pk).update(live=True)
    assert read() == []
    assert read() == []
    assert asked_hold(machines) == [HOLD, HOLD]
    Meeting.objects.filter(pk=meeting.pk).update(live=False)
    machines.asked.clear()
    assert read() == []
    assert asked_hold(machines) == [("DELETE", holding.PATH, None)]
    machines.asked.clear()
    assert read() == []
    assert asked_hold(machines) == []


def test_a_server_without_the_hold_is_told_to_update_and_a_refusal_is_a_fault(machines, staff):
    found = server(staff.user)
    linked(machines, found)
    machines.answers = {"/v1/guests": [], holding.PATH: 404}
    assert [each.kind for each in read()] == ["unheld"]
    assert [each.kind for each in read()] == ["unheld"]
    assert asked_hold(machines) == [("GET", holding.PATH, None)]
    Meeting.objects.filter(pk=Meeting.objects.made("Tjedni", staff.user).pk).update(live=True)
    machines.answers[f"PUT {holding.PATH}"] = 400
    [fault] = read()
    assert (fault.kind, fault.detail) == ("hold", {"error": "refused"})
    machines.linked[found.pk] = object()
    machines.answers[f"PUT {holding.PATH}"] = {}
    assert read() == []
