"""A site's network (N2), one document in Ponistra that every machine of the site makes its own
network and router of (ponistra-os `agent/API.md`, Site). `checked` is the document's shape and
everything that must hold of it; `machine_model` is what one machine is sent, the same document
with its revision, the machine's id, the machines' names and every target as an address.

Nothing is edited on a machine: a change goes to each linked machine at once, and each gets the
site again at every link, so one that was away catches up. A machine taken out of the site, or of
none, is told to forget it, and its network stays as it was."""

import asyncio
import ipaddress
import json
import logging
import re
import uuid

from anyio import to_thread

from apps.computers import link, seat
from apps.computers.models import Computer, Manager
from apps.core import sealed
from apps.core.asyncdb import database

from . import address as dns
from .models import Delivery, Site

log = logging.getLogger(__name__)

PATH = "/v1/site"
PROBE = "/v1/ingress/probe"
SEALED = "network site tunnel"
# The first agent that knows `routed_elsewhere`: an older one ignores it and takes the site's whole
# network over.
ELSEWHERE = (0, 2, 108)

ROLES = ("wan", "trunk", "access", "direct", "guest")
MODES = ("dhcp", "static")
TRUSTS = ("all", "internet")
KINDS = ("web", "ssh", "tcp")
REACHES = ("home", "outside", "both")
SCHEMES = ("", "http", "https")
FLOATS = ("ingress", "app", "token")
PROTOCOLS = ("tcp", "udp")

SEGMENT = re.compile(r"[a-z][a-z0-9-]{0,14}")
LABEL = re.compile(r"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
HOST = re.compile(r"[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?")
MAC = re.compile(r"[0-9a-f]{2}(:[0-9a-f]{2}){5}")
PORTS = re.compile(r"\d{1,5}(-\d{1,5})?")
ACCOUNT = re.compile(r"[0-9a-f]{32}")
SECRET = re.compile(r"[A-Za-z0-9+/=_-]{16,200}")
EMAIL = re.compile(r"[^@\s]{1,64}@[^@\s]{1,189}")


class Invalid(Exception):
    """What does not hold of the document: `problem` names it for the interface, `at` the
    item it is in, such as a segment's or device's name."""

    def __init__(self, problem: str, at: str = ""):
        super().__init__(problem)
        self.problem = problem
        self.at = at


def _text(given, problem: str, at: str = "", most: int = 253) -> str:
    if not isinstance(given, str) or len(given.strip()) > most:
        raise Invalid(problem, at)
    return given.strip()


def _domain(given, problem: str, at: str = "", empty: bool = False) -> str:
    value = _text(given, problem, at).lower().rstrip(".")
    if not value and empty:
        return ""
    if not value or not all(LABEL.fullmatch(each) for each in value.split(".")):
        raise Invalid(problem, at)
    return value


def _address(given, problem: str, at: str = "", empty: bool = False) -> str:
    if empty and given in (None, ""):
        return ""
    try:
        found = ipaddress.ip_address(_text(given, problem, at, 45))
    except ValueError:
        raise Invalid(problem, at) from None
    if found.version != 4 or found.is_unspecified:
        raise Invalid(problem, at)
    return str(found)


def _addresses(given, problem: str, at: str = "") -> list[str]:
    if given is None:
        return []
    if not isinstance(given, list) or len(given) > 8:
        raise Invalid(problem, at)
    return [_address(each, problem, at) for each in given]


def _number(given, problem: str, at: str, low: int, high: int) -> int:
    if type(given) is not int or not low <= given <= high:
        raise Invalid(problem, at)
    return given


def _choice(given, choices: tuple, problem: str, at: str = "") -> str:
    if given not in choices:
        raise Invalid(problem, at)
    return given


def _items(given, problem: str, most: int = 1000) -> list[dict]:
    if given is None:
        return []
    if (
        not isinstance(given, list)
        or len(given) > most
        or not all(isinstance(each, dict) for each in given)
    ):
        raise Invalid(problem)
    return given


def _host_in(address: str, network: ipaddress.IPv4Network) -> bool:
    found = ipaddress.ip_address(address)
    return found in network and found not in (network.network_address, network.broadcast_address)


def _knows_elsewhere(computer: Computer) -> bool:
    found = re.match(r"(\d+)\.(\d+)\.(\d+)", computer.agent)
    return found is not None and tuple(map(int, found.groups())) >= ELSEWHERE


def _machines(given, computers: dict[str, Computer], site: Site | None) -> list[dict]:
    machines, seen = [], set()
    for each in _items(given, "machine", 16):
        computer = str(each.get("computer", ""))
        found = computers.get(computer)
        if found is None or computer in seen or seat.workstation(found):
            raise Invalid("machine", found.name if found else computer)
        others = Site.objects.filter(model__machines__contains=[{"computer": computer}])
        if site is not None:
            others = others.exclude(pk=site.pk)
        if others.exists():
            raise Invalid("machine_elsewhere", found.name)
        seen.add(computer)
        machines.append(
            {
                "computer": computer,
                "priority": _number(each.get("priority", 100), "priority", found.name, 0, 255),
            }
        )
    return machines


def _port(each: dict, machines: set[str], names: dict[str, str]) -> dict:
    computer = str(each.get("computer", ""))
    if computer not in machines:
        raise Invalid("port_machine", computer)
    mac = _text(each.get("mac"), "port_mac", names[computer], 17).lower().replace("-", ":")
    if not MAC.fullmatch(mac):
        raise Invalid("port_mac", names[computer])
    port = {
        "computer": computer,
        "mac": mac,
        "role": _choice(each.get("role"), ROLES, "port_role", mac),
    }
    match port["role"]:
        case "access":
            port["vlan"] = _number(each.get("vlan", 0), "port_vlan", mac, 0, 4094)
        case "direct":
            port["address"] = _interface(each.get("address"), "direct_address", mac)
        case "wan":
            port["mode"] = _choice(each.get("mode"), MODES, "wan_mode", mac)
            if port["mode"] == "static":
                port["address"] = _interface(each.get("address"), "wan_address", mac)
                gateway = _address(each.get("gateway"), "wan_gateway", mac)
                inside = ipaddress.ip_interface(port["address"]).network
                if not _host_in(gateway, inside) or gateway == port["address"].split("/")[0]:
                    raise Invalid("wan_gateway", mac)
                port["gateway"] = gateway
                port["dns"] = _addresses(each.get("dns"), "wan_dns", mac)
                if not port["dns"]:
                    raise Invalid("wan_dns", mac)
    return port


def _interface(given, problem: str, at: str) -> str:
    try:
        found = ipaddress.ip_interface(_text(given, problem, at, 49))
    except ValueError:
        raise Invalid(problem, at) from None
    if (
        found.version != 4
        or not 8 <= found.network.prefixlen <= 30
        or found.ip in (found.network.network_address, found.network.broadcast_address)
    ):
        raise Invalid(problem, at)
    return str(found)


def _segment(each: dict, machines: set[str]) -> dict:
    name = _text(each.get("name"), "segment_name", "", 15)
    if not SEGMENT.fullmatch(name):
        raise Invalid("segment_name", name)
    try:
        subnet = ipaddress.ip_network(_text(each.get("subnet"), "subnet", name, 18))
    except ValueError:
        raise Invalid("subnet", name) from None
    if subnet.version != 4 or not 8 <= subnet.prefixlen <= 30:
        raise Invalid("subnet", name)
    gateway = _address(each.get("gateway"), "gateway", name)
    if not _host_in(gateway, subnet):
        raise Invalid("gateway", name)
    addresses = each.get("addresses") or {}
    if not isinstance(addresses, dict):
        raise Invalid("own_address", name)
    own = {}
    for computer, address in addresses.items():
        if computer not in machines:
            raise Invalid("own_address", name)
        own[computer] = _address(address, "own_address", name)
        if not _host_in(own[computer], subnet) or own[computer] == gateway:
            raise Invalid("own_address", name)
    if len(set(own.values())) != len(own):
        raise Invalid("own_address", name)
    segment = {
        "name": name,
        "vlan": _number(each.get("vlan", 0), "segment_vlan", name, 0, 4094),
        "subnet": str(subnet),
        "gateway": gateway,
        "addresses": own,
        "trust": _choice(each.get("trust"), TRUSTS, "trust", name),
        "dhcp": None,
    }
    if (dhcp := each.get("dhcp")) is not None:
        if not isinstance(dhcp, dict):
            raise Invalid("dhcp_range", name)
        first = _address(dhcp.get("from"), "dhcp_range", name)
        last = _address(dhcp.get("to"), "dhcp_range", name)
        low, high = ipaddress.ip_address(first), ipaddress.ip_address(last)
        if not (_host_in(first, subnet) and _host_in(last, subnet) and low <= high):
            raise Invalid("dhcp_range", name)
        if any(low <= ipaddress.ip_address(each) <= high for each in (gateway, *own.values())):
            raise Invalid("dhcp_range", name)
        segment["dhcp"] = {
            "from": first,
            "to": last,
            "lease_time": _number(
                dhcp.get("lease_time", 43200), "lease_time", name, 120, 7 * 24 * 3600
            ),
            "dns": _addresses(dhcp.get("dns"), "servers", name),
            "ntp": _addresses(dhcp.get("ntp"), "servers", name),
        }
    return segment


def _target(given, devices: dict[str, dict], problem: str, at: str) -> str:
    """The name of a device with a fixed address, given as either, so that it follows the
    device's address; or an address no device holds."""
    name = _text(given, problem, at, 63).lower()
    if name in devices:
        if not devices[name].get("address"):
            raise Invalid(problem, at)
        return name
    address = _address(name, problem, at)
    return next((key for key, each in devices.items() if each["address"] == address), address)


def _on_segment(each: dict, segments: dict[str, dict], problem: str) -> dict:
    address = _address(each.get("address"), problem)
    segment = each.get("segment") or ""
    if segment:
        if segment not in segments:
            raise Invalid("segment_ref", address)
        if not _host_in(address, ipaddress.ip_network(segments[segment]["subnet"])):
            raise Invalid(problem, address)
    return {"address": address, "segment": segment}


def unsealed(site: Site | None) -> str:
    """The secret of the site's tunnel, empty where there is none or the installation's secret
    key has changed since it was sealed."""
    if site is None or not site.tunnel:
        return ""
    return sealed.opened(SEALED, site.tunnel) or ""


def secret(given) -> str:
    """The tunnel's secret as the document gives it, empty where it keeps the one it has."""
    found = given.get("tunnel") if isinstance(given, dict) else None
    if not isinstance(found, dict) or found.get("tunnel_secret") in (None, ""):
        return ""
    return _text(found["tunnel_secret"], "tunnel_secret", "", 200)


def _tunnel(given, site: Site | None) -> dict | None:
    if given is None:
        return None
    if not isinstance(given, dict):
        raise Invalid("tunnel")
    tag = _text(given.get("account_tag"), "tunnel_account", "", 32).lower()
    if not ACCOUNT.fullmatch(tag):
        raise Invalid("tunnel_account")
    try:
        tunnel_id = str(uuid.UUID(_text(given.get("tunnel_id"), "tunnel_id", "", 36)))
    except ValueError:
        raise Invalid("tunnel_id") from None
    given_secret = secret({"tunnel": given})
    if given_secret and not SECRET.fullmatch(given_secret):
        raise Invalid("tunnel_secret")
    kept = site is not None and (site.model.get("tunnel") or {}).get("tunnel_id") == tunnel_id
    if not given_secret and not (kept and unsealed(site)):
        raise Invalid("tunnel_secret")
    return {"account_tag": tag, "tunnel_id": tunnel_id}


def _email(given) -> str:
    value = _text(given or "", "email", "", 254)
    if value and not EMAIL.fullmatch(value):
        raise Invalid("email")
    return value


def checked(given, computers: dict[str, Computer], site: Site | None = None) -> tuple[str, dict]:
    """The site's name and its document as given, in its one shape; `Invalid` for what does
    not hold. `computers` are those a site may hold, by id."""
    if not isinstance(given, dict):
        raise Invalid("name")
    name = _text(given.get("name"), "name", "", 150)
    if not name:
        raise Invalid("name")
    machines = _machines(given.get("machines"), computers, site)
    ids = {each["computer"] for each in machines}
    names = {each: computers[each].name for each in ids}
    elsewhere = given.get("routed_elsewhere") is True
    if elsewhere:
        if len(machines) > 2:
            raise Invalid("elsewhere_machines")
        for each in machines:
            if not _knows_elsewhere(computers[each["computer"]]):
                raise Invalid("elsewhere_agent", names[each["computer"]])
    ports, macs = [], set()
    for each in _items(given.get("ports"), "port_mac", 128):
        port = _port(each, ids, names)
        if port["mac"] in macs:
            raise Invalid("port_mac", port["mac"])
        if elsewhere and port["role"] == "wan":
            raise Invalid("elsewhere_wan", names[port["computer"]])
        macs.add(port["mac"])
        ports.append(port)
    for role in ("wan", "trunk"):
        for computer in ids:
            if (
                sum(1 for each in ports if each["computer"] == computer and each["role"] == role)
                > 1
            ):
                raise Invalid(f"port_{role}_twice", names[computer])
    segments: dict[str, dict] = {}
    vlans = set()
    for each in _items(given.get("segments"), "segment_name", 64):
        segment = _segment(each, ids)
        if segment["name"] in segments:
            raise Invalid("segment_name", segment["name"])
        if segment["vlan"] in vlans:
            raise Invalid("segment_vlan", segment["name"])
        net = ipaddress.ip_network(segment["subnet"])
        for other in segments.values():
            if net.overlaps(ipaddress.ip_network(other["subnet"])):
                raise Invalid("overlap", segment["name"])
        vlans.add(segment["vlan"])
        segments[segment["name"]] = segment
    if segments and 0 not in vlans:
        raise Invalid("no_lan")
    for port in ports:
        if port["role"] == "access" and port.get("vlan") and port["vlan"] not in vlans:
            raise Invalid("port_vlan", port["mac"])
    lan = next((each for each in segments.values() if each["vlan"] == 0), None)
    for computer in ids:
        mine = {each["role"] for each in ports if each["computer"] == computer}
        if "trunk" not in mine:
            raise Invalid("machine_trunk", names[computer])
        if lan is None or computer not in lan["addresses"]:
            raise Invalid("machine_lan_address", names[computer])
        if "wan" in mine:
            for segment in segments.values():
                if computer not in segment["addresses"]:
                    raise Invalid("router_address", f"{names[computer]}, {segment['name']}")
    devices: dict[str, dict] = {}
    device_macs = set()
    for each in _items(given.get("devices"), "device_name"):
        device_name = _text(each.get("name"), "device_name", "", 63).lower()
        if not HOST.fullmatch(device_name) or device_name in devices:
            raise Invalid("device_name", device_name)
        mac = _text(each.get("mac"), "device_mac", device_name, 17).lower().replace("-", ":")
        if not MAC.fullmatch(mac) or mac in device_macs:
            raise Invalid("device_mac", device_name)
        segment = segments.get(each.get("segment"))
        if segment is None:
            raise Invalid("device_segment", device_name)
        address = _address(each.get("address"), "device_address", device_name, empty=True)
        if address and not _host_in(address, ipaddress.ip_network(segment["subnet"])):
            raise Invalid("device_address", device_name)
        device_macs.add(mac)
        devices[device_name] = {
            "name": device_name,
            "title": _text(each.get("title") or "", "device_title", device_name, 100),
            "mac": mac,
            "segment": segment["name"],
            "address": address,
            "everywhere": each.get("everywhere") is True,
        }
    # One address, one holder: a device's fixed address is neither a gateway, a computer's own
    # address, another device's nor a floating one (a witness may well be a device).
    taken: dict[str, str] = {}
    for segment in segments.values():
        for held in (segment["gateway"], *segment["addresses"].values()):
            taken[held] = segment["name"]
    for device in devices.values():
        if device["address"]:
            if device["address"] in taken:
                raise Invalid("device_address", device["name"])
            taken[device["address"]] = device["name"]
    records = [
        {
            "name": _domain(each.get("name"), "record_name"),
            "address": _target(
                each.get("address"), devices, "record_address", str(each.get("name"))
            ),
        }
        for each in _items(given.get("names"), "record_name")
    ]
    blocked = given.get("blocked") or []
    if not isinstance(blocked, list) or len(blocked) > 1000:
        raise Invalid("blocked")
    blocked = [_domain(each, "blocked", str(each)) for each in blocked]
    zone = _domain(given.get("zone", ""), "zone", empty=True)
    tunnel = _tunnel(given.get("tunnel"), site)
    services, service_names = [], set()
    for each in _items(given.get("services"), "service_name", 500):
        service_name = _domain(each.get("name"), "service_name")
        if service_name in service_names:
            raise Invalid("service_name", service_name)
        if not zone or not (service_name == zone or service_name.endswith(f".{zone}")):
            raise Invalid("service_zone", service_name)
        service_names.add(service_name)
        kind = _choice(each.get("kind"), KINDS, "service_kind", service_name)
        reach = _choice(each.get("reach"), REACHES, "service_reach", service_name)
        if reach != "home" and tunnel is None:
            raise Invalid("service_tunnel", service_name)
        if kind == "web" and not dns.opened(dns.setting()):
            raise Invalid("service_token", service_name)
        services.append(
            {
                "name": service_name,
                "kind": kind,
                "target": _target(each.get("target"), devices, "service_target", service_name),
                "port": _number(each.get("port"), "service_port", service_name, 1, 65535),
                "scheme": (
                    _choice(each.get("scheme", ""), SCHEMES, "service_scheme", service_name)
                    if kind == "web"
                    else ""
                ),
                "reach": reach,
                "no_chunk": kind == "web" and each.get("no_chunk") is True,
            }
        )
    forwards = []
    for each in _items(given.get("forwards"), "forward_port", 200):
        port = _text(each.get("port"), "forward_port", "", 11)
        at = f"{each.get('protocol')}/{port}"
        if not PORTS.fullmatch(port) or any(not 1 <= int(p) <= 65535 for p in port.split("-")):
            raise Invalid("forward_port", at)
        forward = {
            "protocol": _choice(each.get("protocol"), PROTOCOLS, "forward_protocol", at),
            "port": port,
            "target": _target(each.get("target"), devices, "forward_target", at),
        }
        if each.get("target_port") is not None:
            if "-" in port:
                raise Invalid("forward_port", at)
            forward["target_port"] = _number(each.get("target_port"), "forward_port", at, 1, 65535)
        forwards.append(forward)
    floating = []
    for each in _items(given.get("floating"), "floating_address", 64):
        found = _on_segment(each, segments, "floating_address")
        found["role"] = _choice(each.get("role"), FLOATS, "floating_role", found["address"])
        if found["address"] in taken:
            raise Invalid("floating_address", found["address"])
        taken[found["address"]] = found["address"]
        if elsewhere and found["role"] == "token":
            raise Invalid("elsewhere_token", found["address"])
        floating.append(found)
    witnesses = [
        _on_segment(each, segments, "witness_address")
        for each in _items(given.get("witnesses"), "witness_address", 32)
    ]
    domain = _domain(given.get("domain"), "domain")
    return name, {
        "domain": domain,
        "zone": zone,
        "email": _email(given.get("email")),
        "tunnel": tunnel,
        "ipv6": given.get("ipv6") is True,
        "routed_elsewhere": elsewhere,
        "machines": machines,
        "ports": ports,
        "segments": list(segments.values()),
        "devices": list(devices.values()),
        "names": records,
        "blocked": blocked,
        "services": services,
        "forwards": forwards,
        "floating": floating,
        "witnesses": witnesses,
    }


def ingress(site: Site) -> dict | None:
    """What the site's services need to be published: the zone's token from `Dns`, the ACME contact
    and the tunnel with its secret opened; none where the site has no services."""
    doc = site.model
    if not doc.get("services"):
        return None
    block = {}
    if token := dns.opened(dns.setting()):
        block["token"] = token
    if doc.get("email"):
        block["email"] = doc["email"]
    if doc.get("tunnel") and (tunnel_secret := unsealed(site)):
        block["tunnel"] = {**doc["tunnel"], "tunnel_secret": tunnel_secret}
    return block or None


def machine_model(
    site: Site, computer: Computer, names: dict[str, str], published: dict | None = None
) -> dict:
    """What `computer` is sent of the site: the agent's `site.Model`, with `published`, the
    `ingress` block, where the site has services."""
    doc = site.model
    fixed = {each["name"]: each["address"] for each in doc["devices"] if each["address"]}

    def address(target: str) -> str:
        return fixed.get(target, target)

    def port(each: dict) -> dict:
        out = {key: value for key, value in each.items() if key != "computer"}
        return {"machine": each["computer"], **out}

    model = {
        "revision": site.revision,
        "machine": str(computer.pk),
        "site": {
            "name": site.name,
            "domain": doc["domain"],
            "zone": doc["zone"],
            "ipv6": doc["ipv6"],
            "routed_elsewhere": doc.get("routed_elsewhere", False),
        },
        "machines": [
            {
                "id": each["computer"],
                "name": names.get(each["computer"], ""),
                "priority": each["priority"],
            }
            for each in doc["machines"]
        ],
        "ports": [port(each) for each in doc["ports"]],
        "segments": doc["segments"],
        "devices": [
            {key: value for key, value in each.items() if value != "" and key != "title"}
            for each in doc["devices"]
        ],
        "names": [{**each, "address": address(each["address"])} for each in doc["names"]],
        "blocked": doc["blocked"],
        "services": [
            {
                "name": each["name"],
                "kind": each["kind"],
                "target": f"{address(each['target'])}:{each['port']}",
                "scheme": each["scheme"],
                "reach": each["reach"],
                "no_chunk": each["no_chunk"],
            }
            for each in doc["services"]
        ],
        "forwards": [{**each, "target": address(each["target"])} for each in doc["forwards"]],
        "floating": doc["floating"],
        "witnesses": doc["witnesses"],
    }
    if published:
        model["ingress"] = published
    return model


def candidates() -> dict[str, Computer]:
    """The computers a site may hold, by id."""
    return {str(each.pk): each for each in Computer.objects.filter(left_at__isnull=True)}


def _refused(status: int, answer: bytes) -> str:
    try:
        return json.loads(answer).get("error") or str(status)
    except ValueError, AttributeError:
        return str(status)


TOOK, AWAY, PROVING, REFUSED = "took", "away", "proving", "refused"
# How often, and how many times, a machine still proving the model before is asked again: its
# proof lasts 90 s.
AGAIN = 10
TRIES = 30
_again: dict[int, asyncio.Task] = {}


async def told(
    computer: Computer,
    site: Site | None,
    names: dict[str, str],
    account: str,
    published: dict | None = None,
) -> tuple[str, str]:
    """Sends the machine its site, or tells it to forget one: what came of it and what it was
    refused with. `away` while it is not linked, as it gets its site when it links; `proving`
    while it holds the model before on trial, refusing any other until that is proved."""
    if not link.connected(computer) or seat.workstation(computer):
        return AWAY, ""
    if site is None:
        status, _, answer = await link.requested(computer, "DELETE", PATH, account)
        ok = status in (200, 404)
    elif site.model.get("routed_elsewhere") and not _knows_elsewhere(computer):
        log.error("computer %s runs agent %s, too old for its site", computer.pk, computer.agent)
        return REFUSED, f"agent {computer.agent}"
    else:
        model = machine_model(site, computer, names, published)
        status, _, answer = await link.requested(computer, "PUT", PATH, account, model)
        ok = status == 202
    if ok:
        return TOOK, ""
    if status == 503:
        return AWAY, ""
    if status == 409 and await _proving(computer, account):
        return PROVING, ""
    error = _refused(status, answer)
    log.error("computer %s refused its site: %s", computer.pk, error)
    return REFUSED, error


async def _proving(computer: Computer, account: str) -> bool:
    status, _, answer = await link.requested(computer, "GET", PATH, account)
    try:
        return status == 200 and bool(json.loads(answer).get("proving"))
    except ValueError, AttributeError:
        return False


@database
def _noted(computer: Computer, site: Site | None, came: str, error: str) -> None:
    """Keeps what the machine holds of its site, or forgets its sites once it let go of them."""
    if site is None:
        if came == TOOK:
            member = Site.objects.filter(model__machines__contains=[{"computer": str(computer.pk)}])
            Delivery.objects.filter(computer=computer).exclude(site__in=member).delete()
        return
    held, _ = Delivery.objects.get_or_create(site=site, computer=computer)
    if came == TOOK:
        held.revision = max(held.revision, site.revision)
    held.error = error[:500] if came == REFUSED else ""
    held.save()


def _later(pk) -> None:
    """Sends the machine its site again, as it is then, once it has proved the model before."""
    running = _again.get(pk)
    if running is None or running.done():
        _again[pk] = asyncio.get_running_loop().create_task(_after_proof(pk))


async def _after_proof(pk) -> None:
    for _ in range(TRIES):
        await asyncio.sleep(AGAIN)
        if await caught_up(pk, again=False) != PROVING:
            return
    state = await _state(pk)
    if state is not None and state[1] is not None:
        await _noted(state[0], state[1], REFUSED, "the model before is still on trial")


def _account(computer: Computer) -> str:
    """Whom Ponistra sends a machine its site as when nobody acts: its longest-standing manager."""
    manager = (
        Manager.objects.filter(computer=computer, user__is_active=True)
        .select_related("user")
        .order_by("added_at")
        .first()
    )
    return link.account(manager.user) if manager else ""


@database
def _state(pk) -> tuple[Computer, Site | None, dict[str, str], str, dict | None] | None:
    found = Computer.objects.filter(pk=pk, left_at__isnull=True).first()
    if found is None or seat.workstation(found):
        return None
    site = Site.objects.filter(model__machines__contains=[{"computer": str(found.pk)}]).first()
    return found, site, _names(site), _account(found), ingress(site) if site else None


def _names(site: Site | None) -> dict[str, str]:
    if site is None:
        return {}
    ids = [each["computer"] for each in site.model.get("machines", [])]
    return {
        str(pk): name for pk, name in Computer.objects.filter(pk__in=ids).values_list("pk", "name")
    }


async def caught_up(pk, again: bool = True) -> str:
    """On every link: the machine gets its site, or forgets one it no longer belongs to; what
    came of it."""
    state = await _state(pk)
    if state is None:
        return TOOK
    found, site, names, account, published = state
    if not account:
        log.error("computer %s has no manager to send its site as", pk)
        await _noted(found, site, REFUSED, "no manager to send the site as")
        return REFUSED
    came, error = await told(found, site, names, account, published)
    await _noted(found, site, came, error)
    if came == PROVING and again:
        _later(found.pk)
    return came


@database
def _members(
    site: Site, before: list[str]
) -> tuple[list[Computer], list[Computer], dict[str, str], dict | None]:
    now = [each["computer"] for each in site.model.get("machines", [])]
    staying = list(Computer.objects.filter(pk__in=now, left_at__isnull=True))
    gone = list(
        Computer.objects.filter(
            pk__in=[each for each in before if each not in now], left_at__isnull=True
        )
    )
    return staying, gone, _names(site), ingress(site)


async def spread(site: Site, before: list[str], account: str) -> None:
    """The site sent to each of its linked machines, and forgotten by those taken out of it,
    what each holds kept in its `Delivery`; one still proving the model before is sent the
    site again once that is proved."""
    staying, gone, names, published = await _members(site, before)
    sent = await asyncio.gather(
        *(told(each, site, names, account, published) for each in staying),
        *(told(each, None, {}, account) for each in gone),
    )
    for each, (came, error) in zip([*staying, *gone], sent, strict=True):
        await _noted(each, site if each in staying else None, came, error)
        if came == PROVING:
            _later(each.pk)


@database
def _outside(site: Site) -> tuple[str, str, list[str]]:
    """The zone's token, the site's tunnel and the names of its services reached from outside."""
    doc = site.model
    names = [each["name"] for each in doc.get("services", []) if each["reach"] != "home"]
    token = dns.opened(dns.setting()) or ""
    return token, (doc.get("tunnel") or {}).get("tunnel_id", ""), names


_running: set[asyncio.Task] = set()


def soon(work) -> None:
    """Runs the work after the answer, held until it ends."""
    task = asyncio.get_running_loop().create_task(work)
    _running.add(task)
    task.add_done_callback(_running.discard)


async def point(site: Site) -> None:
    """Points the site's names at its tunnel, kept in `unpointed` for the page, which hears of it
    as a change: Cloudflare may take half a minute for them, too long for a save to wait."""
    left = await pointed(site)
    await database(lambda: Site.objects.filter(pk=site.pk).update(unpointed=left))()


async def pointed(site: Site) -> list[dict]:
    """Points each service reached from outside at the site's tunnel in the zone's DNS at
    Cloudflare, leaving a name that points elsewhere as it is: those not pointed, `elsewhere` or
    with what Cloudflare said."""
    token, tunnel_id, names = await _outside(site)
    if not names or not token or not tunnel_id:
        return []
    left = []
    for name in names:
        try:
            if await to_thread.run_sync(dns.tunnelled, token, name, tunnel_id) == "elsewhere":
                left.append({"name": name, "error": "elsewhere"})
        except OSError as failed:
            log.exception("site %s: %s could not be pointed at its tunnel", site.name, name)
            left.append({"name": name, "error": str(failed)})
    return left


async def probed(computers: list[Computer], target: str, account: str) -> dict:
    """What the first linked machine of those given finds of `target`, address:port: the agent's
    `answers` and `scheme`; `Invalid` where none is linked or none gave an answer."""
    for each in computers:
        if not link.connected(each) or seat.workstation(each):
            continue
        status, _, answer = await link.requested(each, "POST", PROBE, account, {"target": target})
        if status == 200:
            try:
                return json.loads(answer)
            except ValueError:
                continue
    raise Invalid("probe_unreached", target)


@database
def _linked(given) -> list[Computer]:
    wanted = given.get("machines") if isinstance(given, dict) else None
    ids = [str(each.get("computer", "")) for each in wanted or [] if isinstance(each, dict)]
    found = candidates()
    return [found[each] for each in ids if each in found]


def _address_of(given, target) -> str:
    """A service's target as address:port, a device's name being its address."""
    devices = {
        str(each.get("name", "")).strip().lower(): each.get("address")
        for each in given.get("devices") or []
        if isinstance(each, dict)
    }
    name = str(target.get("target", "")).strip().lower()
    return f"{devices.get(name) or name}:{target.get('port')}"


async def schemed(given, account: str) -> None:
    """Gives each web service of the document that has no scheme the one its target answers with,
    asked of the site's machines: `Invalid` where the target answers nothing."""
    if not isinstance(given, dict):
        return
    unsure = [
        each
        for each in given.get("services") or []
        if isinstance(each, dict) and each.get("kind") == "web" and not each.get("scheme")
    ]
    if not unsure:
        return
    machines = await _linked(given)
    for each in unsure:
        found = await probed(machines, _address_of(given, each), account)
        if not found.get("answers") or found.get("scheme") not in ("http", "https"):
            raise Invalid("service_unreached", str(each.get("name", "")))
        each["scheme"] = found["scheme"]
