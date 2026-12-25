"""A site's switches and access points (MR4) as Ponistra holds them whoever made them: the
equipment, its ports, the clients on it and where each hangs, read through connectors, one for
each maker's management system (`VENDORS`). A connector turns its system's API into these and
names what it can do (`CAN`); everything around it is here, once: the system's address, the
certificate trusted after it was first seen, the secret sealed, its errors noted.

A connector is a module with
- `joined(base, secret, wanted, certificate, transport) -> Joined`: what the system is, the
  secret tried; `wanted` picks one of several sites the system manages;
- `read(connector, secret, transport) -> Reading`: its equipment and clients now;
- `CAN`: the actions (`ACTIONS`) it carries out;
- `act(connector, secret, act, transport)`: one of them carried out.

An action is asked of the core (`acted`), which refuses what the connector cannot do and what
would cut the site off from its own equipment, and only then hands it to the connector."""

import asyncio
import re
import ssl
from dataclasses import asdict, dataclass, field
from datetime import timedelta
from types import ModuleType
from urllib.parse import urlsplit

import httpx2
from anyio import to_thread

from apps.core import sealed
from apps.core.asyncdb import database

from .models import Connector

SEALED = "network connector secret"
WAIT = httpx2.Timeout(10)
# A restart of a switch or of the controller is not a fault.
GRACE = timedelta(minutes=5)


class Refused(Exception):
    """Why a system could not be joined or read: `problem` names it for the interface, `detail`
    is text, for `connector_sites` the system's sites as JSON, each its id and name."""

    def __init__(self, problem: str, detail=None):
        super().__init__(problem)
        self.problem = problem
        self.detail = detail


@dataclass
class Port:
    idx: int
    name: str
    up: bool
    speed: int
    # Watts drawn where the port powers what is on it, else None.
    poe: float | None
    errors: int
    enabled: bool = True
    # Whether the port's power is on, None where it powers nothing.
    power: bool | None = None
    # The VLAN of the network untagged on it, 0 the site's own, None where the system does not say.
    vlan: int | None = None


@dataclass
class Device:
    mac: str
    # `switch` or `ap`.
    kind: str
    name: str
    model: str
    address: str
    online: bool
    # The device it hangs on and that device's port, where the system knows.
    uplink: tuple[str, int | None] | None
    ports: list[Port] = field(default_factory=list)
    # Its own port toward the uplink, the way to the router where nothing above is known.
    upward: int | None = None
    # The connector it was read through and what that one can do, set by `looked`.
    connector: int = 0
    can: list[str] = field(default_factory=list)


@dataclass
class Client:
    mac: str
    name: str
    address: str
    # The switch or access point it is on, by its MAC.
    via: str
    port: int | None = None
    ssid: str = ""
    signal: int | None = None


@dataclass
class Reading:
    devices: list[Device]
    clients: list[Client]


@dataclass
class Joined:
    version: str
    kept: dict


def address(given) -> str:
    """The system's address as `https://host:port`, from what an administrator types."""
    if not isinstance(given, str) or not given.strip():
        raise Refused("connector_address")
    text = given.strip()
    parts = urlsplit(text if "://" in text else f"https://{text}")
    try:
        port = parts.port or 443
    except ValueError:
        raise Refused("connector_address") from None
    if parts.scheme != "https" or not parts.hostname:
        raise Refused("connector_address")
    host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
    return f"https://{host}:{port}"


def trusting(certificate: str) -> ssl.SSLContext:
    """A context that trusts the system's own certificate and nothing else. Its name is not
    checked, such a certificate being for a name of the maker's (`unifi.local`) whatever address
    it stands at, and strict mode is off because it carries no basic constraints."""
    context = ssl.create_default_context(cadata=certificate)
    context.check_hostname = False
    context.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return context


async def certificate(base: str) -> str:
    """The certificate the system shows now."""
    parts = urlsplit(base)
    try:
        return await to_thread.run_sync(
            lambda: ssl.get_server_certificate((parts.hostname, parts.port), timeout=10)
        )
    except OSError:
        raise Refused("connector_unreached") from None


def client(base: str, pem: str, headers: dict[str, str], transport=None) -> httpx2.AsyncClient:
    return httpx2.AsyncClient(
        base_url=base,
        verify=trusting(pem),
        timeout=WAIT,
        trust_env=False,
        headers={"Accept": "application/json", **headers},
        transport=transport,
    )


async def got(http: httpx2.AsyncClient, path: str, method: str = "GET", sent: dict | None = None):
    """The JSON a system answers at the path, the failure named as the interface knows it."""
    try:
        answer = await http.request(method, path, json=sent)
    except httpx2.ConnectError as failed:
        if "CERTIFICATE_VERIFY_FAILED" in str(failed):
            raise Refused("connector_certificate") from None
        raise Refused("connector_unreached") from None
    except httpx2.HTTPError:
        raise Refused("connector_unreached") from None
    if answer.status_code in (401, 403):
        raise Refused("connector_secret")
    if answer.status_code >= 500:
        raise Refused("connector_unreached", str(answer.status_code))
    try:
        found = answer.json()
    except ValueError:
        raise Refused("connector_foreign") from None
    if answer.status_code == 404 or not isinstance(found, dict):
        raise Refused("connector_foreign")
    if answer.status_code >= 400:
        raise Refused("connector_unreached", str(answer.status_code))
    return found


def _vendors() -> dict[str, ModuleType]:
    from . import unifi

    return {Connector.Vendor.UNIFI: unifi}


def can(vendor: str) -> list[str]:
    return sorted(_vendors()[vendor].CAN)


async def joined(vendor: str, base: str, secret: str, wanted: str = "", transport=None):
    """The certificate the system shows now and what it is, joined with the secret."""
    pem = await certificate(base)
    return pem, await _vendors()[vendor].joined(base, secret, wanted, pem, transport)


def noted(connector: Connector, problem: str) -> None:
    """What went wrong at the connector's last look, empty once it answers again."""
    if connector.error != problem:
        Connector.objects.filter(pk=connector.pk).update(error=problem)
        connector.error = problem


async def looked(connector: Connector, transport=None) -> Reading | None:
    """The system read now, none where it could not be, its error noted either way."""
    secret = sealed.opened(SEALED, connector.secret)
    try:
        if not secret:
            raise Refused("connector_secret_lost")
        found = await _vendors()[connector.vendor].read(connector, secret, transport)
    except Refused as refused:
        await database(noted)(connector, refused.problem)
        return None
    await database(noted)(connector, "")
    for device in found.devices:
        device.connector, device.can = connector.pk, can(connector.vendor)
    return found


async def site_read(connectors: list[Connector]) -> Reading | None:
    """What all the site's systems tell now, together; none where none of them was read."""
    found = [each for each in await asyncio.gather(*map(looked, connectors)) if each]
    if not found:
        return None
    return Reading(
        devices=[device for each in found for device in each.devices],
        clients=[client for each in found for client in each.clients],
    )


# What may be asked of a device, and of one of its ports.
ON_DEVICE = frozenset({"restart", "name"})
ON_PORT = frozenset({"cycle", "power", "enabled", "vlan"})
ACTIONS = ON_DEVICE | ON_PORT
MAC = re.compile(r"^[0-9a-f]{2}(:[0-9a-f]{2}){5}$")


@dataclass
class Act:
    action: str
    mac: str
    port: int | None = None
    on: bool | None = None
    vlan: int | None = None
    name: str = ""


def _whole(value, lowest: int, highest: int) -> bool:
    return type(value) is int and lowest <= value <= highest


def asked(given) -> Act:
    """The action a request asks for, whole: a port for what is done to a port, and the name,
    state or VLAN the action sets."""
    if not isinstance(given, dict):
        raise Refused("equipment_invalid")
    action, mac = given.get("action"), given.get("mac")
    if action not in ACTIONS or not isinstance(mac, str) or not MAC.match(mac.lower()):
        raise Refused("equipment_invalid")
    act = Act(action=action, mac=mac.lower())
    if action in ON_PORT:
        if not _whole(given.get("port"), 1, 1024):
            raise Refused("equipment_invalid")
        act.port = given["port"]
    if action == "name":
        name = given.get("name")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 64:
            raise Refused("equipment_invalid")
        act.name = name.strip()
    if action in ("power", "enabled"):
        if not isinstance(given.get("on"), bool):
            raise Refused("equipment_invalid")
        act.on = given["on"]
    if action == "vlan":
        if not _whole(given.get("vlan"), 0, 4094):
            raise Refused("equipment_invalid")
        act.vlan = given["vlan"]
    return act


def carrying(device: Device, devices: list[Device]) -> set[int]:
    """The device's ports the site's own equipment hangs by: its port upward and those another
    switch or access point is on. Cutting one takes what is behind it out of the system's reach,
    this action's undoing with it."""
    below = {
        each.uplink[1]
        for each in devices
        if each.uplink and each.uplink[0] == device.mac and each.uplink[1] is not None
    }
    return below | ({device.upward} if device.upward is not None else set())


def ports(device: Device, devices: list[Device]) -> list[dict]:
    """The device's ports as the interface shows them, each telling whether it carries
    equipment."""
    held = carrying(device, devices)
    return [{**asdict(each), "carries": each.idx in held} for each in device.ports]


def _allowed(act: Act, reading: Reading) -> None:
    device = next((each for each in reading.devices if each.mac == act.mac), None)
    if device is None:
        raise Refused("equipment_gone")
    if act.action in ON_DEVICE:
        return
    port = next((each for each in device.ports if each.idx == act.port), None)
    if port is None:
        raise Refused("equipment_port")
    if act.action in ("cycle", "power") and port.power is None:
        raise Refused("equipment_unpowered")
    if act.action == "cycle" and not port.power:
        raise Refused("equipment_unpowered")
    turned_on = act.action in ("power", "enabled") and act.on
    if not turned_on and port.idx in carrying(device, reading.devices):
        raise Refused("equipment_carries")


async def acted(connector: Connector, act: Act, transport=None) -> None:
    """The action carried out by the connector's system, or refused: by the connector that
    cannot, for a device or port the system does not have, for a port that powers nothing, and
    for one the site's equipment hangs by."""
    vendor = _vendors()[connector.vendor]
    if act.action not in vendor.CAN:
        raise Refused("equipment_cannot")
    secret = sealed.opened(SEALED, connector.secret)
    if not secret:
        raise Refused("connector_secret_lost")
    _allowed(act, await vendor.read(connector, secret, transport))
    await vendor.act(connector, secret, act, transport)


SOURCE = "network_equipment"
WORDS = {
    "hr": {
        "connector_unreached": "Sustav za upravljanje opremom na {name} nije dostupan.",
        "connector_certificate": "Sustav na {name} pokazuje certifikat kojem se ne vjeruje.",
        "connector_secret": "Sustav na {name} odbija ključ.",
        "connector_secret_lost": "Ključ za {name} ne može se otvoriti; upišite ga ponovno.",
        "connector_foreign": "Na {name} ne odgovara očekivani sustav.",
        "offline": "{name} nije povezan.",
    },
    "en": {
        "connector_unreached": "The system managing the equipment at {name} cannot be reached.",
        "connector_certificate": "The system at {name} shows a certificate not trusted.",
        "connector_secret": "The system at {name} refuses the key.",
        "connector_secret_lost": "The key for {name} cannot be opened; enter it again.",
        "connector_foreign": "The system expected does not answer at {name}.",
        "offline": "{name} is not connected.",
    },
}


@database
def _all() -> tuple[list[Connector], list[int]]:
    from apps.health.faults import administrators

    return list(Connector.objects.all()), administrators()


async def faults():
    """What is wrong with the sites' connectors and the equipment they read, for `health`."""
    from apps.health.faults import Fault, Held

    connectors, told = await _all()
    readings = await asyncio.gather(*map(looked, connectors))
    found: list = []
    for connector, reading in zip(connectors, readings, strict=True):
        url = f"/computers/sites/{connector.site_id}"
        if reading is None:
            found.append(
                Fault(
                    key=str(connector.pk),
                    kind=connector.error,
                    users=told,
                    name=connector.address,
                    detail={"name": connector.address},
                    url=url,
                    grace=GRACE,
                )
            )
            found.append(Held(prefix=f"{connector.pk}/"))
            continue
        found.extend(
            Fault(
                key=f"{connector.pk}/{device.mac}",
                kind="offline",
                users=told,
                name=device.name,
                detail={"name": device.name},
                url=url,
                grace=GRACE,
            )
            for device in reading.devices
            if not device.online
        )
    return found
