"""One ask of a watched tunnel (AL9): its keeper is asked how it stands, through the adapter of
that keeper. A tunnel that is down is an outage at once, a weakened one as an address that fails
is, once its retries are spent."""

import httpx2
from asgiref.sync import async_to_sync

from apps.core.api import Refused
from apps.core.asyncdb import database

from . import cloudflare
from .models import Watch

ADAPTERS = {"cloudflare": cloudflare}
PROVIDER = "cloudflare"
# The errors that wait for no retry.
AT_ONCE = {"tunnel_down"}
ERRORS = (httpx2.HTTPError, OSError)

type Failure = tuple[str, str]


def placed(watch: Watch) -> None:
    """Finds the account that keeps the tunnel, as it is set up or named anew."""
    adapter = ADAPTERS[watch.provider]
    token = adapter.token()
    if not token:
        raise Refused(400, "no_token")
    try:
        account = async_to_sync(adapter.found)(token, watch.target)
    except ERRORS as error:
        raise Refused(400, "tunnel_unread") from error
    if account is None:
        raise Refused(400, "tunnel_not_found")
    watch.account = account


async def asked(watch: Watch) -> Failure | None:
    adapter = ADAPTERS[watch.provider]
    token = await database(adapter.token)()
    if not token:
        return "tunnel_token", ""
    try:
        found = await adapter.read(token, watch.account, watch.target)
    except ERRORS as error:
        return "tunnel_unread", str(error) or type(error).__name__
    if found is None:
        return "tunnel_missing", ""
    status, connections = found
    if status == "down":
        return "tunnel_down", ""
    return ("tunnel_degraded", str(connections)) if status == "degraded" else None
