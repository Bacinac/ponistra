"""Network suggestions are never a Site. Only the site delivery path can reach a router."""

import ipaddress
import re
from collections import Counter

from django.http import HttpResponse, JsonResponse

from apps.core.api import Refused, api, body

from . import sites
from .models import RouterDraft


def ethernet(ports, mac):
    if not isinstance(ports, list) or len(ports) > 64:
        raise Refused(400, "invalid_inventory")
    result = []
    for port in ports:
        if not isinstance(port, dict):
            raise Refused(400, "invalid_inventory")
        name, pci, address = (port.get(k) for k in ("name", "pci", "mac"))
        lan, unused = port.get("lan"), port.get("unused")
        if (
            not isinstance(name, str)
            or not re.fullmatch(r"[A-Za-z0-9_.-]{1,15}", name)
            or not isinstance(pci, str)
            or not re.fullmatch(r"[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]", pci)
            or not isinstance(address, str)
            or not sites.MAC.fullmatch(address)
            or type(lan) is not bool
            or type(unused) is not bool
            or lan
            and (unused or address != mac)
            or any(p["name"] == name or lan and p["lan"] for p in result)
        ):
            raise Refused(400, "invalid_inventory")
        result.append(dict(name=name, pci=pci, mac=address, lan=lan, unused=unused))
    return result


def observations(rows):
    if not isinstance(rows, list) or len(rows) > 1000:
        raise Refused(400, "invalid_inventory")
    found = {}
    for row in rows:
        if not isinstance(row, dict):
            raise Refused(400, "invalid_inventory")
        name, mac, address, source = (row.get(k, "") for k in ("name", "mac", "address", "source"))
        if not all(isinstance(v, str) and v.isprintable() for v in (name, mac, address, source)):
            raise Refused(400, "invalid_inventory")
        mac = mac.lower().replace("-", ":")
        if (
            len(name) > 100
            or source not in ("guest", "neighbour", "host", "device", "service")
            or mac
            and (not sites.MAC.fullmatch(mac) or int(mac[:2], 16) & 1 or mac == "00:00:00:00:00:00")
        ):
            raise Refused(400, "invalid_inventory")
        try:
            ip = ipaddress.IPv4Address(address)
        except ValueError:
            raise Refused(400, "invalid_inventory") from None
        if ip.is_multicast or ip.is_unspecified or ip.is_loopback:
            raise Refused(400, "invalid_inventory")
        key = (address, mac)
        previous = found.get(key)
        if previous:
            if not previous["name"]:
                previous["name"] = name
            if source in ("guest", "host"):
                previous["source"] = source
        else:
            found[key] = {"name": name.strip(), "address": address, "mac": mac, "source": source}
    return list(found.values())


def free_range(net, occupied):
    # Work on the gaps between occupied addresses even for a /8.
    bounds = sorted(
        {int(net.network_address), int(net.broadcast_address)}
        | {int(ip) for ip in occupied if ip in net}
    )
    left, right = max(zip(bounds, bounds[1:], strict=False), key=lambda pair: pair[1] - pair[0])
    if right - left <= 1:
        return None
    return {
        "from": str(ipaddress.IPv4Address(left + 1)),
        "to": str(ipaddress.IPv4Address(right - 1)),
        "lease_time": 43200,
        "dns": [],
        "ntp": [],
    }


def checked(doc):
    if not isinstance(doc, dict):
        raise Refused(400, "invalid_inventory")
    # Never accept a machine, WAN port, tunnel, service or activation flag in a draft.
    fields = {
        k: doc[k] for k in ("name", "domain", "segments", "devices", "names", "blocked") if k in doc
    }
    fields["routed_elsewhere"] = True
    try:
        name, normalized = sites.checked(fields, {})
    except TypeError:
        raise Refused(400, "invalid_inventory") from None
    return {"name": name, **normalized}


def proposed(given):
    net = given.get("network")
    if not isinstance(net, dict):
        raise Refused(400, "invalid_inventory")
    try:
        host = ipaddress.IPv4Interface(str(net.get("address")))
        gateway = ipaddress.IPv4Address(str(net.get("gateway")))
    except ValueError:
        raise Refused(400, "invalid_inventory") from None
    if (
        not 8 <= host.network.prefixlen <= 30
        or host.ip == gateway
        or not sites._host_in(str(host.ip), host.network)
        or not sites._host_in(str(gateway), host.network)
    ):
        raise Refused(400, "invalid_inventory")
    vlans = given.get("vlans", [])
    if (
        not isinstance(vlans, list)
        or len(vlans) > 64
        or any(type(v) is not int or not 1 <= v <= 4094 for v in vlans)
    ):
        raise Refused(400, "invalid_inventory")
    hostname = given.get("hostname", "")
    own = {"name": hostname, "mac": net.get("mac", ""), "address": str(host.ip), "source": "host"}
    rows = observations(given.get("neighbours", []))
    rows = observations([own, *rows])
    lan = {
        "name": "lan",
        "vlan": 0,
        "subnet": str(host.network),
        "gateway": str(gateway),
        "trust": "all",
    }
    extra = sites._items(given.get("segments"), "segment_name", 63)
    segments = [lan]
    for item in extra:
        label = sites._text(item.get("name"), "segment_name", "", 15).lower()
        segments.append(
            {
                "name": label,
                "vlan": item.get("vlan"),
                "subnet": item.get("subnet"),
                "gateway": item.get("gateway"),
                "trust": "internet",
            }
        )
    model = checked(
        {
            "name": given.get("name") or hostname,
            "domain": given.get("domain") or "home.arpa",
            "segments": segments,
        }
    )
    addresses = Counter(row["address"] for row in rows)
    macs = Counter(row["mac"] for row in rows)
    names = set()
    occupied = {ipaddress.IPv4Address(row["address"]) for row in rows}
    gateways = {s["gateway"] for s in model["segments"]}
    occupied.update(ipaddress.IPv4Address(ip) for ip in gateways)
    for segment in model["segments"]:
        network = ipaddress.IPv4Network(segment["subnet"])
        segment["dhcp"] = free_range(network, occupied)
        for row in rows:
            mac, addr = row["mac"], row["address"]
            if not sites._host_in(addr, network) or not mac or addr in gateways:
                continue
            if addresses[addr] > 1 or macs[mac] > 1:
                continue
            name = re.sub("[^a-z0-9-]+", "-", row["name"].lower().split(".")[0])[:63].strip("-")
            if not name or name in names:
                name = "device-" + mac.replace(":", "")
                while name in names:
                    name = "x" + name
            names.add(name)
            model["devices"].append(
                {
                    "name": name,
                    "title": row["name"],
                    "mac": mac,
                    "address": addr,
                    "segment": segment["name"],
                }
            )
    return checked(model), {
        "rows": rows,
        "vlans": sorted(set(vlans)),
        "ethernet": ethernet(given.get("ethernet", []), own["mac"]),
    }


def shown(draft):
    doc, seen = draft.model, draft.observations
    devices = {d["mac"]: d for d in doc["devices"]}
    assigned = {d["address"] for d in doc["devices"]}
    networks = [(s, ipaddress.IPv4Network(s["subnet"])) for s in doc["segments"]]
    review = []
    for row in seen["rows"]:
        ip = row["address"]
        segment = next((s for s, n in networks if sites._host_in(ip, n)), None)
        known = devices.get(row["mac"])
        if not segment:
            problem = "outside"
        elif ip == segment["gateway"]:
            problem = "gateway"
        elif not row["mac"]:
            if ip in assigned:
                continue
            problem = "noMac"
        elif not known or known["address"] != ip:
            problem = "conflict"
        elif not row["name"] and known["name"].startswith("device-"):
            problem = "noName"
        else:
            continue
        review.append({**row, "problem": problem})
    ports = seen.get("ethernet", [])
    lan = next((p for p in ports if p["lan"]), None)
    spare = [p for p in ports if p["unused"]]
    wan = (
        spare[0]
        if lan and len(spare) == 1 and len({p["pci"] for p in ports}) == len(ports)
        else None
    )
    return {
        "ethernet": ports,
        "wan": wan["pci"] if wan else None,
        "id": draft.pk,
        "revision": draft.revision,
        "model": doc,
        "review": review,
        "vlans": sorted(set(seen["vlans"]) - {s["vlan"] for s, _ in networks}),
        "observations": seen["rows"],
    }


@api("GET", "POST", "PUT", "DELETE")
def drafts(request, pk=None):
    if not request.user.is_staff:
        raise Refused(403, "forbidden")
    owned = RouterDraft.objects.filter(owner=request.user)
    if request.method == "GET":
        if pk is None:
            return JsonResponse(
                {"drafts": [{"id": d.pk, "name": d.model["name"]} for d in owned.order_by("-pk")]}
            )
        draft = owned.filter(pk=pk).first()
        if not draft:
            raise Refused(404, "not_found")
        return JsonResponse(shown(draft))
    data = body(request)
    try:
        if request.method == "POST" and pk is None:
            if set(data) == {"name"}:
                model = checked({"name": data["name"], "domain": "home.arpa"})
                seen = {"rows": [], "vlans": []}
            else:
                model, seen = proposed(data)
            draft = owned.create(owner=request.user, model=model, observations=seen)
            return JsonResponse(shown(draft), status=201)
        if pk is None or request.method == "POST":
            raise Refused(405, "method_not_allowed")
        revision = data.get("revision")
        if type(revision) is not int:
            raise Refused(400, "invalid_inventory")
        target = owned.filter(pk=pk, revision=revision)
        if request.method == "DELETE":
            if not target.delete()[0]:
                raise Refused(409, "draft_changed")
            return HttpResponse(status=204)
        model = checked(data.get("model"))
        if not target.update(model=model, revision=revision + 1):
            raise Refused(409, "draft_changed")
        return JsonResponse(shown(owned.get(pk=pk)))
    except sites.Invalid as error:
        return JsonResponse({"error": f"site_{error.problem}", "detail": error.at}, status=400)
