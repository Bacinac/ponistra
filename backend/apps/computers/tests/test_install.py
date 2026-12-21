import base64
import json
import re
from datetime import timedelta
from unittest.mock import Mock

import httpx2
import pytest
from cryptography.hazmat.primitives.kdf.argon2 import Argon2id
from django.test import Client
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.computers import install, inventory
from apps.computers.models import InventoryProbe
from apps.computers.tests.test_computers import administrator, confirmed

KEY = "ssh-ed25519 " + base64.b64encode(b"\0\0\0\x0bssh-ed25519" + bytes(36)).decode() + " ana@lap"
ANSWERS = {
    "language": "hr",
    "keyboard": "hr",
    "role": "workstation",
    "hostname": "Recepcija",
    "network": "192.0.2.20/24 gateway 192.0.2.1 dns 1.1.1.1",
    "wifi": "Ured",
    "wifi_password": "lozinka-ureda",
    "ssh_key": [KEY, "https://github.com/ana.keys"],
    "password": "admin lozinka",
    "erase": True,
}


def test_inventory_transport_does_not_forward_bearer(monkeypatch):
    connect = Mock()
    monkeypatch.setattr(inventory.http.client, "HTTPSConnection", connect)
    monkeypatch.setattr(inventory, "BEARER", "one-use")
    monkeypatch.setattr(inventory, "DESTINATION", "http://office.example/submit")
    with pytest.raises(ValueError):
        inventory.deliver({})
    connect.assert_not_called()
    monkeypatch.setattr(inventory, "DESTINATION", "https://office.example/submit")
    connection = connect.return_value
    connection.getresponse.return_value.status = 307
    with pytest.raises(RuntimeError, match="307"):
        inventory.deliver({"version": 1})
    connect.assert_called_once_with("office.example", None, timeout=30)
    connection.request.assert_called_once_with(
        "POST",
        "/submit",
        body=b'{"version": 1}',
        headers={"Authorization": "Bearer one-use", "Content-Type": "application/json"},
    )
    connection.close.assert_called_once()


def test_guest_paths_and_keys_skip_secrets(tmp_path):
    root = tmp_path / "lxc"
    root.mkdir()
    (root / "101.conf").write_text(
        "hostname: office\nmp0: /private,mp=/mnt/media\npassword: secret\n"
        "[snapshot]\nhostname: old\n"
    )
    assert inventory.guests(tmp_path) == [
        {"id": "101", "kind": "lxc", "name": "office", "mounts": ["/mnt/media"]}
    ]
    keyfile = tmp_path / "authorized_keys"
    keyfile.write_text(KEY + "\ncommand=restricted " + KEY)
    assert inventory.public_keys(keyfile, install.KEY_TYPES) == [KEY.rsplit(" ", 1)[0]]
    assert all(kind in install.inventory_script() for kind in install.KEY_TYPES)
    mounts = tmp_path / "mountinfo"
    mounts.write_text("21 5 0:42 / /mnt/data rw - cifs //private user=secret\n")
    assert inventory.mountpoints(mounts) == ["/mnt/data"]


@pytest.mark.django_db
def test_inventory_delivery_is_one_time_and_owner_only(settings):
    settings.PUBLIC_URL = "https://ponistra.example.com"
    path = "/api/computers/install/probe"
    staff = administrator()
    other = person("other@example.com", is_staff=True)
    plain = person("plain@example.com")
    client = Client(enforce_csrf_checks=True)
    assert plain.post(path).status_code == 403
    invitation = staff.post(path)
    assert invitation["Cache-Control"] == "no-store"
    result = invitation.json()
    read = f"{path}/{result['id']}"
    send = read + "/submit"
    assert settings.PUBLIC_URL + send in result["script"]
    token = re.search(r"BEARER = '([0-9a-f]{64})'", result["script"])[1]
    assert InventoryProbe.objects.get().digest != token
    assert staff.get(read).json() == {"inventory": None}
    payload = {
        "version": 1,
        "hostname": "office",
        "tpm": True,
        "network": {
            "address": "192.0.2.2/24",
            "gateway": "192.0.2.1",
            "interface": "br0",
            "mac": "02:00:00:00:00:01",
            "dynamic": False,
            "dns": [],
        },
        "disks": [{"model": "SSD", "serial": "abcd", "size": 512_000_000_000}],
        "vlans": [50],
        "guests": [],
        "guest_details": [],
        "ssh_key": [],
        "mounts": [],
        "datasets": [],
        "serial_devices": [],
    }

    def deliver(data, bearer=token):
        return client.post(send, data, content_type=JSON, HTTP_AUTHORIZATION="Bearer " + bearer)

    assert deliver(payload, "0" * 64).status_code == 403
    assert deliver(dict(payload, disks=payload["disks"] * 2)).status_code == 400
    assert deliver(dict(payload, ssh_key=["https://example.com/keys"])).status_code == 400
    assert deliver(dict(payload, password="discard")).status_code == 201
    assert deliver(payload).status_code == 403
    assert other.get(read).status_code == 404
    assert plain.get(read).status_code == 403
    assert staff.get(read).json()["inventory"] == payload
    InventoryProbe.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert staff.get(read).status_code == 404
    assert staff.post(path).status_code == 201
    assert InventoryProbe.objects.count() == 1


def test_bridge_inventory(tmp_path, monkeypatch):
    bridge = tmp_path / "br0"
    (bridge / "bridge").mkdir(parents=True)
    (bridge / "lower_eth0").mkdir()
    (bridge / "lower_tap0").mkdir()
    (tmp_path / "eth0/device").mkdir(parents=True)
    (tmp_path / "eth0/address").write_text("02:00:00:00:00:01\n")
    resolv = tmp_path / "resolv.conf"
    resolv.write_text("nameserver 127.0.0.53\nnameserver 192.0.2.1\n")
    routes = [{"dev": "br0", "gateway": "192.0.2.1"}]
    address = {"scope": "global", "local": "192.0.2.20", "prefixlen": 24}
    monkeypatch.setattr(
        inventory,
        "read",
        lambda *args: json.dumps(routes if "route" in args else [{"addr_info": [address]}]),
    )
    result = inventory.network(tmp_path, resolv)
    assert result["mac"] == "02:00:00:00:00:01"
    assert result["dns"] == ["192.0.2.1"]
    assert result["address"] == "192.0.2.20/24"
    routes.append(routes[0])
    with pytest.raises(ValueError, match="gateway"):
        inventory.network(tmp_path, resolv)


def lines_of(conf: str) -> list[tuple[str, str]]:
    found = []
    for line in conf.splitlines():
        if line and not line.startswith("#"):
            key, _, value = line.partition("=")
            found.append((key.strip(), value.strip()))
    return found


@pytest.mark.django_db
def test_a_stick_carries_the_answers_a_code_and_the_password_hashed(settings):
    settings.PUBLIC_URL = "https://ponistra.example.com"
    staff = administrator()
    made = staff.post("/api/computers/install", ANSWERS, content_type=JSON)
    assert made.status_code == 201, made.json()
    lines = lines_of(made.json()["conf"])
    found = dict(lines)
    assert found["ponistra_url"] == "https://ponistra.example.com/"
    assert found["ponistra_code"] == made.json()["code"]
    assert found["hostname"] == "recepcija" and found["erase"] == "all"
    assert found["network"] == ANSWERS["network"] and found["secret"] == ""
    assert [value for key, value in lines if key == "ssh_key"] == ANSWERS["ssh_key"]
    assert found["password"].startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    Argon2id.verify_phc_encoded(b"admin lozinka", found["password"])
    enrolled = Client().post(
        "/api/computers/enroll",
        {"code": found["ponistra_code"], "name": "recepcija"},
        content_type=JSON,
    )
    assert enrolled.status_code == 201


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"language": "de"}, "invalid_language"),
        ({"hostname": "-x"}, "invalid_name"),
        ({"network": "192.0.2.0/24 gateway 192.0.2.1"}, "invalid_network"),
        ({"network": "192.0.2.20/24 gateway 10.0.0.1"}, "invalid_network"),
        ({"wifi_password": ""}, "invalid_wifi"),
        ({"wifi_password": "short"}, "invalid_wifi_password"),
        ({"role": "server"}, "wifi_server"),
        ({"ssh_key": ["ssh-ed25519 AAAA"]}, "invalid_ssh_key"),
        ({"ssh_key": ["none", KEY]}, "invalid_ssh_key"),
        ({"password": "kratka"}, "invalid_password"),
        ({"erase": "yes"}, "invalid_erase"),
        ({"beside": True}, "invalid_erase"),
        ({"serial": "*"}, "invalid_disk"),
        ({"data_gb": 150}, "invalid_data_gb"),
        ({"network": "192.0.2.20/24 gateway 192.0.2.1 mac 12"}, "invalid_network"),
    ],
)
def test_answers_the_installer_would_refuse_are_refused(settings, change, error):
    settings.PUBLIC_URL = "https://ponistra.example.com"
    given = {**ANSWERS, **change}
    answer = administrator().post("/api/computers/install", given, content_type=JSON)
    assert answer.json() == {"error": error}


@pytest.mark.django_db
def test_pinned_server_profile(settings):
    settings.PUBLIC_URL = "https://ponistra.example.com"
    network = "192.0.2.20/24 gateway 192.0.2.1 dns 192.0.2.1 mac 02:00:00:00:00:01"
    given = dict(
        ANSWERS,
        role="server",
        wifi="",
        wifi_password="",
        erase=False,
        beside=True,
        serial="Ab-123",
        data_gb=150,
        network=network,
    )
    lines = dict(install.answers(given))
    assert lines["disk"] == "serial:Ab-123"
    assert lines["erase"] == "free"
    assert lines["data_gb"] == "150"
    assert lines["network"] == network


@pytest.mark.django_db
def test_only_an_administrator_over_https_makes_a_stick(settings):
    plain = person("ana@example.com")
    confirmed(plain)
    assert plain.post("/api/computers/install", ANSWERS, content_type=JSON).status_code == 403
    settings.PUBLIC_URL = "http://localhost:5173"
    answer = administrator().post("/api/computers/install", ANSWERS, content_type=JSON)
    assert answer.json() == {"error": "public_url_not_https"}


class Release:
    def __init__(self, given):
        self.given = given

    def __call__(self, **_):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def get(self, url):
        assert url == install.RELEASE
        return httpx2.Response(200, json=self.given, request=httpx2.Request("GET", url))


@pytest.mark.django_db
def test_the_sticks_are_the_current_release(monkeypatch):
    stick = {"url": "https://download.boskovic.biz/x.img", "size": 5, "sha256": "A" * 64}
    monkeypatch.setattr(
        install.httpx2, "Client", Release({"version": "0.2.31", "network": stick, "full": stick})
    )
    client = person("ana@example.com")
    found = client.get("/api/computers/sticks").json()
    assert found["version"] == "0.2.31" and found["full"]["sha256"] == "a" * 64
    monkeypatch.setattr(install.httpx2, "Client", Release({"version": "0.2.31"}))
    assert client.get("/api/computers/sticks").json() == {"error": "release_unreachable"}
