"""Short-lived handoff from the existing Linux to the installer running in RAM."""

import base64
import hashlib
import json
import re
import secrets
from pathlib import Path

from django.core import signing
from django.http import JsonResponse
from django.utils import timezone

from apps.core.api import Refused, api, body

from . import install, machine
from .models import Code

SALT = "computers.remote-boot"


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def profile(conf):
    if not isinstance(conf, str) or len(conf) > 65536:
        raise Refused(400, "remote_unavailable")
    values = {}
    keys = []
    for line in conf.splitlines():
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition(" = ")
        if not sep or key in values:
            raise Refused(400, "remote_unavailable")
        if key == "ssh_key":
            keys.append(install._key(value))
        else:
            values[key] = value
    network = install._network(values.get("network", ""))
    if (
        values.get("role") != "server"
        or values.get("erase") != "all"
        or values.get("ponistra_url") != install.ponistra_url()
        or not machine.CODE.fullmatch(values.get("ponistra_code", ""))
        or not re.fullmatch(r"serial:[A-Za-z0-9_.:+ -]{1,128}", values.get("disk", ""))
        or not machine.NAME.fullmatch(values.get("hostname", ""))
        or values["hostname"] == "auto"
        or not values.get("password", "").startswith("$argon2id$")
        or not keys
        or any(k.lower() == "none" or k.startswith("https://") for k in keys)
        or " mac " not in network
        or " dns " not in network
    ):
        raise Refused(400, "remote_unavailable")
    return values


@api("POST", confirmed=("POST",))
def prepare(request):
    if not request.user.is_staff:
        raise Refused(403, "forbidden")
    conf = body(request).get("conf")
    values = profile(conf)
    code = Code.objects.filter(
        digest=machine.code_digest(values["ponistra_code"]),
        made_by=request.user,
        used_at=None,
        expires_at__gt=timezone.now(),
    ).first()
    if not code or machine.taken(values["hostname"]):
        raise Refused(409, "remote_unavailable")
    release = install.published_sticks()
    grant = signing.dumps(
        [code.pk, digest(conf), values["hostname"], secrets.token_hex(16)], salt=SALT
    )
    code.remote_grant = digest(grant)
    code.save(update_fields=["remote_grant"])
    payload = {"conf": conf, "grant": grant, "stick": release["network"]}
    source = Path(__file__).with_name("remote_boot.py").read_text()
    data = base64.b64encode(json.dumps(payload).encode()).decode()
    return JsonResponse(
        {"script": source.replace("__BUNDLE__", data)}, headers={"Cache-Control": "no-store"}
    )


@machine.answering("POST", signed=False)
def ready(request):
    given = machine._given(request)
    grant = given.get("grant")
    nonce = given.get("nonce")
    step = given.get("step")
    image = given.get("image")
    if step in ("trial", "install") and (
        not isinstance(image, str) or not re.fullmatch("sha256:[0-9a-f]{64}", image)
    ):
        raise machine.Refusal(400, "remote_unavailable")
    if (
        not isinstance(grant, str)
        or len(grant) > 1024
        or not isinstance(nonce, str)
        or not install.SECRET.fullmatch(nonce)
        or step not in ("trial", "install", "check-trial", "check-install")
    ):
        raise machine.Refusal(400, "remote_unavailable")
    try:
        pk, checksum, hostname, _ = signing.loads(grant, salt=SALT, max_age=7200)
    except signing.BadSignature:
        raise machine.Refusal(403, "remote_unavailable") from None
    if checksum != given.get("checksum") or machine.taken(hostname):
        raise machine.Refusal(409, "remote_unavailable")
    ticket = digest(grant)
    codes = Code.objects.filter(
        pk=pk,
        made_by__is_staff=True,
        made_by__is_active=True,
        used_at=None,
        expires_at__gt=timezone.now(),
    )
    if step.startswith("check-"):
        expected = "tested:" + ticket if step == "check-install" else ticket
        if not codes.filter(remote_grant__startswith=expected).exists():
            raise machine.Refusal(409, "remote_unavailable")
        return JsonResponse({"nonce": nonce, "step": step})
    trial = "tested:" + ticket + digest(image)
    changed = codes.filter(remote_grant=ticket if step == "trial" else trial).update(
        remote_grant=trial if step == "trial" else ""
    )
    if not changed:
        raise machine.Refusal(409, "remote_unavailable")
    return JsonResponse({"nonce": nonce, "step": step})
