import json
import uuid

import pytest

from apps.access.models import Role
from apps.access.tests.test_access import JSON, person
from apps.blobs.tests.uploads import uploaded
from apps.computers import link, streams
from apps.computers.models import Computer, Person
from apps.core.api import Refused
from apps.files.sources import source

from .test_locations import on_server, target
from .test_streamed import Piped

pytestmark = pytest.mark.django_db

DESKTOP = {"machine": {"os": {"variant": "desktop"}}}
OFF = "the person on the machine's screen does not let Ponistra reach their files"
ELSEWHERE = "the machine's files are the person's signed in on its screen"
NOBODY = "nobody is signed in on the machine's screen"


@pytest.fixture
def folder():
    """A folder of the test server for one test alone, standing for the machine's home."""
    name = uuid.uuid4().hex
    on_server(lambda server: server.mkdir(name))
    on_server(lambda server: server.mkdir(f"{name}/Downloads"))
    yield f"/home/sftp/files/{name}"
    on_server(lambda server: server.remove(name))


@pytest.fixture
def desk(api):
    found = Computer.objects.create(name="stol", token="t" * 64, facts=DESKTOP)
    Person.objects.create(computer=found, user=api.user)
    return found


@pytest.fixture
def agent(monkeypatch, folder):
    """The workstation's agent behind its link: its places, a stick that mounts when asked, each
    stream the test server's SFTP, and the consent the person at the machine gives."""
    asked: list[tuple] = []
    state = {"allowed": True, "mounted": False, "busy": False}

    def places() -> dict:
        return {
            "home": folder,
            "downloads": f"{folder}/Downloads",
            "user": "ivo@example.com",
            "remote": state["allowed"],
            "volumes": [
                {
                    "id": "sdb1",
                    "label": "STICK",
                    "filesystem": "vfat",
                    "size": 8_000_000_000,
                    "drive": "SanDisk Cruzer",
                    "path": folder if state["mounted"] else "",
                }
            ],
        }

    async def requested(computer, method, path, account, body=None):
        asked.append((method, path, account, body))
        if not state["allowed"]:
            return 403, "application/json", json.dumps({"error": OFF}).encode()
        if path == "/v1/seat/files":
            return 200, "application/json", json.dumps(places()).encode()
        if path == "/v1/seat/files/mount":
            state["mounted"] = True
            return 204, "", b""
        if path == "/v1/seat/files/eject":
            if state["busy"]:
                return 409, "application/json", b'{"error":"sdb1 is in use: a file is open"}'
            state["mounted"] = False
            return 204, "", b""
        return 404, "application/json", b'{"error":"not found"}'

    async def opened(computer, method, path, account):
        asked.append((method, path, account, None))
        if not state["allowed"]:
            raise streams.Refused(502, OFF)
        return await Piped(target("")).opened()

    monkeypatch.setattr(link, "requested", requested)
    monkeypatch.setattr(streams, "opened", opened)
    return asked, state


def at(desk, place: str = "home") -> str:
    return f"/api/seats/{desk.pk}/{place}"


def test_the_person_on_the_screen_is_offered_its_home_downloads_and_sticks(api, desk, agent):
    listed = api.get("/api/seats").json()["computers"]
    assert listed == [
        {
            "id": str(desk.pk),
            "name": "Stol",
            "places": [
                {"place": "home", "kind": "home"},
                {"place": "downloads", "kind": "downloads"},
                {
                    "place": "usb-sdb1",
                    "kind": "usb",
                    "label": "STICK",
                    "size": 8_000_000_000,
                    "mounted": False,
                },
            ],
        }
    ]
    assert agent[0] == [("GET", "/v1/seat/files", "ivo@example.com", None)]


def test_a_place_is_written_listed_and_read_below_its_own_folder(api, desk, agent):
    sent = {"path": "", "name": "a.txt", "blob": uploaded(api, b"Ponistra")["sha256"]}
    assert api.post(f"{at(desk, 'downloads')}/put", sent, content_type=JSON).status_code == 201
    listed = api.get(f"{at(desk, 'downloads')}/files").json()["entries"]
    assert [(each["name"], each["size"]) for each in listed] == [("a.txt", 8)]
    home = api.get(f"{at(desk)}/files").json()["entries"]
    assert [each["name"] for each in home] == ["Downloads"]
    read = api.get(f"{at(desk)}/text", {"path": "Downloads/a.txt"}).json()
    assert (read["kind"], read["text"]) == ("text", "Ponistra")
    assert ("GET", "/v1/seat/files/sftp", "ivo@example.com", None) in agent[0]


def test_a_stick_not_mounted_mounts_when_opened_and_ejects(api, desk, agent):
    asked, state = agent
    assert api.get(f"{at(desk, 'usb-sdb1')}/files").status_code == 200
    assert ("POST", "/v1/seat/files/mount", "ivo@example.com", {"volume": "sdb1"}) in asked
    state["busy"] = True
    busy = api.post(f"{at(desk, 'usb-sdb1')}/eject")
    assert (busy.status_code, busy.json()["error"]) == (409, "seat_volume_busy")
    state["busy"] = False
    assert api.post(f"{at(desk, 'usb-sdb1')}/eject").status_code == 204
    assert not state["mounted"]
    assert api.post(f"{at(desk)}/eject").status_code == 400
    assert api.get(f"{at(desk, 'usb-sdc1')}/files").json()["error"] == "seat_volume_missing"


def test_without_the_consent_at_the_machine_the_files_say_why(api, desk, agent):
    assert api.get(f"{at(desk)}/files").status_code == 200
    agent[1]["allowed"] = False
    listed = api.get("/api/seats").json()["computers"]
    assert listed == [{"id": str(desk.pk), "name": "Stol", "places": [], "error": "seat_files_off"}]
    refused = api.get(f"{at(desk)}/files")
    assert (refused.status_code, refused.json()["error"]) == (403, "seat_files_off")


@pytest.mark.parametrize(
    ("status", "error", "refused"),
    [
        (403, ELSEWHERE, "seat_not_person"),
        (403, NOBODY, "seat_nobody"),
        (503, "computer_offline", "seat_offline"),
    ],
)
def test_a_machine_the_person_is_not_at_now_is_left_out(
    api, desk, monkeypatch, status, error, refused
):
    async def requested(computer, method, path, account, body=None):
        return status, "application/json", json.dumps({"error": error}).encode()

    monkeypatch.setattr(link, "requested", requested)
    assert api.get("/api/seats").json() == {"computers": []}
    opened = api.get(f"{at(desk)}/files")
    assert (opened.status_code, opened.json()["error"]) == (status, refused)


def test_only_the_workstations_persons_reach_its_files(api, desk, agent):
    ana = person("ana@example.com")
    assert ana.get("/api/seats").json() == {"computers": []}
    assert ana.get(f"{at(desk)}/files").status_code == 404
    Computer.objects.filter(pk=desk.pk).update(facts={})
    assert api.get("/api/seats").json() == {"computers": []}
    assert api.get(f"{at(desk)}/files").status_code == 404
    assert agent[0] == []
    with pytest.raises(Refused):
        source(ana.user, f"seat:{desk.pk}/home")


def test_a_place_is_a_source_of_files_by_its_key(api, desk):
    found = source(api.user, f"seat:{desk.pk}/usb-sdb1", Role.EDIT)
    assert (found.key, found.kind) == (f"seat:{desk.pk}/usb-sdb1", "seat")
    for wrong in ("../etc", "usb-", "usb-a/b", "root"):
        with pytest.raises(Refused):
            source(api.user, f"seat:{desk.pk}/{wrong}")
