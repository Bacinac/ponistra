"""A server's report (`server.sh`) read and judged: the script sends what the server's own commands
print, in parts, and every share, threshold and verdict is made here. A part the server does not
have or could not read is None, never in order."""

import json
import math
import re
from collections.abc import Callable
from datetime import datetime, timedelta
from logging import getLogger

from apps.containers.engine import failed

log = getLogger(__name__)

# From these shares on a disk or the memory is a warning and then critical; one that is wrong
# already is right again only this much below.
DISK = (90, 95)
MEMORY = (90, 95)
EASED = 2
# How long each kind of fault holds before anyone is told.
GRACE = {
    "memory": timedelta(minutes=5),
    "unit": timedelta(minutes=2),
    "container": timedelta(minutes=2),
    "unread": timedelta(minutes=5),
}
# File systems that hold nothing of their own.
VIRTUAL = {"tmpfs", "devtmpfs", "overlay", "squashfs", "efivarfs", "ramfs", "iso9660", "fuse.lxcfs"}
# Interfaces whose traffic passes a real one too, or never leaves the server.
INNER = re.compile(
    r"lo$|veth|br-|docker|virbr|vmbr|fw(br|pr|ln)|tap|tun|wg|bond|ifb|cali|flannel|cni"
)
# Block devices that are no disk of their own or count another's traffic again.
NOT_DISKS = re.compile(r"(loop|ram|zram|dm-|md|sr|fd|nbd|zd)\d")
# /proc/diskstats counts in sectors of 512 bytes, whatever the disk's own.
SECTOR = 512
MARK = "#ponistra "


def parts(sent: str) -> dict[str, str | None]:
    """What each part printed, None for one whose command failed or whose end never came."""
    found: dict[str, str | None] = {}
    name, lines = "", []
    for line in sent.replace("\0", "").split("\n"):
        if not line.startswith(MARK):
            lines.append(line)
            continue
        said = line.removeprefix(MARK).strip()
        if said.startswith("="):
            if name:
                found[name] = "\n".join(lines).strip() if said == "= 0" else None
            name = ""
        else:
            name, lines = said, []
            found[name] = None
    return found


def _share(part: float, whole: float) -> float:
    return round(100 * part / whole, 1)


def _system(text: str) -> str:
    named = re.search(r'^PRETTY_NAME="?([^"\n]*)"?$', text, re.M)
    return named[1] if named else ""


def _cpu(text: str) -> dict:
    """The counters since the start, idle and all, and how many cores counted them."""
    lines = text.splitlines()
    # Guest time, after the first eight, is in user time already.
    counted = [int(each) for each in lines[0].split()[1:9]]
    return {"idle": counted[3] + counted[4], "all": sum(counted), "cores": len(lines) - 1}


def _meminfo(text: str) -> dict:
    pairs = re.findall(r"^(\w+):\s+(\d+) kB$", text, re.M)
    sizes = {name: int(size) * 1024 for name, size in pairs}
    return {"total": sizes["MemTotal"], "available": sizes["MemAvailable"]}


def _arc(text: str) -> int:
    """What ZFS's cache gives back when asked, which the kernel does not count as available."""
    sizes = dict(re.findall(r"^(size|c_min)\s+\d+\s+(\d+)$", text, re.M))
    return max(0, int(sizes["size"]) - int(sizes["c_min"]))


def _network(text: str) -> dict:
    """The bytes received and sent since the start over the interfaces that leave the server."""
    received = sent = 0
    for line in text.splitlines():
        name, colon, counted = line.partition(":")
        if colon and not INNER.match(name.strip()) and "." not in name:
            values = counted.split()
            received += int(values[0])
            sent += int(values[8])
    return {"received": received, "sent": sent}


def _io(text: str) -> dict:
    """The bytes read and written since the start by the whole disks; a partition (`sda1`,
    `nvme0n1p1`) is counted in its disk already."""
    devices = {}
    for line in text.splitlines():
        values = line.split()
        if len(values) >= 10 and not NOT_DISKS.match(values[2]):
            devices[values[2]] = (int(values[5]), int(values[9]))
    disks = [
        counted
        for name, counted in devices.items()
        if not any(re.fullmatch(rf"{re.escape(other)}p?\d+", name) for other in devices)
    ]
    return {
        "read": sum(read for read, _ in disks) * SECTOR,
        "written": sum(written for _, written in disks) * SECTOR,
    }


def _disks(text: str) -> list[dict]:
    found = []
    for line in text.splitlines()[1:]:
        _, kind, _, used, free, _, path = line.split(None, 6)
        size = int(used) + int(free)
        if kind not in VIRTUAL and size:
            # df counts in KiB.
            found.append(
                {
                    "name": path,
                    "kind": kind,
                    "used": int(used) * 1024,
                    "size": size * 1024,
                    "share": _share(int(used), size),
                }
            )
    return found


def _arrays(text: str) -> list[dict]:
    found = []
    for name, state, rest in re.findall(r"^(md\S+) : (\S+)(.*(?:\n[ \t]+.*)*)", text, re.M):
        members = re.search(r"\[([U_]+)\]", rest)
        whole = state == "active" and "(F)" not in rest and "_" not in (members or [""])[0]
        found.append({"name": name, "ok": whole, "state": members[0] if members else state})
    return found


def _pools(text: str) -> list[dict]:
    found = []
    for line in text.splitlines():
        name, size, used, health = line.split("\t")
        known = size.isdigit() and int(size) > 0 and used.isdigit()
        found.append(
            {
                "name": name,
                "used": int(used) if known else None,
                "size": int(size) if known else None,
                "share": _share(int(used), int(size)) if known else None,
                "ok": health == "ONLINE",
                "state": health,
            }
        )
    return found


def _units(text: str) -> list[str]:
    return [line.split()[0] for line in text.splitlines() if line.strip()]


def _usage(text: str) -> dict[str, tuple[float, int]]:
    """What each running container takes, by its name: percent of one core, and bytes. One that
    ended meanwhile has dashes."""
    taken = {}
    for line in filter(None, text.splitlines()):
        name, cpu, memory = line.split("|")
        if "--" not in cpu + memory:
            amount, unit = re.fullmatch(r"([\d.]+)([KMGT]i)?B", memory.split(" / ")[0]).groups()
            size = float(amount) * 1024 ** (" KMGT".index(unit[0]) if unit else 0)
            taken[name.removeprefix("/")] = float(cpu.removesuffix("%")), round(size)
    return taken


# How Compose names a container of `docker compose run`, a command someone waits on: no part of
# its stack, though it takes over its service's health check (as `engine.passing`).
PASSING = re.compile(r"-run-[0-9a-f]{12}$")


def _containers(text: str) -> list[dict]:
    found = []
    for line in filter(None, text.splitlines()):
        # An older script sends five fields, or seven before the one-off mark was told.
        fields = (line.split("|") + [None] * 3)[:8]
        name, state, code, killed, health, policy, stack, oneoff = fields
        if passing := PASSING.search(name) is not None:
            health = ""
        # Run by hand or by `docker compose run` without a policy to restart it, it ended because
        # its work did, whatever its code says of that work.
        alone = not stack or oneoff == "True"
        once = policy in ("", "no") and alone and state == "exited" and killed != "true"
        broken = (
            not passing
            and not once
            and (
                failed(state, f"Exited ({code})")
                or (state == "exited" and killed == "true")
                or (state == "running" and health == "unhealthy")
            )
        )
        found.append({"name": name.removeprefix("/"), "state": state, "failed": broken})
        if health == "unhealthy" and state == "running":
            found[-1]["state"] = health
    return sorted(found, key=lambda each: (not each["failed"], each["name"]))


def _rate(now: dict, before: dict, key: str) -> float | None:
    """How much a counter grew a second since the last report; none over a restart."""
    if now.get(key) is None or before.get(key) is None:
        return None
    if now["uptime"] is None or before.get("uptime") is None:
        return None
    passed, grown = now["uptime"] - before["uptime"], now[key] - before[key]
    return grown / passed if passed > 0 and grown >= 0 else None


def _gpus(said: str) -> list[dict]:
    def counters(values: object) -> bool:
        return isinstance(values, dict) and all(
            type(n) in (int, float) and math.isfinite(n) and n >= 0 for n in values.values()
        )

    try:
        cards = json.loads(said)
        if not isinstance(cards, list):
            raise ValueError("invalid GPU report")
        slots = set()
        for card in cards:
            if (
                not isinstance(card, dict)
                or not re.fullmatch(r"[a-f0-9]{4}:[a-f0-9]{2}:[a-f0-9]{2}[.][0-7]", card["pci"])
                or card["pci"] in slots
                or datetime.fromisoformat(card["at"]).tzinfo is None
                or not isinstance(card.get("model", ""), str)
                or not counters(card.get("total", {}))
                or not counters(card.get("observed", {}))
                or not isinstance(card["consumers"], list)
            ):
                raise ValueError("invalid GPU card")
            slots.add(card["pci"])
            for row in card["consumers"]:
                if (
                    not isinstance(row, dict)
                    or row["guest"] != ""
                    or not all(isinstance(row[k], str) for k in ("container", "name", "process"))
                    or not isinstance(row["shared"], bool)
                    or type(row["pid"]) is not int
                    or not 0 <= row["pid"] < 2**31
                    or not counters(row["values"])
                ):
                    raise ValueError("invalid GPU consumer")
    except (TypeError, RecursionError) as error:
        raise ValueError("invalid GPU report") from error
    return cards


def read(sent: str, before: dict) -> dict:
    """The report as the pages show it, with the counters the next one is measured against;
    `before` is the last one."""
    given = parts(sent)
    unread = [name for name, said in given.items() if said is None]

    def of[T](name: str, made: Callable[[str], T]) -> T | None:
        said = given.get(name)
        if said is None:
            return None
        try:
            return made(said)
        except (ArithmeticError, IndexError, KeyError, ValueError, AttributeError) as error:
            log.warning("a server's %s does not read: %r", name, error)
            unread.append(name)
            return None

    cpu = of("cpu", _cpu)
    counters = {
        "uptime": of("uptime", lambda said: float(said.split()[0])),
        "idle": cpu and cpu["idle"],
        "all": cpu and cpu["all"],
    }
    network, io = of("network", _network), of("io", _io)
    counters["received"] = network and network["received"]
    counters["sent"] = network and network["sent"]
    counters["network"] = network and network["received"] + network["sent"]
    counters["read"] = io and io["read"]
    counters["written"] = io and io["written"]
    was = before.get("counters", {})
    idle, spent = _rate(counters, was, "idle"), _rate(counters, was, "all")
    memory, arc = of("memory", _meminfo), of("arc", _arc)
    if memory and arc and given.get("container") == "none":
        # A container sees its host's cache, which its own memory does not hold.
        memory["available"] = min(memory["total"], memory["available"] + arc)
    disks, pools = of("disks", _disks), of("pools", _pools)
    if disks is not None and pools:
        # Datasets share their pool's space, which the pool tells.
        disks = [each for each in disks if each["kind"] != "zfs"]
    containers, usage = of("containers", _containers), of("usage", _usage) or {}
    for each in containers or []:
        share, size = usage.get(each["name"], (None, None))
        each["cpu"] = share / cpu["cores"] if share is not None and cpu else None
        each["memory"] = size
    return {
        "host": of("host", str),
        "system": of("system", _system),
        "kernel": of("kernel", str),
        "uptime": counters["uptime"],
        "load": of("load", lambda said: [float(each) for each in said.split()[:3]]),
        "cores": cpu and cpu["cores"],
        "cpu": _share(max(0, spent - idle), spent) if spent and idle is not None else None,
        "memory": memory and _share(memory["total"] - memory["available"], memory["total"]),
        "memory_used": memory and memory["total"] - memory["available"],
        "memory_total": memory and memory["total"],
        "network": _rate(counters, was, "network"),
        "receive": _rate(counters, was, "received"),
        "send": _rate(counters, was, "sent"),
        "read": _rate(counters, was, "read"),
        "write": _rate(counters, was, "written"),
        "disks": disks,
        "arrays": of("arrays", _arrays),
        "pools": pools,
        "units": of("units", _units),
        "restart": of("restart", lambda said: said == "yes"),
        "containers": containers,
        "gpus": of("gpus", _gpus),
        "version": of("version", int),
        "unread": sorted(set(unread)),
        "counters": counters,
    }


def _level(share: float | None, limits: tuple[int, int], before: dict | None) -> str | None:
    if share is None:
        return None
    was = before["severity"] if before else None
    warning, critical = limits
    if share >= critical - (EASED if was == "critical" else 0):
        return "critical"
    return "warning" if share >= warning - (EASED if was else 0) else None


def judged(report: dict, before: dict, now: datetime) -> dict:
    """What is wrong on the server by its key, each fault from when it was first reported. What a
    report could not read stays as the last one that could left it."""
    found: dict[str, dict] = {}

    def add(kind: str, name: str, severity: str | None, detail: str = "") -> None:
        key = f"{kind}:{name}"
        if severity:
            since = before[key]["since"] if key in before else now.isoformat()
            found[key] = {
                "kind": kind,
                "name": name,
                "severity": severity,
                "detail": detail,
                "since": since,
            }

    def level(kind: str, name: str, share: float | None, limits: tuple[int, int]) -> None:
        severity = _level(share, limits, before.get(f"{kind}:{name}"))
        add(kind, name, severity, "" if share is None else f"{round(share)} %")

    for each in [*(report["disks"] or []), *(report["pools"] or [])]:
        level("disk", each["name"], each["share"], DISK)
    level("memory", "", report["memory"], MEMORY)
    for each in [*(report["arrays"] or []), *(report["pools"] or [])]:
        add("array", each["name"], None if each["ok"] else "critical", each["state"])
    for each in report["units"] or []:
        add("unit", each, "warning")
    for each in report["containers"] or []:
        add("container", each["name"], "critical" if each["failed"] else None, each["state"])
    for each in report["unread"]:
        add("unread", each, "warning")
    sources = {
        "disk": ("disks", "pools"),
        "memory": ("memory",),
        "array": ("arrays", "pools"),
        "unit": ("units",),
        "container": ("containers",),
    }
    for key, fault in before.items():
        if set(sources.get(fault["kind"], ())) & set(report["unread"]):
            found.setdefault(key, fault)
    return found


def raised(faults: dict, now: datetime) -> dict:
    """The faults that held for their grace."""
    return {
        key: fault
        for key, fault in faults.items()
        if now - datetime.fromisoformat(fault["since"]) >= GRACE.get(fault["kind"], timedelta(0))
    }
