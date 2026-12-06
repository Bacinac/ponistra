import json
import socket
import struct
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

from apps.core import sealed
from apps.network import address
from apps.network.models import Dns


@pytest.fixture
def stun(monkeypatch):
    """A STUN server that sees this installation at 203.0.113.139, naming its software first."""
    server = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    server.bind(("127.0.0.1", 0))

    def answer():
        request, reader = server.recvfrom(512)
        seen = struct.unpack("!I", socket.inet_aton("203.0.113.139"))[0] ^ address.COOKIE
        attributes = struct.pack("!HH4s", 0x8022, 4, b"test")
        attributes += struct.pack("!HHBBHI", 0x0020, 8, 0, 1, 0, seen)
        header = struct.pack("!HH", 0x0101, len(attributes)) + request[4:20]
        server.sendto(header + attributes, reader)

    threading.Thread(target=answer, daemon=True).start()
    monkeypatch.setattr(address, "STUN", server.getsockname())
    yield
    server.close()


def test_stun_names_the_address_the_internet_sees(stun):
    assert address.public() == "203.0.113.139"


@pytest.fixture
def cloudflare(monkeypatch):
    """Cloudflare keeping example.org, with what it has been asked."""
    records: dict[str, dict] = {}
    asked: list[tuple[str, str, dict | None]] = []

    class Handler(BaseHTTPRequestHandler):
        def answer(self, result, status=200):
            body = json.dumps({"success": status == 200, "result": result}).encode()
            self.send_response(status)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def handle_one(self, method):
            url = urlparse(self.path)
            query = {key: values[0] for key, values in parse_qs(url.query).items()}
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length)) if length else None
            asked.append((method, url.path, body))
            if self.headers["Authorization"] != "Bearer token":
                return self.answer({"errors": [{"code": 9109}]}, 403)
            if url.path == "/user/tokens/verify":
                return self.answer({"id": "t1", "status": "active"})
            if url.path == "/zones":
                return self.answer([{"id": "z1"}] if query["name"] == "example.org" else [])
            if url.path == "/zones/z1/dns_records" and method == "GET":
                kept = records.get(query["name"])
                wanted = query.get("type", kept and kept["type"])
                return self.answer([kept] if kept and kept["type"] == wanted else [])
            if url.path == "/zones/z1/dns_records" and method == "POST":
                records[body["name"]] = {**body, "id": f"r{len(records) + 1}"}
                return self.answer(records[body["name"]])
            kept = url.path.removeprefix("/zones/z1/dns_records/")
            name = next((name for name, each in records.items() if each["id"] == kept), None)
            if name and method == "PATCH":
                records[name].update(body)
                return self.answer(records[name])
            if name and method == "DELETE":
                return self.answer(records.pop(name))
            return self.answer(None, 404)

        def do_GET(self):
            self.handle_one("GET")

        def do_POST(self):
            self.handle_one("POST")

        def do_PATCH(self):
            self.handle_one("PATCH")

        def do_DELETE(self):
            self.handle_one("DELETE")

        def log_message(self, format, *args):
            pass

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    monkeypatch.setattr(address, "API", f"http://127.0.0.1:{httpd.server_port}")
    yield records, asked
    httpd.shutdown()
    httpd.server_close()


def test_a_direct_name_follows_the_address(cloudflare):
    records, asked = cloudflare
    assert address.point("token", "turn.example.org", "203.0.113.81") is True
    assert records["turn.example.org"] == {
        "type": "A",
        "name": "turn.example.org",
        "content": "203.0.113.81",
        "ttl": 60,
        "proxied": False,
        "id": "r1",
    }
    assert address.point("token", "turn.example.org", "203.0.113.81") is False
    asked.clear()
    assert address.point("token", "turn.example.org", "203.0.113.139") is True
    assert asked[-1] == ("PATCH", "/zones/z1/dns_records/r1", {"content": "203.0.113.139"})
    assert records["turn.example.org"]["content"] == "203.0.113.139"

    with pytest.raises(OSError, match="Cloudflare 403"):
        address.point("revoked", "turn.example.org", "203.0.113.139")
    with pytest.raises(OSError, match="no zone of turn.example.com"):
        address.point("token", "turn.example.com", "203.0.113.139")


def test_a_token_is_tried_at_cloudflare(cloudflare):
    assert address.verified("token") is True
    assert address.verified("revoked") is False


class _Stopped(Exception):
    pass


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_broken_answer_leaves_the_names_to_be_followed_at_the_next_look(
    settings, monkeypatch, caplog
):
    settings.DIRECT_NAMES = ["turn.example.org"]
    await Dns.objects.acreate(token=sealed.seal(address.SEALED, "token"), hint="oken")
    errors = []
    looks = []

    def public():
        looks.append(len(looks))
        if len(looks) == 1:
            raise struct.error("unpack requires a buffer of 8 bytes")
        return "203.0.113.139"

    async def slept(seconds):
        errors.append((await Dns.objects.aget()).error)
        if len(looks) == 2:
            raise _Stopped

    monkeypatch.setattr(address, "public", public)
    monkeypatch.setattr(address, "point", lambda token, name, at, only_from: token == "token")
    monkeypatch.setattr(address, "sleep", slept)
    with pytest.raises(_Stopped):
        await address.follow()
    assert looks == [0, 1]
    assert errors == ["unpack requires a buffer of 8 bytes", ""]
    assert "could not follow the public address" in caplog.text
    assert "turn.example.org now points at 203.0.113.139" in caplog.text


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_without_a_token_the_names_wait_for_one(settings, monkeypatch):
    settings.DIRECT_NAMES = ["turn.example.org"]
    looks = []
    monkeypatch.setattr(address, "public", lambda: looks.append(1) or "203.0.113.139")

    async def slept(seconds):
        raise _Stopped

    monkeypatch.setattr(address, "sleep", slept)
    with pytest.raises(_Stopped):
        await address.follow()
    assert looks == []


def test_livekit_is_reached_at_the_public_address(settings, monkeypatch):
    listening = socket.create_server(("127.0.0.1", 0))
    monkeypatch.setattr(address, "public", lambda timeout: "127.0.0.1")
    settings.LIVEKIT_TCP_PORT = listening.getsockname()[1]
    assert address.reached() is True
    listening.close()
    assert address.reached() is False


def test_a_name_on_another_address_is_moved_only_from_one_given(cloudflare):
    records, asked = cloudflare
    address.point("token", "turn.example.org", "203.0.113.81")
    assert address.point("token", "turn.example.org", "203.0.113.139", set()) is False
    assert address.point("token", "turn.example.org", "203.0.113.139", {"203.0.113.7"}) is False
    assert records["turn.example.org"]["content"] == "203.0.113.81"
    assert address.point("token", "turn.example.org", "203.0.113.139", {"203.0.113.81"}) is True
    assert records["turn.example.org"]["content"] == "203.0.113.139"


def test_the_own_name_is_aimed_at_the_front_only_where_it_is_free_or_taken(cloudflare):
    records, asked = cloudflare
    assert address.aim("token", "files.example.org", "a.cfargotunnel.com") is True
    assert records["files.example.org"] == {
        "type": "CNAME",
        "name": "files.example.org",
        "content": "a.cfargotunnel.com",
        "ttl": 1,
        "proxied": True,
        "id": "r1",
    }
    assert address.aim("token", "files.example.org", "a.cfargotunnel.com") is False
    assert address.aim("token", "files.example.org", "b.cfargotunnel.com") is False
    assert records["files.example.org"]["content"] == "a.cfargotunnel.com"
    assert address.aim("token", "files.example.org", "b.cfargotunnel.com", take=True) is True
    assert records["files.example.org"]["content"] == "b.cfargotunnel.com"
    records.clear()
    address.point("token", "files.example.org", "203.0.113.81")
    assert address.aim("token", "files.example.org", "b.cfargotunnel.com") is False
    assert records["files.example.org"]["type"] == "A"


@pytest.mark.django_db
def test_a_promoted_standby_takes_every_name_from_its_peer(cloudflare, settings, monkeypatch):
    records, asked = cloudflare
    settings.DIRECT_NAMES = ["turn.example.org"]
    settings.FRONT = "b.cfargotunnel.com"
    settings.PUBLIC_URL = "https://files.example.org"
    assert address.taken() == ["turn.example.org", "files.example.org"]
    Dns.objects.create(token=sealed.seal(address.SEALED, "token"), hint="oken")
    address.point("token", "turn.example.org", "203.0.113.81")
    address.aim("token", "files.example.org", "a.cfargotunnel.com")
    monkeypatch.setattr(address, "public", lambda: "203.0.113.139")
    assert address.taken() == []
    assert records["turn.example.org"]["content"] == "203.0.113.139"
    assert records["files.example.org"]["content"] == "b.cfargotunnel.com"


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("vouched, moved", [(True, None), (False, set())])
async def test_one_of_a_pair_takes_no_name_while_its_peer_is_silent(
    settings, monkeypatch, vouched, moved
):
    settings.DIRECT_NAMES = ["turn.example.org"]
    settings.FRONT = "b.cfargotunnel.com"
    settings.PUBLIC_URL = "https://files.example.org"
    monkeypatch.setenv("PONISTRA_PEER", "10.0.0.7")
    await Dns.objects.acreate(token=sealed.seal(address.SEALED, "token"), hint="oken")
    pointed, aimed = [], []

    async def slept(seconds):
        raise _Stopped

    monkeypatch.setattr(address.standby, "vouched", lambda: vouched)
    monkeypatch.setattr(address, "public", lambda: "203.0.113.139")
    monkeypatch.setattr(address, "point", lambda *given: pointed.append(given))
    monkeypatch.setattr(address, "aim", lambda *given, **taking: aimed.append((given, taking)))
    monkeypatch.setattr(address, "sleep", slept)
    with pytest.raises(_Stopped):
        await address.follow()
    assert pointed == [("token", "turn.example.org", "203.0.113.139", moved)]
    assert aimed == [(("token", "files.example.org", "b.cfargotunnel.com"), {})]


def test_a_service_is_pointed_at_its_tunnel_but_a_name_elsewhere_is_left(cloudflare):
    records, _ = cloudflare
    assert address.tunnelled("token", "a.example.org", "t1") == "changed"
    assert records["a.example.org"]["content"] == "t1.cfargotunnel.com"
    assert address.tunnelled("token", "a.example.org", "t1") == "already"
    assert address.tunnelled("token", "a.example.org", "t2") == "elsewhere"
    assert records["a.example.org"]["content"] == "t1.cfargotunnel.com"
