#!/usr/bin/env -S python3 -I
"""Read a Linux server's installation settings. Send only the selected fields."""

import http.client
import ipaddress
import json
import re
import shutil
import socket
import subprocess
from pathlib import Path
from urllib.parse import urlsplit

DESTINATION = ""
BEARER = ""
KEY_TYPES = ()


def read(*args):
    return subprocess.check_output(args, text=True, timeout=15, stdin=subprocess.DEVNULL)


def wired(dev, root):
    port = root / dev
    if (port / "device").exists():
        return [dev]
    return [name for child in port.glob("lower_*") for name in wired(child.name[6:], root)]


def network(root, resolv):
    routes = json.loads(read("ip", "-j", "-4", "route", "show", "default"))
    if len(routes) != 1 or "gateway" not in routes[0]:
        raise ValueError("Expected one IPv4 default gateway")
    dev = routes[0]["dev"]
    ports = wired(dev, root)
    if len(ports) != 1:
        raise ValueError("Expected one physical uplink")
    if dev != ports[0] and (
        not (root / dev / "bridge").exists() or not (root / dev / ("lower_" + ports[0])).exists()
    ):
        raise ValueError("Tagged or aggregated management uplink requires manual setup")
    addresses = json.loads(read("ip", "-j", "-4", "address", "show", "dev", dev))[0]
    ips = [ip for ip in addresses["addr_info"] if ip["scope"] == "global"]
    if len(ips) != 1:
        raise ValueError("Expected one management address")
    dns = []
    for line in resolv.read_text().splitlines():
        fields = line.split()
        if fields[:1] == ["nameserver"] and len(fields) > 1:
            ip = ipaddress.ip_address(fields[1])
            if not ip.is_loopback and not ip.is_link_local:
                dns.append(str(ip))
    return {
        "interface": dev,
        "mac": (root / ports[0] / "address").read_text().strip(),
        "address": f"{ips[0]['local']}/{ips[0]['prefixlen']}",
        "dynamic": bool(
            ips[0].get("dynamic") or ips[0].get("valid_life_time", 2**32 - 1) != 2**32 - 1
        ),
        "gateway": routes[0]["gateway"],
        "dns": dns,
    }


def ethernet(root, interface):
    lan = wired(interface, root)[0]
    result = []
    for port in sorted(root.iterdir()):
        device = port / "device"
        if not device.exists() or (port / "wireless").exists() or (port / "phy80211").exists():
            continue
        pci = device.resolve().name
        if not re.fullmatch(r"[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]", pci):
            continue
        if (port / "type").read_text().strip() != "1":
            continue
        result.append(
            {
                "name": port.name,
                "pci": pci,
                "mac": (port / "address").read_text().strip(),
                "lan": port.name == lan,
                "unused": port.name != lan
                and not (port / "master").exists()
                and not any(port.glob("upper_*"))
                and not int((port / "flags").read_text().strip(), 16) & 1
                and not any(
                    i.get("addr_info")
                    for i in json.loads(read("ip", "-j", "address", "show", "dev", port.name))
                ),
            }
        )
    return result


def guests(root, links=None):
    results = []
    for path in sorted(root.glob("*/*.conf")):
        if not path.stem.isdigit() or path.parent.name not in ("lxc", "qemu-server"):
            continue
        item = {
            "id": path.stem,
            "kind": "lxc" if path.parent.name == "lxc" else "qemu",
            "name": "",
            "mounts": [],
        }
        for line in path.read_text().splitlines():
            if line.startswith("["):
                break
            key, _, value = line.partition(":")
            if key in ("hostname", "name"):
                item["name"] = value.strip()
            elif links is not None and re.fullmatch(r"net[0-9]+", key):
                options = dict(
                    field.split("=", 1) for field in value.strip().split(",") if "=" in field
                )
                mac = next(
                    (options[k] for k in ("hwaddr", "virtio", "e1000", "vmxnet3") if k in options),
                    "",
                )
                ip = options.get("ip", "").split("/")[0]
                if mac:
                    links.append((item, options.get("bridge"), options.get("tag"), mac, ip))
            elif re.fullmatch(r"mp[0-9]+", key):
                for field in value.split(","):
                    if field.startswith("mp=/"):
                        item["mounts"].append(field[3:])
        results.append(item)
    return results


def public_keys(path, key_types):
    if not path.exists():
        return []
    result = []
    for line in path.read_text().splitlines():
        fields = line.split()
        if len(fields) >= 2 and fields[0] in key_types:
            result.append(" ".join(fields[:2]))
    return sorted(set(result))


def mountpoints(path):
    mounts = set()
    for line in path.read_text().splitlines():
        target = line.split()[4]
        if target.split("/")[1] not in ("sys", "dev", "proc", "run") and not target.startswith(
            ("/var/lib/docker/", "/var/lib/containers/")
        ):
            mounts.add(target.replace(r"\040", " "))
    return sorted(mounts)


def neighbours(net, links, hosts):
    """Only observations already held by the source host, never a sweep of the subnet."""
    names = {}
    for line in hosts.read_text().splitlines():
        fields = line.partition("#")[0].split()
        if len(fields) >= 2:
            names[fields[0]] = fields[1]
    rows = []
    for guest, bridge, tag, mac, ip in links:
        if bridge != net["interface"] or tag:
            continue
        if ip and ip not in ("dhcp", "manual"):
            rows.append(
                {"name": guest["name"], "mac": mac.lower(), "address": ip, "source": "guest"}
            )
    known = {(r["mac"], r["address"]) for r in rows}
    for entry in json.loads(read("ip", "-j", "-4", "neigh", "show", "dev", net["interface"])):
        addr, mac = entry.get("dst"), entry.get("lladdr", "").lower()
        if not addr or not mac or (mac, addr) in known or addr == net["gateway"]:
            continue
        name = next(
            (
                guest["name"]
                for guest, bridge, tag, hw, _ in links
                if bridge == net["interface"] and not tag and hw.lower() == mac
            ),
            "",
        )
        rows.append(
            {
                "name": name or names.get(addr, ""),
                "mac": mac,
                "address": addr,
                "source": "neighbour",
            }
        )
    return rows


def inventory():
    links = []
    details = guests(Path("/etc/pve/local"), links)
    net = network(Path("/sys/class/net"), Path("/etc/resolv.conf"))
    disks = json.loads(read("lsblk", "-Jbd", "-o", "NAME,TYPE,MODEL,SERIAL,SIZE,RM,HOTPLUG,TRAN"))[
        "blockdevices"
    ]
    return {
        "version": 1,
        "hostname": socket.gethostname().split(".")[0],
        "network": net,
        "ethernet": ethernet(Path("/sys/class/net"), net["interface"]),
        "neighbours": neighbours(net, links, Path("/etc/hosts")),
        "disks": [
            {"serial": d["serial"], "model": d["model"] or d["name"], "size": d["size"]}
            for d in disks
            if d["type"] == "disk"
            and not d["rm"]
            and not d["hotplug"]
            and d["tran"] != "usb"
            and d["serial"]
            and d["size"] >= 64_000_000_000
        ],
        "guests": [g["id"] for g in details],
        "guest_details": details,
        "mounts": mountpoints(Path("/proc/self/mountinfo")),
        "ssh_key": public_keys(Path.home() / ".ssh/authorized_keys", KEY_TYPES),
        "serial_devices": sorted(p.name for p in Path("/dev/serial/by-id").glob("*")),
        "tpm": Path("/dev/tpmrm0").exists(),
        "datasets": read("zfs", "list", "-H", "-o", "name").splitlines()
        if shutil.which("zfs")
        else [],
        "vlans": sorted(
            link["linkinfo"]["info_data"]["id"]
            for link in json.loads(read("ip", "-j", "-d", "link", "show", "type", "vlan"))
        ),
    }


def deliver(data):
    target = urlsplit(DESTINATION)
    if target.scheme != "https" or not target.hostname or target.username or not BEARER:
        raise ValueError("Invalid inventory destination")
    connection = http.client.HTTPSConnection(target.hostname, target.port, timeout=30)
    try:
        connection.request(
            "POST",
            target.path,
            body=json.dumps(data).encode(),
            headers={"Authorization": "Bearer " + BEARER, "Content-Type": "application/json"},
        )
        response = connection.getresponse()
        if response.status != 201:
            raise RuntimeError(f"Inventory rejected (HTTP {response.status})")
    finally:
        connection.close()


if __name__ == "__main__":
    if DESTINATION:
        deliver(inventory())
        print("Inventory delivered")
    else:
        print(json.dumps(inventory(), indent=2))
