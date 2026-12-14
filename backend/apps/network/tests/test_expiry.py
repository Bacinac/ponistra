import json
from datetime import timedelta

import httpx2
import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.computers.tests.test_computers import administrator
from apps.health.faults import CRITICAL, WARNING, Fault, Held
from apps.network import expiry
from apps.network.tests.test_sites import SITES, agents, house, machines  # noqa: F401

pytestmark = pytest.mark.django_db(transaction=True)


def ending_in(days: int) -> str:
    return (timezone.now() + timedelta(days=days, hours=1)).isoformat()


@pytest.fixture
def registered(monkeypatch):
    """The zone's registration as its registry would tell it, by the zone."""
    told: dict[str, dict] = {}

    async def registration(zone, transport=None):
        return told[zone]

    monkeypatch.setattr(expiry, "registration", registration)
    return told


def test_the_site_tells_when_its_certificates_and_its_domain_end(request, registered):
    _, answers = request.getfixturevalue("agents")
    staff = administrator()
    prd, dev = machines(staff)
    pk = staff.post(SITES, house(prd, dev), content_type=JSON).json()["site"]["id"]
    late, soon = ending_in(60), ending_in(10)
    registered["example.org"] = {
        "name": "example.org",
        "expires": ending_in(20),
        "registrar": "Registrar d.o.o.",
        "error": "",
    }

    def holding(*certificates, serving=None):
        body = {"certificates": [{"name": n, "not_after": at} for n, at in certificates]}
        name = {"name": "ponistra.example.org", "kind": "web", "reach": "both"}
        if serving:
            name |= {"certificate": serving[0], "not_after": serving[1]}
        body["published"] = [name, {"name": "ssh.example.org", "kind": "ssh", "reach": "outside"}]
        return 200, json.dumps(body).encode()

    answers[(prd, "/v1/ingress")] = holding(
        ("*.example.org", late), ("example.org", late), serving=("*.example.org", late)
    )
    answers[(dev, "/v1/ingress")] = holding(
        ("*.example.org", soon), serving=("*.example.org", soon)
    )
    read = staff.get(f"{SITES}/{pk}/expiry").json()
    assert read["domain"] == registered["example.org"]
    assert read["certificates"] == [
        {
            "name": "*.example.org",
            "expires": read["certificates"][0]["expires"],
            "computers": [dev],
            "serves": ["ponistra.example.org"],
        },
        {
            "name": "example.org",
            "expires": read["certificates"][1]["expires"],
            "computers": [prd],
            "serves": [],
        },
    ]
    assert read["certificates"][0]["expires"][:16] == soon[:16]
    assert read["missing"] == [] and read["unread"] == [] and read["outdated"] == []

    found = async_to_sync(expiry.faults)()
    assert [(each.key, each.kind, each.severity) for each in found] == [
        (f"{pk}/certificate/{dev}/*.example.org", "certificate_expiring", WARNING),
        (f"{pk}/domain/example.org", "domain_expiring", WARNING),
    ]
    assert found[0].detail == {"certificate": "*.example.org", "machine": "Dev", "days": 10}

    older = {"certificates": [{"name": "*.example.org", "not_after": late}]}
    answers[(dev, "/v1/ingress")] = (200, json.dumps(older).encode())
    read = staff.get(f"{SITES}/{pk}/expiry").json()
    assert read["outdated"] == [dev] and read["missing"] == []
    assert Held(f"{pk}/missing/{dev}/") in async_to_sync(expiry.faults)()

    answers[(dev, "/v1/ingress")] = (503, b'{"error": "computer_offline"}')
    answers[(prd, "/v1/ingress")] = holding(("example.org", ending_in(-1)))
    registered["example.org"] = {**registered["example.org"], "expires": ending_in(2)}
    read = staff.get(f"{SITES}/{pk}/expiry").json()
    assert read["unread"] == [dev]
    assert read["missing"] == [{"name": "ponistra.example.org", "computers": [prd]}]
    found = async_to_sync(expiry.faults)()
    assert Held(f"{pk}/certificate/{dev}/") in found and Held(f"{pk}/missing/{dev}/") in found
    faulty = {each.key: each for each in found if isinstance(each, Fault)}
    assert faulty[f"{pk}/certificate/{prd}/example.org"].kind == "certificate_expired"
    assert faulty[f"{pk}/certificate/{prd}/example.org"].severity == CRITICAL
    assert faulty[f"{pk}/missing/{prd}/ponistra.example.org"].grace == expiry.MISSING_GRACE
    assert faulty[f"{pk}/domain/example.org"].severity == CRITICAL

    registered["example.org"] = {**registered["example.org"], "expires": None, "error": "no_rdap"}
    assert Held(f"{pk}/domain/") in async_to_sync(expiry.faults)()

    assert person("ana@example.com").get(f"{SITES}/{pk}/expiry").status_code == 403


@pytest.fixture
def registry(monkeypatch):
    """A registry answering RDAP for .org, each path asked noted; nothing kept from before."""
    monkeypatch.setattr(expiry, "_registrations", {})
    monkeypatch.setattr(expiry, "_bootstrap", (0.0, []))
    asked: list[str] = []
    domains: dict[str, dict] = {}

    def answered(request: httpx2.Request) -> httpx2.Response:
        asked.append(request.url.path)
        if request.url.host == "data.iana.org":
            return httpx2.Response(200, json={"services": [[["org"], ["https://rdap.org.test/"]]]})
        name = request.url.path.rsplit("/", 1)[1]
        if name not in domains:
            return httpx2.Response(404, json={})
        return httpx2.Response(200, json=domains[name])

    return httpx2.MockTransport(answered), asked, domains


def test_a_zone_s_registration_is_read_over_rdap_from_its_registered_domain(registry):
    transport, asked, domains = registry
    domains["example.org"] = {
        "events": [
            {"eventAction": "registration", "eventDate": "2001-01-01T00:00:00Z"},
            {"eventAction": "expiration", "eventDate": "2027-08-13T04:00:00Z"},
        ],
        "entities": [
            {"roles": ["registrar"], "vcardArray": ["vcard", [["fn", {}, "text", "Registrar"]]]}
        ],
    }
    found = async_to_sync(expiry.registration)("Home.Example.org.", transport)
    assert found == {
        "name": "example.org",
        "expires": "2027-08-13T04:00:00+00:00",
        "registrar": "Registrar",
        "error": "",
    }
    assert asked == ["/rdap/dns.json", "/domain/home.example.org", "/domain/example.org"]
    async_to_sync(expiry.registration)("home.example.org", transport)
    assert len(asked) == 3

    assert async_to_sync(expiry.registration)("example.hr", transport)["error"] == "no_rdap"
    assert async_to_sync(expiry.registration)("nobody.org", transport)["error"] == "not_found"
    domains["noend.org"] = {"events": []}
    assert async_to_sync(expiry.registration)("noend.org", transport)["error"] == "no_expiry"

    def failing(request):
        raise httpx2.ConnectError("down")

    found = async_to_sync(expiry.registration)("other.org", httpx2.MockTransport(failing))
    assert found["error"] == "unreached"
