"""Cloudflare as a keeper of tunnels (`tunnels.ADAPTERS`), read with the token the installation
holds for Cloudflare (`network.Dns`)."""

import httpx2

from apps.network import address

TIMEOUT = 10
PAGE = 50
# Cloudflare's `inactive` is a tunnel that never connected: as little passes through it.
STATES = {"healthy": "healthy", "degraded": "degraded", "down": "down", "inactive": "down"}


def token() -> str | None:
    return address.opened(address.setting())


async def _read(token: str, path: str, **query) -> list[dict]:
    async with httpx2.AsyncClient(timeout=TIMEOUT, trust_env=False) as client:
        answer = await client.get(
            address.API + path,
            params={"per_page": PAGE, **query},
            headers={"Authorization": f"Bearer {token}"},
        )
    try:
        said = answer.json()
        if answer.status_code != 200 or not said["success"]:
            errors = said.get("errors") or [{}]
            raise OSError(f"Cloudflare {answer.status_code}: {errors[0].get('message', '')}")
        return said["result"]
    except (ValueError, KeyError, TypeError, AttributeError) as error:
        raise OSError(f"Cloudflare {answer.status_code}") from error


async def _named(token: str, account: str, name: str) -> dict | None:
    path = f"/accounts/{account}/cfd_tunnel"
    # The name asked for is matched loosely there.
    found = await _read(token, path, is_deleted="false", name=name)
    return next((each for each in found if each.get("name") == name), None)


async def found(token: str, name: str) -> str | None:
    """The account, among those the token reads, that keeps a tunnel of this name."""
    accounts = await _read(token, "/accounts")
    if not accounts:
        # A token of a zone alone names no account, and so no tunnel either.
        raise OSError("Cloudflare: the token reads no account")
    for account in accounts:
        if await _named(token, account["id"], name):
            return account["id"]
    return None


async def read(token: str, account: str, name: str) -> tuple[str, int] | None:
    """How the tunnel stands (`healthy`, `degraded` or `down`) and how many connections it holds;
    None where the account keeps none of this name any more."""
    tunnel = await _named(token, account, name)
    if tunnel is None:
        return None
    status = STATES.get(tunnel.get("status"))
    if status is None:
        raise OSError(f"Cloudflare: {tunnel.get('status')}")
    return status, len(tunnel.get("connections") or [])
