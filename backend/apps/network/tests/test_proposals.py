import json

import pytest

from apps.access.tests.test_access import JSON, person
from apps.computers import inventory
from apps.computers.tests.test_computers import administrator
from apps.network.models import Site
from apps.network.proposals import proposed

PROFILE = {
    "hostname": "office",
    "network": {"address": "192.0.2.11/24", "gateway": "192.0.2.1", "mac": "02:00:00:00:00:01"},
    "vlans": [20, 70],
}
BASE = "/api/network/drafts"


@pytest.mark.django_db
def test_direct_wan_uses_pci_and_never_activates(tmp_path, monkeypatch):
    mac = PROFILE["network"]["mac"]
    root = tmp_path / "net"
    for n in (1, 2, 3):
        nic = root / f"eth{n}"
        nic.mkdir(parents=True)
        path = tmp_path / f"0000:0{n}:00.0"
        path.mkdir()
        (nic / "device").symlink_to(path)
        (nic / "type").write_text("1")
        (nic / "flags").write_text("0x1003" if n == 2 else "0x1002")
        (nic / "address").write_text(mac)
    (root / "eth3/master").mkdir()
    monkeypatch.setattr(inventory, "read", lambda *args: '[{"addr_info":[]}]')
    ports = inventory.ethernet(root, "eth2")
    assert [p["unused"] for p in ports] == [True, False, False]
    admin = administrator()

    def create():
        return admin.post(BASE, {**PROFILE, "ethernet": ports}, content_type=JSON)

    result = create().json()
    assert result["wan"] == "0000:01:00.0"
    assert result["model"]["ports"] == [] and result["model"]["routed_elsewhere"]
    ports[2]["unused"] = True
    assert create().json()["wan"] is None
    ports[2]["unused"] = False
    ports[1]["lan"] = False
    assert create().json()["wan"] is None
    ports[1]["lan"] = True
    ports[0]["pci"] = ports[1]["pci"]
    assert create().json()["wan"] is None
    ports[0]["lan"] = True
    assert create().status_code == 400
    assert not Site.objects.exists()


def test_guest_and_passive_observations(tmp_path, monkeypatch):
    (tmp_path / "lxc").mkdir()
    (tmp_path / "lxc/101.conf").write_text(
        "net0: name=eth0,bridge=br0,hwaddr=02:00:00:00:00:02,ip=192.0.2.10/24\n"
        "hostname: office-app\n[snapshot]\nnet1: bridge=br0,ip=192.0.2.5/24\n"
    )
    hosts = tmp_path / "hosts"
    hosts.write_text("192.0.2.99 Radio.home.arpa radio\n")
    links = []
    inventory.guests(tmp_path, links)
    monkeypatch.setattr(
        inventory,
        "read",
        lambda *args: json.dumps(
            [
                {"dst": "192.0.2.1", "lladdr": "02:00:00:00:00:ff"},
                {"dst": "192.0.2.10", "lladdr": "02:00:00:00:00:02"},
                {"dst": "192.0.2.99", "lladdr": "02:00:00:00:00:03"},
            ]
        ),
    )
    rows = inventory.neighbours({"interface": "br0", "gateway": "192.0.2.1"}, links, hosts)
    assert [r["name"] for r in rows] == ["office-app", "Radio.home.arpa"]
    doc, _ = proposed({**PROFILE, "neighbours": rows})
    assert [d["name"] for d in doc["devices"]] == ["office", "office-app", "radio"]
    assert doc["segments"][0]["dhcp"]["from"] == "192.0.2.100"


@pytest.mark.django_db
def test_draft_never_delivers_and_conflicts_are_not_reservations():
    staff = administrator()
    other = person("other@example.com", is_staff=True)
    plain = person("plain@example.com")
    assert plain.get(BASE).status_code == 403
    data = {
        **PROFILE,
        "neighbours": [
            {
                "name": "same",
                "mac": "02:00:00:00:00:02",
                "address": "192.0.2.11",
                "source": "neighbour",
            },
            {"name": "camera", "address": "198.51.100.5", "source": "service"},
            {
                "name": "radio",
                "mac": "02:00:00:00:00:04",
                "address": "192.0.2.42",
                "source": "neighbour",
            },
        ],
        "segments": [
            {"name": "Guest", "vlan": 70, "subnet": "198.51.100.0/24", "gateway": "198.51.100.1"}
        ],
        "ssh_key": ["not for a router"],
        "password": "secret",
    }
    response = staff.post(BASE, data, content_type=JSON)
    assert response.status_code == 201, response.content
    draft = response.json()
    assert draft["vlans"] == [20]
    assert [i["problem"] for i in draft["review"]] == ["conflict", "conflict", "noMac"]
    assert [d["name"] for d in draft["model"]["devices"]] == ["radio"]
    assert draft["model"]["segments"][1]["trust"] == "internet"
    assert b"secret" not in response.content and b"ssh_key" not in response.content
    url = f"{BASE}/{draft['id']}"
    assert other.get(url).status_code == 404
    assert other.get(BASE).json() == {"drafts": []}
    assert staff.get(url).json() == draft
    draft["model"].update(
        name="Workshop",
        machines=[{"computer": "forbidden"}],
        routed_elsewhere=False,
        ports=[{"role": "wan"}],
    )
    draft["model"]["devices"].append(
        {
            "name": "camera",
            "mac": "02:00:00:00:00:05",
            "address": "198.51.100.5",
            "segment": "guest",
        }
    )
    saved = staff.put(url, draft, content_type=JSON).json()
    assert [i["problem"] for i in saved["review"]] == ["conflict", "conflict"]
    assert saved["model"]["name"] == "Workshop"
    assert saved["model"]["routed_elsewhere"] and not saved["model"]["machines"]
    assert not saved["model"]["ports"]
    assert staff.put(url, draft, content_type=JSON).status_code == 409
    assert staff.delete(url, {"revision": 1}, content_type=JSON).status_code == 409
    assert staff.delete(url, {"revision": 2}, content_type=JSON).status_code == 204
    assert not Site.objects.exists()
