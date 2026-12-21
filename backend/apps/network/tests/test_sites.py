import base64
import copy
import json

import pytest
from asgiref.sync import async_to_sync, sync_to_async
from mcp.server.mcpserver.exceptions import ToolError

from apps.access.tests.test_access import JSON, person
from apps.actions.models import ActionRun
from apps.actions.registry import ACTIONS
from apps.agents import tools
from apps.agents.models import Client, Grant
from apps.computers import link
from apps.computers.models import Computer, Manager
from apps.computers.tests.test_computers import administrator, enrolled
from apps.core import sealed
from apps.network import address, sites
from apps.network import internet as wan
from apps.network.models import Delivery, Dns, Site, Speed
from apps.users.models import User

pytestmark = pytest.mark.django_db(transaction=True)

SITES = "/api/network/sites"
TUNNEL = {
    "account_tag": "0123456789abcdef0123456789abcdef",
    "tunnel_id": "6f1d2c3e-1111-4222-8333-444455556666",
    "tunnel_secret": "c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0",
}


@pytest.fixture
def agents(monkeypatch):
    """Every machine linked; what each was asked, and the answer each gives by its id, or by its
    id and the method or the path, the zone's token kept and its names pointed at the tunnel at
    once; a machine's guests are read unasked, one to be sent its site again once it has proved
    the model before is only noted, and what runs after the answer waits for `settled`."""
    asked: list[tuple[str, str, dict | None]] = []
    answers: dict = {}

    async def requested(computer, method, path, account, body=None):
        if path != sites.GUESTS:
            asked.append((str(computer.pk), method, body))
        pk = str(computer.pk)
        default = (202 if method == "PUT" else 200, b"{}")
        status, answer = answers.get(
            (pk, path), answers.get((pk, method), answers.get(pk, default))
        )
        if path == sites.PROBE:
            status, answer = answers.get(
                str(computer.pk), (200, b'{"answers": true, "scheme": "https"}')
            )
        return status, "application/json", answer

    monkeypatch.setattr(link, "connected", lambda computer: True)
    monkeypatch.setattr(link, "requested", requested)
    monkeypatch.setattr(sites, "_later", lambda pk: answers.setdefault("later", []).append(pk))
    monkeypatch.setattr(sites, "soon", lambda work: answers.setdefault("soon", []).append(work))
    Dns.objects.update_or_create(
        pk=1, defaults={"token": sealed.seal(address.SEALED, "zone-token")}
    )
    pointed: dict[str, str] = {}

    def tunnelled(token, name, tunnel_id):
        assert token == "zone-token"
        return pointed.setdefault(name, "changed")

    monkeypatch.setattr(address, "tunnelled", tunnelled)
    yield asked, answers
    for work in answers.get("soon", []):
        work.close()


def settled(answers: dict) -> None:
    """Runs what the views left to run after their answers."""

    async def run(work):
        await work

    while answers.get("soon"):
        async_to_sync(run)(answers["soon"].pop(0))


def house(prd: str, dev: str) -> dict:
    """The house: the pair prd and dev, the LAN and the cameras, Ponistra published."""
    return {
        "name": "Kuća",
        "domain": "Home.Arpa.",
        "zone": "example.org",
        "email": "admin@example.org",
        "tunnel": dict(TUNNEL),
        "machines": [{"computer": prd, "priority": 150}, {"computer": dev, "priority": 100}],
        "ports": [
            {"computer": prd, "mac": "AA-00-00-00-00-01", "role": "trunk"},
            {
                "computer": prd,
                "mac": "aa:00:00:00:00:02",
                "role": "wan",
                "mode": "static",
                "address": "192.168.100.5/24",
                "gateway": "192.168.100.1",
                "dns": ["1.1.1.1"],
            },
            {"computer": dev, "mac": "bb:00:00:00:00:01", "role": "trunk"},
        ],
        "segments": [
            {
                "name": "lan",
                "vlan": 0,
                "subnet": "192.168.1.0/24",
                "gateway": "192.168.1.1",
                "addresses": {prd: "192.168.1.252", dev: "192.168.1.253"},
                "trust": "all",
                "dhcp": {
                    "from": "192.168.1.2",
                    "to": "192.168.1.245",
                    "lease_time": 43200,
                    "ntp": ["161.53.78.71"],
                },
            },
            {
                "name": "cameras",
                "vlan": 10,
                "subnet": "192.168.10.0/24",
                "gateway": "192.168.10.1",
                "addresses": {prd: "192.168.10.252"},
                "trust": "internet",
            },
        ],
        "devices": [
            {
                "name": "Ponistra",
                "mac": "cc:00:00:00:00:01",
                "segment": "lan",
                "address": "192.168.1.106",
            },
            {"name": "nvr", "mac": "cc:00:00:00:00:02", "segment": "cameras", "everywhere": True},
        ],
        "names": [{"name": "printer.home.arpa", "address": "192.168.1.30"}],
        "blocked": ["cloudflareinsights.com"],
        "services": [
            {
                "name": "ponistra.example.org",
                "kind": "web",
                "target": "ponistra",
                "port": 443,
                "scheme": "https",
                "reach": "both",
            }
        ],
        "forwards": [{"protocol": "udp", "port": "7882", "target": "ponistra"}],
        "floating": [{"address": "192.168.100.2", "role": "token"}],
        "witnesses": [{"address": "192.168.1.2", "segment": "lan"}],
    }


def machines(staff) -> tuple[str, str]:
    prd, dev = enrolled(staff, "mlaka")["id"], enrolled(staff, "dev")["id"]
    return str(prd), str(dev)


def test_an_administrator_alone_keeps_sites_and_only_once_confirmed(agents):
    ana = person("ana@example.com")
    assert ana.get(SITES).status_code == 403
    staff = administrator()
    prd, dev = machines(staff)
    listed = staff.get(SITES).json()
    assert listed["sites"] == [] and {each["name"] for each in listed["computers"]} == {
        "Mlaka",
        "Dev",
    }
    assert ana.post(SITES, house(prd, dev), content_type=JSON).status_code == 403


def test_a_site_is_kept_in_one_shape_and_sent_to_each_machine(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    answer = staff.post(SITES, house(prd, dev), content_type=JSON)
    assert answer.status_code == 201, answer.json()
    made = answer.json()
    site = made["site"]
    assert site["delivered"] == [
        {"computer": prd, "revision": 1, "error": ""},
        {"computer": dev, "revision": 1, "error": ""},
    ]
    assert site["domain"] == "home.arpa" and site["revision"] == 1
    assert site["ports"][0]["mac"] == "aa:00:00:00:00:01"
    assert site["devices"][0] == {
        "name": "ponistra",
        "title": "",
        "mac": "cc:00:00:00:00:01",
        "segment": "lan",
        "address": "192.168.1.106",
        "everywhere": False,
        "guest": False,
        "from_guest": False,
    }
    assert {each[0] for each in asked} == {prd, dev}
    sent = next(body for pk, method, body in asked if pk == prd)
    assert sent["revision"] == 1 and sent["machine"] == prd
    assert sent["machines"][0] == {"id": prd, "name": "mlaka", "priority": 150}
    assert sent["ports"][0] == {"machine": prd, "mac": "aa:00:00:00:00:01", "role": "trunk"}
    # a device's name becomes its address, and a device without one has none
    assert sent["services"][0]["target"] == "192.168.1.106:443"
    assert sent["forwards"][0]["target"] == "192.168.1.106"
    assert "address" not in sent["devices"][1]
    assert all("title" not in each for each in sent["devices"])

    asked.clear()
    address = f"{SITES}/{site['id']}"
    unchanged = staff.put(address, house(prd, dev), content_type=JSON).json()
    assert unchanged["site"]["revision"] == 1
    changed = house(prd, dev)
    changed["blocked"].append("example.org")
    asked.clear()
    assert staff.put(address, changed, content_type=JSON).json()["site"]["revision"] == 2
    assert all(body["revision"] == 2 for _, _, body in asked)


def test_what_points_at_a_device_s_address_holds_the_device_by_its_name(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    given = house(prd, dev)
    given["names"].append({"name": "files.home.arpa", "address": "192.168.1.106"})
    given["services"][0]["target"] = "192.168.1.106"
    given["forwards"].append({"protocol": "tcp", "port": "22", "target": "192.168.1.30"})
    site = staff.post(SITES, given, content_type=JSON).json()["site"]
    assert site["names"][1]["address"] == "ponistra"
    assert site["services"][0]["target"] == "ponistra"
    assert site["forwards"][1]["target"] == "192.168.1.30"
    sent = next(body for pk, method, body in asked if pk == prd)
    assert sent["names"] == [
        {"name": "printer.home.arpa", "address": "192.168.1.30"},
        {"name": "files.home.arpa", "address": "192.168.1.106"},
    ]
    # the device moved, what holds it by name follows without being touched
    given = {
        **site,
        "devices": [dict(site["devices"][0], address="192.168.1.107"), site["devices"][1]],
    }
    asked.clear()
    staff.put(f"{SITES}/{site['id']}", given, content_type=JSON)
    sent = next(body for pk, method, body in asked if pk == prd)
    assert sent["names"][1]["address"] == "192.168.1.107"
    assert sent["services"][0]["target"] == "192.168.1.107:443"


def test_what_does_not_hold_is_refused_by_name(agents):
    staff = administrator()
    prd, dev = machines(staff)

    def refused(change) -> dict:
        given = copy.deepcopy(house(prd, dev))
        change(given)
        answer = staff.post(SITES, given, content_type=JSON)
        assert answer.status_code == 400
        return answer.json()

    assert refused(lambda g: g["segments"][1].update(subnet="192.168.0.0/16")) == {
        "error": "site_overlap",
        "detail": "cameras",
    }
    cases = {
        "no_lan": lambda g: g["segments"][0].update(vlan=20),
        "gateway": lambda g: g["segments"][0].update(gateway="192.168.2.1"),
        "dhcp_range": lambda g: g["segments"][0]["dhcp"].update({"from": "192.168.1.1"}),
        "own_address": lambda g: g["segments"][0]["addresses"].update({dev: "192.168.1.1"}),
        "machine_trunk": lambda g: g["ports"].pop(2),
        "machine_lan_address": lambda g: g["segments"][0]["addresses"].pop(dev),
        "router_address": lambda g: g["segments"][1]["addresses"].pop(prd),
        "port_mac": lambda g: g["ports"][1].update(mac=g["ports"][0]["mac"]),
        "wan_dns": lambda g: g["ports"][1].update(dns=[]),
        "device_segment": lambda g: g["devices"][0].update(segment="dmz"),
        "device_title": lambda g: g["devices"][0].update(title="x" * 101),
        "device_address": lambda g: g["devices"][0].update(address=g["segments"][0]["gateway"]),
        "floating_address": lambda g: g["floating"][0].update(address=g["devices"][0]["address"]),
        "service_target": lambda g: g["services"][0].update(target="nvr"),
        "service_reach": lambda g: g["services"][0].update(reach="inside"),
        "service_standby": lambda g: g["services"][0].update(
            standby="ponistra", health="/api/healthz"
        ),
        "service_health": lambda g: g["services"][0].update(
            standby="192.168.1.108", health="api/healthz"
        ),
        "forward_port": lambda g: g["forwards"][0].update(port="7000-7100", target_port=7000),
        "floating_role": lambda g: g["floating"][0].update(role="gateway"),
        "segment_ref": lambda g: g["witnesses"][0].update(segment="dmz"),
        "machine": lambda g: g["machines"].append({"computer": prd, "priority": 1}),
    }
    for problem, change in cases.items():
        assert refused(change)["error"] == f"site_{problem}", problem


def elsewhere(prd: str, dev: str) -> dict:
    """The house while another router runs its network: both machines only publish."""
    given = house(prd, dev)
    given["routed_elsewhere"] = True
    given["ports"].pop(1)
    given["floating"] = [{"address": "192.168.1.5", "segment": "lan", "role": "ingress"}]
    return given


def test_a_site_routed_elsewhere_has_two_machines_that_only_publish(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    Computer.objects.update(agent="0.2.108")

    def refused(change) -> str:
        given = elsewhere(prd, dev)
        change(given)
        answer = staff.post(SITES, given, content_type=JSON)
        assert answer.status_code == 400
        return answer.json()["error"]

    wan = house(prd, dev)["ports"][1]
    third = {"computer": str(enrolled(staff, "third")["id"]), "priority": 50}
    token = {"address": "192.168.100.2", "role": "token"}
    assert refused(lambda g: g["ports"].append(wan)) == "site_elsewhere_wan"
    assert refused(lambda g: g["machines"].append(third)) == "site_elsewhere_machines"
    assert refused(lambda g: g["floating"].append(token)) == "site_elsewhere_token"
    assert refused(lambda g: g["ports"].pop()) == "site_machine_trunk"
    answer = staff.post(SITES, elsewhere(prd, dev), content_type=JSON)
    assert answer.status_code == 201
    assert all(each["revision"] == 1 for each in answer.json()["site"]["delivered"])
    assert len(asked) == 2 and all(body["site"]["routed_elsewhere"] for _, _, body in asked)


@pytest.mark.parametrize("agent", ["0.2.107", "", "dev"])
def test_an_agent_that_would_take_the_network_over_is_never_sent_such_a_site(agents, agent):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    Computer.objects.update(agent="0.10.1")
    Computer.objects.filter(pk=dev).update(agent=agent)
    answer = staff.post(SITES, elsewhere(prd, dev), content_type=JSON)
    assert answer.json() == {"error": "site_elsewhere_agent", "detail": "dev"}
    # One rolled back to an older image after the site was saved.
    Computer.objects.update(agent="0.2.108")
    assert staff.post(SITES, elsewhere(prd, dev), content_type=JSON).status_code == 201
    asked.clear()
    Computer.objects.filter(pk=dev).update(agent=agent)
    async_to_sync(sites.caught_up)(dev)
    assert asked == []


def test_a_wan_on_a_vlan_shares_the_trunk_and_needs_an_agent_that_knows_it(agents):
    """One cable carries the operator's VLAN 99 beside the LAN and the segments."""
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    Computer.objects.update(agent="0.2.188")

    def on_trunk() -> dict:
        given = house(prd, dev)
        given["ports"][1] = {
            "computer": prd,
            "mac": "aa:00:00:00:00:01",
            "role": "wan",
            "vlan": 99,
            "mode": "dhcp",
        }
        return given

    def refused(change) -> dict:
        given = on_trunk()
        change(given)
        return staff.post(SITES, given, content_type=JSON).json()

    assert refused(lambda g: g["ports"][1].update(vlan=10))["error"] == "site_wan_vlan"
    assert refused(lambda g: g["ports"][1].update(vlan=4095))["error"] == "site_wan_vlan"
    assert refused(lambda g: g["ports"][1].pop("vlan"))["error"] == "site_port_mac"
    assert refused(lambda g: g["ports"][1].update(computer=dev))["error"] == "site_port_mac"
    Computer.objects.filter(pk=prd).update(agent="0.2.187")
    assert refused(lambda g: None)["error"] == "site_wan_vlan_agent"
    Computer.objects.update(agent="0.2.188")
    answer = staff.post(SITES, on_trunk(), content_type=JSON)
    assert answer.status_code == 201
    sent = next(body for computer, _, body in asked if computer == prd)
    wan = {"machine": prd, "mac": "aa:00:00:00:00:01", "role": "wan", "vlan": 99, "mode": "dhcp"}
    assert wan in sent["ports"]
    asked.clear()
    Computer.objects.filter(pk=prd).update(agent="0.2.187")
    async_to_sync(sites.caught_up)(prd)
    assert asked == []


def test_a_machine_belongs_to_one_site_and_a_workstation_to_none(agents):
    staff = administrator()
    prd, dev = machines(staff)
    assert staff.post(SITES, house(prd, dev), content_type=JSON).status_code == 201
    other = house(prd, dev)
    other["name"] = "Ured"
    assert staff.post(SITES, other, content_type=JSON).json()["error"] == "site_machine_elsewhere"
    Computer.objects.filter(pk=dev).update(facts={"machine": {"os": {"variant": "desktop"}}})
    again = house(prd, dev)
    assert (
        staff.put(f"{SITES}/{Site.objects.get().pk}", again, content_type=JSON).json()["error"]
        == "site_machine"
    )


def test_a_machine_that_refuses_is_named_and_one_taken_out_forgets(agents):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    answers[dev] = (
        400,
        b'{"error": "invalid site model: this machine has no trunk port in the site"}',
    )
    made = staff.post(SITES, house(prd, dev), content_type=JSON).json()
    assert made["site"]["delivered"][1] == {
        "computer": dev,
        "revision": 0,
        "error": "invalid site model: this machine has no trunk port in the site",
    }
    assert Delivery.objects.get(computer_id=dev).error
    asked.clear()
    alone = house(prd, dev)
    alone["machines"].pop(1)
    alone["ports"].pop(2)
    alone["segments"][0]["addresses"].pop(dev)
    answers.pop(dev)
    changed = staff.put(f"{SITES}/{made['site']['id']}", alone, content_type=JSON).json()
    assert changed["site"]["delivered"] == [{"computer": prd, "revision": 2, "error": ""}]
    assert not Delivery.objects.filter(computer_id=dev).exists()
    assert (dev, "DELETE", None) in asked and any(
        pk == prd and method == "PUT" for pk, method, _ in asked
    )
    asked.clear()
    assert staff.delete(f"{SITES}/{made['site']['id']}").status_code == 204
    assert asked == [(prd, "DELETE", None)]


@pytest.mark.anyio
async def test_a_machine_that_links_gets_its_site_or_forgets_one(agents):
    asked, _ = agents
    staff = await sync_to_async(administrator)()
    prd, dev = await sync_to_async(machines)(staff)
    await sync_to_async(lambda: staff.post(SITES, house(prd, dev), content_type=JSON))()
    stranger = await sync_to_async(lambda: enrolled(staff, "laptop")["id"])()
    assert await sync_to_async(Manager.objects.filter(computer_id=stranger).exists)()
    asked.clear()
    await sites.caught_up(prd)
    await sites.caught_up(stranger)
    assert asked[0][:2] == (prd, "PUT") and asked[0][2]["machine"] == prd
    assert asked[1] == (str(stranger), "DELETE", None)


def test_the_machines_are_sent_what_publishing_needs_and_it_is_never_shown_again(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    made = staff.post(SITES, house(prd, dev), content_type=JSON).json()
    sent = next(body for pk, method, body in asked if pk == prd)
    assert sent["ingress"] == {
        "token": "zone-token",
        "email": "admin@example.org",
        "tunnel": TUNNEL,
    }
    settled(agents[1])
    assert staff.get(SITES).json()["sites"][0]["unpointed"] == []
    assert made["site"]["tunnel"] == {
        "account_tag": TUNNEL["account_tag"],
        "tunnel_id": TUNNEL["tunnel_id"],
        "secret": True,
    }
    assert TUNNEL["tunnel_secret"] not in json.dumps(staff.get(SITES).json())

    address_ = f"{SITES}/{made['site']['id']}"
    again = house(prd, dev)
    again["tunnel"].pop("tunnel_secret")
    asked.clear()
    assert staff.put(address_, again, content_type=JSON).json()["site"]["revision"] == 1
    assert asked and all(body["ingress"]["tunnel"] == TUNNEL for _, _, body in asked)

    new = house(prd, dev)
    new["tunnel"]["tunnel_secret"] = "bmV3c2VjcmV0bmV3c2VjcmV0bmV3c2VjcmV0"
    asked.clear()
    assert staff.put(address_, new, content_type=JSON).json()["site"]["revision"] == 2
    assert asked[0][2]["ingress"]["tunnel"]["tunnel_secret"] == new["tunnel"]["tunnel_secret"]

    other = house(prd, dev)
    other["tunnel"]["tunnel_id"] = "7f1d2c3e-1111-4222-8333-444455556666"
    other["tunnel"].pop("tunnel_secret")
    assert staff.put(address_, other, content_type=JSON).json()["error"] == "site_tunnel_secret"


def second_router(doc: dict, dev: str) -> dict:
    doc["ports"].append(
        {"computer": dev, "mac": "bb:00:00:00:00:02", "role": "wan", "mode": "dhcp"}
    )
    doc["segments"][1]["addresses"][dev] = "192.168.10.253"
    return doc


def test_a_site_with_a_second_router_makes_the_pair_s_secret_once_and_never_shows_it(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    made = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    assert asked and all("pair_secret" not in body for _, _, body in asked)
    assert not bytes(Site.objects.get().pair)

    address_ = f"{SITES}/{made['id']}"
    asked.clear()
    changed = staff.put(address_, second_router(house(prd, dev), dev), content_type=JSON).json()
    key = sites.paired(Site.objects.get())
    assert len(base64.b64decode(key, validate=True)) == 32
    assert {pk for pk, _, _ in asked} == {prd, dev}
    assert all(body["pair_secret"] == key for _, _, body in asked)
    assert key not in json.dumps(changed) and key not in json.dumps(staff.get(SITES).json())
    assert "pair" not in changed["site"]

    again = second_router(house(prd, dev), dev)
    again["email"] = "other@example.org"
    asked.clear()
    assert staff.put(address_, again, content_type=JSON).json()["site"]["revision"] == 3
    assert asked and all(body["pair_secret"] == key for _, _, body in asked)

    asked.clear()
    assert staff.put(address_, house(prd, dev), content_type=JSON).status_code == 200
    assert sites.paired(Site.objects.get()) == key


@pytest.mark.anyio
async def test_a_pair_without_its_secret_gets_one_with_a_new_revision_when_a_router_links(agents):
    asked, _ = agents
    staff = await sync_to_async(administrator)()
    prd, dev = await sync_to_async(machines)(staff)
    doc = second_router(house(prd, dev), dev)
    await sync_to_async(lambda: staff.post(SITES, doc, content_type=JSON))()
    first = await sync_to_async(lambda: sites.paired(Site.objects.get()))()
    for lost in (b"", sealed.seal(sites.SEALED, "sealed for something else")):
        await sync_to_async(Site.objects.update)(pair=lost)
        before = (await Site.objects.aget()).revision
        asked.clear()
        await sites.caught_up(dev)
        found = await Site.objects.aget()
        key = sites.paired(found)
        assert key and key != first and found.revision == before + 1
        assert {pk for pk, _, _ in asked} == {prd, dev}
        assert all(body["pair_secret"] == key for _, _, body in asked)
        assert all(body["revision"] == found.revision for _, _, body in asked)
        first = key
    asked.clear()
    await sites.caught_up(dev)
    assert (await Site.objects.aget()).revision == found.revision
    assert [(pk, body["pair_secret"]) for pk, _, body in asked] == [(dev, key)]


def test_a_name_that_points_elsewhere_is_reported_not_taken(agents, monkeypatch):
    _, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    pointed = {"ponistra.example.org": "elsewhere"}
    monkeypatch.setattr(address, "tunnelled", lambda token, name, tunnel_id: pointed[name])
    made = staff.post(SITES, house(prd, dev), content_type=JSON).json()
    assert made["site"]["unpointed"] == []
    settled(answers)
    unpointed = [{"name": "ponistra.example.org", "error": "elsewhere"}]
    assert staff.get(SITES).json()["sites"][0]["unpointed"] == unpointed

    def broken(token, name, tunnel_id):
        raise OSError("Cloudflare 403")

    monkeypatch.setattr(address, "tunnelled", broken)
    again = house(prd, dev)
    again["blocked"].append("example.org")
    staff.put(f"{SITES}/{made['site']['id']}", again, content_type=JSON)
    settled(answers)
    unpointed = [{"name": "ponistra.example.org", "error": "Cloudflare 403"}]
    assert staff.get(SITES).json()["sites"][0]["unpointed"] == unpointed


def test_a_service_needs_its_zone_its_token_and_its_tunnel(agents):
    staff = administrator()
    prd, dev = machines(staff)

    def refused(change, problem):
        given = copy.deepcopy(house(prd, dev))
        change(given)
        answer = staff.post(SITES, given, content_type=JSON)
        assert answer.status_code == 400
        assert answer.json() == {"error": f"site_{problem}", "detail": answer.json()["detail"]}

    refused(lambda g: g["services"][0].update(name="ponistra.example.com"), "service_zone")
    refused(lambda g: g.pop("tunnel"), "service_tunnel")
    refused(lambda g: g["tunnel"].pop("tunnel_secret"), "tunnel_secret")
    refused(lambda g: g["tunnel"].update(account_tag="x"), "tunnel_account")
    refused(lambda g: g["tunnel"].update(tunnel_id="x"), "tunnel_id")
    refused(lambda g: g.update(email="not an address"), "email")
    Dns.objects.update(token=b"")
    refused(lambda g: None, "service_token")
    ssh = house(prd, dev)
    ssh["services"][0].update(kind="ssh", reach="home", port=22)
    assert staff.post(SITES, ssh, content_type=JSON).status_code == 201


def test_a_web_service_without_a_scheme_gets_the_one_its_target_answers_with(agents):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    given = house(prd, dev)
    given["services"][0]["scheme"] = ""
    made = staff.post(SITES, given, content_type=JSON)
    assert made.status_code == 201, made.json()
    assert made.json()["site"]["services"][0]["scheme"] == "https"
    probe = next(body for _, method, body in asked if body and body.get("target"))
    assert probe == {"target": "192.168.1.106:443"}

    answers[prd] = (200, b'{"answers": false}')
    answers[dev] = (200, b'{"answers": false}')
    other = house(prd, dev)
    other["name"] = "Ured"
    other["machines"] = [{"computer": prd, "priority": 1}]
    other["services"][0]["scheme"] = ""
    # the first site holds the machines already
    assert staff.post(SITES, other, content_type=JSON).status_code == 400
    Site.objects.all().delete()
    refused = staff.post(SITES, given, content_type=JSON).json()
    assert refused["error"] == "site_service_unreached"


@pytest.mark.anyio
async def test_changes_made_while_a_machine_proves_the_one_before_reach_it_after(
    agents, monkeypatch
):
    asked, answers = agents
    staff = await sync_to_async(administrator)()
    prd, dev = await sync_to_async(machines)(staff)
    given = house(prd, dev)
    made = await sync_to_async(lambda: staff.post(SITES, given, content_type=JSON).json())()
    at = f"{SITES}/{made['site']['id']}"
    answers[(dev, "PUT")] = (
        409,
        b'{"error": "conflict: the previous model waits for its proof until 18:43:43"}',
    )
    answers[(dev, "GET")] = (200, b'{"proving": "2026-12-09T17:42:13Z"}')

    def changed(email: str) -> dict:
        given["email"] = email
        return staff.put(at, given, content_type=JSON).json()["site"]

    await sync_to_async(changed)("noc@example.org")
    site = await sync_to_async(changed)("ops@example.org")
    assert site["delivered"] == [
        {"computer": prd, "revision": 3, "error": ""},
        {"computer": dev, "revision": 1, "error": ""},
    ]
    assert [str(each) for each in answers["later"]] == [dev, dev]

    monkeypatch.setattr(sites, "AGAIN", 0)
    monkeypatch.setattr(sites, "TRIES", 1)
    await sites._after_proof(dev)
    held = await Delivery.objects.aget(computer_id=dev)
    assert (held.revision, held.error) == (1, "the model before is still on trial")

    answers.pop((dev, "PUT"))
    asked.clear()
    await sites._after_proof(dev)
    assert [(pk, method, body["revision"]) for pk, method, body in asked] == [(dev, "PUT", 3)]
    held = await Delivery.objects.aget(computer_id=dev)
    assert (held.revision, held.error) == (3, "")


def guests(*listed: dict) -> tuple[int, bytes]:
    return 200, json.dumps(list(listed)).encode()


def test_a_device_at_a_guest_s_address_takes_the_guest_s_name_and_what_points_at_it_follows(
    agents,
):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    given = house(prd, dev)
    given["devices"][0]["name"] = "lxc-main"
    given["devices"].append(
        {
            "name": "lxc-base-iot",
            "mac": "cc:00:00:00:00:03",
            "segment": "cameras",
            "address": "192.168.10.11",
        }
    )
    given["services"][0]["target"] = "lxc-main"
    given["names"].append({"name": "ponistra.home.arpa", "address": "lxc-main"})
    answers[(prd, sites.GUESTS)] = guests(
        {
            "name": "ponistra",
            "title": "Ponistra",
            "addresses": [
                {"interface": "eth0", "address": "192.168.1.106/24"},
                {"interface": "eth1", "address": "192.168.10.11/24"},
                {"interface": "docker0", "address": "172.17.0.1/16"},
            ],
        },
        {
            "name": "old",
            "replaced_at": "2026-12-01",
            "addresses": [{"interface": "eth0", "address": "192.168.1.30/24"}],
        },
    )
    answers[(dev, sites.GUESTS)] = guests()
    made = staff.post(SITES, given, content_type=JSON).json()["site"]
    assert [(each["name"], each["title"], each["guest"]) for each in made["devices"]] == [
        ("ponistra", "Ponistra", True),
        ("nvr", "", False),
        ("ponistra-cameras", "Ponistra (cameras)", True),
    ]
    assert made["services"][0]["target"] == "ponistra"
    assert made["names"][-1] == {"name": "ponistra.home.arpa", "address": "ponistra"}

    answers[(prd, sites.GUESTS)] = guests(
        {
            "name": "baba",
            "title": "BABA",
            "addresses": [{"interface": "eth0", "address": "192.168.1.106/24"}],
        }
    )
    asked.clear()
    async_to_sync(sites.caught_up)(prd)
    site = Site.objects.get()
    assert site.revision == 2
    assert [each["name"] for each in site.model["devices"]][0] == "baba"
    assert site.model["services"][0]["target"] == "baba"
    assert {(pk, method) for pk, method, _ in asked if method == "PUT"} == {
        (prd, "PUT"),
        (dev, "PUT"),
    }

    asked.clear()
    async_to_sync(sites.caught_up)(dev)
    assert Site.objects.get().revision == 2
    assert [(pk, method) for pk, method, _ in asked if method == "PUT"] == [(dev, "PUT")]


def nic(mac: str, address: str = "", vlan: int = 0, mode: str = "static") -> dict:
    made = {"name": "eth0", "network": "lan", "mac": mac, "addresses": []}
    if vlan:
        made["vlan"] = vlan
    if address or mode == "dhcp":
        made["ip"] = {"mode": mode, **({"address": address} if address else {})}
    return made


def test_an_address_written_into_a_guest_is_its_reservation_which_the_site_cannot_move(agents):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    given = house(prd, dev)
    given["devices"].append(
        {
            "name": "printer",
            "mac": "cc:00:00:00:00:09",
            "segment": "lan",
            "address": "192.168.1.100",
        }
    )
    answers[(prd, sites.GUESTS)] = guests(
        {
            "name": "dida",
            "title": "DIDA",
            "addresses": [],
            "nics": [
                nic("DD:00:00:00:00:01", "192.168.1.100/24"),
                # a segment whose DHCP the site does not run takes no reservation
                {**nic("dd:00:00:00:00:02", "192.168.10.40/24", vlan=10), "name": "eth1"},
            ],
        },
        {
            "name": "ponistra",
            "addresses": [{"interface": "eth0", "address": "192.168.1.106/24"}],
            "nics": [nic("cc:00:00:00:00:01", "192.168.1.107/24")],
        },
    )
    answers[(dev, sites.GUESTS)] = guests()
    made = staff.post(SITES, given, content_type=JSON).json()["site"]
    devices = {each["mac"]: each for each in made["devices"]}
    assert devices["dd:00:00:00:00:01"] | {"title": ""} == {
        "name": "dida",
        "title": "",
        "mac": "dd:00:00:00:00:01",
        "segment": "lan",
        "address": "192.168.1.100",
        "everywhere": False,
        "guest": True,
        "from_guest": True,
    }
    assert "dd:00:00:00:00:02" not in devices
    assert (
        devices["cc:00:00:00:00:01"]["address"],
        devices["cc:00:00:00:00:01"]["from_guest"],
    ) == (
        "192.168.1.107",
        True,
    )
    assert devices["cc:00:00:00:00:09"]["address"] == ""
    sent = next(body for pk, method, body in asked if pk == prd and method == "PUT")
    assert all("from_guest" not in each for each in sent["devices"])

    # the site's page cannot move a guest's address away from what the guest has written
    for each in made["devices"]:
        if each["mac"] == "dd:00:00:00:00:01":
            each["address"] = "192.168.1.101"
    given["devices"] = made["devices"]
    again = staff.put(f"{SITES}/{made['id']}", given, content_type=JSON).json()["site"]
    assert {each["mac"]: each["address"] for each in again["devices"]}["dd:00:00:00:00:01"] == (
        "192.168.1.100"
    )

    # a guest back on DHCP leaves its reservation as an ordinary device
    answers[(prd, sites.GUESTS)] = guests(
        {"name": "dida", "addresses": [], "nics": [nic("dd:00:00:00:00:01", mode="dhcp")]}
    )
    async_to_sync(sites.guests_changed)(prd)
    held = {each["mac"]: each for each in Site.objects.get().model["devices"]}
    assert (held["dd:00:00:00:00:01"]["address"], held["dd:00:00:00:00:01"]["from_guest"]) == (
        "192.168.1.100",
        False,
    )


def test_an_agent_changes_a_site_as_its_page_does_with_the_user_s_rights(agents, monkeypatch):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    pk = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]["id"]
    client = Client.objects.create(client_id="agent", registered={})
    grant = Grant.objects.create(client=client, user=staff.user)

    def acted(action: str, **parameters) -> dict:
        return async_to_sync(tools._site_acted)(grant, ACTIONS[action], pk, parameters)

    def refused(action: str, **parameters) -> str:
        with pytest.raises(ToolError) as error:
            acted(action, **parameters)
        return str(error.value)

    on_site = {each.id for each in ACTIONS.values() if each.target == "site"}
    assert set(tools.SITE_DOES) == on_site
    asked.clear()
    publication = {
        "name": "nvr.example.org",
        "target": "192.168.10.20",
        "port": 80,
        "scheme": "http",
    }
    assert acted("site.publication", publication=publication) == {"site": pk, "revision": 2}
    assert {(each[0], each[1]) for each in asked if each[1] == "PUT"} == {
        (prd, "PUT"),
        (dev, "PUT"),
    }
    publication["port"] = 8080
    acted("site.publication", publication=publication)
    services = Site.objects.get().model["services"]
    assert [(each["name"], each["port"], each["reach"]) for each in services] == [
        ("ponistra.example.org", 443, "both"),
        ("nvr.example.org", 8080, "both"),
    ]
    acted("site.publication.remove", name="NVR.example.org")
    assert len(Site.objects.get().model["services"]) == 1
    assert "site_service_missing" in refused("site.publication.remove", name="nvr.example.org")

    acted("site.name", record={"name": "nas.home.arpa", "address": "192.168.1.40"})
    acted(
        "site.name",
        record={"name": "storage.home.arpa", "address": "192.168.1.40"},
        was="nas.home.arpa",
    )
    names = Site.objects.get().model["names"]
    assert [each["name"] for each in names] == ["printer.home.arpa", "storage.home.arpa"]
    acted("site.name.remove", name="storage.home.arpa")

    acted(
        "site.device",
        device={
            "name": "core",
            "mac": "CC-00-00-00-00-01",
            "segment": "lan",
            "address": "192.168.1.106",
        },
    )
    model = Site.objects.get().model
    assert model["devices"][0]["name"] == "core"
    assert model["services"][0]["target"] == "core"
    assert model["forwards"][0]["target"] == "core"
    acted("site.device.remove", mac="cc:00:00:00:00:02")
    assert [each["mac"] for each in Site.objects.get().model["devices"]] == ["cc:00:00:00:00:01"]

    assert "invalid_parameters" in refused("site.publication", publication={"name": "x"})
    revision = Site.objects.get().revision
    assert refused("site.device", device={"name": "x", "mac": "zz", "segment": "lan"}).startswith(
        "site_"
    )
    assert Site.objects.get().revision == revision

    real = sites.site_of
    calls: list[int] = []

    async def changed_meanwhile(user, at):
        found = await real(user, at)
        calls.append(found.revision)
        if len(calls) == 1:
            found.revision -= 1
        return found

    monkeypatch.setattr(sites, "site_of", changed_meanwhile)
    acted("site.name", record={"name": "late.home.arpa", "address": "192.168.1.41"})
    assert len(calls) == 2 and Site.objects.get().revision == revision + 1
    monkeypatch.setattr(sites, "site_of", real)

    runs = ActionRun.objects.filter(grant=grant)
    assert runs.count() == 9 and {run.state for run in runs} == {"done"}
    assert runs.filter(action="site.device").get().target == {"site": pk}

    User.objects.filter(email="admin@example.com").update(is_staff=False)
    grant.user.refresh_from_db()
    assert refused("site.name.remove", name="late.home.arpa") == "forbidden"


def test_the_active_router_tells_the_site_s_internet_and_each_test_is_kept(agents):
    asked, answers = agents
    staff = administrator()
    prd, dev = machines(staff)
    pk = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]["id"]
    internet = f"{SITES}/{pk}/internet"
    rate = {"link": "enp1s0", "down": 2_500_000.0, "up": 400_000.0, "at": "2026-12-10T08:00:00Z"}
    answers[(prd, "/v1/wan")] = (200, json.dumps(rate).encode())
    asked.clear()
    assert staff.get(internet).json() == {
        "rate": {
            "computer": prd,
            "down": 2_500_000.0,
            "up": 400_000.0,
            "at": rate["at"],
            "parallel": False,
        },
        "outdated": [],
    }
    assert {pk for pk, _, _ in asked} == {prd}

    answers[(prd, "/v1/wan")] = (404, b"404 page not found")
    assert staff.get(internet).json() == {"rate": None, "outdated": [prd]}
    answers[(prd, "/v1/wan/parallel")] = (404, b"404 page not found")
    assert staff.post(internet).json()["error"] == "computer_outdated"

    result = {
        "link": "enp1s0",
        "at": "2026-12-10T08:01:00Z",
        "down": 31_000_000.0,
        "up": 4_200_000.0,
        "latency_ms": 12.5,
        "servers": ["first", "second"],
    }
    answers[(prd, "/v1/wan/parallel")] = (200, json.dumps(result).encode())
    answer = staff.post(internet)
    assert answer.status_code == 200, answer.json()
    kept = answer.json()["speed"]
    assert kept.pop("at")
    assert kept == {
        "computer": prd,
        "down": 31_000_000.0,
        "up": 4_200_000.0,
        "latency": 12.5,
        "servers": ["first", "second"],
        "error": "",
    }
    answers[(prd, "/v1/wan/parallel")] = (502, b'{"error": "download: answered 429"}')
    assert staff.post(internet).json()["speed"]["error"] == "download: answered 429"
    listed = staff.get(SITES).json()["sites"][0]["speed"]
    assert listed["error"] == "download: answered 429"
    assert Speed.objects.filter(site_id=pk).count() == 2
    summary = staff.get(SITES).json()["sites"][0]["measurements"]
    assert summary["down"] == 31_000_000 and summary["up"] == 4_200_000
    assert len(summary["history"]) == 1
    assert summary["history"][0]["down"] == 31_000_000

    assert staff.patch(internet, {"daily": True}, content_type=JSON).status_code == 204
    scheduled = Site.objects.get(pk=pk)
    answers[(prd, "/v1/wan/parallel")] = (200, json.dumps(result).encode())
    async_to_sync(wan.daily)(scheduled)
    async_to_sync(wan.daily)(scheduled)
    assert Speed.objects.filter(site_id=pk).count() == 3
    assert staff.patch(internet, {"daily": False}, content_type=JSON).status_code == 204
    assert Site.objects.get(pk=pk).daily_at is None
    answers[(prd, "/v1/wan/parallel")] = (409, b'{"error": "test_running"}')
    assert staff.post(internet).json()["error"] == "test_running"
    answers[(prd, "/v1/wan/parallel")] = (409, b'{"error": "no_wan"}')
    assert staff.post(internet).json()["error"] == "no_wan"
    assert person("ana@example.com").get(internet).status_code == 403


def test_a_web_service_s_standby_follows_its_device_and_goes_out_with_the_health_path(agents):
    asked, _ = agents
    staff = administrator()
    prd, dev = machines(staff)
    given = house(prd, dev)
    given["services"][0].update(standby="192.168.1.108", health="/api/healthz")
    site = staff.post(SITES, given, content_type=JSON).json()["site"]
    assert site["services"][0]["standby"] == "192.168.1.108"
    sent = next(body for pk, method, body in asked if pk == prd)
    assert sent["services"][0]["standby"] == "192.168.1.108:443"
    assert sent["services"][0]["health"] == "/api/healthz"

    asked.clear()
    plain = house(prd, dev)
    staff.put(f"{SITES}/{site['id']}", plain, content_type=JSON)
    sent = next(body for pk, method, body in asked if pk == prd)
    assert "standby" not in sent["services"][0] and "health" not in sent["services"][0]
