"""The connector to a UniFi Network controller (`equipment`), joined with an API key.

Reading goes through the classic API (`/proxy/network/api/s/<site>`), which alone tells which
switch port or access point a client is on and how strong its signal is; the official one
(`/proxy/network/integration/v1`, Network 10) gives the version, the controller's sites and the
devices' model names."""

import asyncio
import json

from .equipment import Client, Device, Joined, Port, Reading, Refused, client, got
from .models import Connector

OFFICIAL = "/proxy/network/integration/v1"
KINDS = {"usw": "switch", "uap": "ap"}
CAN: frozenset[str] = frozenset()


def _headers(key: str) -> dict[str, str]:
    return {"X-API-KEY": key}


async def joined(base: str, key: str, wanted: str, pem: str, transport=None) -> Joined:
    """The controller's version and the one of its sites the Ponistra site is, by its id."""
    async with client(base, pem, _headers(key), transport) as http:
        info = await got(http, f"{OFFICIAL}/info")
        sites = (await got(http, f"{OFFICIAL}/sites")).get("data") or []
    chosen = [each for each in sites if each.get("id") == wanted] if wanted else sites
    if len(chosen) != 1:
        sites = [{"id": each.get("id"), "name": each.get("name")} for each in sites]
        raise Refused("connector_sites", json.dumps(sites))
    return Joined(
        version=str(info.get("applicationVersion") or "")[:32],
        kept={
            "site": chosen[0]["id"],
            "reference": chosen[0].get("internalReference") or "default",
        },
    )


def _number(value) -> int:
    try:
        return int(value)
    except TypeError, ValueError:
        return 0


def _port(each: dict) -> Port:
    powered = each.get("port_poe") and each.get("poe_enable")
    try:
        watts = float(each.get("poe_power") or 0) if powered else None
    except ValueError:
        watts = None
    return Port(
        idx=_number(each.get("port_idx")),
        name=str(each.get("name") or ""),
        up=bool(each.get("up")),
        speed=_number(each.get("speed")),
        poe=watts,
        errors=_number(each.get("rx_errors")) + _number(each.get("tx_errors")),
    )


def _device(each: dict, models: dict[str, str]) -> Device | None:
    kind = KINDS.get(each.get("type"))
    mac = str(each.get("mac") or "").lower()
    if kind is None or not mac:
        return None
    uplink = each.get("uplink") or {}
    above = str(uplink.get("uplink_mac") or "").lower()
    port = uplink.get("uplink_remote_port")
    upward = uplink.get("port_idx")
    return Device(
        mac=mac,
        kind=kind,
        name=str(each.get("name") or models.get(mac) or each.get("model") or mac),
        model=models.get(mac) or str(each.get("model") or ""),
        address=str(each.get("ip") or ""),
        online=each.get("state") == 1,
        uplink=(above, port if isinstance(port, int) else None) if above else None,
        ports=[_port(port) for port in each.get("port_table") or [] if isinstance(port, dict)],
        upward=upward if isinstance(upward, int) else None,
    )


def _client(each: dict) -> Client | None:
    mac = str(each.get("mac") or "").lower()
    if not mac:
        return None
    wired = bool(each.get("is_wired"))
    via = each.get("sw_mac") if wired else each.get("ap_mac")
    port = each.get("sw_port") if wired else None
    signal = each.get("signal")
    return Client(
        mac=mac,
        name=str(each.get("name") or each.get("hostname") or ""),
        address=str(each.get("ip") or each.get("last_ip") or ""),
        via=str(via or "").lower(),
        port=port if isinstance(port, int) else None,
        ssid="" if wired else str(each.get("essid") or ""),
        signal=signal if not wired and isinstance(signal, int) else None,
    )


async def read(connector: Connector, key: str, transport=None) -> Reading:
    """The controller's switches and access points and the clients on them now."""
    classic = f"/proxy/network/api/s/{connector.kept.get('reference', 'default')}"
    site = connector.kept.get("site", "")
    async with client(connector.address, connector.certificate, _headers(key), transport) as http:
        found, connected, official = await asyncio.gather(
            got(http, f"{classic}/stat/device"),
            got(http, f"{classic}/stat/sta"),
            got(http, f"{OFFICIAL}/sites/{site}/devices?limit=200"),
        )
    models = {
        str(each.get("macAddress") or "").lower(): str(each.get("model") or "")
        for each in official.get("data") or []
    }
    devices = [_device(each, models) for each in found.get("data") or [] if isinstance(each, dict)]
    clients = [_client(each) for each in connected.get("data") or [] if isinstance(each, dict)]
    return Reading(
        devices=[each for each in devices if each], clients=[each for each in clients if each]
    )
