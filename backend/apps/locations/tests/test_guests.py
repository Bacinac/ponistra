import asyncio
import json
import sys
import uuid

import pytest
from django.utils import timezone

from apps.access.models import Role
from apps.access.tests.test_access import JSON, person
from apps.blobs.tests.uploads import uploaded
from apps.computers import link, streams
from apps.computers.models import Computer, Manager
from apps.core.api import Refused
from apps.files.sources import source
from apps.locations import devices
from apps.locations.models import Location
from apps.network import equipment, sites
from apps.network.models import Connector, Site
from apps.users.models import User

from .test_locations import on_server, target, tunnel
from .test_streamed import Piped

pytestmark = pytest.mark.django_db

GUESTS = [
    {
        "name": "web",
        "kind": "lxc",
        "status": "Running",
        "recipe": "docker",
        "addresses": [{"interface": "eth0", "address": "10.0.0.5/24"}],
    },
    {"name": "baza", "kind": "vm", "status": "Stopped"},
    {"name": "novi", "kind": "lxc", "status": "Creating"},
    {"name": "ivin", "kind": "lxc", "status": "Running", "owner": "ivo@example.com"},
    {"name": "anin", "kind": "lxc", "status": "Running", "owner": "ana@example.com"},
]
RESOURCES = {"interfaces": [{"addresses": ["10.0.0.2/24", "127.0.0.1/8"]}]}


@pytest.fixture
def place():
    """A folder of the test server for one test alone, as the guest's root sees it."""
    name = uuid.uuid4().hex
    on_server(lambda server: server.mkdir(name))
    yield f"home/sftp/files/{name}"
    on_server(lambda server: server.remove(name))


@pytest.fixture
def machine(api):
    found = Computer.objects.create(name="ured", token="t" * 64)
    Manager.objects.create(computer=found, user=api.user)
    return found


@pytest.fixture
def agent(monkeypatch):
    """The machine's agent behind its link: its guests, and each stream it opens the test
    server's SFTP, or the refusal set for it."""
    asked: list[tuple] = []
    refusal: list[streams.Refused] = []

    async def requested(computer, method, path, account, body=None):
        asked.append((method, path, account))
        said = RESOURCES if path == "/v1/resources" else GUESTS
        return 200, "application/json", json.dumps(said).encode()

    async def opened(computer, method, path, account):
        asked.append((method, path, account))
        if refusal:
            raise refusal[0]
        return await Piped(target("")).opened()

    monkeypatch.setattr(link, "requested", requested)
    monkeypatch.setattr(streams, "opened", opened)
    return asked, refusal


def at(machine, guest: str = "web") -> str:
    return f"/api/guests/{machine.pk}/{guest}"


def test_the_guests_offered_are_the_managed_machines_but_those_being_made_or_anothers(
    api, machine, agent
):
    person("ana@example.com")
    listed = api.get("/api/guests").json()["computers"]
    assert listed == [
        {
            "id": str(machine.pk),
            "name": "Ured",
            "guests": [
                {
                    "name": "baza",
                    "title": "",
                    "kind": "vm",
                    "status": "Stopped",
                    "recipe": "",
                    "started": "",
                    "aside": False,
                    "locations": [],
                },
                {
                    "name": "ivin",
                    "title": "",
                    "kind": "lxc",
                    "status": "Running",
                    "recipe": "",
                    "started": "",
                    "aside": False,
                    "locations": [],
                },
                {
                    "name": "web",
                    "title": "",
                    "kind": "lxc",
                    "status": "Running",
                    "recipe": "docker",
                    "started": "",
                    "aside": False,
                    "locations": [],
                },
            ],
            "locations": [],
        }
    ]
    assert agent[0] == [
        ("GET", "/v1/guests", "ivo@example.com"),
        ("GET", "/v1/resources", "ivo@example.com"),
    ]


def test_a_machine_off_its_link_is_listed_with_why(api, machine, monkeypatch):
    async def requested(computer, method, path, account, body=None):
        return 503, "application/json", b'{"error":"computer_offline"}'

    monkeypatch.setattr(link, "requested", requested)
    listed = api.get("/api/guests").json()["computers"]
    assert listed == [
        {
            "id": str(machine.pk),
            "name": "Ured",
            "guests": [],
            "error": "guest_offline",
            "locations": [],
        }
    ]


def located(user, name: str, host: str, **changed) -> str:
    fields = {"kind": "sftp", "port": 22, "username": "root", "auth": "key", "secret": b""}
    found = Location.objects.create(owner=user, name=name, host=host, **(fields | changed))
    return str(found.pk)


def test_a_location_stands_under_the_machine_or_guest_at_its_address_and_the_workspace_too(
    api, machine, agent, settings
):
    settings.WORKSPACE = api.user.email
    settings.WORKSPACE_URL = "http://10.0.0.5:8081"
    server = located(api.user, "server", "10.0.0.2")
    guest = located(api.user, "web", "10.0.0.5")
    alone = located(api.user, "nas", "10.0.0.9")
    tunnelled = located(api.user, "daleko", "10.0.0.5", tunnel=tunnel())
    ured = api.get("/api/guests").json()["computers"][0]
    web = next(each for each in ured["guests"] if each["name"] == "web")
    assert (ured["locations"], web["locations"], web["workspace"]) == ([server], [guest], True)
    assert ured["guests"][0]["locations"] == []
    assert {alone, tunnelled}.isdisjoint(ured["locations"] + web["locations"])
    # A second machine answers with the same addresses: the address places nothing, so each
    # location stays where it was found, and the workspace is told nowhere.
    other = Computer.objects.create(name="drugi", token="u" * 64)
    Manager.objects.create(computer=other, user=api.user)
    drugi, ured = api.get("/api/guests").json()["computers"]
    web = next(each for each in ured["guests"] if each["name"] == "web")
    assert (ured["locations"], web["locations"], drugi["locations"]) == ([server], [guest], [])
    for each in (ured, drugi):
        assert all("workspace" not in guest for guest in each["guests"])


def test_a_location_stays_under_its_guest_while_the_guest_is_stopped(
    api, machine, agent, monkeypatch
):
    guest = located(api.user, "web", "10.0.0.5")
    api.get("/api/guests")
    assert Location.objects.filter(pk=guest, computer=machine, guest="web").exists()
    stopped = [GUESTS[0] | {"status": "Stopped", "addresses": []}, *GUESTS[1:]]
    monkeypatch.setattr(sys.modules[__name__], "GUESTS", stopped)
    ured = api.get("/api/guests").json()["computers"][0]
    web = next(each for each in ured["guests"] if each["name"] == "web")
    assert (web["status"], web["locations"]) == ("Stopped", [guest])


NAS = {"name": "nas", "title": "NAS", "mac": "aa:bb:cc:dd:ee:01", "address": "10.0.1.9"}


def site(*devices: dict) -> Site:
    return Site.objects.create(name="Mlaka", model={"devices": [dict(each) for each in devices]})


def test_a_location_on_no_machine_stands_under_the_sites_device_at_its_address(api, machine, agent):
    house = site(NAS, NAS | {"name": "tv", "title": "", "mac": "aa:bb:cc:dd:ee:02", "address": ""})
    by_address = located(api.user, "Arhiva", "10.0.1.9")
    by_name = located(api.user, "Slike", "NAS", kind="smb")
    nowhere = located(api.user, "Vani", "files.example.com")
    tunnelled = located(api.user, "Daleko", "10.0.1.9", tunnel=tunnel())
    shown = {"site": {"id": house.pk, "name": "Mlaka"}, "mac": NAS["mac"], "name": "nas"}
    assert api.get("/api/guests").json()["devices"] == [
        shown | {"title": "NAS", "locations": [by_address, by_name]}
    ]
    assert {nowhere, tunnelled}.isdisjoint(
        Location.objects.exclude(device="").values_list("pk", flat=True)
    )
    # The device's address changes: the location lies on it still.
    house.model["devices"][0]["address"] = "10.0.1.10"
    house.save()
    devices = api.get("/api/guests").json()["devices"]
    assert devices[0]["locations"] == [by_address, by_name]


def test_a_location_at_a_managed_machines_address_is_refused_with_its_place(api, machine, agent):
    given = {"kind": "sftp", "name": "web", "auth": "password", "password": "x", "username": "a"}
    refused = api.post("/api/locations", given | {"host": "10.0.0.5"}, JSON)
    assert (refused.status_code, refused.json()) == (
        409,
        {"error": "location_on_machine", "detail": f"computer:{machine.pk}/web"},
    )
    refused = api.post("/api/locations", given | {"host": "10.0.0.2"}, JSON)
    assert refused.json()["detail"] == f"computers:{machine.pk}"
    smb = {"kind": "smb", "name": "s", "username": "a", "password": "x"}
    refused = api.post("/api/locations", smb | {"address": "\\\\10.0.0.5\\dijeljeno"}, JSON)
    assert refused.json()["detail"] == f"computer:{machine.pk}/web"
    assert not Location.objects.exists()


def test_an_administrator_is_offered_the_devices_that_take_smb_or_sftp(api, monkeypatch, settings):
    house = site(
        NAS, NAS | {"name": "tv", "title": "TV", "mac": "aa:bb:cc:dd:ee:02", "address": "10.0.1.20"}
    )
    asked = []

    async def probed(computers, target, account):
        asked.append(target)
        if target == "10.0.1.20:22":
            await asyncio.sleep(10)
        return {"answers": target.startswith("10.0.1.9")}

    monkeypatch.setattr(sites, "probed", probed)
    monkeypatch.setattr(devices, "WAITED", 0.1)
    monkeypatch.setattr(devices, "_probes", {})
    assert api.get("/api/locations/offers").json() == {"devices": []}
    User.objects.filter(pk=api.user.pk).update(is_staff=True)
    located(api.user, "Slike", "10.0.1.9", kind="smb")
    nas = {"site": {"id": house.pk, "name": "Mlaka"}, "mac": NAS["mac"], "name": "nas"}
    offered = nas | {"title": "NAS", "address": "10.0.1.9", "kinds": ["sftp"]}
    assert api.get("/api/locations/offers").json() == {"devices": [offered]}
    assert sorted(asked) == ["10.0.1.20:22", "10.0.1.20:445", "10.0.1.9:22"]
    asked.clear()
    assert api.get("/api/locations/offers").json() == {"devices": [offered]}
    assert asked == []
    api.get("/api/locations/offers?again=1")
    assert len(asked) == 3


def test_no_managed_machine_guest_or_site_equipment_is_offered(api, machine, agent, monkeypatch):
    switch = {"name": "switch", "title": "", "mac": "aa:bb:cc:dd:ee:03", "address": "10.0.1.2"}
    web = {"name": "web", "title": "", "mac": "aa:bb:cc:dd:ee:04", "address": "10.0.0.5"}
    house = site(NAS, switch, web)
    Connector.objects.create(site=house, vendor="unifi", address="https://10.0.1.3:443")
    read = [
        equipment.Reading(
            devices=[
                equipment.Device(
                    mac=switch["mac"],
                    kind="switch",
                    name="",
                    model="",
                    address="",
                    online=True,
                    uplink=None,
                )
            ],
            clients=[],
        )
    ]

    async def site_read(connectors):
        return read[0]

    async def probed(computers, target, account):
        return {"answers": True}

    monkeypatch.setattr(equipment, "site_read", site_read)
    monkeypatch.setattr(sites, "probed", probed)
    monkeypatch.setattr(devices, "_probes", {})
    monkeypatch.setattr(devices, "_gear", {})
    User.objects.filter(pk=api.user.pk).update(is_staff=True)
    offered = [each["mac"] for each in api.get("/api/locations/offers").json()["devices"]]
    assert offered == [NAS["mac"]]
    # The connector answers not: the switch it read last stays out.
    read[0] = None
    offered = [each["mac"] for each in api.get("/api/locations/offers?again=1").json()["devices"]]
    assert offered == [NAS["mac"]]


def test_only_the_workspaces_owner_is_told_where_it_runs(api, machine, agent, settings):
    settings.WORKSPACE = "drugi@example.com"
    settings.WORKSPACE_URL = "http://10.0.0.5:8081"
    guests = api.get("/api/guests").json()["computers"][0]["guests"]
    assert not any("workspace" in each for each in guests)


def test_a_guests_files_are_listed_written_renamed_and_read_over_its_link(
    api, machine, agent, place
):
    folder = place
    sent = {"path": folder, "name": "a.txt", "blob": uploaded(api, b"Ponistra")["sha256"]}
    assert api.post(f"{at(machine)}/put", sent, content_type=JSON).status_code == 201
    renamed = {"path": f"{folder}/a.txt", "to": f"{folder}/b.txt"}
    assert api.post(f"{at(machine)}/rename", renamed, content_type=JSON).status_code == 200
    listed = api.get(f"{at(machine)}/files", {"path": folder}).json()["entries"]
    assert [(each["name"], each["size"]) for each in listed] == [("b.txt", 8)]
    read = api.get(f"{at(machine)}/text", {"path": f"{folder}/b.txt"}).json()
    assert (read["kind"], read["text"]) == ("text", "Ponistra")
    top = api.get(f"{at(machine)}/files").json()
    assert top["path"] == "" and "home" in [each["name"] for each in top["entries"]]
    assert ("GET", "/v1/guests/web/sftp", "ivo@example.com") in agent[0]


@pytest.mark.parametrize(
    ("status", "error", "answer"),
    [
        (502, "not for this account: the files of anin are its owner's", (403, "guest_owned")),
        (502, "no such guest or snapshot", (404, "guest_missing")),
        (
            502,
            "not possible in the guest's current state: a VM's files open while it runs",
            (409, "guest_not_running"),
        ),
        (502, "guests are unavailable: Incus is not running", (503, "guest_unavailable")),
        (503, "computer_offline", (503, "guest_offline")),
    ],
)
def test_a_refusal_before_the_session_says_why(api, machine, agent, status, error, answer):
    agent[1].append(streams.Refused(status, error))
    refused = api.get(f"{at(machine, 'anin')}/files")
    assert (refused.status_code, refused.json()["error"]) == answer


def test_a_machine_that_left_offers_no_guests(api, machine, agent):
    Computer.objects.filter(pk=machine.pk).update(left_at=timezone.now())
    assert api.get("/api/guests").json() == {"computers": [], "devices": []}
    assert api.get(f"{at(machine)}/files").status_code == 404


def test_who_does_not_manage_the_machine_reaches_none_of_its_guests(machine, agent):
    ana = person("ana@example.com")
    assert ana.get("/api/guests").json() == {"computers": [], "devices": []}
    assert ana.get(f"{at(machine)}/files").status_code == 404
    assert agent[0] == []
    with pytest.raises(Refused):
        source(ana.user, f"computer:{machine.pk}/web")


def test_a_guest_is_a_source_of_files_by_its_key(api, machine):
    found = source(api.user, f"computer:{machine.pk}/web", Role.EDIT)
    assert (found.key, found.kind, found.name) == (f"computer:{machine.pk}/web", "computer", "web")
    with pytest.raises(Refused):
        source(api.user, f"computer:{machine.pk}/../etc")
