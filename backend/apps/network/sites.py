"""A site's network (N2), one document in Ponistra that every machine of the site makes its own
network and router of (ponistra-os `agent/API.md`, Site). `checked` is the document's shape and
everything that must hold of it; `machine_model` is what one machine is sent, the same document
with its revision, the machine's id, the machines' names and every target as an address.

Nothing is edited on a machine: a change goes to each linked machine at once, and each gets the
site again at every link, so one that was away catches up. A machine taken out of the site, or of
none, is told to forget it, and its network stays as it was."""

import asyncio
import base64
import copy
import ipaddress
import json
import logging
import re
import secrets
import uuid

from anyio import to_thread
from django.db import IntegrityError, transaction

from apps.computers import link, seat
from apps.computers.models import Computer, Manager
from apps.core import sealed
from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.journal import entries
from apps.journal.entries import Kind

from . import address as dns
from .models import Delivery, Site

log = logging.getLogger(__name__)

PATH = "/v1/site"
PROBE = "/v1/ingress/probe"
GUESTS = "/v1/guests"
# A guest's interfaces of its own bridges and containers, whose addresses are not on the site.
INNER = ("docker", "br-", "veth", "lo", "incusbr", "virbr")
SEALED = "network site tunnel"
PAIR = "network site pair"
# The first agent that knows `routed_elsewhere`: an older one ignores it and takes the site's whole
# network over.
ELSEWHERE = (0, 2, 108)
# The first agent that knows a WAN on a VLAN: an older one would run the whole port as its WAN.
WAN_VLAN = (0, 2, 188)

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
# The agent's own check of a health path: a path and a query, nothing read as a host or fragment.
HEALTH = re.compile(r"/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*(\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?")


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
    return _knows(computer, ELSEWHERE)


def _knows(computer: Computer, since: tuple[int, int, int]) -> bool:
    found = re.match(r"(\d+)\.(\d+)\.(\d+)", computer.agent)
    return found is not None and tuple(map(int, found.groups())) >= since


def _wan_on_vlan(model: dict, computer: Computer) -> bool:
    return any(
        each["role"] == "wan" and each.get("vlan") and each["computer"] == str(computer.pk)
        for each in model.get("ports", [])
    )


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
            if each.get("vlan"):
                port["vlan"] = _number(each.get("vlan"), "wan_vlan", mac, 1, 4094)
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


def _standby(each: dict, kind: str, devices: dict[str, dict], at: str) -> dict:
    """A web service's second target on the same port, taken only while the first fails the
    health path and it passes it."""
    if kind != "web" or not (each.get("standby") or each.get("health")):
        return {"standby": "", "health": ""}
    standby = _target(each.get("standby"), devices, "service_standby", at)
    health = _text(each.get("health"), "service_health", at, 200)
    if not HEALTH.fullmatch(health):
        raise Invalid("service_health", at)
    return {"standby": standby, "health": health}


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


def paired(site: Site | None) -> str:
    """The secret of the site's two routers, empty where there is none or the installation's
    secret key has changed since it was sealed."""
    if site is None or not site.pair:
        return ""
    return sealed.opened(PAIR, site.pair) or ""


def routers(model: dict) -> set[str]:
    """The site's machines with a WAN, as the agent counts its routers."""
    return {each["computer"] for each in model["ports"] if each["role"] == "wan"}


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
        if elsewhere and port["role"] == "wan":
            raise Invalid("elsewhere_wan", names[port["computer"]])
        if port["role"] == "wan" and port.get("vlan"):
            if not _knows(computers[port["computer"]], WAN_VLAN):
                raise Invalid("wan_vlan_agent", names[port["computer"]])
        elif port["mac"] in macs:
            raise Invalid("port_mac", port["mac"])
        else:
            macs.add(port["mac"])
        ports.append(port)
    for port in ports:
        if port["role"] != "wan" or not port.get("vlan") or port["mac"] not in macs:
            continue
        if not any(
            each["role"] == "trunk"
            and each["mac"] == port["mac"]
            and each["computer"] == port["computer"]
            for each in ports
        ):
            raise Invalid("port_mac", port["mac"])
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
        if port["role"] == "wan" and port.get("vlan") in vlans:
            raise Invalid("wan_vlan", port["mac"])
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
            "guest": each.get("guest") is True,
            "from_guest": each.get("from_guest") is True,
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
                **_standby(each, kind, devices, service_name),
            }
        )
        if services[-1]["standby"] == services[-1]["target"]:
            raise Invalid("service_standby", service_name)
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
    `ingress` block, where the site has services, and the secret of its two routers, the same
    for every machine, once it has one."""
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
            {
                key: value
                for key, value in each.items()
                if value != "" and key not in ("title", "guest", "from_guest")
            }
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
                **(
                    {
                        "standby": f"{address(each['standby'])}:{each['port']}",
                        "health": each["health"],
                    }
                    if each.get("standby")
                    else {}
                ),
            }
            for each in doc["services"]
        ],
        "forwards": [{**each, "target": address(each["target"])} for each in doc["forwards"]],
        "floating": doc["floating"],
        "witnesses": doc["witnesses"],
    }
    if published:
        model["ingress"] = published
    if pair_secret := paired(site):
        model["pair_secret"] = pair_secret
    return model


def candidates() -> dict[str, Computer]:
    """The computers a site may hold, by id."""
    return {str(each.pk): each for each in Computer.objects.filter(left_at__isnull=True)}


def refusal(status: int, answer: bytes) -> str:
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
    elif (site.model.get("routed_elsewhere") and not _knows_elsewhere(computer)) or (
        _wan_on_vlan(site.model, computer) and not _knows(computer, WAN_VLAN)
    ):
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
    error = refusal(status, answer)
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
        if await _sent(pk, again=False) != PROVING:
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


async def caught_up(pk) -> None:
    """On every link: the machine gets its site, or forgets one it no longer belongs to; a site
    whose devices the guests of its machines name anew is saved and sent to every machine."""
    state = await _state(pk)
    if state is not None and state[1] is not None and state[3]:
        try:
            if await kept(None, state[1].pk, None, state[3]) is not None:
                return
        except Invalid, Refused:
            log.exception("site %s: its devices could not be named after its guests", state[1].pk)
    await _sent(pk)


async def guests_changed(pk) -> None:
    """A guest of the machine had its NICs changed through Ponistra: the machine's site takes
    the addresses written into its guests now rather than at the machine's next link."""
    state = await _state(pk)
    if state is None or state[1] is None or not state[3]:
        return
    try:
        await kept(None, state[1].pk, None, state[3])
    except Invalid, Refused:
        log.exception("site %s: its guests' addresses could not be reserved", state[1].pk)


async def _sent(pk, again: bool = True) -> str:
    """The machine sent its site, or told to forget one: what came of it."""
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
def linked(given) -> list[Computer]:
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
    machines = await linked(given)
    for each in unsure:
        found = await probed(machines, _address_of(given, each), account)
        if not found.get("answers") or found.get("scheme") not in ("http", "https"):
            raise Invalid("service_unreached", str(each.get("name", "")))
        each["scheme"] = found["scheme"]


def addresses_of(guest: dict) -> list[str]:
    """A guest's IPv4 addresses on the site's network, as its machine lists them, those of its
    own bridges and containers left out."""
    return [
        each["address"].split("/")[0]
        for each in guest.get("addresses") or []
        if not str(each.get("interface", "")).startswith(INNER) and ":" not in each["address"]
    ]


def statics_of(guest: dict) -> list[dict]:
    """The addresses written into a guest for its NICs on the machine's LAN: each NIC's MAC, its
    VLAN there (0 untagged) and the address without its prefix."""
    found = []
    for nic in guest.get("nics") or []:
        if not isinstance(nic, dict) or nic.get("network") != "lan":
            continue
        ip = nic.get("ip")
        if not isinstance(ip, dict) or ip.get("mode") != "static":
            continue
        try:
            address = ipaddress.ip_interface(str(ip.get("address", ""))).ip
        except ValueError:
            continue
        mac = str(nic.get("mac", "")).lower()
        vlan = nic.get("vlan") or 0
        if address.version != 4 or not MAC.fullmatch(mac) or not isinstance(vlan, int):
            continue
        found.append({"mac": mac, "vlan": vlan, "address": str(address)})
    return found


async def guests_of(
    machines: list[Computer], account: str
) -> tuple[dict[str, dict], list[dict], bool]:
    """Each address of a guest of the machines, with the guest's name and title and whether it
    is the guest's first; the addresses written into the guests (`statics_of`), with the
    guest's name and title; and whether every machine answered. A replaced guest and a standby
    copy are left out."""
    found: dict[str, dict] = {}
    written: list[dict] = []
    whole = True
    for computer in machines:
        if not link.connected(computer) or seat.workstation(computer):
            whole = False
            continue
        status, _, answer = await link.requested(computer, "GET", GUESTS, account)
        try:
            listed = json.loads(answer) if status == 200 else None
        except ValueError:
            listed = None
        if not isinstance(listed, list):
            whole = False
            continue
        for guest in listed:
            if not isinstance(guest, dict) or guest.get("replaced_at") or guest.get("standby_copy"):
                continue
            name = str(guest.get("name", "")).lower()
            if not HOST.fullmatch(name):
                continue
            title = str(guest.get("title") or name)
            statics = statics_of(guest)
            written += [{"name": name, "title": title, **each} for each in statics]
            # A stopped guest lists no address, yet the one written into it stays its own.
            now = addresses_of(guest)
            held = now + [each["address"] for each in statics if each["address"] not in now]
            for at, each in enumerate(held):
                found.setdefault(each, {"name": name, "title": title, "first": at == 0})
    return found, written, whole


def _free_name(taken: set[str], *wanted: str) -> str:
    for each in wanted:
        name = each[:63].strip("-")
        if HOST.fullmatch(name) and name not in taken:
            return name
    at = 2
    while f"{wanted[0][:58]}-{at}" in taken:
        at += 1
    return f"{wanted[0][:58]}-{at}"


def reserved(given: dict, written: list[dict], whole: bool) -> list[str]:
    """The device of each address written into a guest on a segment whose DHCP the site runs,
    made from it: the NIC's MAC, the segment and the address, which a change of the site cannot
    move, so the site and the guest never differ; a device that held the address gives it up. A
    device made so whose NIC has no address written any more stays an ordinary device once
    every machine has answered. What changed, as `guest: address`."""
    if given.get("routed_elsewhere") is True:
        return []
    if not isinstance(given.get("devices"), list):
        given["devices"] = []
    devices = [each for each in given["devices"] if isinstance(each, dict)]
    segments = {
        each.get("vlan"): each for each in given.get("segments") or [] if isinstance(each, dict)
    }
    made: set[str] = set()
    changed = []
    for each in written:
        segment = segments.get(each["vlan"])
        if segment is None or not segment.get("dhcp"):
            continue
        try:
            inside = _host_in(each["address"], ipaddress.ip_network(str(segment.get("subnet"))))
        except ValueError:
            inside = False
        if not inside:
            log.error(
                "guest %s has %s written, outside segment %s",
                each["name"],
                each["address"],
                segment.get("name"),
            )
            continue
        device = next(
            (other for other in devices if str(other.get("mac", "")).lower() == each["mac"]), None
        )
        if device is None:
            taken = {str(other.get("name", "")).lower() for other in devices}
            device = {
                "name": _free_name(taken, each["name"], f"{each['name']}-{segment['name']}"),
                "title": each["title"],
                "everywhere": False,
            }
            given["devices"].append(device)
            devices.append(device)
        for other in devices:
            if other is not device and other.get("address") == each["address"]:
                log.warning(
                    "device %s gave %s up to guest %s",
                    other.get("name"),
                    each["address"],
                    each["name"],
                )
                other["address"] = ""
        now = {
            "mac": each["mac"],
            "segment": segment["name"],
            "address": each["address"],
            "from_guest": True,
        }
        if any(device.get(key) != value for key, value in now.items()):
            device.update(now)
            changed.append(f"{each['name']}: {each['address']}")
        made.add(each["mac"])
    if whole:
        for device in devices:
            if device.get("from_guest") and str(device.get("mac", "")).lower() not in made:
                device["from_guest"] = False
    return changed


def followed(given: dict, was: str, name: str) -> None:
    """Publications, forwards and DNS names that pointed at a device by its name `was` point at
    it by its new one."""
    for kind, key in (("services", "target"), ("forwards", "target"), ("names", "address")):
        for each in given.get(kind) or []:
            if isinstance(each, dict) and str(each.get(key, "")).lower() == was:
                each[key] = name


def named(given: dict, guests: dict[str, dict], whole: bool) -> list[str]:
    """Names each device at a guest's address after the guest, read from its machine and never
    typed: the guest's own name for the device already so named or at its first address, the
    guest's name and segment for its other legs. What pointed at a device by its name follows
    it. A device no guest holds is no guest's once every machine has answered. What changed,
    as `was → now`."""
    devices = [each for each in given.get("devices") or [] if isinstance(each, dict)]
    taken = {str(each.get("name", "")).lower() for each in devices}
    held = [
        (each, guests[each.get("address")]) for each in devices if each.get("address") in guests
    ]
    if whole:
        for each in devices:
            if each.get("address") not in guests:
                each["guest"] = False
    held.sort(
        key=lambda pair: (
            str(pair[0].get("name", "")).lower() != pair[1]["name"],
            not pair[1]["first"],
        )
    )
    owned: set[str] = set()
    changed = []
    for device, guest in held:
        name, title = guest["name"], guest["title"]
        if name in owned:
            segment = str(device.get("segment", ""))
            name, title = f"{name}-{segment}"[:63], f"{title} ({segment})"
        owned.add(guest["name"])
        device["guest"], device["title"] = True, title[:100]
        was = str(device.get("name", "")).lower()
        if was == name:
            continue
        if name in taken or not HOST.fullmatch(name):
            log.error(
                "device %s stands at guest %s, whose name %s is taken", was, guest["name"], name
            )
            continue
        taken.discard(was)
        taken.add(name)
        device["name"] = name
        followed(given, was, name)
        changed.append(f"{was} → {name}")
    return changed


def held(user, pk: int) -> Site:
    """The site, for an administrator, or nobody acting."""
    if user is not None and not user.is_staff:
        raise Refused(403, "forbidden")
    found = Site.objects.filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    return found


site_of = database(held)


@database
def _saved(
    user,
    pk: int | None,
    given: dict | None,
    guests: dict[str, dict],
    written: list[dict],
    whole: bool,
    revision: int | None = None,
) -> tuple[Site, list[str], bool]:
    """The site saved as given, or as it stands with its devices named after the guests: the
    site, the machines it held before and whether it changed. A site with a second router and
    no secret of the pair it can open gets one, which is a change by itself. The site is read
    under its lock, so a change of the guests' names never undoes another's save."""
    with transaction.atomic():
        found = None
        if pk is not None:
            found = Site.objects.select_for_update().filter(pk=pk).first()
            if found is None:
                raise Refused(404, "not_found")
            if revision is not None and found.revision != revision:
                raise Refused(409, "site_changed")
        before = [each["computer"] for each in found.model.get("machines", [])] if found else []
        if given is None:
            given = copy.deepcopy({"name": found.name, **found.model})
        fixed = reserved(given, written, whole) if isinstance(given, dict) else []
        renamed = named(given, guests, whole) if isinstance(given, dict) else []
        name, model = checked(given, candidates(), found)
        given_secret = secret(given)
        keyed = found.tunnel if found else b""
        if model["tunnel"] is None:
            keyed = b""
        elif given_secret and given_secret != unsealed(found):
            keyed = sealed.seal(SEALED, given_secret)
        pair = found.pair if found else b""
        if len(routers(model)) > 1 and not paired(found):
            pair = sealed.seal(PAIR, base64.b64encode(secrets.token_bytes(32)).decode())
        if found is None:
            found = Site(name=name, model=model, tunnel=keyed, pair=pair, changed_by=user)
        else:
            if (
                model == found.model
                and name == found.name
                and bytes(keyed) == bytes(found.tunnel)
                and bytes(pair) == bytes(found.pair)
            ):
                return found, before, False
            found.name, found.model, found.tunnel, found.pair = name, model, keyed, pair
            found.changed_by = user if user is not None else found.changed_by
            found.revision += 1
        try:
            with transaction.atomic():
                found.save()
        except IntegrityError:
            raise Refused(409, "site_name_taken") from None
        if renamed:
            log.info(
                "site %s: devices named after their guests: %s", found.name, ", ".join(renamed)
            )
        if fixed:
            log.info("site %s: guests' addresses reserved: %s", found.name, ", ".join(fixed))
    return found, before, True


async def kept(
    user,
    pk: int | None,
    given: dict | None,
    account: str,
    request=None,
    revision: int | None = None,
) -> Site | None:
    """Saves a site, the one way every change takes, the page's, an agent's and the guests'
    names': checked, its devices named after the guests of its machines, written in the
    journal, sent to its machines and its names pointed at its tunnel. Without `given`, only
    the guests' names, the site saved and sent only if they changed it: then None if not. With
    `revision`, only over that revision, else refused as `site_changed`."""
    if user is not None and not user.is_staff:
        raise Refused(403, "forbidden")
    if given is not None:
        await schemed(given, account)
    machines = await linked(given if given is not None else (await site_of(None, pk)).model)
    guests, written, whole = await guests_of(machines, account)
    found, before, changed = await _saved(user, pk, given, guests, written, whole, revision)
    if given is None and not changed:
        return None
    await database(entries.wrote)(
        Kind.SETTING_CHANGED,
        request=request,
        actor=user,
        setting="network_site",
        name=found.name,
        change="added" if pk is None else "changed",
    )
    await spread(found, before, account)
    soon(point(found))
    return found
