"""A Docker host's containers as the pages show them (RC44): by the stack compose made them in,
each with what it takes, and one container with everything its record tells."""

import json
import posixpath
from collections import Counter
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from apps.core.api import Refused

from . import compose, course
from .course import Course, Taken
from .engine import Engine, Refusal, failed, judged, part, passing

PROJECT = "com.docker.compose.project"
SERVICE = "com.docker.compose.service"
FOLDER = "com.docker.compose.project.working_dir"
FILES = "com.docker.compose.project.config_files"
HASH = "com.docker.compose.config-hash"
ONEOFF = "com.docker.compose.oneoff"
# What compose reads in a folder by itself.
DEFAULT = {*compose.FILES} | {
    each.replace("compose.", "compose.override.") for each in compose.FILES
}
COMPOSED = ["up", "pull", "restart", "stop", "down"]
# What is done with a stack compose cannot be run for, container by container, with the state a
# container is in to be meant by it.
ONE_BY_ONE = {"start": False, "restart": True, "stop": True}

# The course beside a number, and the charts of a host or a container.
RECENT = 90, 45
DAY = 24 * 60, 240


def when(stamp) -> str | None:
    if isinstance(stamp, int | float) and stamp > 0:
        return datetime.fromtimestamp(stamp, UTC).isoformat()
    if isinstance(stamp, str) and stamp and not stamp.startswith("0001"):
        return stamp
    return None


def _ports(found: dict) -> list[str]:
    shown = set()
    for each in found.get("Ports") or []:
        if each.get("PublicPort"):
            address = each.get("IP") or "0.0.0.0"
            shown.add(f"{address}:{each['PublicPort']}->{each['PrivatePort']}/{each['Type']}")
    return sorted(shown)


def _opened(ports: list[dict]) -> list[dict]:
    """The ports Docker opens on the host for the container, as its list gives them, once each,
    with the address it binds, `""` for every address; what only the host itself reaches is left
    out."""
    opened: dict[tuple[int, str], str] = {}
    for each in ports:
        bound = each.get("IP") or ""
        if not each.get("PublicPort") or bound.startswith("127.") or bound == "::1":
            continue
        key = (each["PublicPort"], each.get("Type") or "tcp")
        everywhere = bound in ("", "0.0.0.0", "::")
        opened[key] = "" if everywhere or opened.get(key) == "" else bound
    return [
        {"port": port, "protocol": protocol, "bound": bound}
        for (port, protocol), bound in sorted(opened.items())
    ]


def _container(found: dict) -> dict:
    labels = found.get("Labels") or {}
    names = found.get("Names") or [""]
    return {
        "id": found.get("Id", ""),
        "name": names[0].lstrip("/"),
        "image": found.get("Image", ""),
        "state": found.get("State", ""),
        "status": found.get("Status", ""),
        "failed": not passing(found) and failed(found.get("State", ""), found.get("Status", "")),
        "passing": passing(found),
        "created": when(found.get("Created")),
        "project": labels.get(PROJECT, ""),
        "service": labels.get(SERVICE, ""),
        "ports": _ports(found),
        "opened": _opened(found.get("Ports") or []),
    }


async def shown(engine: Engine, found: list[dict]) -> list[dict]:
    """The host's containers as the pages list them, the failed ones first."""
    containers = await judged(engine, [_container(each) for each in found])
    return sorted(containers, key=lambda each: (not each["failed"], each["name"]))


def counts(containers: list[dict]) -> dict:
    containers = [each for each in containers if not each["passing"]]
    return {
        "total": len(containers),
        "running": sum(each["state"] == "running" for each in containers),
        "failed": sum(each["failed"] for each in containers),
    }


def _share(value: float, whole: float) -> float:
    return round(100 * value / whole, 1) if whole else 0


def _measures(given: Taken, held: Course) -> dict:
    """`cpu` in percent of the whole host, as it is everywhere on the pages."""
    return {
        "cpu": round(given.cpu / held.cpus, 1) if held.cpus else 0,
        "memory": round(given.memory),
        "receive": round(given.receive),
        "send": round(given.send),
        "read": round(given.read),
        "write": round(given.write),
    }


def _usage(held: Course | None, names: list[str]) -> dict | None:
    """What the containers take now and took lately; None while nothing tells."""
    now = held and held.now()
    if not now or not any(name in now.places for name in names):
        return None
    taken = _measures(now.taken(names), held)
    before = [_measures(each, held) for _, each in held.over(*RECENT, names)]
    return {
        "cpu": taken["cpu"],
        "memory": taken["memory"],
        "network": taken["receive"] + taken["send"],
        "history": {
            "cpu": [each["cpu"] for each in before],
            "memory": [each["memory"] for each in before],
        },
    }


def glance(held: Course | None) -> dict:
    """A host's line, as a server's line has it: the share of the processor its containers take,
    the memory they hold of what the host has in bytes, and the shares of both over the last
    while; what is not known is null."""
    now = held and held.now()
    if not now:
        return {"cpu": None, "memory": None, "network": None, "disk": None, "history": None}
    taken = now.taken()
    before = [each for _, each in held.over(*RECENT)]
    return {
        "cpu": _share(taken.cpu / 100, held.cpus),
        "memory": {"used": round(taken.memory), "total": held.memory},
        "network": round(taken.receive + taken.send),
        "disk": held.disk,
        "history": {
            "cpu": [_share(each.cpu / 100, held.cpus) for each in before],
            "memory": [_share(each.memory, held.memory) for each in before],
            "network": [round(each.receive + each.send) for each in before],
        },
    }


def day(held: Course | None, names: list[str] | None = None) -> list[dict]:
    """The last day of a host or of the named containers, for their charts."""
    if held is None:
        return []
    return [
        {"at": datetime.fromtimestamp(at, UTC).isoformat()} | _measures(each, held)
        for at, each in held.over(*DAY, names)
    ]


def _made_by(found: dict) -> str | None:
    """The folder compose makes the container again from by itself; None where it was given
    other files, or where compose did not make it."""
    labels = found.get("Labels") or {}
    folder = labels.get(FOLDER, "")
    files = [each for each in labels.get(FILES, "").split(",") if each]
    if not folder or not files:
        return None
    if any(posixpath.split(each)[0] != folder for each in files):
        return None
    return folder if all(posixpath.basename(each) in DEFAULT for each in files) else None


def composed(found: list[dict]) -> tuple[str | None, list[str]]:
    """The folder most of a stack's containers are made again from, and those that are not, which
    compose takes for orphans and removes as it brings the stack up."""
    folders = [_made_by(each) for each in found]
    folder, _ = Counter(folders).most_common(1)[0]
    if folder is None:
        return None, []
    return folder, sorted(
        each["Names"][0].lstrip("/")
        for each, made_by in zip(found, folders, strict=True)
        if made_by != folder
    )


def _grouped(found: list[dict]) -> dict[str, list[dict]]:
    groups: dict[str, list[dict]] = {}
    for each in found:
        groups.setdefault((each.get("Labels") or {}).get(PROJECT, ""), []).append(each)
    return groups


def grouped(host: str, found: list[dict], containers: list[dict]) -> list[dict]:
    """The containers by stack, those with a failure first and those outside any last."""
    held = course.course(host)
    stacks = []
    for name, records in _grouped(found).items():
        inside = [each for each in containers if each["project"] == name]
        folder, strays = composed(records) if name else (None, [])
        verbs = COMPOSED if folder else [*ONE_BY_ONE] if name else []
        stacks.append(
            {
                "name": name,
                "folder": folder,
                "strays": strays,
                "verbs": verbs,
                "counts": counts(inside),
                "usage": _usage(held, [each["name"] for each in inside]),
                "containers": [each | {"usage": _usage(held, [each["name"]])} for each in inside],
            }
        )
    return sorted(
        stacks, key=lambda each: (not each["counts"]["failed"], not each["name"], each["name"])
    )


async def _one_by_one(engine: Engine, found: list[dict], verb: str) -> AsyncIterator[dict]:
    status = 0
    for each in found:
        if (each["State"] == "running") is not ONE_BY_ONE[verb]:
            continue
        name = each["Names"][0].lstrip("/")
        try:
            await engine.post(f"/containers/{part(each['Id'])}/{verb}")
            yield {"line": name}
        except Refusal as refused:
            status = 1
            yield {"line": f"{name}: {refused.message}"}
    yield {"status": status}


async def ran(engine: Engine, name: str, verb: str) -> AsyncIterator[dict]:
    """The verb run for the stack of that name: by compose in the folder its containers name, or
    container by container where compose would not find the same stack."""
    found = _grouped(await engine.get("/containers/json", all="true")).get(name)
    if not name or not found:
        raise Refused(404, "docker_not_found")
    folder, _ = composed(found)
    if verb not in (COMPOSED if folder else ONE_BY_ONE):
        raise Refused(400, "invalid_verb")
    return compose.ran(engine, folder, verb) if folder else _one_by_one(engine, found, verb)


async def changed(engine: Engine, folder: str, project: str | None) -> bool | None:
    """Whether compose would change the stack as it brings it up, but for starting what is stopped:
    a service made from other files or environment than those it reads now, one without a container,
    a container of no service it knows, or one whose image name has moved on, which the daemon then
    lists by the image's id; None while the host cannot tell."""
    hashed = await compose.hashes(engine, folder)
    if hashed is None:
        return None
    found = []
    if project:
        found = await engine.get(
            "/containers/json", all="true", filters=json.dumps({"label": [f"{PROJECT}={project}"]})
        )
    made = set()
    for each in found:
        labels = each.get("Labels") or {}
        if labels.get(ONEOFF) == "True":
            continue
        service = labels.get(SERVICE, "")
        if hashed.get(service) != labels.get(HASH) or each.get("Image", "").startswith("sha256:"):
            return True
        made.add(service)
    return made != set(hashed)


async def pending(engine: Engine, name: str) -> bool | None:
    """Whether bringing the stack of that name up would change it; None where compose cannot be
    run for it, or the host cannot tell."""
    found = _grouped(await engine.get("/containers/json", all="true")).get(name)
    if not name or not found:
        raise Refused(404, "docker_not_found")
    folder, _ = composed(found)
    return await changed(engine, folder, name) if folder else None


def detailed(host: str, found: dict) -> dict:
    """One container's record in full, but for the values of its environment, which hold
    secrets and are given only to who confirmed themselves."""
    config, state = found.get("Config") or {}, found.get("State") or {}
    limits, network = found.get("HostConfig") or {}, found.get("NetworkSettings") or {}
    labels = config.get("Labels") or {}
    health = state.get("Health") or {}
    policy = limits.get("RestartPolicy") or {}
    checks = health.get("Log") or []
    name = found.get("Name", "").lstrip("/")
    held = course.course(host)
    status = state.get("Status", "")
    return {
        "id": found.get("Id", ""),
        "name": name,
        "image": config.get("Image", ""),
        "image_id": found.get("Image", ""),
        "state": status,
        "failed": status in ("restarting", "dead")
        or health.get("Status") == "unhealthy"
        or bool(state.get("OOMKilled"))
        or (status == "exited" and failed(status, f"Exited ({state.get('ExitCode', 0)})")),
        "project": labels.get(PROJECT, ""),
        "service": labels.get(SERVICE, ""),
        "folder": labels.get(FOLDER, ""),
        "created": when(found.get("Created")),
        "started": when(state.get("StartedAt")),
        "finished": None if status == "running" else when(state.get("FinishedAt")),
        "exit_code": state.get("ExitCode") if status in ("exited", "dead", "restarting") else None,
        "out_of_memory": bool(state.get("OOMKilled")),
        "error": state.get("Error", ""),
        "health": health.get("Status", ""),
        "health_said": checks[-1].get("Output", "").strip()[:2000] if checks else "",
        "restarts": found.get("RestartCount", 0),
        "restart_policy": policy.get("Name", ""),
        "command": [*(config.get("Entrypoint") or []), *(config.get("Cmd") or [])],
        "user": config.get("User", ""),
        "working_dir": config.get("WorkingDir", ""),
        "privileged": bool(limits.get("Privileged")),
        "memory_limit": limits.get("Memory") or None,
        "cpu_limit": (limits.get("NanoCpus") or 0) / 1e9 or None,
        "ports": [
            {
                "inside": inside,
                "outside": [f"{at['HostIp']}:{at['HostPort']}" for at in given or []],
            }
            for inside, given in sorted((network.get("Ports") or {}).items())
        ],
        "opened": _opened(
            [
                {"IP": at.get("HostIp"), "PublicPort": int(at.get("HostPort") or 0), "Type": kind}
                for inside, given in (network.get("Ports") or {}).items()
                for kind in [inside.partition("/")[2]]
                for at in given or []
            ]
        ),
        "network_mode": limits.get("NetworkMode", ""),
        "networks": [
            {"name": key, "address": each.get("IPAddress", "")}
            for key, each in sorted((network.get("Networks") or {}).items())
        ],
        "mounts": [
            {
                "kind": each.get("Type", ""),
                "source": each.get("Name") or each.get("Source", ""),
                "target": each.get("Destination", ""),
                "writable": bool(each.get("RW")),
            }
            for each in sorted(
                found.get("Mounts") or [], key=lambda each: each.get("Destination", "")
            )
        ],
        "environment": sorted(each.partition("=")[0] for each in config.get("Env") or []),
        "labels": dict(sorted(labels.items())),
        "usage": _usage(held, [name]),
        "history": day(held, [name]),
    }


def environment(found: dict) -> dict[str, str]:
    given = (found.get("Config") or {}).get("Env") or []
    return {name: value for name, _, value in (each.partition("=") for each in given)}
