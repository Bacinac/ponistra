import uuid
from datetime import UTC, datetime, timedelta

import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.access.tests.test_access import person
from apps.computers.models import Computer, Manager
from apps.containers import course, faults, live
from apps.containers.course import Ailing, Course, ailment
from apps.containers.models import Host
from apps.health.faults import Fault, Held
from apps.health.models import Problem
from apps.locations.models import Location
from apps.users.models import User

NOW = datetime.now(UTC)


@pytest.mark.parametrize(
    ("policy", "state", "restarts", "why"),
    [
        ("no", {"Status": "running", "Health": {"Status": "unhealthy"}}, 0, "unhealthy"),
        ("always", {"Status": "running", "Health": {"Status": "healthy"}}, 9, ""),
        ("always", {"Status": "running", "ago": 20}, 3, "loops"),
        ("always", {"Status": "running", "ago": 20}, 1, ""),
        ("always", {"Status": "restarting"}, 5, "loops"),
        ("always", {"Status": "paused"}, 5, ""),
        ("no", {"Status": "dead"}, 0, "ended"),
        ("no", {"Status": "exited", "ExitCode": 1}, 0, ""),
        ("on-failure", {"Status": "exited", "ExitCode": 1}, 5, "ended"),
        ("on-failure", {"Status": "exited", "ExitCode": 0}, 0, ""),
        ("on-failure", {"Status": "exited", "ExitCode": 143}, 0, ""),
        ("on-failure", {"Status": "exited", "ExitCode": 137, "OOMKilled": True}, 5, "ended"),
        ("unless-stopped", {"Status": "exited", "ExitCode": 1}, 0, ""),
        ("unless-stopped", {"Status": "exited", "Error": "port is taken"}, 0, "ended"),
        ("always", {"Status": "created", "Error": "no such network"}, 0, "ended"),
        ("always", {"Status": "created"}, 0, ""),
    ],
)
def test_a_container_ails_when_it_should_work_and_nobody_stopped_it(policy, state, restarts, why):
    started = NOW - timedelta(seconds=state.pop("ago", 3600))
    record = {
        "State": {"StartedAt": f"{started:%FT%T}.123456789Z", **state},
        "HostConfig": {"RestartPolicy": {"Name": policy}},
        "RestartCount": restarts,
    }
    assert ailment(record, NOW.timestamp()) == why


def test_only_containers_in_doubt_are_asked_for_their_record():
    listed = [
        {"Id": "a", "Names": ["/a"], "State": "running", "Status": "Up 2 hours (healthy)"},
        {"Id": "b", "Names": ["/b"], "State": "running", "Status": "Up 2 hours (unhealthy)"},
        {"Id": "c", "Names": ["/c"], "State": "exited", "Status": "Exited (0) 1 hour ago"},
    ]
    asked = []

    async def read(paths):
        asked.extend(paths)
        return [answer(path) for path in paths]

    def answer(path):
        if "/containers/json" in path:
            return listed
        if "/stats" in path:
            return {
                "read": NOW.isoformat(),
                "memory_stats": {"usage": 1},
                "cpu_stats": {"cpu_usage": {"total_usage": 1}},
            }
        if "/c/" in path:
            return None
        state = {"Status": "running", "Health": {"Status": "unhealthy"}}
        return {"Name": "/b", "State": state}

    found = Course(1, 1, ("d", "n"))
    counted = async_to_sync(course._read)(read, found)
    assert [name for name, _ in counted.values()] == ["a", "b"]
    assert found.ailing == [Ailing("b", "unhealthy")]
    assert not any("/containers/a/json" in path for path in asked)


@pytest.fixture
def host(monkeypatch):
    """A guest with Docker on a linked server of Ana's and Iva's."""
    monkeypatch.setattr(faults, "_started", timezone.now() - timedelta(hours=1))
    for name, module in (("watched", live), ("silent", live), ("_courses", course)):
        monkeypatch.setattr(module, name, {})
    monkeypatch.setattr(faults.link, "connected", lambda computer: True)
    machine = Computer.objects.create(name="srv", token=uuid.uuid4().hex * 2)
    for email in ("ana@example.com", "iva@example.com"):
        Manager.objects.create(computer=machine, user=person(email).user)
    found = f"{machine.pk}/web"
    live.watched[found] = live.Watch(found, None)
    course._courses[found] = Course(
        1, 1, ("d", "n"), ailing=[Ailing("db", "ended")], read_at=course._clock()
    )
    return found


@pytest.mark.django_db
def test_an_ailing_container_is_told_to_the_servers_managers_or_the_guests_owner(host):
    [fault] = faults._read()
    assert (fault.key, fault.kind, fault.name) == (f"{host}/db", "ended", "Srv / web")
    assert fault.url == f"/computers/containers/{host}/c/db" and len(fault.users) == 2
    live.watched[host] = live.Watch(host, None, owner="ana@example.com")
    [fault] = faults._read()
    assert len(fault.users) == 1


@pytest.mark.django_db
def test_a_host_not_read_lately_holds_its_containers_and_a_silent_one_is_a_fault(host, monkeypatch):
    course._courses[host].read_at = 0
    assert faults._read() == [Held(f"{host}/")]
    live.silent[host] = timezone.now()
    silent, held = faults._read()
    assert isinstance(silent, Fault) and silent.kind == "silent" and held == Held(f"{host}/")
    monkeypatch.setattr(faults, "_started", timezone.now())
    assert faults._read() == [Held()]


@pytest.mark.django_db
def test_containers_are_not_told_of_while_their_server_or_guest_is_down(host, monkeypatch):
    live.watched.clear()
    assert faults._read() == []
    machine, _, _ = host.partition("/")
    Problem.objects.create(
        source="computers", key=f"{machine}/guest/web/", kind="guest", users=[], url="/",
        severity="critical", since=timezone.now(),
    )  # fmt: skip
    assert faults._read() == [Held(f"{host}/")]
    Problem.objects.all().delete()
    monkeypatch.setattr(faults.link, "connected", lambda computer: False)
    assert faults._read() == [Held(f"{machine}/")]


@pytest.mark.django_db
def test_a_silent_location_that_is_a_guests_docker_is_not_told_of_as_its_own(host):
    live.watched.clear()
    place = Location.objects.create(
        owner=User.objects.first(), name="web", kind="sftp", host="web.invalid", port=22,
        username="dock", auth="password", secret=b"",
    )  # fmt: skip
    Host.objects.create(location=place, secret=b"", public_key="")
    key = str(place.pk)
    live.watched[key] = live.Watch(key, None)
    live.silent[key] = timezone.now()
    course._remembered(key, ("id", "web"))
    silent, _ = faults._read()
    assert silent.kind == "silent"
    course._remembered(host, ("id", "web"))
    assert faults._read() == []
