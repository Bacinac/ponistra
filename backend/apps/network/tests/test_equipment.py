import asyncio
import copy
import datetime
import json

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
from apps.push import notices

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
        "_id": "dev1",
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
            {"port_idx": 9, "name": "Port 9", "up": True, "speed": 2500},
        ],
        "port_overrides": [
            {"port_idx": 1, "native_networkconf_id": "net20", "tagged_vlan_mgmt": "auto"},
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


NETWORKS = [
    {"_id": "net0", "name": "Default", "purpose": "corporate"},
    {"_id": "net20", "name": "IoT", "purpose": "corporate", "vlan_enabled": True, "vlan": 20},
    {"_id": "wan", "name": "Internet", "purpose": "wan"},
]
OK = {"meta": {"rc": "ok"}, "data": []}


def controller(asked: list[str], refusing: bool = False, state: dict | None = None):
    """A controller answering as UniFi Network does; what it was told to do lands in
    `state["sent"]`, and a PUT of a device changes the device it tells of from then on."""
    state = state if state is not None else {}
    sent = state.setdefault("sent", [])
    devices = state.setdefault("devices", copy.deepcopy(DEVICES))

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
            return httpx2.Response(200, json={"meta": {"rc": "ok"}, "data": devices})
        if path.endswith("/s/default/rest/networkconf"):
            return httpx2.Response(200, json={"meta": {"rc": "ok"}, "data": NETWORKS})
        if request.method in ("POST", "PUT") and state.get("unwilling"):
            return httpx2.Response(
                200, json={"meta": {"rc": "error", "msg": "api.err.NoPermission"}, "data": []}
            )
        if request.method == "POST" and path.endswith("/s/default/cmd/devmgr"):
            sent.append(("devmgr", json.loads(request.content)))
            return httpx2.Response(200, json=OK)
        if request.method == "PUT" and path.endswith("/s/default/rest/device/dev1"):
            sent.append(("device", json.loads(request.content)))
            devices[0].update(json.loads(request.content))
            return httpx2.Response(200, json=OK)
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
        transport = controller(asked, state["refusing"], state)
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
    # A lease the equipment does not see is one left by a guest deleted before it ran out.
    assert "stranger:dd:00:00:00:00:02" not in nodes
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
    assert notices.wrong(equipment.SOURCE, "offline", found[0].detail, "en") == (
        "U6 LR North is not connected."
    )
    state["refusing"] = True
    found = async_to_sync(equipment.faults)()
    assert found[0].kind == "connector_secret"
    assert notices.wrong(equipment.SOURCE, "connector_secret", found[0].detail, "en") == (
        "The system at https://192.168.1.110:11443 refuses the key."
    )
    assert found[0].url == f"/computers/sites/{site.pk}"
    assert found[1] == Held(prefix=f"{connector.pk}/")


@pytest.mark.parametrize(
    "given",
    [
        None,
        {"action": "wipe", "mac": SWITCH},
        {"action": "restart", "mac": "switch"},
        {"action": "cycle", "mac": SWITCH},
        {"action": "cycle", "mac": SWITCH, "port": True},
        {"action": "cycle", "mac": SWITCH, "port": 0},
        {"action": "name", "mac": SWITCH, "name": "  "},
        {"action": "name", "mac": SWITCH, "name": "n" * 65},
        {"action": "power", "mac": SWITCH, "port": 2, "on": 1},
        {"action": "enabled", "mac": SWITCH, "port": 2},
        {"action": "vlan", "mac": SWITCH, "port": 2, "vlan": 4095},
    ],
)
def test_an_action_asked_for_in_part_is_refused(given):
    with pytest.raises(equipment.Refused) as refused:
        equipment.asked(given)
    assert refused.value.problem == "equipment_invalid"


def test_an_action_is_asked_for_whole():
    act = equipment.asked({"action": "vlan", "mac": SWITCH.upper(), "port": 2, "vlan": 0})
    assert (act.action, act.mac, act.port, act.vlan) == ("vlan", SWITCH, 2, 0)
    assert equipment.asked({"action": "name", "mac": SWITCH, "name": " Down "}).name == "Down"


def test_a_connector_that_cannot_refuses_before_it_is_asked(monkeypatch):
    monkeypatch.setattr(unifi, "CAN", frozenset({"restart"}))
    connector = Connector(vendor="unifi")
    with pytest.raises(equipment.Refused) as refused:
        asyncio.run(equipment.acted(connector, equipment.Act("cycle", SWITCH, port=2)))
    assert refused.value.problem == "equipment_cannot"


def test_an_administrator_acts_on_a_switch_and_its_ports_through_the_controller(
    told,  # noqa: F811
    unifi_answers,
):
    _, state = unifi_answers
    staff = administrator()
    prd, dev = machines(staff)
    told[prd] = {}
    site = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    url = f"{SITES}/{site['id']}/connectors"
    joined = staff.post(
        url,
        {"vendor": "unifi", "address": "192.168.1.110:11443", "secret": KEY},
        content_type=JSON,
    ).json()["connector"]
    assert joined["can"] == ["cycle", "enabled", "name", "power", "restart", "vlan"]
    act = f"{url}/{joined['id']}/act"

    def switch() -> dict:
        drawn = staff.get(f"{SITES}/{site['id']}/map").json()
        return next(each for each in drawn["nodes"] if each["id"] == f"unifi:{SWITCH}")

    def refused(given: dict) -> str:
        answer = staff.post(act, given, content_type=JSON)
        assert answer.status_code == 422
        return answer.json()["error"]

    # The map tells each port's state and which the site's equipment hangs by.
    shown = switch()
    assert (shown["connector"], shown["can"]) == (joined["id"], joined["can"])
    ports = {each["idx"]: each for each in shown["ports"]}
    assert (ports[1]["power"], ports[1]["vlan"], ports[1]["enabled"]) == (None, 20, True)
    assert (ports[2]["power"], ports[2]["poe"], ports[2]["vlan"]) == (True, 4.2, None)
    assert [each["carries"] for each in shown["ports"]] == [False, False, True]

    sent = state["sent"]
    assert person("ana@example.com").post(act, {}, content_type=JSON).status_code == 403
    assert refused({"action": "cycle", "mac": SWITCH}) == "equipment_invalid"
    assert refused({"action": "restart", "mac": "02:00:00:00:00:99"}) == "equipment_gone"
    assert refused({"action": "cycle", "mac": SWITCH, "port": 7}) == "equipment_port"
    assert refused({"action": "cycle", "mac": SWITCH, "port": 1}) == "equipment_unpowered"
    assert refused({"action": "power", "mac": SWITCH, "port": 1, "on": False}) == (
        "equipment_unpowered"
    )
    # The port the switch hangs by is not closed or moved from here.
    assert refused({"action": "enabled", "mac": SWITCH, "port": 9, "on": False}) == (
        "equipment_carries"
    )
    assert refused({"action": "vlan", "mac": SWITCH, "port": 9, "vlan": 20}) == "equipment_carries"
    assert refused({"action": "vlan", "mac": SWITCH, "port": 2, "vlan": 30}) == "equipment_vlan"
    assert sent == []

    def done(given: dict) -> tuple[str, dict]:
        assert staff.post(act, given, content_type=JSON).status_code == 204
        return sent[-1]

    assert done({"action": "cycle", "mac": SWITCH, "port": 2}) == (
        "devmgr",
        {"cmd": "power-cycle", "mac": SWITCH, "port_idx": 2},
    )
    assert done({"action": "restart", "mac": SWITCH}) == (
        "devmgr",
        {"cmd": "restart", "mac": SWITCH, "reboot_type": "soft"},
    )
    assert done({"action": "name", "mac": SWITCH, "name": "Switch Down"}) == (
        "device",
        {"name": "Switch Down"},
    )
    assert switch()["name"] == "Switch Down"

    # A port's settings go back whole: the other ports' overrides stay as they were.
    kept = {"port_idx": 1, "native_networkconf_id": "net20", "tagged_vlan_mgmt": "auto"}
    assert done({"action": "power", "mac": SWITCH, "port": 2, "on": False}) == (
        "device",
        {"port_overrides": [kept, {"port_idx": 2, "poe_mode": "off"}]},
    )
    assert done({"action": "vlan", "mac": SWITCH, "port": 2, "vlan": 20})[1] == {
        "port_overrides": [
            kept,
            {
                "port_idx": 2,
                "poe_mode": "off",
                "forward": "customize",
                "native_networkconf_id": "net20",
                "tagged_vlan_mgmt": "block_all",
            },
        ]
    }
    assert done({"action": "vlan", "mac": SWITCH, "port": 1, "vlan": 0})[1]["port_overrides"][
        0
    ] == {
        "port_idx": 1,
        "forward": "customize",
        "native_networkconf_id": "net0",
        "tagged_vlan_mgmt": "block_all",
    }
    done({"action": "enabled", "mac": SWITCH, "port": 1, "on": False})
    ports = {each["idx"]: each for each in switch()["ports"]}
    assert (ports[1]["enabled"], ports[1]["vlan"], ports[2]["vlan"]) == (False, 0, 20)
    done({"action": "enabled", "mac": SWITCH, "port": 1, "on": True})
    assert {each["idx"]: each["enabled"] for each in switch()["ports"]}[1] is True
    # The port carrying equipment may still be turned on.
    done({"action": "enabled", "mac": SWITCH, "port": 9, "on": True})

    # A controller that answers 200 and refuses in its envelope is a refusal.
    state["unwilling"] = True
    count = len(sent)
    assert refused({"action": "restart", "mac": SWITCH}) == "equipment_refused"
    assert len(sent) == count


def test_a_port_closed_by_the_controller_itself_opens_with_its_network_back():
    closed = {
        "port_idx": 3,
        "port_security_enabled": True,
        "native_networkconf_id": "",
        "tagged_vlan_mgmt": "block_all",
        "forward": "customize",
    }
    act = equipment.Act("enabled", SWITCH, port=3, on=True)
    assert unifi._overridden({"port_overrides": [closed]}, act, {}) == [
        {"port_idx": 3, "port_security_enabled": False, "tagged_vlan_mgmt": "auto"}
    ]
    listed = {**closed, "port_security_mac_address": ["aa:aa:aa:aa:aa:aa"]}
    with pytest.raises(equipment.Refused) as refused:
        unifi._overridden({"port_overrides": [listed]}, act, {})
    assert refused.value.problem == "equipment_secured"
    # A port with a profile keeps it in its first override.
    device = {"port_table": [{"port_idx": 4, "portconf_id": "profile"}]}
    off = equipment.Act("power", SWITCH, port=4, on=False)
    assert unifi._overridden(device, off, {}) == [
        {"port_idx": 4, "portconf_id": "profile", "poe_mode": "off"}
    ]
