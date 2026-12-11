import json
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.computers import link
from apps.computers.models import Computer
from apps.computers.tests.test_computers import administrator

from .test_sites import SITES, agents, elsewhere, house, machines  # noqa: F401

pytestmark = pytest.mark.django_db(transaction=True)


def later(hours: int) -> str:
    return (timezone.now() + timedelta(hours=hours)).isoformat()


@pytest.fixture
def told(monkeypatch, agents):  # noqa: F811
    """What each machine answers by its id and path; a machine without answers is off its link."""
    answers: dict[str, dict[str, object]] = {}

    async def requested(computer, method, path, account, body=None):
        given = answers.get(str(computer.pk), {})
        if path in given:
            return 200, "application/json", json.dumps(given[path]).encode()
        return (202 if method == "PUT" else 200), "application/json", b"{}"

    monkeypatch.setattr(link, "requested", requested)
    monkeypatch.setattr(link, "connected", lambda computer: str(computer.pk) in answers)
    return answers


def test_the_map_draws_the_site_from_its_model_and_what_its_machines_tell(told):
    staff = administrator()
    prd, dev = machines(staff)
    told[prd] = {}
    model = house(prd, dev)
    model["devices"].append({"name": "tv", "mac": "cc:00:00:00:00:03", "segment": "lan"})
    created = staff.post(SITES, model, content_type=JSON).json()["site"]
    told[prd] = {
        "/v1/netexec": {
            "wan": {"address": "192.168.100.5/24", "gateway": "192.168.100.1"},
            "leases": [
                {
                    "network": "lan",
                    "mac": "cc:00:00:00:00:01",
                    "address": "192.168.1.106",
                    "expires": "0001-01-01T00:00:00Z",
                    "fixed": True,
                },
                {
                    "network": "cameras",
                    "mac": "cc:00:00:00:00:02",
                    "address": "192.168.10.30",
                    "expires": later(6),
                },
                {
                    "network": "lan",
                    "mac": "dd:00:00:00:00:01",
                    "address": "192.168.1.40",
                    "name": "phone",
                    "expires": later(6),
                },
                {
                    "network": "lan",
                    "mac": "dd:00:00:00:00:02",
                    "address": "192.168.1.41",
                    "expires": later(-1),
                },
                {
                    "network": "lan",
                    "mac": "ee:00:00:00:00:01",
                    "address": "192.168.1.105",
                    "expires": later(6),
                },
            ],
        },
        "/v1/pair": {
            "role": "active",
            "addresses": [
                {"address": "192.168.100.2", "held": True},
                {"address": "192.168.1.1", "held": True},
            ],
        },
        "/v1/guests": [
            {
                "name": "konoba",
                "status": "Running",
                "title": "Konoba",
                "addresses": [
                    {"interface": "eth0", "address": "192.168.1.105"},
                    {"interface": "docker0", "address": "172.17.0.1"},
                    {"interface": "eth0", "address": "fe80::1"},
                ],
            },
            {"name": "old", "status": "Stopped", "addresses": []},
            {"name": "copy", "status": "Stopped", "standby_copy": True, "addresses": []},
        ],
    }
    drawn = staff.get(f"{SITES}/{created['id']}/map").json()
    nodes = {each["id"]: each for each in drawn["nodes"]}
    edges = {(each["source"], each["target"]) for each in drawn["edges"]}

    assert ("internet", "upstream:192.168.100.1") in edges
    assert ("upstream:192.168.100.1", f"machine:{prd}") in edges
    assert (f"machine:{prd}", "segment:lan") in edges
    assert (f"machine:{prd}", "segment:cameras") in edges
    # A machine that does not route stands on the segment; one off its link is drawn as off.
    assert ("segment:lan", f"machine:{dev}") in edges
    assert nodes[f"machine:{prd}"] | {"name": None} == {
        "id": f"machine:{prd}",
        "kind": "machine",
        "name": None,
        "state": "ok",
        "url": f"/computers/{prd}",
        "router": True,
        "role": "active",
        "addresses": ["192.168.1.252", "192.168.10.252"],
        "floating": ["192.168.100.2", "192.168.1.1"],
        "wan": "192.168.100.5/24",
    }
    assert nodes[f"machine:{dev}"]["state"] == "off"
    assert nodes["segment:cameras"]["vlan"] == 10
    # A guest stands on the segment of its address, Docker's own left out; a copy is not drawn.
    konoba = nodes[f"guest:{prd}/konoba"]
    assert konoba["name"] == "Konoba" and konoba["addresses"] == ["192.168.1.105"]
    assert ("segment:lan", f"guest:{prd}/konoba") in edges
    # The map tells the network's state, a stopped guest as off, whatever else is wrong with it.
    assert nodes[f"guest:{prd}/old"]["state"] == "off"
    assert (f"machine:{prd}", f"guest:{prd}/old") in edges
    assert f"guest:{prd}/copy" not in nodes
    # A device seen by its lease, one with a fixed address that no lease tells of, one not seen;
    # a stranger with a live lease, not a guest's.
    nvr = nodes["device:cc:00:00:00:00:02"]
    assert nvr["state"] == "ok" and nvr["addresses"] == ["192.168.10.30"]
    assert nodes["device:cc:00:00:00:00:01"]["state"] == "unknown"
    assert nodes["device:cc:00:00:00:00:03"]["state"] == "unseen"
    assert ("segment:cameras", "device:cc:00:00:00:00:02") in edges
    strangers = [each for each in drawn["nodes"] if each["kind"] == "stranger"]
    assert [(each["mac"], each["name"], each["segment"]) for each in strangers] == [
        ("dd:00:00:00:00:01", "phone", "lan")
    ]


def test_neighbours_tell_who_is_there_without_a_lease_and_when_each_was_last_seen(told):
    staff = administrator()
    prd, dev = machines(staff)
    told[prd] = {}
    model = house(prd, dev)
    model["devices"].append({"name": "tv", "mac": "cc:00:00:00:00:03", "segment": "lan"})
    created = staff.post(SITES, model, content_type=JSON).json()["site"]
    seen = later(0)

    def neighbour(mac, addresses, state="reachable", segment="lan", link="br0"):
        return {
            "mac": mac,
            "addresses": addresses,
            "link": link,
            "segment": segment,
            "state": state,
            "seen_at": seen,
        }

    told[prd] = {
        "/v1/netexec": {
            "leases": [
                {
                    "network": "lan",
                    "mac": "dd:00:00:00:00:01",
                    "address": "192.168.1.40",
                    "name": "phone",
                    "expires": later(6),
                },
            ],
        },
        "/v1/guests": [
            {
                "name": "konoba",
                "status": "Running",
                "addresses": [{"interface": "eth0", "address": "192.168.1.105"}],
            },
        ],
        "/v1/neighbours": {
            "neighbours": [
                # A device with a fixed address, held now; one the kernel lost.
                neighbour("cc:00:00:00:00:01", ["192.168.1.106"]),
                neighbour("cc:00:00:00:00:03", ["192.168.1.60"], state="gone"),
                # A stranger with an address of its own, on two links: the one held now tells.
                neighbour("ee:00:00:00:00:09", ["192.168.10.77"], "gone", "cameras", "vlan10"),
                neighbour("ee:00:00:00:00:09", ["fe80::1", "192.168.1.77"], "stale"),
                neighbour("dd:00:00:00:00:01", ["192.168.1.40"]),
                # Not strangers: a guest, the machine's own port, one gone, the WAN's, one off
                # every segment.
                neighbour("ee:00:00:00:00:01", ["192.168.1.105"]),
                neighbour("aa:00:00:00:00:01", ["192.168.1.9"]),
                neighbour("ee:00:00:00:00:02", ["192.168.1.78"], state="gone"),
                neighbour("ee:00:00:00:00:03", ["192.168.100.1"], segment="wan"),
                {
                    "mac": "ee:00:00:00:00:04",
                    "addresses": ["10.75.135.141"],
                    "link": "incusbr0",
                    "state": "stale",
                    "seen_at": seen,
                },
            ],
            "lldp": [],
        },
    }
    drawn = staff.get(f"{SITES}/{created['id']}/map").json()
    nodes = {each["id"]: each for each in drawn["nodes"]}
    assert drawn["outdated"] == []
    fixed = nodes["device:cc:00:00:00:00:01"]
    assert fixed["state"] == "ok" and fixed["seen"] == seen
    away = nodes["device:cc:00:00:00:00:03"]
    assert away["state"] == "unseen" and away["seen"] == seen
    assert away["addresses"] == ["192.168.1.60"]
    strangers = [each for each in drawn["nodes"] if each["kind"] == "stranger"]
    assert [
        (each["mac"], each["name"], each["segment"], each["addresses"], each["seen"])
        for each in strangers
    ] == [
        ("dd:00:00:00:00:01", "phone", "lan", ["192.168.1.40"], seen),
        ("ee:00:00:00:00:09", "", "lan", ["192.168.1.77"], seen),
    ]


def test_a_machine_older_than_neighbours_is_told_as_outdated(told, monkeypatch):
    staff = administrator()
    prd, dev = machines(staff)
    told[prd] = {}
    created = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    asked = link.requested

    async def requested(computer, method, path, account, body=None):
        if path == "/v1/neighbours":
            return 404, "text/plain", b"404 page not found"
        return await asked(computer, method, path, account, body)

    monkeypatch.setattr(link, "requested", requested)
    drawn = staff.get(f"{SITES}/{created['id']}/map").json()
    assert drawn["outdated"] == [prd]
    assert f"machine:{prd}" in {each["id"] for each in drawn["nodes"]}


def test_a_site_routed_elsewhere_reaches_the_internet_through_its_lan_gateway(told):
    staff = administrator()
    prd, dev = machines(staff)
    Computer.objects.update(agent="0.2.108")
    model = elsewhere(prd, dev)
    created = staff.post(SITES, model, content_type=JSON).json()["site"]
    drawn = staff.get(f"{SITES}/{created['id']}/map").json()
    edges = {(each["source"], each["target"]) for each in drawn["edges"]}
    assert ("internet", "upstream:192.168.1.1") in edges
    assert ("upstream:192.168.1.1", "segment:lan") in edges
    assert ("segment:lan", f"machine:{prd}") in edges
    lan = next(each for each in drawn["nodes"] if each["id"] == "segment:lan")
    assert lan["addresses"] == ["192.168.1.1", "192.168.1.5"]


def test_only_an_administrator_reads_the_map(told):
    staff = administrator()
    prd, dev = machines(staff)
    created = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]
    assert person("ana@example.com").get(f"{SITES}/{created['id']}/map").status_code == 403
    assert staff.get(f"{SITES}/999/map").status_code == 404
