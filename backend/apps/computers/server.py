"""A Linux server that is not Ponistra OS joins with the agent in server mode (ponistra-os
`agent/API.md`, Server mode): Ponistra serves the install script with a one-time code and the
agent's program named by the digests of its two platforms, which it reads from the registry the
program is published to. `server_install.sh` is ponistra-os `agent/server/install.sh`, unchanged."""

import hashlib
import json
import re
from pathlib import Path
from time import monotonic

import httpx2
from django.conf import settings
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from apps.core.api import api
from apps.core.asyncdb import database

from . import views
from .machine import CODE, code_digest
from .models import Code

SCRIPT = Path(__file__).with_name("server_install.sh")
REGISTRY = "https://ghcr.io"
REPOSITORY = "bacinac/ponistra-agent"
# The tag the servers follow, as the machines with Ponistra OS follow their image's.
FOLLOWS = "stable"
PLATFORMS = ("amd64", "arm64")
INDEX = "application/vnd.oci.image.index.v1+json"
MANIFEST = "application/vnd.oci.image.manifest.v1+json"
VERSION = re.compile(r"\d+(\.\d+){1,3}")
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
# The first agent that names the script it replaces and removes it only once Ponistra confirmed
# its report (`watches.linked`); an older one would take the script away at enrolment.
MIN_AGENT_VERSION = (0, 2, 236)
TIMEOUT = 10
# How long what the registry said is offered before it is asked again.
KEPT = 600

_offered: tuple[float, dict] | None = None


class Registry:
    """The registry read without an account, as the install script reads it."""

    async def __aenter__(self):
        self.client = httpx2.AsyncClient(timeout=TIMEOUT, trust_env=False, follow_redirects=True)
        scope = f"repository:{REPOSITORY}:pull"
        try:
            answer = await self.client.get(f"{REGISTRY}/token", params={"scope": scope})
            self.token = answer.json()["token"]
        except (httpx2.HTTPError, ValueError, KeyError, TypeError) as error:
            await self.client.aclose()
            raise OSError("the registry gave no token") from error
        return self

    async def __aexit__(self, *exc) -> None:
        await self.client.aclose()

    async def read(self, path: str, accept: str = "") -> bytes:
        headers = {
            "Authorization": f"Bearer {self.token}",
            **({"Accept": accept} if accept else {}),
        }
        try:
            answer = await self.client.get(f"{REGISTRY}/v2/{REPOSITORY}/{path}", headers=headers)
        except httpx2.HTTPError as error:
            raise OSError(f"the registry did not answer for {path}") from error
        if answer.status_code != 200:
            raise OSError(f"the registry answered {answer.status_code} for {path}")
        return answer.content


async def _checked(registry, kind: str, digest: str, accept: str = "") -> dict:
    """What the registry keeps under a digest, read only where its bytes are that digest's."""
    if not isinstance(digest, str) or not DIGEST.fullmatch(digest):
        raise OSError("the registry named no digest")
    given = await registry.read(f"{kind}/{digest}", accept)
    if "sha256:" + hashlib.sha256(given).hexdigest() != digest:
        raise OSError(f"the registry gave other bytes for {digest}")
    return json.loads(given)


async def _version(registry, digest: str) -> str:
    manifest = await _checked(registry, "manifests", digest, MANIFEST)
    config = await _checked(registry, "blobs", manifest["config"]["digest"])
    return config["config"]["Labels"]["org.opencontainers.image.version"]


async def offered() -> dict:
    """The agent's version the servers follow and the digest of each platform's manifest; an
    OSError where the registry does not tell them, or tells two versions."""
    global _offered
    if _offered is not None and monotonic() - _offered[0] < KEPT:
        return _offered[1]
    try:
        async with Registry() as registry:
            index = json.loads(await registry.read(f"manifests/{FOLLOWS}", INDEX))
            digests = {
                each["platform"]["architecture"]: each["digest"] for each in index["manifests"]
            }
            versions = {await _version(registry, digests[each]) for each in PLATFORMS}
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise OSError("the registry's answer does not read") from error
    if len(versions) != 1 or not VERSION.fullmatch(version := versions.pop()):
        raise OSError("the registry names no one version of the agent")
    found = {"version": version, **{each: digests[each] for each in PLATFORMS}}
    _offered = monotonic(), found
    return found


def address(code: str) -> str:
    """Where a server reads its install script with this code."""
    return f"{settings.PUBLIC_URL}/api/computers/server/{code}/install.sh"


@database
def _waiting(code: str) -> bool:
    return (
        CODE.fullmatch(code) is not None
        and Code.objects.filter(
            digest=code_digest(code), used_at__isnull=True, expires_at__gt=timezone.now()
        ).exists()
    )


def _said(status: int, text: str) -> HttpResponse:
    return HttpResponse(text + "\n", status=status, content_type="text/plain; charset=utf-8")


async def install(request, code: str):
    """The install script for whoever holds a code that still waits for its machine. Every value
    put into it was checked to hold nothing a shell reads, as each stands between quotes there."""
    if request.method != "GET" or not await _waiting(code):
        return _said(404, "This code is unknown, used or expired: make a new one in Ponistra.")
    try:
        agent = await offered()
    except OSError as error:
        return _said(503, f"Ponistra cannot name the agent's program now: {error}.")
    if tuple(int(each) for each in agent["version"].split(".")) < MIN_AGENT_VERSION:
        least = ".".join(str(each) for each in MIN_AGENT_VERSION)
        return _said(
            503,
            f"The published agent is {agent['version']}; Ponistra installs none before {least}.",
        )
    if "'" in settings.PUBLIC_URL:
        return _said(503, "Ponistra's own address does not read.")
    script = SCRIPT.read_text()
    for mark, value in (
        ("@PONISTRA@", settings.PUBLIC_URL),
        ("@CODE@", code),
        ("@VERSION@", agent["version"]),
        ("@AMD64@", agent["amd64"]),
        ("@ARM64@", agent["arm64"]),
    ):
        script = script.replace(mark, value)
    return HttpResponse(
        script,
        content_type="text/x-shellscript; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )


@api("POST", confirmed=("POST",))
def added(request):
    """A code for a new server, shown only now, with where the server reads its install script:
    the same for a server that still has the script `ponistra-server`, which its agent replaces."""
    made = views.made(request.user)
    return JsonResponse({**made, "install": address(made["code"])}, status=201)
