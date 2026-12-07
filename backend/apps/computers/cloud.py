"""The cloud drive a machine's backups go to (DT13): its manager signs in to OneDrive or Google
Drive through the installation's own client, and the machine gets an rclone.conf of its own with
it, so that it goes on refreshing the sign-in while Ponistra, perhaps one of the guests it copies,
is down. The sign-in waits sealed in the person's session until the rule is saved, and never
reaches the browser."""

import json
import secrets
import urllib.error
import urllib.request
from datetime import UTC, datetime, timedelta
from functools import partial

from django.http import Http404, HttpResponse, HttpResponseRedirect, JsonResponse

from apps.core import sealed
from apps.core.api import Refused, api, body
from apps.core.asyncdb import database, waited
from apps.mail import signin
from apps.mail import views as mail
from apps.mail.imap import Failed
from apps.mail.models import Provider

from . import link
from .views import managed

PURPOSE = "computer cloud drive"
ASKED, SIGNED = "computer_cloud_asked", "computer_cloud_signed"
DRIVE = "https://graph.microsoft.com/v1.0/me/drive?$select=id,driveType"
# The remote's name in rclone.conf, by which the rule's form knows the drive again.
REMOTES = {Provider.MICROSOFT: "onedrive", Provider.GOOGLE: "gdrive"}
SCOPES = {
    Provider.MICROSOFT: "https://graph.microsoft.com/Files.ReadWrite offline_access openid email",
    # Only the files rclone itself makes, which Google lets an unverified client ask for.
    Provider.GOOGLE: "https://www.googleapis.com/auth/drive.file openid email",
}


def _onedrive(access: str) -> dict:
    request = urllib.request.Request(DRIVE, headers={"Authorization": f"Bearer {access}"})
    try:
        with urllib.request.urlopen(request, timeout=signin.TIMEOUT) as response:
            found = json.load(response)
        return {"drive_id": found["id"], "drive_type": found["driveType"]}
    except urllib.error.HTTPError as refused:
        # An account with no licence for OneDrive has none.
        raise Failed("cloud_no_drive" if refused.code == 404 else "oauth_refused") from None
    except KeyError, ValueError:
        raise Failed("oauth_refused") from None
    except OSError:
        raise Failed("oauth_unreachable") from None


def _configured(provider: str, code: str, verifier: str, redirect: str) -> tuple[str, str]:
    """The account's address, and the rclone.conf that opens its drive."""
    answer, claims = signin.traded(provider, code, verifier, redirect, scope=SCOPES[provider])
    # Google lets the user sign in and leave the drive itself unticked.
    if provider == Provider.GOOGLE and "drive.file" not in answer.get("scope", ""):
        raise Failed("oauth_denied")
    client_id, secret = signin.client(provider)
    ends = datetime.now(UTC) + timedelta(seconds=int(answer.get("expires_in", 3600)))
    token = {
        "access_token": answer["access_token"],
        "token_type": "Bearer",
        "refresh_token": answer["refresh_token"],
        "expiry": ends.isoformat(),
    }
    remote = {"client_id": client_id, "client_secret": secret, "token": json.dumps(token)}
    if provider == Provider.MICROSOFT:
        remote = {"type": "onedrive", **remote, **_onedrive(answer["access_token"])}
    else:
        remote = {"type": "drive", **remote, "scope": "drive.file"}
    lines = [f"[{REMOTES[provider]}]", *(f"{key} = {value}" for key, value in remote.items())]
    return claims["address"], "\n".join(lines) + "\n"


@api("GET", "PUT")
async def cloud(request, pk):
    """The drives one can sign in to and the one signed in to for this machine; a `PUT` sets the
    machine's backup rule with that sign-in."""
    found = await database(managed)(request.user, pk)
    signed = await request.session.aget(SIGNED)
    if signed and signed["computer"] != str(pk):
        signed = None
    if request.method == "GET":
        return JsonResponse(
            {
                "ready": [REMOTES[each] for each in await database(signin.ready)()],
                "signed": signed and {"drive": signed["drive"], "account": signed["account"]},
            }
        )
    config = signed and sealed.opened(PURPOSE, signed["config"].encode())
    if not config:
        raise Refused(409, "cloud_signed_out")
    status, content_type, answer = await link.requested(
        found,
        "PUT",
        "/v1/backup",
        link.account(request.user),
        body(request) | {"rclone_config": config},
    )
    if status < 300:
        await request.session.apop(SIGNED, None)
    return HttpResponse(answer, status=status, content_type=content_type)


@api("POST")
async def asked(request, pk, drive: str):
    """The provider's page on which the machine's manager signs in to the drive."""
    await database(managed)(request.user, pk)
    provider = next((each for each, name in REMOTES.items() if name == drive), None)
    if provider is None:
        raise Http404
    redirect = request.build_absolute_uri(mail.RETURN.format(provider=provider))
    try:
        url, kept = await database(signin.started)(provider, redirect, scope=SCOPES[provider])
    except Failed as failed:
        raise Refused(409, failed.code) from None
    await request.session.aset(ASKED, {"provider": provider, "computer": str(pk), **kept})
    return JsonResponse({"url": url})


async def returned(request, provider):
    """Where the provider sends the user back, whatever they signed in for: the one address the
    installation's client has registered with it."""
    user = await request.auser()
    kept = await request.session.aget(ASKED) if user.is_authenticated else None
    state = request.GET.get("state", "").encode()
    if (
        not kept
        or kept["provider"] != provider
        or not secrets.compare_digest(kept["state"].encode(), state)
    ):
        return await mail.returned(request, provider)
    await request.session.apop(ASKED, None)
    back = f"/computers/{kept['computer']}/backups?backup={REMOTES[provider]}"
    code = request.GET.get("code")
    if request.GET.get("error") or not code:
        return HttpResponseRedirect(f"{back}&refused=oauth_denied")
    try:
        address, config = await waited(
            partial(_configured, provider, code, kept["verifier"], kept["redirect"])
        )
    except Failed as failed:
        return HttpResponseRedirect(f"{back}&refused={failed.code}")
    await request.session.aset(
        SIGNED,
        {
            "computer": kept["computer"],
            "drive": REMOTES[provider],
            "account": address,
            "config": sealed.seal(PURPOSE, config).decode(),
        },
    )
    return HttpResponseRedirect(back)
