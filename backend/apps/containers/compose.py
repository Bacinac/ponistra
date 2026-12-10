"""A stack is a folder holding a compose file on a Docker host (D55): `docker compose` runs there,
where its files and build contexts are, through the command the host's key is forced to, or in a
guest through its machine's link (DT9)."""

import json
import posixpath
import re
from collections.abc import AsyncIterator

from apps.locations.remote import Failed

from .engine import FAILURES, Engine, failed, judged

FILES = ("compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml")
VERBS = ("up", "pull", "start", "stop", "restart", "down")
LINE = 64 * 1024
LISTED = 4 * 1024 * 1024


def folder_of(location: str, path: str) -> str:
    """The stack's folder as the account on the host reaches it from its home: the location's
    own folder, which SFTP takes from the home where it is not absolute, and the path below it."""
    base = re.sub(r"^~(/|$)", "", location)
    return posixpath.join(base, path) if base else (path or ".")


def guest_folder(path: str) -> str:
    """The stack's folder in a guest, whose files Ponistra opens from its root."""
    if "\n" in path or "\0" in path:
        raise Failed("invalid_path", 400)
    return posixpath.normpath("/" + path) if path else "/"


def command(verb: str, folder: str) -> str:
    if "\n" in folder or "\0" in folder:
        raise Failed("invalid_path", 400)
    return f"docker compose {verb} -- {folder}"


async def ran(engine: Engine, folder: str, verb: str) -> AsyncIterator[dict]:
    """What compose writes as it runs the verb, line by line, and at last how it ended."""
    process = await engine.composed(verb, folder)
    try:
        reader = process.reader
        while line := await reader.readline():
            yield {"line": line.decode(errors="replace").rstrip("\r\n")[:LINE]}
        status = await process.ended()
        # compose writes to stdout; what came on stderr is ssh's, the forced command's or cd's.
        # A guest's stream that ended without a status failed in the machine.
        if status is None or (status != 0 and process.said.strip()):
            yield {"error": (await process.failure()).error}
        yield {"status": status}
    finally:
        process.close()


def _container(found: dict) -> dict:
    ports = []
    for each in found.get("Publishers") or []:
        if each.get("PublishedPort"):
            host = each.get("URL") or "0.0.0.0"
            ports.append(f"{host}:{each['PublishedPort']}->{each['TargetPort']}/{each['Protocol']}")
    return {
        "id": found.get("ID", ""),
        "name": found.get("Name", ""),
        "service": found.get("Service", ""),
        "image": found.get("Image", ""),
        "state": found.get("State", ""),
        "status": found.get("Status", ""),
        "failed": failed(found.get("State", ""), found.get("Status", "")),
        "health": found.get("Health", ""),
        "ports": sorted(set(ports)),
    }


async def listed(engine: Engine, folder: str) -> tuple[list[dict], list[str], str | None]:
    """The stack's containers as compose finds them, running or not, what it warned of, and the
    project it names them by."""
    process = await engine.composed("ps", folder)
    containers: list[dict] = []
    said: list[str] = []
    projects: set[str] = set()
    size = 0
    try:
        while line := await process.reader.readline():
            size += len(line)
            if size > LISTED:
                raise Failed("docker_answer_too_large", 502)
            text = line.decode(errors="replace").strip()
            try:
                found = json.loads(text) if text[:1] in "[{" else None
            except ValueError:
                found = None
            found = [found] if isinstance(found, dict) else found
            if isinstance(found, list):
                found = [each for each in found if isinstance(each, dict)]
                containers += [_container(each) for each in found]
                projects |= {each["Project"] for each in found if each.get("Project")}
            elif text:
                said.append(text[:LINE])
        status = await process.ended()
    finally:
        process.close()
    if status != 0:
        if process.said.strip() or not said:
            raise await process.failure()
        # In a guest cd and the shell write among compose's lines.
        for pattern, code in FAILURES:
            if pattern.search("\n".join(said)):
                raise Failed(code)
        raise StackFailed(said)
    await judged(engine, containers)
    project = next(iter(projects)) if len(projects) == 1 else None
    return sorted(containers, key=lambda each: (each["service"], each["name"])), said, project


# A service's hash, as `config --hash` writes it.
HASHED = re.compile(r"^(\S+) ([0-9a-f]{64})$")


async def hashes(engine: Engine, folder: str) -> dict[str, str] | None:
    """The hash compose gives each service as its files and environment read now, the one it labels
    a container it makes with; None where the host's key line or the machine's Ponistra OS is older
    than `config` and refuses it."""
    try:
        process = await engine.composed("config", folder)
    except Failed as refused:
        if refused.error == "docker_command_refused":
            return None
        raise
    found: dict[str, str] = {}
    said: list[str] = []
    try:
        while line := await process.reader.readline():
            text = line.decode(errors="replace").strip()
            if hashed := HASHED.match(text):
                found[hashed[1]] = hashed[2]
            elif text:
                said.append(text[:LINE])
        status = await process.ended()
    finally:
        process.close()
    if status == 0:
        return found
    if process.said.strip() or not said:
        failure = await process.failure()
        if failure.error == "docker_command_refused":
            return None
        raise failure
    raise StackFailed(said)


class StackFailed(Failed):
    """compose refused the stack, as it said why: a compose file it cannot read, most often."""

    def __init__(self, said: list[str]):
        super().__init__("docker_stack_failed", 409)
        self.message = "\n".join(said)
