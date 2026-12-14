"""When what a site publishes runs out (IF10): the certificates Caddy holds on each of the site's
machines, the published names none of them covers, and the registration of the site's zone, read
from its registry over RDAP; faults warn ahead of either."""

import asyncio
import json
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from logging import getLogger

import httpx2
from django.utils import timezone

from apps.computers import link, seat
from apps.computers.models import Computer
from apps.core.asyncdb import database

from .models import Site
from .sites import _account, candidates

log = getLogger(__name__)

SOURCE = "network_expiry"
EVERY = timedelta(minutes=15)
INGRESS = "/v1/ingress"
BOOTSTRAP = "https://data.iana.org/rdap/dns.json"
TIMEOUT = 10
# A registration changes once a year: read again twice a day, and an hour after a failed read.
KEPT = 12 * 3600
RETRY = 3600
# Caddy renews with a third of a certificate's life left (30 days of 90), so one this close to
# its end failed to renew.
CERTIFICATE_WARNING = timedelta(days=14)
CERTIFICATE_CRITICAL = timedelta(days=3)
DOMAIN_WARNING = timedelta(days=30)
DOMAIN_CRITICAL = timedelta(days=7)
# Caddy gets a new name's certificate within minutes of its publication.
MISSING_GRACE = timedelta(hours=1)

_registrations: dict[str, tuple[float, dict]] = {}
_bootstrap: tuple[float, list] = (0.0, [])


@dataclass
class Held:
    """A certificate as the machines hold it: its earliest end and the machines holding that."""

    name: str
    expires: datetime
    computers: list[str] = field(default_factory=list)


def _moment(given) -> datetime | None:
    if not isinstance(given, str):
        return None
    try:
        found = datetime.fromisoformat(given)
    except ValueError:
        return None
    return found if found.tzinfo else found.replace(tzinfo=UTC)


async def _services(client: httpx2.AsyncClient) -> list:
    global _bootstrap
    if time.monotonic() - _bootstrap[0] < KEPT and _bootstrap[1]:
        return _bootstrap[1]
    answer = await client.get(BOOTSTRAP)
    answer.raise_for_status()
    _bootstrap = (time.monotonic(), answer.json().get("services", []))
    return _bootstrap[1]


def _read(domain: str, got: dict) -> dict:
    expires = next(
        (
            each.get("eventDate")
            for each in got.get("events", [])
            if isinstance(each, dict) and each.get("eventAction") == "expiration"
        ),
        None,
    )
    registrar = ""
    for entity in got.get("entities", []):
        if "registrar" not in (entity.get("roles") or []):
            continue
        card = (entity.get("vcardArray") or [None, []])[1]
        registrar = next((each[3] for each in card if each and each[0] == "fn"), "")
    moment = _moment(expires)
    return {
        "name": domain,
        "expires": moment.isoformat() if moment else None,
        "registrar": registrar if isinstance(registrar, str) else "",
        "error": "" if moment else "no_expiry",
    }


async def _looked(zone: str, transport=None) -> dict:
    labels = zone.split(".")
    async with httpx2.AsyncClient(
        timeout=TIMEOUT, trust_env=False, follow_redirects=True, transport=transport
    ) as client:
        try:
            services = await _services(client)
            bases = next((urls for tlds, urls in services if labels[-1] in tlds), None)
            if not bases:
                return {"name": zone, "expires": None, "registrar": "", "error": "no_rdap"}
            base = next((each for each in bases if each.startswith("https://")), bases[0])
            for at in range(len(labels) - 1):
                domain = ".".join(labels[at:])
                answer = await client.get(
                    f"{base.rstrip('/')}/domain/{domain}",
                    headers={"Accept": "application/rdap+json"},
                )
                if answer.status_code == 404:
                    continue
                answer.raise_for_status()
                return _read(domain, answer.json())
        except (httpx2.HTTPError, ValueError) as error:
            log.warning("RDAP of %s failed: %s", zone, error)
            return {"name": zone, "expires": None, "registrar": "", "error": "unreached"}
    return {"name": zone, "expires": None, "registrar": "", "error": "not_found"}


async def registration(zone: str, transport=None) -> dict:
    """The zone's registration as its registry tells it over RDAP: when it ends and with whom, or
    why it is not known (`no_rdap`, `not_found`, `no_expiry`, `unreached`)."""
    zone = zone.strip(".").lower()
    kept = _registrations.get(zone)
    if kept and time.monotonic() - kept[0] < (RETRY if kept[1]["error"] else KEPT):
        return kept[1]
    found = await _looked(zone, transport)
    _registrations[zone] = (time.monotonic(), found)
    return found


@database
def _machines(site: Site) -> list[tuple[Computer, str]]:
    known = candidates()
    ids = [str(each.get("computer", "")) for each in site.model.get("machines", [])]
    found = [known[each] for each in ids if each in known and not seat.workstation(known[each])]
    return [(each, _account(each)) for each in found]


async def _ingress(computer: Computer, account: str) -> dict | None:
    status, _, answer = await link.requested(computer, "GET", INGRESS, account)
    return json.loads(answer) if status == 200 else None


async def read(site: Site) -> dict:
    """What the site publishes and when it ends: the zone's registration, each certificate its
    machines hold with the earliest end among them and the names it serves, each web name a
    machine holds no certificate for, the machines that could not be read and those whose
    Ponistra OS does not tell what each name is served with."""
    zone = site.model.get("zone") or ""
    machines = await _machines(site)
    states, domain = await asyncio.gather(
        asyncio.gather(*(_ingress(computer, account) for computer, account in machines)),
        registration(zone) if zone else asyncio.sleep(0),
    )
    held: dict[str, Held] = {}
    serves: dict[str, set[str]] = {}
    missing: dict[str, list[str]] = {}
    unread: list[str] = []
    outdated: list[str] = []
    for (computer, _), state in zip(machines, states, strict=True):
        pk = str(computer.pk)
        if state is None:
            unread.append(pk)
            continue
        for each in state.get("certificates") or []:
            expires = _moment(each.get("not_after"))
            if not isinstance(each.get("name"), str) or expires is None:
                continue
            was = held.get(each["name"])
            if was is None or expires < was.expires:
                held[each["name"]] = Held(each["name"], expires, [pk])
            elif expires == was.expires:
                was.computers.append(pk)
        published = state.get("published")
        if not isinstance(published, list):
            outdated.append(pk)
            continue
        for each in published:
            if each.get("kind") != "web":
                continue
            if each.get("certificate") and each.get("not_after"):
                serves.setdefault(each["certificate"], set()).add(each["name"])
            else:
                missing.setdefault(each["name"], []).append(pk)
    return {
        "domain": domain if zone else None,
        "certificates": [
            {
                "name": each.name,
                "expires": each.expires.isoformat(),
                "computers": each.computers,
                "serves": sorted(serves.get(each.name, ())),
            }
            for each in sorted(held.values(), key=lambda each: each.expires)
        ],
        "missing": [{"name": name, "computers": pks} for name, pks in sorted(missing.items())],
        "unread": unread,
        "outdated": outdated,
    }


WORDS = {
    "hr": {
        "certificate_expiring": "Certifikat {certificate} na {machine} istječe za {days} d.",
        "certificate_expired": "Certifikat {certificate} na {machine} je istekao.",
        "certificate_missing": "{machine} nema certifikat za {certificate}.",
        "domain_expiring": "Registracija domene {domain} istječe za {days} d.",
        "domain_expired": "Registracija domene {domain} je istekla.",
    },
    "en": {
        "certificate_expiring": "The certificate {certificate} on {machine} expires in {days} d.",
        "certificate_expired": "The certificate {certificate} on {machine} has expired.",
        "certificate_missing": "{machine} holds no certificate for {certificate}.",
        "domain_expiring": "The registration of the domain {domain} expires in {days} d.",
        "domain_expired": "The registration of the domain {domain} has expired.",
    },
}


def _ending(left: timedelta, warning: timedelta, critical: timedelta) -> tuple[str, str] | None:
    """The fault's kind ending and severity for what is left, none while there is enough."""
    from apps.health.faults import CRITICAL, WARNING

    if left <= timedelta(0):
        return "expired", CRITICAL
    if left <= critical:
        return "expiring", CRITICAL
    if left <= warning:
        return "expiring", WARNING
    return None


@database
def _watched() -> tuple[list[Site], dict[str, str], list[int]]:
    from apps.health.faults import administrators

    found = [each for each in Site.objects.all() if each.model.get("services")]
    titles = {str(each.pk): each.title for each in Computer.objects.filter(left_at__isnull=True)}
    return found, titles, administrators()


async def faults():
    """The certificates and registrations of the sites that publish, near or past their end, and
    the names a machine holds no certificate for, for `health`."""
    from apps.health.faults import WARNING, Fault
    from apps.health.faults import Held as Unknown

    sites, titles, told = await _watched()
    readings = await asyncio.gather(*map(read, sites))
    now = timezone.now()
    found: list = []
    for site, reading in zip(sites, readings, strict=True):
        url = f"/computers/sites/{site.pk}"
        for pk in reading["unread"]:
            found.append(Unknown(prefix=f"{site.pk}/certificate/{pk}/"))
        for pk in reading["unread"] + reading["outdated"]:
            found.append(Unknown(prefix=f"{site.pk}/missing/{pk}/"))
        for each in reading["certificates"]:
            left = datetime.fromisoformat(each["expires"]) - now
            ending = _ending(left, CERTIFICATE_WARNING, CERTIFICATE_CRITICAL)
            if ending is None:
                continue
            for pk in each["computers"]:
                found.append(
                    Fault(
                        key=f"{site.pk}/certificate/{pk}/{each['name']}",
                        kind=f"certificate_{ending[0]}",
                        users=told,
                        name=each["name"],
                        severity=ending[1],
                        detail={
                            "certificate": each["name"],
                            "machine": titles.get(pk, pk),
                            "days": left.days,
                        },
                        url=url,
                    )
                )
        for each in reading["missing"]:
            for pk in each["computers"]:
                found.append(
                    Fault(
                        key=f"{site.pk}/missing/{pk}/{each['name']}",
                        kind="certificate_missing",
                        users=told,
                        name=each["name"],
                        severity=WARNING,
                        detail={"certificate": each["name"], "machine": titles.get(pk, pk)},
                        url=url,
                        grace=MISSING_GRACE,
                    )
                )
        domain = reading["domain"]
        if domain is None:
            continue
        if not domain["expires"]:
            found.append(Unknown(prefix=f"{site.pk}/domain/"))
            continue
        left = datetime.fromisoformat(domain["expires"]) - now
        ending = _ending(left, DOMAIN_WARNING, DOMAIN_CRITICAL)
        if ending is not None:
            found.append(
                Fault(
                    key=f"{site.pk}/domain/{domain['name']}",
                    kind=f"domain_{ending[0]}",
                    users=told,
                    name=domain["name"],
                    severity=ending[1],
                    detail={"domain": domain["name"], "days": left.days},
                    url=url,
                )
            )
    return found
