"""The connector to a UniFi Network controller (`equipment`), joined with an API key.

Reading goes through the classic API (`/proxy/network/api/s/<site>`), which alone tells which
switch port or access point a client is on and how strong its signal is; the official one
(`/proxy/network/integration/v1`, Network 10) gives the version, the controller's sites and the
devices' model names.

Writing goes through the classic API too: a restart and a port's power cycle are commands to
`cmd/devmgr`, a name and a port's settings a PUT of the device (`rest/device/<id>`). A port's
settings live in the device's `port_overrides`, which the controller replaces whole, so the
list is read, the one port's entry changed and all of it sent back."""

import asyncio
import json

from .equipment import Act, Client, Device, Joined, Port, Reading, Refused, client, got
from .models import Connector

OFFICIAL = "/proxy/network/integration/v1"
KINDS = {"usw": "switch", "uap": "ap"}
CAN: frozenset[str] = frozenset({"restart", "name", "cycle", "power", "enabled", "vlan"})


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


def _blocked(override: dict) -> bool:
    """A port closed the way the controller closes one: port security with no address let in."""
    return bool(override.get("port_security_enabled")) and not override.get(
        "port_security_mac_address"
    )


def _vlans(networks: dict) -> dict[str, int]:
    """The VLAN of each of the controller's networks by its id, 0 the untagged one."""
    return {
        str(each.get("_id")): _number(each.get("vlan")) if each.get("vlan_enabled") else 0
        for each in networks.get("data") or []
        if isinstance(each, dict) and each.get("purpose") != "wan"
    }


def _port(each: dict, override: dict, vlans: dict[str, int]) -> Port:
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
        enabled=each.get("enable") is not False and not _blocked(override),
        power=each.get("poe_mode") != "off" if each.get("port_poe") else None,
        vlan=vlans.get(override.get("native_networkconf_id") or ""),
    )


def _device(each: dict, models: dict[str, str], vlans: dict[str, int]) -> Device | None:
    kind = KINDS.get(each.get("type"))
    mac = str(each.get("mac") or "").lower()
    if kind is None or not mac:
        return None
    uplink = each.get("uplink") or {}
    above = str(uplink.get("uplink_mac") or "").lower()
    port = uplink.get("uplink_remote_port")
    upward = uplink.get("port_idx")
    overrides = {
        override.get("port_idx"): override
        for override in each.get("port_overrides") or []
        if isinstance(override, dict)
    }
    return Device(
        mac=mac,
        kind=kind,
        name=str(each.get("name") or models.get(mac) or each.get("model") or mac),
        model=models.get(mac) or str(each.get("model") or ""),
        address=str(each.get("ip") or ""),
        online=each.get("state") == 1,
        uplink=(above, port if isinstance(port, int) else None) if above else None,
        ports=[
            _port(port, overrides.get(port.get("port_idx"), {}), vlans)
            for port in each.get("port_table") or []
            if isinstance(port, dict)
        ],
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
        found, connected, official, networks = await asyncio.gather(
            got(http, f"{classic}/stat/device"),
            got(http, f"{classic}/stat/sta"),
            got(http, f"{OFFICIAL}/sites/{site}/devices?limit=200"),
            got(http, f"{classic}/rest/networkconf"),
        )
    models = {
        str(each.get("macAddress") or "").lower(): str(each.get("model") or "")
        for each in official.get("data") or []
    }
    vlans = _vlans(networks)
    devices = [
        _device(each, models, vlans) for each in found.get("data") or [] if isinstance(each, dict)
    ]
    clients = [_client(each) for each in connected.get("data") or [] if isinstance(each, dict)]
    return Reading(
        devices=[each for each in devices if each], clients=[each for each in clients if each]
    )


async def _done(http, method: str, path: str, sent: dict) -> None:
    """A write the controller took: it answers 200 to one it refused too, and says so in `rc`."""
    try:
        answer = await got(http, path, method, sent)
    except Refused as refused:
        if refused.problem == "connector_unreached" and refused.detail == "400":
            raise Refused("equipment_refused") from None
        raise
    meta = answer.get("meta")
    if not isinstance(meta, dict) or meta.get("rc") != "ok":
        raise Refused("equipment_refused", str((meta or {}).get("msg") or "")[:200])


def _overridden(device: dict, act: Act, vlans: dict[str, int]) -> list[dict]:
    """The device's port overrides with the one port's changed as the action asks."""
    overrides = [
        dict(each) for each in device.get("port_overrides") or [] if isinstance(each, dict)
    ]
    mine = next((each for each in overrides if each.get("port_idx") == act.port), None)
    if mine is None:
        mine = {"port_idx": act.port}
        table = [each for each in device.get("port_table") or [] if isinstance(each, dict)]
        profile = next(
            (each.get("portconf_id") for each in table if each.get("port_idx") == act.port), None
        )
        if profile:
            mine["portconf_id"] = profile
        overrides.append(mine)
    if act.action == "power":
        mine["poe_mode"] = "auto" if act.on else "off"
    elif act.action == "enabled":
        if mine.get("port_security_mac_address"):
            # Its port security lets chosen addresses in; closing it here would lose that list.
            raise Refused("equipment_secured")
        mine["port_security_enabled"] = not act.on
        if (
            act.on
            and mine.get("native_networkconf_id") == ""
            and mine.get("tagged_vlan_mgmt") == "block_all"
        ):
            # Network 9 and later block every network of a port closed so; opened, it gets the
            # default one back, as the controller's own interface gives it.
            for key in (
                "excluded_networkconf_ids",
                "forward",
                "native_networkconf_id",
                "voice_networkconf_id",
            ):
                mine.pop(key, None)
            mine["tagged_vlan_mgmt"] = "auto"
    else:
        network = next((key for key, vlan in vlans.items() if vlan == act.vlan), None)
        if network is None:
            raise Refused("equipment_vlan")
        # An access port of that network: it untagged, no other let through.
        mine.update(
            forward="customize", native_networkconf_id=network, tagged_vlan_mgmt="block_all"
        )
    return overrides


async def act(connector: Connector, key: str, act: Act, transport=None) -> None:
    """The action carried out by the controller."""
    classic = f"/proxy/network/api/s/{connector.kept.get('reference', 'default')}"
    async with client(connector.address, connector.certificate, _headers(key), transport) as http:
        if act.action == "restart":
            sent = {"cmd": "restart", "mac": act.mac, "reboot_type": "soft"}
            return await _done(http, "POST", f"{classic}/cmd/devmgr", sent)
        if act.action == "cycle":
            sent = {"cmd": "power-cycle", "mac": act.mac, "port_idx": act.port}
            return await _done(http, "POST", f"{classic}/cmd/devmgr", sent)
        found = await got(http, f"{classic}/stat/device")
        device = next(
            (
                each
                for each in found.get("data") or []
                if isinstance(each, dict) and str(each.get("mac") or "").lower() == act.mac
            ),
            None,
        )
        if device is None or not device.get("_id"):
            raise Refused("equipment_gone")
        if act.action == "name":
            sent = {"name": act.name}
        else:
            vlans = (
                _vlans(await got(http, f"{classic}/rest/networkconf"))
                if act.action == "vlan"
                else {}
            )
            sent = {"port_overrides": _overridden(device, act, vlans)}
        await _done(http, "PUT", f"{classic}/rest/device/{device['_id']}", sent)
