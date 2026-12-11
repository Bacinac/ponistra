"""A site's network as a graph (MR1): the internet, the operator's gateway, the site's machines with
the floating addresses each holds, its segments, and what stands on each, the machines' guests,
the site's devices and the strangers its DHCP gave an address to or its machines hear on the wire
(MR2). Drawn from the site's model and what its machines answer now (ponistra-os `agent/API.md`:
Network executor, Pair, guests, Neighbours), each
node with its state on the network, a machine's other faults left to its own page; the page only
lays it out."""

import asyncio
import ipaddress
import json
from dataclasses import replace
from datetime import datetime

from django.utils import timezone

from apps.computers import link, seat
from apps.computers.models import Computer
from apps.containers import course
from apps.core.asyncdb import database

from . import equipment, sites
from .models import Connector, Site

NEIGHBOURS = "/v1/neighbours"
ASKED = ("/v1/netexec", "/v1/pair", sites.GUESTS, NEIGHBOURS)
# What an agent older than a route answers for it.
OLDER = (404, 405)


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
    netexec, pair, guests, neighbours = (_said(each) for each in answers)
    return {
        "netexec": netexec if isinstance(netexec, dict) else None,
        "pair": pair if isinstance(pair, dict) else None,
        "guests": guests if isinstance(guests, list) else None,
        "neighbours": neighbours if isinstance(neighbours, dict) else None,
        # A workstation's agent carries no such route, whatever its age.
        "outdated": answers[-1][0] in OLDER and not seat.workstation(computer),
    }


@database
def _known(site: Site) -> dict[str, Computer]:
    ids = [each["computer"] for each in site.model.get("machines", [])]
    return {str(each.pk): each for each in Computer.objects.filter(pk__in=ids)}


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


def _when(text) -> datetime | None:
    try:
        return datetime.fromisoformat(text)
    except TypeError, ValueError:
        return None


def _heard(said: dict[str, dict], segments: list[dict]) -> dict[str, dict]:
    """Each MAC the machines' kernels hold as a neighbour on one of the site's segments: its
    addresses there, whether a kernel holds it now and when one last confirmed it. Of several
    links and machines, the one that holds it now, then the one that confirmed it last."""
    subnets = {each["name"]: each for each in segments}
    heard: dict[str, dict] = {}
    for answers in said.values():
        for each in (answers["neighbours"] or {}).get("neighbours") or []:
            seen = _when(each.get("seen_at"))
            segment = subnets.get(each.get("segment"))
            if seen is None or segment is None:
                continue
            addresses = [
                address
                for address in each.get("addresses") or []
                if _within(address, [segment]) is not None
            ]
            if not addresses:
                continue
            found = {
                "segment": segment["name"],
                "addresses": addresses,
                "live": each.get("state") != "gone",
                "seen": seen,
            }
            held = heard.get(each["mac"])
            if held is None or (held["live"], held["seen"]) < (found["live"], found["seen"]):
                heard[each["mac"]] = found
    return heard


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
    port or access point stands among the devices offline, or, on the network, where its place is
    not known (behind a switch no system reads)."""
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
    for key in sorted(moved, key=list(graph.nodes).index):
        holder = "offline" if graph.nodes[key]["state"] in ("off", "unseen") else "unplaced"
        graph.node(holder, holder, "")
        graph.edge(holder, key)


async def drawn(site: Site, user, view: str = "physical") -> dict:
    """The site's graph as its machines tell it now; a machine off its link is drawn from the
    model alone, its guests and leases left out. Physical is the wiring as the site's equipment
    reads it, logical the segments and what stands in each; without equipment read, logical."""
    doc = site.model
    account = link.account(user)
    computers = await _known(site)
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
            # The network's state alone: off its link, or fenced out of the pair.
            state=(
                "off"
                if not (computer and pk in said)
                else "warning"
                if pair.get("role") == "fenced"
                else "ok"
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
            connector=each.connector,
            can=each.can,
            ports=equipment.ports(each, list(gear.values())),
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
            addresses = sites.addresses_of(guest)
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
                state=state,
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
    heard = _heard(said, segments)
    own = {each["mac"] for each in doc.get("ports", []) if each.get("mac")}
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
        neighbour = heard.pop(device["mac"], None)
        address = (
            device.get("address")
            or (lease or {}).get("address", "")
            or getattr(client, "address", "")
            or (neighbour["addresses"][0] if neighbour else "")
        )
        # A lease outlives a guest deleted before it runs out, so where the site's equipment is
        # read, a lease tells nothing; a neighbour a kernel holds now is there either way.
        if client or (neighbour and neighbour["live"]) or (lease and reading is None):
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
        if neighbour:
            graph.nodes[key]["seen"] = neighbour["seen"].isoformat()
        _placed(graph, key, _hung(gear, client) if wired else None, device["segment"])
    named = {mac: lease.get("name") or "" for mac, lease in leases.items()}
    for mac, lease in sorted(leases.items(), key=lambda item: item[1]["address"]):
        if lease["address"] in taken or (reading is not None and mac not in clients):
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
        )
        neighbour = heard.pop(mac, None)
        if neighbour:
            graph.nodes[key]["seen"] = neighbour["seen"].isoformat()
        client = clients.pop(mac, None)
        if client:
            graph.nodes[key]["via"] = _via(gear, client.via, client.port, client)
        _placed(graph, key, _hung(gear, client) if wired else None, lease["network"])
    # One with an address of its own that never asks DHCP, or whose lease the site's equipment
    # does not bear out: a kernel holds it now, so it is there.
    for mac, neighbour in sorted(heard.items(), key=lambda item: item[1]["addresses"]):
        if (
            not neighbour["live"]
            or mac in own
            or mac in gear
            or taken.intersection(neighbour["addresses"])
        ):
            continue
        client = clients.pop(mac, None)
        key = graph.node(
            f"stranger:{mac}",
            "stranger",
            named.get(mac) or getattr(client, "name", ""),
            mac=mac,
            segment=neighbour["segment"],
            addresses=neighbour["addresses"][:1],
            seen=neighbour["seen"].isoformat(),
        )
        if client:
            graph.nodes[key]["via"] = _via(gear, client.via, client.port, client)
        _placed(graph, key, _hung(gear, client) if wired else None, neighbour["segment"])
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
        # The machines whose Ponistra OS is too old to tell their neighbours.
        "outdated": [pk for pk, answers in said.items() if answers["outdated"]],
        "connectors": [
            {"id": each.pk, "address": each.address, "error": each.error} for each in connectors
        ],
    }
