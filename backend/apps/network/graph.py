"""A site's network as a graph (MR1): the internet, the operator's gateway, the site's machines with
the floating addresses each holds, its segments, and what stands on each, the machines' guests,
the site's devices and the strangers its DHCP gave an address to. Drawn from the site's model and
what its machines answer now (ponistra-os `agent/API.md`: Network executor, Pair, guests), each
node with the worst fault its user is told of; the page only lays it out."""

import asyncio
import ipaddress
import json
import re
from dataclasses import replace
from datetime import datetime

from django.utils import timezone

from apps.computers import link
from apps.computers.models import Computer
from apps.containers import course
from apps.core.asyncdb import database
from apps.health.models import Problem

from . import equipment
from .models import Connector, Site

ASKED = ("/v1/netexec", "/v1/pair", "/v1/guests")
RANK = {"ok": 0, "warning": 1, "critical": 2}
# Where a fault of a machine or of a guest points (`computers.faults`, `containers.faults`).
MACHINE = re.compile(r"/computers/([0-9a-f-]{36})(?:/system)?")
GUEST = re.compile(
    r"/computers/(?:containers/)?([0-9a-f-]{36})/(?:guests/)?([A-Za-z0-9-]+)(?:/.*)?"
)
# A guest's own interfaces that are no address on the site: Docker's and Incus's bridges inside it.
INNER = ("docker", "br-", "veth", "lo", "incusbr", "virbr")


def _said(answer: tuple[int, str, bytes]):
    status, _, body = answer
    if status != 200:
        return None
    try:
        return json.loads(body)
    except ValueError:
        return None


async def _asked(computer: Computer, account: str) -> dict:
    answers = await asyncio.gather(
        *(link.requested(computer, "GET", path, account) for path in ASKED)
    )
    netexec, pair, guests = (_said(each) for each in answers)
    return {
        "netexec": netexec if isinstance(netexec, dict) else None,
        "pair": pair if isinstance(pair, dict) else None,
        "guests": guests if isinstance(guests, list) else None,
    }


@database
def _known(site: Site, user) -> tuple[dict[str, Computer], list[tuple[str, str]]]:
    ids = [each["computer"] for each in site.model.get("machines", [])]
    computers = {str(each.pk): each for each in Computer.objects.filter(pk__in=ids)}
    faults = list(
        Problem.objects.filter(users__contains=[user.pk], raised_at__isnull=False).values_list(
            "url", "severity"
        )
    )
    return computers, faults


@database
def _connectors(site: Site) -> list[Connector]:
    return list(Connector.objects.filter(site=site))


def _titled(device: dict) -> str:
    return device.get("title") or device["name"]


def _via(
    gear: dict[str, equipment.Device], mac: str, port: int | None = None, client=None
) -> dict | None:
    """The switch or access point something hangs on, and its port or Wi-Fi and signal."""
    above = gear.get(mac)
    if above is None:
        return None
    if client is not None and client.ssid:
        return {"name": above.name, "ssid": client.ssid, "signal": client.signal}
    return {"name": above.name, "port": port}


def _hung(gear: dict[str, equipment.Device], client) -> str | None:
    """The switch's or access point's node a client hangs on, where the site reads it."""
    return f"unifi:{client.via}" if client is not None and client.via in gear else None


def _worse(held: str, other: str) -> str:
    return other if RANK.get(other, 0) > RANK.get(held, 0) else held


def _faulted(faults: list[tuple[str, str]]) -> dict[str, str]:
    """The worst severity told of each machine (by its id) and guest (`<id>/<name>`)."""
    found: dict[str, str] = {}
    for url, severity in faults:
        if matched := MACHINE.fullmatch(url):
            key = matched[1]
        elif matched := GUEST.fullmatch(url):
            key = f"{matched[1]}/{matched[2]}"
        else:
            continue
        found[key] = _worse(found.get(key, "ok"), severity)
    return found


def _within(address: str, segments: list[dict]) -> dict | None:
    try:
        found = ipaddress.ip_address(address.split("/")[0])
    except ValueError:
        return None
    for segment in segments:
        if found in ipaddress.ip_network(segment["subnet"], strict=False):
            return segment
    return None


def _expired(lease: dict, now: datetime) -> bool:
    try:
        return datetime.fromisoformat(lease["expires"]) <= now
    except KeyError, TypeError, ValueError:
        return True


def _placed(graph: Graph, key: str, above: str | None, segment: str) -> None:
    """A device on the switch or access point it hangs on, or else in its segment; it tells the
    segment either way, which the page chooses by."""
    graph.nodes[key]["network"] = segment
    if above:
        graph.edge(above, key)
    else:
        graph.edge(f"segment:{segment}", key)


class Graph:
    def __init__(self) -> None:
        self.nodes: dict[str, dict] = {}
        self.edges: list[dict] = []

    def node(self, key: str, kind: str, name: str, **given) -> str:
        self.nodes.setdefault(key, {"id": key, "kind": kind, "name": name, "state": "ok"}).update(
            given
        )
        return key

    def reached(self, target: str) -> bool:
        return any(each["target"] == target for each in self.edges)

    def edge(self, source: str, target: str) -> None:
        self.edges.append({"id": f"{source}>{target}", "source": source, "target": target})


def _unsegmented(graph: Graph) -> None:
    """The wiring alone: segments leave the picture, and what stood in one only for want of a
    port or access point stands in one holder whose place is not known."""
    kept, moved = [], set()
    for each in graph.edges:
        source, target = each["source"], each["target"]
        if target.startswith("segment:"):
            continue
        if source.startswith("segment:"):
            moved.add(target)
            continue
        kept.append(each)
    graph.edges = kept
    for key in [each for each in graph.nodes if each.startswith("segment:")]:
        del graph.nodes[key]
    if moved:
        graph.node("unplaced", "unplaced", "")
        for key in sorted(moved, key=list(graph.nodes).index):
            graph.edge("unplaced", key)


async def drawn(site: Site, user, view: str = "physical") -> dict:
    """The site's graph as its machines tell it now; a machine off its link is drawn from the
    model alone, its guests and leases left out. Physical is the wiring as the site's equipment
    reads it, logical the segments and what stands in each; without equipment read, logical."""
    doc = site.model
    account = link.account(user)
    computers, faults = await _known(site, user)
    faulted = _faulted(faults)
    linked = [pk for pk in computers if link.connected(computers[pk])]
    connectors = await _connectors(site)
    reading, *answers = await asyncio.gather(
        equipment.site_read(connectors),
        *(_asked(computers[pk], account) for pk in linked),
    )
    said = dict(zip(linked, answers, strict=True))
    known = {device["mac"]: device for device in doc.get("devices", [])}
    gear = {
        each.mac: replace(each, name=_titled(known[each.mac])) if each.mac in known else each
        for each in (reading.devices if reading else [])
    }
    clients = {each.mac: each for each in reading.clients} if reading else {}
    segments = doc.get("segments", [])
    wired = bool(gear) and view == "physical"
    graph = Graph()
    internet = graph.node("internet", "internet", "")
    for segment in segments:
        graph.node(
            f"segment:{segment['name']}",
            "segment",
            segment["name"],
            vlan=segment["vlan"],
            subnet=segment["subnet"],
            addresses=[segment["gateway"]],
        )
    floating = doc.get("floating", [])
    routers = []
    for machine in doc.get("machines", []):
        pk = machine["computer"]
        computer = computers.get(pk)
        seen = next(
            (
                clients[each["mac"]]
                for each in doc.get("ports", [])
                if each["computer"] == pk and _hung(gear, clients.get(each["mac"]))
            ),
            None,
        )
        answers = said.get(pk, {})
        wan = next(
            (
                each
                for each in doc.get("ports", [])
                if each["computer"] == pk and each["role"] == "wan"
            ),
            None,
        )
        pair = answers.get("pair") or {}
        held = [each["address"] for each in pair.get("addresses") or [] if each.get("held")]
        key = graph.node(
            f"machine:{pk}",
            "machine",
            computer.title if computer else pk,
            url=f"/computers/{pk}",
            router=wan is not None,
            role=pair.get("role") or "",
            addresses=[each["addresses"][pk] for each in segments if each["addresses"].get(pk)],
            floating=held,
            state=(
                faulted.get(pk, "ok")
                if computer and pk in said
                else _worse("off", faulted.get(pk, "ok"))
            ),
        )
        if seen:
            graph.nodes[key]["via"] = _via(gear, seen.via, seen.port, seen)
        if wan is not None:
            routers.append(pk)
            state = (answers.get("netexec") or {}).get("wan") or {}
            gateway = state.get("gateway") or wan.get("gateway") or ""
            upstream = graph.node(
                f"upstream:{gateway}", "upstream", "", addresses=[gateway] if gateway else []
            )
            if not graph.reached(upstream):
                graph.edge(internet, upstream)
            graph.nodes[key]["wan"] = state.get("address") or wan.get("address") or ""
            graph.edge(upstream, key)
            if seen and wired:
                graph.edge(key, _hung(gear, seen))
        elif seen and wired:
            graph.edge(_hung(gear, seen), key)
        for segment in segments:
            if segment["addresses"].get(pk):
                at = f"segment:{segment['name']}"
                if wan is not None:
                    graph.edge(key, at)
                elif not (seen and wired):
                    graph.edge(at, key)
    outside = None
    if not routers:
        # Another router runs the site: what it is called is not known, only its address.
        lan = next((each for each in segments if each["vlan"] == 0), None)
        if lan is not None:
            outside = graph.node(
                f"upstream:{lan['gateway']}", "upstream", "", addresses=[lan["gateway"]]
            )
            graph.edge(internet, outside)
            graph.edge(outside, f"segment:{lan['name']}")
    for each in floating:
        if not any(each["address"] in node.get("floating", []) for node in graph.nodes.values()):
            target = f"segment:{each['segment']}" if each.get("segment") else None
            if target in graph.nodes:
                graph.nodes[target]["addresses"].append(each["address"])

    for each in gear.values():
        key = graph.node(
            f"unifi:{each.mac}",
            each.kind,
            each.name,
            model=each.model,
            mac=each.mac,
            addresses=[each.address] if each.address else [],
            state="ok" if each.online else "off",
            via=_via(gear, *each.uplink) if each.uplink else None,
            known=each.mac in known,
        )
        if not wired:
            on = _within(each.address, segments) if each.address else None
            if on is not None:
                graph.edge(f"segment:{on['name']}", key)
        elif each.uplink and each.uplink[0] in gear:
            graph.edge(f"unifi:{each.uplink[0]}", key)
    # A router the system does not see as a client hangs on the switch nothing else is above,
    # through that switch's own port upward when it is the only one; without routers, on its
    # segment.
    roots = [
        each for each in gear.values() if wired and not (each.uplink and each.uplink[0] in gear)
    ]
    unseen = [pk for pk in routers if "via" not in graph.nodes[f"machine:{pk}"]]
    upward = [each for each in roots if each.upward]
    for each in roots:
        key = f"unifi:{each.mac}"
        for pk in unseen or ([] if graph.reached(key) else routers):
            graph.edge(f"machine:{pk}", key)
            if len(unseen) == 1 and upward == [each]:
                graph.nodes[f"machine:{pk}"]["via"] = {"name": each.name, "port": each.upward}
        if not routers and outside:
            graph.edge(outside, key)

    taken = {
        address.split("/")[0]
        for node in graph.nodes.values()
        for address in node.get("addresses", []) + node.get("floating", [])
    }
    for pk, answers in said.items():
        for guest in answers["guests"] or []:
            if guest.get("replaced_at") or guest.get("standby_copy"):
                continue
            name = guest["name"]
            addresses = [
                each["address"].split("/")[0]
                for each in guest.get("addresses") or []
                if not str(each.get("interface", "")).startswith(INNER)
                and ":" not in each["address"]
            ]
            running = course.course(f"{pk}/{name}")
            sample = running.now() if running else None
            state = "ok" if guest.get("status") == "Running" else "off"
            key = graph.node(
                f"guest:{pk}/{name}",
                "guest",
                guest.get("title") or name,
                url=f"/computers/{pk}/guests/{name}",
                addresses=addresses,
                containers=len(sample.places) if sample else None,
                state=_worse(state, faulted.get(f"{pk}/{name}", "ok")),
            )
            taken.update(addresses)
            on = next(filter(None, (_within(each, segments) for each in addresses)), None)
            graph.nodes[key]["network"] = on["name"] if on else ""
            if wired:
                # Wired, a guest stands on its machine.
                graph.edge(f"machine:{pk}", key)
            else:
                graph.edge(f"segment:{on['name']}" if on else f"machine:{pk}", key)

    now = timezone.now()
    leases: dict[str, dict] = {}
    for answers in said.values():
        for lease in (answers["netexec"] or {}).get("leases") or []:
            # A fixed one is the configuration's, never a sign the device is there.
            if lease.get("fixed") or _expired(lease, now):
                continue
            held = leases.get(lease["mac"])
            if held is None or held["expires"] < lease["expires"]:
                leases[lease["mac"]] = lease
    for device in doc.get("devices", []):
        if device["mac"] in gear:
            leases.pop(device["mac"], None)
            continue
        lease = leases.pop(device["mac"], None)
        client = clients.pop(device["mac"], None)
        address = (
            device.get("address")
            or (lease or {}).get("address", "")
            or getattr(client, "address", "")
        )
        if lease or client:
            state = "ok"
        else:
            # Where the site's switches and access points are read, one they do not see is away.
            state = "unknown" if device.get("address") and reading is None else "unseen"
        key = graph.node(
            f"device:{device['mac']}",
            "device",
            _titled(device),
            mac=device["mac"],
            addresses=[address] if address else [],
            state=state,
            via=_via(gear, client.via, client.port, client) if client else None,
        )
        _placed(graph, key, _hung(gear, client) if wired else None, device["segment"])
    for mac, lease in sorted(leases.items(), key=lambda item: item[1]["address"]):
        if lease["address"] in taken:
            continue
        segment = f"segment:{lease['network']}"
        if segment not in graph.nodes:
            continue
        key = graph.node(
            f"stranger:{mac}",
            "stranger",
            lease.get("name") or "",
            mac=mac,
            segment=lease["network"],
            addresses=[lease["address"]],
            seen=lease["expires"],
        )
        client = clients.pop(mac, None)
        if client:
            graph.nodes[key]["via"] = _via(gear, client.via, client.port, client)
        _placed(graph, key, _hung(gear, client) if wired else None, lease["network"])
    for mac, client in sorted(clients.items(), key=lambda item: item[1].address):
        on = _within(client.address, segments) if client.address else None
        if on is None or client.address in taken or mac in gear:
            continue
        key = graph.node(
            f"stranger:{mac}",
            "stranger",
            client.name,
            mac=mac,
            segment=on["name"],
            addresses=[client.address],
            via=_via(gear, client.via, client.port, client),
        )
        _placed(graph, key, _hung(gear, client) if wired else None, on["name"])
    if wired:
        _unsegmented(graph)
    return {
        "view": "physical" if wired else "logical",
        "nodes": list(graph.nodes.values()),
        "edges": graph.edges,
        "connectors": [
            {"id": each.pk, "address": each.address, "error": each.error} for each in connectors
        ],
    }
