import asyncio
import datetime

import httpx2
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from apps.access.tests.test_access import JSON, person
from apps.computers.tests.test_computers import administrator
from apps.network import equipment, unifi
from apps.network.models import Connector

from .test_graph import told  # noqa: F401
from .test_sites import SITES, agents, house, machines  # noqa: F401

pytestmark = pytest.mark.django_db(transaction=True)

KEY = "k" * 28 + "WXYZ"
SITE = "88f7af54-98f8-306a-a1c7-c9349722b1f6"
SWITCH, AP = "02:00:00:00:10:02", "02:00:00:00:10:01"


def _pem() -> str:
    """A certificate as a controller signs for itself: no basic constraints, its own issuer."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "unifi.local")])
    now = datetime.datetime.now(datetime.UTC)
    made = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(now)
        .not_valid_after(now + datetime.timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    return made.public_bytes(serialization.Encoding.PEM).decode()


PEM = _pem()

DEVICES = [
    {
        "type": "usw",
        "mac": SWITCH.upper(),
        "name": "USW Lite 8 PoE Down",
        "model": "USL8LP",
        "ip": "192.168.1.3",
        "state": 1,
        "uplink": {"uplink_mac": "02:00:00:00:10:03", "uplink_remote_port": 5, "port_idx": 9},
        "port_table": [
            {"port_idx": 1, "name": "Port 1", "up": True, "speed": 1000, "rx_errors": 2},
            {
                "port_idx": 2,
                "name": "Port 2",
                "up": True,
                "speed": 1000,
                "port_poe": True,
                "poe_enable": True,
                "poe_power": "4.20",
            },
        ],
    },
    {"type": "uap", "mac": AP, "name": "U6 LR North", "ip": "192.168.1.7", "state": 0},
    {"type": "ugw", "mac": "aa:aa:aa:aa:aa:aa", "name": "gateway", "state": 1},
]
CLIENTS = [
    {"mac": "cc:00:00:00:00:03", "is_wired": True, "sw_mac": SWITCH, "sw_port": 2},
    {"mac": "bb:00:00:00:00:01", "is_wired": True, "sw_mac": SWITCH, "sw_port": 8},
    {
        "mac": "dd:00:00:00:00:01",
        "is_wired": False,
        "ap_mac": AP,
        "essid": "Mlaka",
        "signal": -51,
        "hostname": "phone",
        "ip": "192.168.1.40",
    },
    {
        "mac": "dd:00:00:00:00:09",
        "is_wired": True,
        "sw_mac": SWITCH,
        "sw_port": 1,
        "name": "Printer",
        "ip": "192.168.1.60",
    },
]


def controller(asked: list[str], refusing: bool = False):
    def answered(request: httpx2.Request) -> httpx2.Response:
        asked.append(request.url.path)
        if request.headers.get("x-api-key") != KEY or refusing:
            return httpx2.Response(401, json={"error": "unauthorized"})
        path = request.url.path
        if path.endswith("/integration/v1/info"):
            return httpx2.Response(200, json={"applicationVersion": "10.6.109"})
        if path.endswith("/integration/v1/sites"):
            return httpx2.Response(
                200,
                json={"data": [{"id": SITE, "internalReference": "default", "name": "Default"}]},
            )
        if path.endswith(f"/sites/{SITE}/devices"):
            return httpx2.Response(
                200, json={"data": [{"macAddress": SWITCH, "model": "USW Lite 8 PoE"}]}
            )
        if path.endswith("/s/default/stat/device"):
            return httpx2.Response(200, json={"meta": {"rc": "ok"}, "data": DEVICES})
        if path.endswith("/s/default/stat/sta"):
            return httpx2.Response(200, json={"meta": {"rc": "ok"}, "data": CLIENTS})
        return httpx2.Response(404, json={})

    return httpx2.MockTransport(answered)


@pytest.fixture
def unifi_answers(monkeypatch):
    """A controller at 192.168.1.110:11443 under its own certificate; the paths it was asked."""
    asked: list[str] = []
    state = {"refusing": False}

    async def certificate(base):
        if "192.168.1.110" not in base:
            raise equipment.Refused("connector_unreached")
        return PEM

    def client(base, pem, headers, transport=None):
        transport = controller(asked, state["refusing"])
        return equipment.client(base, pem, headers, transport)

    monkeypatch.setattr(equipment, "certificate", certificate)
    monkeypatch.setattr(unifi, "client", client)
    return asked, state


@pytest.mark.parametrize(
    ("status", "body", "problem"),
    [
        (502, "<html>starting</html>", "connector_unreached"),
        (200, "<html></html>", "connector_foreign"),
    ],
)
def test_a_system_still_starting_is_unreached_not_foreign(status, body, problem):
    async def asked():
        transport = httpx2.MockTransport(lambda request: httpx2.Response(status, text=body))
        async with httpx2.AsyncClient(base_url="https://unifi", transport=transport) as http:
            await equipment.got(http, "/status")

    with pytest.raises(equipment.Refused) as refused:
        asyncio.run(asked())
    assert refused.value.problem == problem


def test_an_address_is_typed_as_people_type_it():
    assert equipment.address("192.168.1.110:11443") == "https://192.168.1.110:11443"
    assert equipment.address(" https://unifi.lan/manage ") == "https://unifi.lan:443"
    assert equipment.address("[fd00::1]:8443") == "https://[fd00::1]:8443"
    for wrong in ("", "http://unifi.lan", "https://:80", "unifi.lan:99999", 5):
        with pytest.raises(equipment.Refused):
            equipment.address(wrong)


def test_a_certificate_without_basic_constraints_is_trusted_by_itself():
    context = equipment.trusting(PEM)
    assert context.check_hostname is False
    assert context.cert_store_stats()["x509"] == 1


def test_an_administrator_joins_a_unifi_controller_and_the_site_shows_it(told, unifi_answers):  # noqa: F811
    asked, _ = unifi_answers
    staff = administrator()
    prd, dev = machines(staff)
    site = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    assert site["connectors"] == []
    url = f"{SITES}/{site['id']}/connectors"

    assert person("ana@example.com").post(url, {}, content_type=JSON).status_code == 403
    refused = staff.post(
        url,
        {"vendor": "unifi", "address": "192.168.1.110:11443", "secret": "wrong"},
        content_type=JSON,
    )
    assert (refused.status_code, refused.json()["error"]) == (422, "connector_secret")
    far = staff.post(
        url, {"vendor": "unifi", "address": "192.168.1.9", "secret": KEY}, content_type=JSON
    )
    assert far.json()["error"] == "connector_unreached"
    answer = staff.post(
        url,
        {"vendor": "unifi", "address": "192.168.1.110:11443", "secret": KEY},
        content_type=JSON,
    )
    assert answer.status_code == 201
    joined = answer.json()["connector"]
    assert joined["address"] == "https://192.168.1.110:11443"
    assert (joined["hint"], joined["version"], joined["error"]) == ("WXYZ", "10.6.109", "")
    kept = Connector.objects.get()
    assert kept.kept == {"site": SITE, "reference": "default"}
    assert KEY.encode() not in bytes(kept.secret)
    assert kept.certificate == PEM

    # Joined again for the same address without a key, the one kept is used.
    again = staff.put(
        f"{url}/{joined['id']}", {"address": "https://192.168.1.110:11443"}, content_type=JSON
    )
    assert again.status_code == 200
    shown = staff.get(SITES).json()["sites"][0]["connectors"]
    assert [each["hint"] for each in shown] == ["WXYZ"]
    assert staff.delete(f"{url}/{joined['id']}").status_code == 204
    assert not Connector.objects.exists()
    assert all("/integration/v1/" in each for each in asked)


def test_the_map_hangs_devices_and_strangers_on_the_switch_port_or_access_point(
    told,  # noqa: F811
    unifi_answers,
):
    staff = administrator()
    prd, dev = machines(staff)
    told[prd] = {}
    model = house(prd, dev)
    model["devices"].append({"name": "tv", "mac": "cc:00:00:00:00:03", "segment": "lan"})
    model["devices"].append({"name": "ap-north", "title": "AP North", "mac": AP, "segment": "lan"})
    model["devices"].append({"name": "nas", "mac": "ee:00:00:00:00:01", "segment": "lan"})
    site = staff.post(SITES, model, content_type=JSON).json()["site"]
    staff.post(
        f"{SITES}/{site['id']}/connectors",
        {"vendor": "unifi", "address": "192.168.1.110:11443", "secret": KEY},
        content_type=JSON,
    )
    told[prd] = {
        "/v1/netexec": {
            "leases": [
                {
                    "network": "lan",
                    "mac": "dd:00:00:00:00:01",
                    "address": "192.168.1.40",
                    "expires": "2999-01-01T00:00:00+00:00",
                },
                {
                    "network": "lan",
                    "mac": "dd:00:00:00:00:02",
                    "address": "192.168.1.41",
                    "expires": "2999-01-01T00:00:00+00:00",
                },
            ]
        }
    }
    drawn = staff.get(f"{SITES}/{site['id']}/map").json()
    nodes = {each["id"]: each for each in drawn["nodes"]}
    switch = nodes[f"unifi:{SWITCH}"]
    assert (switch["kind"], switch["model"], switch["state"]) == ("switch", "USW Lite 8 PoE", "ok")
    assert switch["addresses"] == ["192.168.1.3"]
    ap = nodes[f"unifi:{AP}"]
    assert (ap["name"], ap["state"], ap["known"]) == ("AP North", "off", True)
    assert f"device:{AP}" not in nodes
    assert not switch["known"]
    assert "unifi:aa:aa:aa:aa:aa:aa" not in nodes
    edges = {(each["source"], each["target"]) for each in drawn["edges"]}
    # Wired: the switch hangs on the routers, what the controller sees hangs on its switch or
    # access point and tells its segment, and what it does not see stands among the devices
    # offline; segments are no part of the wiring.
    assert (f"machine:{prd}", f"unifi:{SWITCH}") in edges
    assert (f"unifi:{SWITCH}", "device:cc:00:00:00:00:03") in edges
    assert (f"unifi:{AP}", "stranger:dd:00:00:00:00:01") in edges
    assert (f"unifi:{SWITCH}", "stranger:dd:00:00:00:00:09") in edges
    assert drawn["view"] == "physical"
    assert not any(each["kind"] == "segment" for each in drawn["nodes"])
    assert ("offline", "device:ee:00:00:00:00:01") in edges
    # On the network by its lease but on no port the system reads: its place is not known.
    assert ("unplaced", "stranger:dd:00:00:00:00:02") in edges
    assert nodes["device:ee:00:00:00:00:01"]["network"] == "lan"
    # The router the controller does not see hangs on the top switch through its port upward,
    # and a machine it sees hangs on its port.
    assert nodes[f"machine:{prd}"]["via"] == {"name": "USW Lite 8 PoE Down", "port": 9}
    assert (f"unifi:{SWITCH}", f"machine:{dev}") in edges
    assert ("offline", f"machine:{dev}") not in edges
    assert nodes[f"machine:{dev}"]["via"] == {"name": "USW Lite 8 PoE Down", "port": 8}
    assert nodes["device:cc:00:00:00:00:03"]["network"] == "lan"
    tv = nodes["device:cc:00:00:00:00:03"]
    assert (tv["state"], tv["via"]) == ("ok", {"name": "USW Lite 8 PoE Down", "port": 2})
    phone = nodes["stranger:dd:00:00:00:00:01"]
    assert phone["via"] == {"name": "AP North", "ssid": "Mlaka", "signal": -51}
    printer = nodes["stranger:dd:00:00:00:00:09"]
    assert (printer["name"], printer["segment"], printer["addresses"]) == (
        "Printer",
        "lan",
        ["192.168.1.60"],
    )
    assert drawn["connectors"][0]["error"] == ""

    # Logical: the routers lead to the segments, and everything stands in its own, the switches
    # and access points by their address, still telling what they hang on.
    logical = staff.get(f"{SITES}/{site['id']}/map?view=logical").json()
    assert logical["view"] == "logical"
    edges = {(each["source"], each["target"]) for each in logical["edges"]}
    assert (f"machine:{prd}", "segment:lan") in edges
    assert ("segment:lan", f"unifi:{SWITCH}") in edges
    assert ("segment:lan", "device:cc:00:00:00:00:03") in edges
    assert ("segment:lan", "stranger:dd:00:00:00:00:01") in edges
    assert ("segment:lan", f"machine:{dev}") in edges
    assert not any(each["source"].startswith("unifi:") for each in logical["edges"])
    tv = {each["id"]: each for each in logical["nodes"]}["device:cc:00:00:00:00:03"]
    assert tv["via"] == {"name": "USW Lite 8 PoE Down", "port": 2}
    assert staff.get(f"{SITES}/{site['id']}/map?view=other").status_code == 400


def test_a_controller_refusing_its_key_is_noted_and_the_map_still_draws(told, unifi_answers):  # noqa: F811
    _, state = unifi_answers
    staff = administrator()
    prd, dev = machines(staff)
    site = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    staff.post(
        f"{SITES}/{site['id']}/connectors",
        {"vendor": "unifi", "address": "192.168.1.110:11443", "secret": KEY},
        content_type=JSON,
    )
    state["refusing"] = True
    drawn = staff.get(f"{SITES}/{site['id']}/map").json()
    assert drawn["connectors"][0]["error"] == "connector_secret"
    assert not any(each["kind"] in ("switch", "ap") for each in drawn["nodes"])
    assert Connector.objects.get().error == "connector_secret"


def test_faults_tell_an_unread_connector_and_equipment_offline(unifi_answers, monkeypatch):
    from asgiref.sync import async_to_sync

    from apps.health.faults import Held
    from apps.network.models import Site

    _, state = unifi_answers
    monkeypatch.setattr("apps.health.faults.administrators", lambda: [1])
    site = Site.objects.create(name="s")
    connector = Connector.objects.create(
        site=site,
        vendor="unifi",
        address="https://192.168.1.110:11443",
        secret=equipment.sealed.seal(equipment.SEALED, KEY),
        certificate=PEM,
        kept={"site": SITE, "reference": "default"},
    )
    found = async_to_sync(equipment.faults)()
    assert [(each.key, each.kind, each.name) for each in found] == [
        (f"{connector.pk}/{AP}", "offline", "U6 LR North")
    ]
    state["refusing"] = True
    found = async_to_sync(equipment.faults)()
    assert found[0].kind == "connector_secret"
    assert found[0].url == f"/computers/sites/{site.pk}"
    assert found[1] == Held(prefix=f"{connector.pk}/")
