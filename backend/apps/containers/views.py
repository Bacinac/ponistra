"""Docker on the servers of the network an administrator set up as locations (D55), and in the
guests of the machines a person manages (DT9): the host's containers, images, volumes and
networks, and the stacks among its folders. A view names a location by `pk`, a guest by `computer`
and `guest`. Each view waits on the host, so each is a coroutine; each that changes something asks
a fresh confirmation."""

import asyncio
import json
from collections.abc import AsyncIterator, Callable
from functools import partial
from urllib.parse import urlsplit

from django.conf import settings
from django.http import HttpResponse, JsonResponse, StreamingHttpResponse

from apps.access.models import Role
from apps.core.api import Refused, api, body
from apps.core.asyncdb import database
from apps.core.sealed import seal
from apps.health.models import Problem
from apps.locations import guests, sftp
from apps.locations import reach as locations
from apps.locations.models import Location
from apps.locations.remote import Failed, asked

from . import compose, course, doors, live, reach, stacks, titles
from .engine import Refusal, frames, part, path_of
from .models import Host, Title
from .stacks import when

CHANGES = ("POST", "DELETE")
KINDS = ("containers", "images", "volumes", "networks")
PRUNED = {
    "containers": ("/containers/prune", None),
    "images": ("/images/prune", {"dangling": ["false"]}),
    "volumes": ("/volumes/prune", {"all": ["true"]}),
    "networks": ("/networks/prune", None),
    "builder": ("/build/prune", None),
}
ACTIONS = ("start", "stop", "restart", "pause", "unpause", "kill")
# States `docker container prune` leaves alone.
LIVE = ("running", "paused", "restarting")
TAIL = 500
INFO = path_of("/info")
# How long one host may take to list its containers before it counts as unreachable.
ALL_WAIT = 20
MOST_TAIL = 10_000
# Docker's own networks, which are never removed.
BUILT_IN = {"bridge", "host", "none"}


Hostless = Callable[[str], bool]


def _refused(refused: Failed) -> JsonResponse:
    shown = {"error": refused.error}
    if message := getattr(refused, "message", ""):
        shown["detail"] = message
    return JsonResponse(shown, status=refused.status)


def answered(view):
    """What the daemon or compose said as it refused is shown to the administrator."""

    async def answering(request, *args, **kwargs):
        try:
            return await view(request, *args, **kwargs)
        except (Refusal, compose.StackFailed) as refused:
            return _refused(refused)

    answering.__name__ = view.__name__
    answering.__doc__ = view.__doc__
    return answering


def _host(where: dict) -> str:
    """The host as the pages name it."""
    return str(where["pk"]) if "pk" in where else f"{where['computer']}/{where['guest']}"


def _described(held: Host) -> dict:
    found = held.location
    return {
        "location": str(found.pk),
        "name": found.name,
        "address": f"{found.username}@{found.host}"
        + (f":{found.port}" if found.port != 22 else ""),
        "public_key": held.public_key,
        "authorized": reach.authorized(held.public_key),
    }


def _listed(user) -> dict:
    if not user.is_staff:
        raise Refused(403, "forbidden")
    roles = locations.roles(user)
    held = Host.objects.select_related("location").filter(location__in=roles)
    hosts = sorted((_described(each) for each in held), key=lambda each: each["name"].lower())
    taken = {each["location"] for each in hosts}
    candidates = Location.objects.filter(
        pk__in=[pk for pk, role in roles.items() if role == Role.OWN],
        kind=Location.Kind.SFTP,
    ).order_by("name")
    return {
        "hosts": hosts,
        "candidates": [
            {"id": str(each.pk), "name": each.name}
            for each in candidates
            if str(each.pk) not in taken
        ],
    }


def _made(user, pk) -> dict:
    if not user.is_staff:
        raise Refused(403, "forbidden")
    found, _ = locations.location(user, pk, Role.OWN)
    if found.kind != Location.Kind.SFTP:
        raise Refused(400, "docker_needs_sftp")
    if Host.objects.filter(location=found).exists():
        raise Refused(409, "docker_host_exists")
    installation = urlsplit(settings.PUBLIC_URL).hostname or "ponistra"
    secret, public = sftp.made_key(f"ponistra-docker@{installation}")
    held = Host.objects.create(
        location=found, secret=seal(reach.SEALED, secret), public_key=public, created_by=user
    )
    held.location = found
    return _described(held)


@api("GET", "POST", confirmed=CHANGES)
async def hosts(request):
    """The Docker hosts the administrator reaches, and the SFTP locations of theirs that may become
    one; a new one gets a key of its own, whose line the server's `authorized_keys` takes."""
    user = request.user
    if request.method == "GET":
        return JsonResponse(await database(_listed)(user))
    given = body(request).get("location")
    if not isinstance(given, str):
        raise Refused(400, "invalid_location")
    made = await database(_made)(user, given)
    live.followed()
    return JsonResponse(made, status=201)


def _forgotten(user, pk) -> None:
    reach.host(user, pk, Role.OWN).delete()


@api("GET", "DELETE", confirmed=CHANGES)
@answered
async def host(request, **where):
    """The host and its daemon's version, which tries the key; DELETE forgets a location's key,
    the location staying as it was."""
    if request.method == "DELETE":
        if "pk" not in where:
            raise Refused(405, "method_not_allowed")
        await database(_forgotten)(request.user, where["pk"])
        live.followed()
        return HttpResponse(status=204)
    docker = await reach.reached(request.user, where)
    engine = docker.engine
    version = await engine.get("/version")
    reach.answered(where)
    info = await engine.get("/info")
    held = course.course(_host(where))
    return JsonResponse(
        (_described(docker.held) if docker.held else docker.shown)
        | {
            "version": version.get("Version", ""),
            "api": version.get("ApiVersion", ""),
            "os": info.get("OperatingSystem", ""),
            "arch": version.get("Arch", ""),
            "cpus": info.get("NCPU"),
            "memory": info.get("MemTotal"),
            "containers": {
                "running": info.get("ContainersRunning", 0),
                "stopped": info.get("ContainersStopped", 0),
                "paused": info.get("ContainersPaused", 0),
            },
            "images": info.get("Images", 0),
            "disk": held and held.disk,
            "history": stacks.day(held),
        }
    )


def _image(found: dict, used: set[str]) -> dict:
    tags = [each for each in found.get("RepoTags") or [] if each != "<none>:<none>"]
    return {
        "id": found.get("Id", ""),
        "tags": tags,
        "size": found.get("Size"),
        "created": when(found.get("Created")),
        "used": found.get("Id", "") in used,
    }


def _volume(found: dict, used: set[str]) -> dict:
    labels = found.get("Labels") or {}
    return {
        "id": found.get("Name", ""),
        "name": found.get("Name", ""),
        "driver": found.get("Driver", ""),
        "created": when(found.get("CreatedAt")),
        "project": labels.get("com.docker.compose.project", ""),
        "used": found.get("Name", "") in used,
    }


def _network(found: dict, used: set[str]) -> dict:
    labels = found.get("Labels") or {}
    name = found.get("Name", "")
    return {
        "id": found.get("Id", ""),
        "name": name,
        "driver": found.get("Driver", ""),
        "scope": found.get("Scope", ""),
        "created": when(found.get("Created")),
        "project": labels.get("com.docker.compose.project", ""),
        "used": found.get("Id", "") in used or name in BUILT_IN,
        "built_in": name in BUILT_IN,
    }


def _reachable(user) -> list[tuple[dict, dict]]:
    """Every location the user may read Docker on, as the page names it and as `reached` takes
    it; an account that is no administrator reaches none."""
    if not user.is_staff:
        return []
    held = Host.objects.select_related("location").filter(location__in=locations.roles(user))
    return [
        ({"host": str(each.location_id), "name": each.location.name}, {"pk": each.location_id})
        for each in sorted(held, key=lambda each: each.location.name.lower())
    ]


def _guest(machine: dict, guest: dict) -> dict:
    return {
        "host": f"{machine['id']}/{guest['name']}",
        "name": f"{machine['name']} / {guest['title'] or guest['name']}",
        "computer": machine["id"],
        "guest": guest["name"],
    }


def _running(machines: list[dict]) -> list[tuple[dict, dict, Hostless]]:
    """The running guests of the machines, as `_reachable` gives locations, each with what tells
    by its error that it is no Docker host; one that told so since it started is left out."""
    return [
        (
            _guest(machine, guest),
            {"computer": machine["id"], "guest": guest["name"]},
            partial(
                reach.hostless, machine["id"], guest["name"], guest["recipe"], guest["started"]
            ),
        )
        for machine in machines
        for guest in machine["guests"]
        if guest["status"] == guests.RUNNING
        and not reach.without(machine["id"], guest["name"], guest["started"])
    ]


def _stopped(machines: list[dict], known: dict[str, tuple[str, str]]) -> list[dict]:
    """The machines' Docker hosts that do not run: `stopped`, or with an error where the guest
    went down by itself, which is a fault of its machine."""
    down = set(
        Problem.objects.filter(source="computers", kind="guest").values_list("key", flat=True)
    )
    return [
        shown
        | (
            {"error": "docker_guest_not_running"}
            if f"{machine['id']}/guest/{guest['name']}/" in down
            else {"stopped": True}
        )
        for machine in machines
        for guest in machine["guests"]
        if guest["status"] != guests.RUNNING and not guest["aside"]
        for shown in [_guest(machine, guest)]
        if guest["recipe"] == "docker" or shown["host"] in known
    ]


async def _held(
    user, shown: dict, where: dict, hostless: Hostless = lambda error: False
) -> dict | None:
    """One host's line: how many containers it has, the failed ones and what they all take, or
    why it gave none; None where `hostless` tells by the error that it is no Docker host."""
    try:
        async with asyncio.timeout(ALL_WAIT):
            engine = (await reach.reached(user, where)).engine
            async with engine.session() as read:
                found, info = await read([path_of("/containers/json", {"all": "true"}), INFO])
            given = await titles.given(course.daemon_of(info)[0])
            containers = titles.named(await stacks.shown(engine, found), given)
    except Refused as refused:
        if hostless(refused.error):
            return None
        message = getattr(refused, "message", "")
        return shown | {"error": refused.error} | ({"detail": message} if message else {})
    except OSError, TimeoutError:
        return shown | {"error": "location_unreachable"}
    return shown | {
        "daemon": course.daemon_of(info),
        "counts": stacks.counts(containers),
        "failed": [each for each in containers if each["failed"]],
        **stacks.glance(course.course(shown["host"])),
    }


def _once(found: list[dict], machines: list[dict], known: dict[str, tuple[str, str]]) -> list[dict]:
    """The hosts, a daemon reached both as a location and as a machine's guest once, as the guest,
    unless only the location answers. A location that does not answer is known by the daemon it
    last was, and is `stopped` where that was a guest its machine no longer has."""
    daemons = [each.pop("daemon", None) or known.get(each["host"]) for each in found]
    as_guest: dict = {}
    for each, daemon in zip(found, daemons, strict=True):
        if "guest" in each and "counts" not in as_guest.get(daemon, {}):
            as_guest[daemon] = each
    listing = tuple(f"{each['id']}/" for each in machines if "error" not in each)
    gone = {daemon for host, daemon in known.items() if host.startswith(listing)}
    kept = []
    for each, daemon in zip(found, daemons, strict=True):
        if "guest" not in each and daemon is not None:
            twin = as_guest.get(daemon)
            if twin and ("counts" in twin or "counts" not in each):
                continue
            if "counts" not in each and daemon in gone:
                each = {"host": each["host"], "name": each["name"], "stopped": True}
        kept.append(each)
    return kept


async def _doors(user, where: dict) -> doors.Doors:
    """Where each container is reached: a guest's at its address and the site's names for it."""
    if "guest" not in where:
        return lambda container: container
    return await doors.of_guest(user, where["computer"], where["guest"])


def _works(host: dict) -> bool:
    return "stopped" in host or ("counts" in host and not host["counts"]["failed"])


@api("GET")
async def everywhere(request):
    """Every Docker host the user reaches, the locations an administrator made one and the guests
    with Docker of the machines they manage, or only `computer`'s guests, each a line of what its
    containers take, all asked at once, those with a failure first. A host that cannot be reached
    is one entry with its error, a guest someone stopped one that says so."""
    user = request.user
    computer = request.GET.get("computer")
    asked = [] if computer else await database(_reachable)(user)
    machines = await guests.listed(user, computer)
    asked += _running(machines)
    found = [each for each in await asyncio.gather(*(_held(user, *each) for each in asked)) if each]
    known = await database(course.daemons)()
    found += await database(_stopped)(machines, known)
    return JsonResponse({"hosts": sorted(_once(found, machines, known), key=_works)})


@api("GET")
@answered
async def listed(request, kind, **where):
    """What the host holds of one kind: its containers by stack, or each image, volume or network
    with whether a container uses it."""
    if kind not in KINDS:
        raise Refused(404, "not_found")
    engine = (await reach.reached(request.user, where)).engine
    containers = await engine.get("/containers/json", all="true")
    if kind == "containers":
        given = await titles.given(await titles.daemon(engine, _host(where)))
        opened = await _doors(request.user, where)
        shown = [
            opened(each) for each in titles.named(await stacks.shown(engine, containers), given)
        ]
        stopped = sum(each.get("State") not in LIVE for each in containers)
        return JsonResponse(
            {
                "stacks": [
                    each | {"title": given.get((Title.Kind.STACK, each["name"]), "")}
                    for each in stacks.grouped(_host(where), containers, shown)
                ],
                "prunable": {"containers": stopped},
            }
        )
    if kind == "images":
        used = {each.get("ImageID", "") for each in containers}
        found = await engine.get("/images/json")
        shown = [_image(each, used) for each in found]
        cache = (await engine.get("/system/df", type="build-cache")).get("BuildCache") or []
        return JsonResponse(
            {
                "images": sorted(shown, key=lambda each: each["tags"] or ["~"]),
                "prunable": {
                    "images": sum(not each["used"] for each in shown),
                    "builder": sum(not each.get("InUse") for each in cache),
                },
            }
        )
    async with engine.session() as read:
        paths = [path_of(f"/containers/{part(each['Id'])}/json") for each in containers]
        details = [each for each in await read(paths) if each]
    if kind == "volumes":
        used = {
            mount.get("Name", "")
            for each in details
            for mount in each.get("Mounts") or []
            if mount.get("Type") == "volume"
        }
        found = (await engine.get("/volumes")).get("Volumes") or []
        shown = [_volume(each, used) for each in found]
        prunable = sum(not each["used"] for each in shown)
    else:
        used = {
            network.get("NetworkID", "")
            for each in details
            for network in ((each.get("NetworkSettings") or {}).get("Networks") or {}).values()
        }
        shown = [_network(each, used) for each in await engine.get("/networks")]
        prunable = sum(not (each["used"] or each["built_in"]) for each in shown)
    return JsonResponse(
        {kind: sorted(shown, key=lambda each: each["name"]), "prunable": {kind: prunable}}
    )


@api("GET", "DELETE", confirmed=CHANGES)
@answered
async def one(request, kind, ref, **where):
    """One container in full; DELETE removes a container (stopped), image, volume or network, as
    the daemon allows."""
    if kind not in KINDS or (request.method == "GET" and kind != "containers"):
        raise Refused(404, "not_found")
    if request.method == "GET":
        engine = (await reach.reached(request.user, where)).engine
        found = await engine.get(f"/containers/{part(ref)}/json")
        given = await titles.given(await titles.daemon(engine, _host(where)))
        [shown] = titles.named([stacks.detailed(_host(where), found)], given)
        return JsonResponse((await _doors(request.user, where))(shown))
    engine = (await reach.reached(request.user, where, Role.EDIT)).engine
    await engine.delete(f"/{kind}/{part(ref)}")
    return HttpResponse(status=204)


@api("PUT")
@answered
async def titled(request, **where):
    """The name people read of a stack or a container of the host, `""` for its own again."""
    engine = (await reach.reached(request.user, where, Role.EDIT)).engine
    said = body(request)
    await titles.give(
        await titles.daemon(engine, _host(where)),
        said.get("kind"),
        said.get("name"),
        said.get("title"),
    )
    return HttpResponse(status=204)


@api("POST", confirmed=CHANGES)
@answered
async def pruned(request, **where):
    """What nothing uses of one kind removed from the host, the same the lists mark unused: stopped
    containers, images and volumes (named ones too) no container holds, networks without one,
    the build cache."""
    kind = body(request).get("kind")
    if kind not in PRUNED:
        raise Refused(400, "invalid_kind")
    engine = (await reach.reached(request.user, where, Role.EDIT)).engine
    path, filters = PRUNED[kind]
    found = await engine.post(path, filters=filters and json.dumps(filters)) or {}
    removed = next(
        (
            found.get(key) or []
            for key in (
                "ContainersDeleted",
                "ImagesDeleted",
                "VolumesDeleted",
                "NetworksDeleted",
                "CachesDeleted",
            )
            if key in found
        ),
        [],
    )
    return JsonResponse({"removed": len(removed), "reclaimed": found.get("SpaceReclaimed", 0)})


@api("POST", confirmed=CHANGES)
@answered
async def environment(request, ref, **where):
    """The container's environment with its values, secrets among them."""
    engine = (await reach.reached(request.user, where, Role.EDIT)).engine
    found = await engine.get(f"/containers/{part(ref)}/json")
    answer = JsonResponse({"environment": stacks.environment(found)})
    answer["Cache-Control"] = "no-store"
    return answer


@api("POST", confirmed=CHANGES)
@answered
async def acted(request, ref, action, **where):
    """A container started, stopped, restarted, paused, resumed or killed."""
    if action not in ACTIONS:
        raise Refused(404, "not_found")
    engine = (await reach.reached(request.user, where, Role.EDIT)).engine
    await engine.post(f"/containers/{part(ref)}/{action}")
    return HttpResponse(status=204)


async def _logged(engine, ref: str, tail: int, tty: bool) -> AsyncIterator[bytes]:
    query = {
        "follow": "true",
        "stdout": "true",
        "stderr": "true",
        "tail": tail,
        "timestamps": "true",
    }
    async with engine.answer("GET", path_of(f"/containers/{part(ref)}/logs", query)) as (
        answer,
        _,
    ):
        left = b""
        try:
            async for data in answer.body():
                if tty:
                    yield data
                    continue
                found, left = frames(left + data)
                for _, text in found:
                    yield text
        except asyncio.IncompleteReadError, OSError:
            return


@api("GET")
@answered
async def logs(request, ref, **where):
    """The container's log as it is written, its last lines first, each after its time."""
    try:
        tail = min(int(request.GET.get("tail", TAIL)), MOST_TAIL)
    except ValueError:
        raise Refused(400, "invalid_tail") from None
    engine = (await reach.reached(request.user, where)).engine
    found = await engine.get(f"/containers/{part(ref)}/json")
    tty = bool((found.get("Config") or {}).get("Tty"))
    return StreamingHttpResponse(
        _logged(engine, ref, max(tail, 0), tty),
        content_type="text/plain; charset=utf-8",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


def _streamed(said: AsyncIterator[dict]) -> StreamingHttpResponse:
    async def sent():
        async for each in said:
            yield json.dumps(each).encode() + b"\n"

    return StreamingHttpResponse(
        sent(),
        content_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@api("GET", "POST", confirmed=CHANGES)
@answered
async def stacked(request, name, **where):
    """Whether bringing the stack of that name up would change it; POST runs one verb for it, its
    output streamed line by line as JSON."""
    needs = Role.EDIT if request.method == "POST" else Role.READ
    engine = (await reach.reached(request.user, where, needs)).engine
    if request.method == "GET":
        return JsonResponse({"changed": await stacks.pending(engine, name)})
    return _streamed(await stacks.ran(engine, name, body(request).get("verb")))


@api("GET", "POST", confirmed=("POST",))
@answered
async def stack(request, **where):
    """The folder as a stack: its compose file and its containers as compose finds them; POST
    runs compose there with one verb, its output streamed line by line as JSON."""
    verb = body(request).get("verb") if request.method == "POST" else None
    if request.method == "POST" and verb not in compose.VERBS:
        raise Refused(400, "invalid_verb")
    path = asked(request.GET.get("path"))
    docker = await reach.reached(
        request.user, where, Role.EDIT if request.method == "POST" else Role.READ
    )
    engine = docker.engine
    folder = docker.folder(path)
    if verb is not None:
        return _streamed(compose.ran(engine, folder, verb))
    remote = await docker.files()
    try:
        names = {each.name for each in await remote.listed(path) if each.kind == "file"}
    finally:
        await remote.close()
    file = next((each for each in compose.FILES if each in names), None)
    if file is None:
        return JsonResponse({"file": None, "containers": [], "said": [], "changed": None})
    containers, said, project = await compose.listed(engine, folder)
    reach.answered(where)
    changed = await stacks.changed(engine, folder, project)
    return JsonResponse({"file": file, "containers": containers, "said": said, "changed": changed})


# The routes of one Docker host after its own, a location's or a guest's.
ROUTES = {
    "": host,
    "/prune": pruned,
    "/titles": titled,
    "/stack": stack,
    "/stacks/<str:name>": stacked,
    "/containers/<str:ref>/logs": logs,
    "/containers/<str:ref>/environment": environment,
    "/containers/<str:ref>/<str:action>": acted,
    "/<str:kind>": listed,
    "/<str:kind>/<str:ref>": one,
}
