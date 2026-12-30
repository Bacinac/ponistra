import hashlib
import json
from datetime import timedelta
from pathlib import Path

import pytest
from django.test import Client
from django.utils import timezone

from apps.access.tests.test_access import person
from apps.computers import server
from apps.computers.models import Code
from apps.computers.tests.test_computers import administrator

pytestmark = pytest.mark.django_db


def kept(value) -> tuple[str, bytes]:
    given = json.dumps(value).encode()
    return "sha256:" + hashlib.sha256(given).hexdigest(), given


def registry(monkeypatch, versions=("0.2.236", "0.2.236"), spoiled: str = "") -> dict:
    """A registry that keeps the agent of two platforms; `spoiled` is a path it gives other
    bytes for."""
    held, platforms = {}, {}
    for platform, version in zip(server.PLATFORMS, versions, strict=True):
        labels = {"org.opencontainers.image.version": version}
        config, body = kept({"architecture": platform, "config": {"Labels": labels}})
        held[f"blobs/{config}"] = body
        platforms[platform], body = kept({"config": {"digest": config}, "layers": []})
        held[f"manifests/{platforms[platform]}"] = body
    index = [
        {"digest": digest, "platform": {"architecture": platform, "os": "linux"}}
        for platform, digest in platforms.items()
    ]
    held[f"manifests/{server.FOLLOWS}"] = json.dumps({"manifests": index}).encode()
    asked = []

    class Registry:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return None

        async def read(self, path: str, accept: str = "") -> bytes:
            asked.append(path)
            if path not in held:
                raise OSError(f"the registry answered 404 for {path}")
            return held[path] + (b" " if spoiled and path.startswith(spoiled) else b"")

    monkeypatch.setattr(server, "Registry", Registry)
    monkeypatch.setattr(server, "_offered", None)
    return {"asked": asked, **platforms}


def test_a_new_server_reads_its_install_script_with_a_code_that_waits(monkeypatch, settings):
    settings.PUBLIC_URL = "https://ponistra.example"
    kept_there = registry(monkeypatch)
    staff = administrator()
    assert person("ana@example.com").post("/api/computers/server").status_code == 403
    made = staff.post("/api/computers/server").json()
    path = f"/api/computers/server/{made['code']}/install.sh"
    assert made["install"] == "https://ponistra.example" + path

    anyone = Client()
    answer = anyone.get(path)
    assert answer.status_code == 200 and answer["Cache-Control"] == "no-store"
    script = answer.content.decode()
    assert "@" not in script.replace("@openssh", "")
    for line in (
        "ponistra='https://ponistra.example'",
        f"code='{made['code']}'",
        "version='0.2.236'",
        f"x86_64 | amd64) digest='{kept_there['amd64']}' ;;",
        f"aarch64 | arm64) digest='{kept_there['arm64']}' ;;",
    ):
        assert f"\t{line}\n" in script, line
    # The registry is asked once for a while, and the script is ponistra-os's own.
    asked = len(kept_there["asked"])
    assert anyone.get(path).status_code == 200 and len(kept_there["asked"]) == asked
    marks = ("@PONISTRA@", "@CODE@", "@VERSION@", "@AMD64@", "@ARM64@")
    assert all(mark in server.SCRIPT.read_text() for mark in marks)
    os_copy = Path("/os/agent/server/install.sh")
    assert not os_copy.exists() or os_copy.read_text() == server.SCRIPT.read_text()

    for wrong in ("AAAA-BBBB-CCCC-DDDD", "x';reboot;'", made["code"] + "/.."):
        assert anyone.get(f"/api/computers/server/{wrong}/install.sh").status_code == 404, wrong
    assert anyone.post(path).status_code == 404
    Code.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert anyone.get(path).status_code == 404
    Code.objects.update(expires_at=timezone.now() + timedelta(days=1), used_at=timezone.now())
    assert anyone.get(path).status_code == 404


@pytest.mark.parametrize(
    "wrongly",
    [
        {"versions": ("0.2.236", "0.2.235")},
        {"versions": ("0.2.200", "0.2.200")},
        {"versions": ("0.2.235", "0.2.235")},
        {"versions": ("0.2.235.9", "0.2.235.9")},
        {"versions": ("0.1.999", "0.1.999")},
        {"versions": ("1.0'; reboot; '", "1.0'; reboot; '")},
        {"spoiled": "manifests/sha256:"},
        {"spoiled": "blobs/"},
    ],
)
def test_no_script_is_served_while_the_registry_does_not_name_one_checked_agent(
    monkeypatch, wrongly
):
    registry(monkeypatch, **wrongly)
    made = administrator().post("/api/computers/server").json()
    answer = Client().get(f"/api/computers/server/{made['code']}/install.sh")
    assert answer.status_code == 503 and answer["Content-Type"].startswith("text/plain")
    assert b"main()" not in answer.content


@pytest.mark.parametrize("version", ["0.2.236", "0.2.236.1", "0.2.237", "0.3.0", "1.0"])
def test_the_script_is_served_from_the_first_agent_that_keeps_the_script_until_confirmed(
    monkeypatch, version
):
    registry(monkeypatch, versions=(version, version))
    made = administrator().post("/api/computers/server").json()
    answer = Client().get(f"/api/computers/server/{made['code']}/install.sh")
    assert answer.status_code == 200 and f"version='{version}'" in answer.content.decode()
