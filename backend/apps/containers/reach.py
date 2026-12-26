"""Which Docker hosts a person reaches: the locations an administrator made one, with the line for
the server's `authorized_keys`, and the guests of the machines they manage, whose Docker comes over
the machine's link (DT9)."""

import uuid
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

from apps.access.models import Role
from apps.computers import link, streams
from apps.computers.models import Computer
from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.core.sealed import opened
from apps.locations import guests
from apps.locations import reach as locations
from apps.locations.models import Location
from apps.locations.remote import Failed, Remote
from apps.locations.sftp import Target
from apps.network.models import Tunnel

from . import compose
from .engine import DIAL, FAILURES, Carried, Engine, Process, Stream
from .models import Host

SEALED = "docker_host"

# The command the host's sshd forces on Ponistra's key, whatever it asked: the Engine API, or
# `docker compose` with one of a few verbs in a stack's folder, its output and errors as one stream.
# The folder follows ` -- ` as it is, so no name in it is read by a shell.
COMMAND = (
    "c=$SSH_ORIGINAL_COMMAND; case $c in "
    "'docker system dial-stdio') exec docker system dial-stdio;; "
    "'docker compose '*' -- '*) ;; "
    "*) echo 'ponistra: refused' >&2; exit 126;; esac; "
    "v=${c#docker compose }; d=${v#* -- }; v=${v%% -- *}; "
    "case $v in up) set -- up -d --remove-orphans;; ps) set -- ps --all --format json;; "
    "config) set -- config --hash '*';; "
    "pull|start|stop|restart|down) set -- $v;; "
    "*) echo 'ponistra: refused' >&2; exit 126;; esac; "
    'cd -- "$d" && exec docker compose "$@" 2>&1'
)


# How a machine's Ponistra OS refuses a compose verb it does not know yet.
OLDER = "compose's verb is one of"


def authorized(public_key: str) -> str:
    """The line for `~/.ssh/authorized_keys` of the account on the host."""
    command = COMMAND.replace("\\", "\\\\").replace('"', '\\"')
    return f'restrict,command="{command}" {public_key}'


def host(user, pk, needs: Role = Role.READ) -> Host:
    """The Docker host on the location the request names, for an administrator whose role on the
    location covers what the request does."""
    if not user.is_staff:
        raise Refused(403, "forbidden")
    found, _ = locations.location(user, pk, needs)
    held = Host.objects.filter(location=found).first()
    if held is None:
        raise Refused(404, "docker_host_missing")
    held.location = found
    return held


def target(held: Host) -> Target:
    secret = opened(SEALED, held.secret)
    if secret is None:
        raise Failed("docker_secret_lost")
    return replace(locations.target(held.location, secret), password=None, key=secret)


def _known(pk, known_hosts: str) -> None:
    Location.objects.filter(pk=pk).update(known_hosts=known_hosts)


def engine(held: Host) -> Engine:
    """The host's daemon, a location behind a tunnel reached only while the tunnel is up; the
    server's host keys first found are kept with the location, which is the same server."""
    tunnel = held.location.tunnel_id
    if tunnel is not None and not Tunnel.objects.filter(pk=tunnel, state=Tunnel.State.UP).exists():
        raise Failed("location_tunnel_down")
    reached = target(held)

    async def learned(known: str) -> None:
        await database(_known)(held.location_id, known)

    return Engine(
        lambda: Process(reached, DIAL).open(),
        lambda verb, folder: Process(reached, compose.command(verb, folder)).open(),
        learned,
        reached.known_hosts,
    )


def ended(stream: Stream) -> Failed:
    """Why a guest's Docker ended without its answer: what the daemon or the guest said."""
    code, reason = stream.ended or (1006, "")
    if code == 1011:
        for pattern, failed in FAILURES:
            if pattern.search(reason):
                return Failed(failed)
    return _named(guests.ended(stream))


def _named(failed: Failed) -> Failed:
    """A guest's refusal as its Docker's, the same whether it came before the stream or ended it."""
    if failed.error == "guest_owned":
        return Failed("docker_guest_owned", 403)
    if failed.error == "guest_not_running":
        return Failed("docker_guest_not_running")
    return failed


# By what a guest tells it is no Docker host: it has no Docker, or it is a virtual machine whose
# Incus agent does not answer (Windows, most often), which one made from the recipe is all the same.
HOSTLESS = {"docker_missing", "docker_guest_not_running"}
# Until a guest has run this long its Incus agent may still be coming up, or Docker being installed.
SETTLED = timedelta(minutes=5)

# The guests that are no Docker hosts, by machine and name, with the start they told it after:
# each question runs a command in the guest, so it is not asked again until it starts anew.
_without: dict[tuple[str, str], str] = {}


def without(computer: object, guest: str, started: str) -> bool:
    """Whether the guest told, since it last started, that it is no Docker host."""
    return bool(started) and _without.get((str(computer), guest)) == started


def hostless(computer: object, guest: str, recipe: str, started: str, error: str) -> bool:
    """Whether the error says the guest is no Docker host, kept once it has run for a while."""
    if error not in HOSTLESS or (recipe == "docker" and error != "docker_missing"):
        return False
    with suppress(ValueError):
        if datetime.now(UTC) - datetime.fromisoformat(started) > SETTLED:
            _without[str(computer), guest] = started
    return True


def answered(where: dict) -> None:
    """The host's Docker answered, so a guest that had none was given one while it ran."""
    if "guest" in where:
        _without.pop((str(where["computer"]), where["guest"]), None)


async def carried_stream(computer: Computer, path: str, account: str) -> Stream:
    """A stream of the guest's Docker at `path` of the machine's API, run as `account`; a refusal
    as the Docker's."""
    try:
        return await streams.opened(computer, "GET", path, account)
    except streams.Refused as error:
        if OLDER in error.error:
            raise Failed("docker_command_refused") from None
        raise _named(guests.refused(error)) from None


def guest_engine(computer: Computer, guest: str, account: str) -> Engine:
    """The daemon in the guest, run as `account` so that a guest with an owner opens only for
    them; each pipe a stream of the machine's link."""

    def carried(path: str) -> Awaitable[Carried]:
        return Carried(lambda: carried_stream(computer, path, account), ended).open()

    at = f"/v1/guests/{guest}"
    return Engine(
        lambda: carried(f"{at}/docker"),
        lambda verb, folder: carried(f"{at}/compose?{urlencode({'verb': verb, 'dir': folder})}"),
    )


@dataclass
class Docker:
    """A Docker host as a view reaches it: its daemon, how the page names it, the folder of a
    stack at a path of its files, and those files."""

    engine: Engine
    shown: dict
    folder: Callable[[str], str]
    files: Callable[[], Awaitable[Remote]]
    held: Host | None = None


def guest(user, computer: object, name: object) -> Docker:
    """The guest of a machine the user manages, as its Docker host."""
    found = guests.managed(user, computer)
    named = guests.named(name)
    return Docker(
        guest_engine(found, named, link.account(user)),
        {"computer": str(found.pk), "guest": named, "name": f"{found.title} / {named}"},
        compose.guest_folder,
        lambda: guests.reached(found, named, user),
    )


@database
def reached(user, where: dict, needs: Role = Role.READ) -> Docker:
    """The Docker host the request names: a location by `pk`, or a guest by `computer` and
    `guest`, whose manager covers every role as its Docker is root in it."""
    if "pk" not in where:
        return guest(user, where["computer"], where["guest"])
    held = host(user, where["pk"], needs)
    return Docker(
        engine(held),
        {},
        lambda path: compose.folder_of(held.location.path, path),
        lambda: locations.reached(held.location),
        held,
    )


def guest_of(given: str) -> tuple[uuid.UUID, str] | None:
    """A guest as a page names it among Docker hosts, `<machine>/<guest>`."""
    computer, slash, name = given.partition("/")
    if not slash:
        return None
    try:
        return uuid.UUID(computer), name
    except ValueError:
        return None
