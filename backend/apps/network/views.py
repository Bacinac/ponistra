import re

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from apps.computers import link, seat
from apps.core import sealed
from apps.core.api import Refused, api, body
from apps.core.asyncdb import database
from apps.journal import entries
from apps.journal.entries import Kind
from apps.users.accounts import administrator

from . import address, equipment, expiry, graph, internet, printers, sites, tunnels, wireguard
from .models import Connector, Delivery, Dns, Site, Speed, Tunnel

PLAIN = re.compile(r"[^\s\"/:]{1,200}")


def _described(found: Dns) -> dict:
    try:
        public = address.public(address.GLANCE)
    except OSError:
        public = None
    return {
        "address": public,
        "reached": address.reached() if public else False,
        "ports": {"udp": settings.LIVEKIT_UDP_PORT, "tcp": settings.LIVEKIT_TCP_PORT},
        "relay": settings.TURN,
        "names": [*settings.DIRECT_NAMES, *([address.own_name()] if settings.FRONT else [])],
        "dns": {
            "hint": found.hint,
            "lost": bool(found.token) and address.opened(found) is None,
            "error": found.error,
            "changed_at": found.changed_at,
        },
    }


@api("GET")
async def printer_list(request):
    """The sites' printers a document can be printed on, for anyone signed in."""
    return JsonResponse({"printers": await printers.listed()})


@api("GET", "PATCH")
def network(request):
    """The installation's public address and whether meetings reach it, and the token that keeps
    the names pointing straight at it there; the token given is tried before it is kept, an empty
    one forgets it."""
    administrator(request)
    if request.method == "PATCH":
        token = body(request).get("token")
        if not isinstance(token, str):
            raise Refused(400, "invalid_dns_token")
        token = token.strip()
        if token and not address.verified(token):
            raise Refused(422, "dns_token_refused")
        found = address.setting()
        found.token = sealed.seal(address.SEALED, token) if token else b""
        found.hint, found.error = token[-4:], ""
        found.changed_by, found.changed_at = request.user, timezone.now()
        found.save()
        entries.wrote(
            Kind.SETTING_CHANGED, request=request, setting="network_dns", secret=bool(token)
        )
    return JsonResponse(_described(address.setting()))


def described(tunnel: Tunnel) -> dict:
    return {
        "id": tunnel.pk,
        "name": tunnel.name,
        "kind": tunnel.kind,
        "enabled": tunnel.enabled,
        "shown": tunnel.shown,
        "state": tunnel.state,
        "error": tunnel.error,
        "detail": tunnel.detail,
        "address": tunnel.address,
        "since": tunnel.since,
        "used": tunnel.locations.exists(),
    }


def _text(given: dict, name: str) -> str:
    value = given.get(name, "")
    if not isinstance(value, str):
        raise Refused(400, f"invalid_{name}")
    return value.strip()


def _filled(tunnel: Tunnel, given: dict) -> None:
    """Fills the tunnel from what was given, a secret left empty keeping the one it has."""
    if "name" in given or not tunnel.pk:
        tunnel.name = _text(given, "name")
        if not 0 < len(tunnel.name) <= 150:
            raise Refused(400, "invalid_name")
    if "enabled" in given:
        if not isinstance(given["enabled"], bool):
            raise Refused(400, "invalid_enabled")
        tunnel.enabled = given["enabled"]
    if tunnel.kind == Tunnel.Kind.WIREGUARD:
        configuration = given.get("configuration", "")
        if not isinstance(configuration, str):
            raise Refused(400, "invalid_wireguard")
        if configuration.strip():
            try:
                spec = wireguard.parsed(configuration)
            except wireguard.Invalid:
                raise Refused(400, "invalid_wireguard") from None
            tunnel.shown = wireguard.shown(spec)
            tunnel.sealed = tunnels.seal(tunnel.kind, configuration)
    else:
        shown = dict(tunnel.shown)
        for name in ("server", "hub", "username"):
            if name in given or not tunnel.pk:
                shown[name] = _text(given, name)
                if not PLAIN.fullmatch(shown[name]):
                    raise Refused(400, f"invalid_{name}")
        if "port" in given or not tunnel.pk:
            port = given.get("port", 443)
            if not isinstance(port, int) or isinstance(port, bool) or not 0 < port < 65536:
                raise Refused(400, "invalid_port")
            shown["port"] = port
        tunnel.shown = shown
        password = given.get("password", "")
        if not isinstance(password, str) or "\n" in password or "\r" in password:
            raise Refused(400, "invalid_password")
        if password:
            tunnel.sealed = tunnels.seal(tunnel.kind, password)
    if not tunnel.sealed:
        raise Refused(400, "secret_required")
    if not tunnel.enabled:
        tunnel.state, tunnel.error, tunnel.detail, tunnel.address = Tunnel.State.OFF, "", "", ""
    elif tunnel.state == Tunnel.State.OFF or not tunnel.pk:
        tunnel.state = Tunnel.State.CONNECTING
    tunnel.since = timezone.now() if not tunnel.pk else tunnel.since


def _saved(tunnel: Tunnel, request, change: str, status: int = 200) -> JsonResponse:
    try:
        with transaction.atomic():
            tunnel.save()
    except IntegrityError:
        raise Refused(409, "tunnel_taken") from None
    entries.wrote(
        Kind.SETTING_CHANGED,
        request=request,
        setting="network_tunnel",
        name=tunnel.name,
        change=change,
    )
    _applied()
    tunnel.refresh_from_db()
    return JsonResponse(described(tunnel), status=status)


def _applied() -> None:
    # A service that does not answer is told on the tunnel's state; what was saved stays.
    try:
        tunnels.apply()
    except OSError:
        pass


@api("GET", "POST", confirmed=("POST",))
def tunnel_list(request):
    """The installation's VPN tunnels, and a new one."""
    administrator(request)
    if request.method == "GET":
        found = Tunnel.objects.order_by("name", "pk")
        return JsonResponse({"tunnels": [described(each) for each in found]})
    given = body(request)
    if given.get("kind") not in Tunnel.Kind.values:
        raise Refused(400, "invalid_kind")
    tunnel = Tunnel(kind=given["kind"], created_by=request.user)
    _filled(tunnel, given)
    return _saved(tunnel, request, "added", 201)


@api("PATCH", "DELETE", confirmed=("PATCH", "DELETE"))
def tunnel(request, pk: int):
    """A tunnel changed, or removed: the service closes it at once."""
    administrator(request)
    found = Tunnel.objects.filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    if request.method == "DELETE":
        if found.locations.exists():
            raise Refused(409, "tunnel_in_use")
        found.delete()
        entries.wrote(
            Kind.SETTING_CHANGED,
            request=request,
            setting="network_tunnel",
            name=found.name,
            change="removed",
        )
        _applied()
        return HttpResponse(status=204)
    _filled(found, body(request))
    return _saved(found, request, "changed")


def _connector(found: Connector) -> dict:
    return {
        "id": found.pk,
        "vendor": found.vendor,
        "address": found.address,
        "hint": found.hint,
        "version": found.version,
        "error": found.error,
        "lost": sealed.opened(equipment.SEALED, found.secret) is None,
        "can": equipment.can(found.vendor),
    }


def _site(
    found: Site,
    connectors: list[Connector] = (),
    held: list[Delivery] = (),
    speed: Speed | None = None,
    measurements: dict | None = None,
) -> dict:
    tunnel = found.model.get("tunnel")
    revisions = {str(each.computer_id): each for each in held}
    return {
        "id": found.pk,
        "name": found.name,
        "revision": found.revision,
        "changed_at": found.changed_at,
        **found.model,
        "tunnel": {**tunnel, "secret": bool(found.tunnel)} if tunnel else None,
        "connectors": [_connector(each) for each in connectors],
        "unpointed": found.unpointed,
        "delivered": [
            _delivered(each["computer"], revisions.get(each["computer"]))
            for each in found.model.get("machines", [])
        ],
        "speed": internet.described(speed),
        "measurements": measurements,
        "daily": found.daily_at is not None,
    }


def _delivered(computer: str, found: Delivery | None) -> dict:
    """The revision of its site the machine holds, none yet as 0, and what it refused the newest
    with."""
    return {
        "computer": computer,
        "revision": found.revision if found else 0,
        "error": found.error if found else "",
    }


def _invalid(error: sites.Invalid) -> JsonResponse:
    return JsonResponse({"error": f"site_{error.problem}", "detail": error.at}, status=400)


def _site_candidates() -> list[dict]:
    """The servers a site may hold."""
    return [
        {"id": pk, "name": each.title}
        for pk, each in sites.candidates().items()
        if not seat.workstation(each)
    ]


@database
def every_site(user) -> dict:
    """The sites as their page reads them, with the servers they may hold: for an administrator."""
    if not user.is_staff:
        raise Refused(403, "forbidden")
    connectors: dict[int, list[Connector]] = {}
    for each in Connector.objects.all():
        connectors.setdefault(each.site_id, []).append(each)
    held: dict[int, list[Delivery]] = {}
    for each in Delivery.objects.all():
        held.setdefault(each.site_id, []).append(each)
    measurements = internet.measurements()
    speeds = {
        each.site_id: each
        for each in Speed.objects.filter(servers__isnull=False)
        .order_by("site_id", "-at")
        .distinct("site_id")
    }
    return {
        "sites": [
            _site(
                each,
                connectors.get(each.pk, []),
                held.get(each.pk, []),
                speeds.get(each.pk),
                measurements.get(each.pk),
            )
            for each in Site.objects.all()
        ],
        "computers": _site_candidates(),
    }


@database
def _site_removed(user, pk: int) -> Site:
    if not user.is_staff:
        raise Refused(403, "forbidden")
    found = Site.objects.filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    found.delete()
    return found


@api("GET", "POST", confirmed=("POST",))
async def site_list(request):
    """The sites' networks and the servers they may hold; POST a new site, sent to its machines."""
    if request.method == "GET":
        return JsonResponse(await every_site(request.user))
    try:
        found = await sites.kept(
            request.user, None, body(request), link.account(request.user), request
        )
    except sites.Invalid as error:
        return _invalid(error)
    held = await database(lambda: list(Delivery.objects.filter(site=found)))()
    return JsonResponse({"site": _site(found, [], held)}, status=201)


@api("PUT", "DELETE", confirmed=("PUT", "DELETE"))
async def site(request, pk: int):
    """A site's network as a whole, sent at once to its linked machines, which keep it on trial
    until it proves them reachable; DELETE has them forget it, their networks staying as they
    are."""
    if request.method == "DELETE":
        found = await _site_removed(request.user, pk)
        await database(entries.wrote)(
            Kind.SETTING_CHANGED,
            request=request,
            setting="network_site",
            name=found.name,
            change="removed",
        )
        removed = Site(name=found.name, model={"machines": []})
        machines = [each["computer"] for each in found.model.get("machines", [])]
        await sites.spread(removed, machines, link.account(request.user))
        return HttpResponse(status=204)
    try:
        found = await sites.kept(
            request.user, pk, body(request), link.account(request.user), request
        )
    except sites.Invalid as error:
        return _invalid(error)
    connectors = await database(lambda: list(Connector.objects.filter(site=found)))()
    held = await database(lambda: list(Delivery.objects.filter(site=found)))()
    speed = await database(
        lambda: Speed.objects.filter(site=found, servers__isnull=False).first()
    )()
    measurements = await database(internet.measurements)(found)
    return JsonResponse({"site": _site(found, connectors, held, speed, measurements.get(pk))})


@api("GET", "POST", "PATCH")
async def site_internet(request, pk: int):
    """The traffic the site's active router carries through its WAN now; POST tests the speed of
    the site's internet there and keeps the result, which reaches the site's page as a change."""
    found = await sites.site_of(request.user, pk)
    if request.method == "PATCH":
        await internet.schedule(found, body(request).get("daily"))
        return HttpResponse(status=204)
    account = link.account(request.user)
    if request.method == "GET":
        return JsonResponse(await internet.rate(found, account))
    return JsonResponse({"speed": internet.described(await internet.tested(found, account))})


@api("GET")
async def site_expiry(request, pk: int):
    """When what the site publishes runs out: its zone's registration and the certificates its
    machines hold."""
    return JsonResponse(await expiry.read(await sites.site_of(request.user, pk)))


@api("GET")
async def site_map(request, pk: int):
    """The site's network as a graph of what it holds and how, as its machines tell it now."""
    found = await sites.site_of(request.user, pk)
    view = request.GET.get("view", "physical")
    if view not in ("physical", "logical"):
        raise Refused(400, "invalid")
    return JsonResponse(await graph.drawn(found, request.user, view))


@database
def _connector_of(user, pk: int, connector: int | None) -> tuple[Site, Connector | None]:
    site = sites.held(user, pk)
    if connector is None:
        return site, None
    found = Connector.objects.filter(site=site, pk=connector).first()
    if found is None:
        raise Refused(404, "not_found")
    return site, found


@database
def _connector_saved(
    user, site: Site, found: Connector | None, vendor: str, base: str, secret: str, joined
) -> Connector:
    pem, what = joined
    found = found or Connector(site=site, vendor=vendor)
    found.address, found.certificate = base, pem
    found.secret, found.hint = sealed.seal(equipment.SEALED, secret), secret[-4:]
    found.kept, found.version, found.error, found.changed_by = what.kept, what.version, "", user
    try:
        with transaction.atomic():
            found.save()
    except IntegrityError:
        raise Refused(409, "connector_taken") from None
    return found


async def _connector_written(request, site: Site, found: Connector | None):
    given = body(request)
    vendor = found.vendor if found else given.get("vendor")
    if vendor not in Connector.Vendor.values:
        raise Refused(400, "connector_vendor")
    secret, wanted = given.get("secret") or "", given.get("site") or ""
    if not isinstance(secret, str) or not isinstance(wanted, str):
        raise Refused(400, "connector_secret")
    try:
        base = equipment.address(given.get("address"))
        secret = secret.strip()
        if not secret and found is not None and found.address == base:
            secret = sealed.opened(equipment.SEALED, found.secret) or ""
        if not secret:
            raise equipment.Refused("connector_secret")
        joined = await equipment.joined(vendor, base, secret, wanted)
    except equipment.Refused as refused:
        return JsonResponse({"error": refused.problem, "detail": refused.detail}, status=422)
    saved = await _connector_saved(request.user, site, found, vendor, base, secret, joined)
    await database(entries.wrote)(
        Kind.SETTING_CHANGED,
        request=request,
        setting="network_connector",
        name=f"{site.name}: {saved.address}",
        change="changed" if found else "added",
        secret=True,
    )
    return JsonResponse({"connector": _connector(saved)}, status=200 if found else 201)


@api("POST", confirmed=("POST",))
async def site_connectors(request, pk: int):
    """A connector to the system the site's switches and access points are managed with, joined
    with the secret given and its certificate taken."""
    site, _ = await _connector_of(request.user, pk, None)
    return await _connector_written(request, site, None)


@api("PUT", "DELETE", confirmed=("PUT", "DELETE"))
async def site_connector(request, pk: int, connector: int):
    """The connector joined again, with the secret kept where none is given for the same
    address and its certificate taken anew; DELETE forgets it."""
    site, found = await _connector_of(request.user, pk, connector)
    if request.method == "PUT":
        return await _connector_written(request, site, found)
    await database(found.delete)()
    await database(entries.wrote)(
        Kind.SETTING_CHANGED,
        request=request,
        setting="network_connector",
        name=f"{site.name}: {found.address}",
        change="removed",
    )
    return HttpResponse(status=204)


@api("POST", confirmed=("POST",))
async def site_connector_act(request, pk: int, connector: int):
    """One action on a switch or access point of the site, or on one of its ports, carried out
    by the system the connector joins."""
    site, found = await _connector_of(request.user, pk, connector)
    try:
        act = equipment.asked(body(request))
        await equipment.acted(found, act)
    except equipment.Refused as refused:
        return JsonResponse({"error": refused.problem, "detail": refused.detail}, status=422)
    await database(entries.wrote)(
        Kind.SETTING_CHANGED,
        request=request,
        setting="network_equipment",
        name=" ".join(
            [f"{site.name}: {act.mac}", *([f"port {act.port}"] if act.port is not None else [])]
        ),
        change="changed",
        action=act.action,
    )
    return HttpResponse(status=204)
