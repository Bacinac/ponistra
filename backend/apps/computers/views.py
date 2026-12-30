"""Infrastructure (C4.2, C4.8): the computers a person manages, the codes new ones enroll with,
their managers and sealed secrets, and the machine's own API reached through its link, as the
person.

A manager reaches the whole of a machine's API; anyone else only the console and the snapshot
files of a guest the machine names them the owner of (decision z7), which the agent checks too."""

import json
import re
import secrets
from collections import defaultdict
from datetime import timedelta

from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.utils import timezone

from apps.blobs import store
from apps.blobs.models import Upload
from apps.core.api import Refused, api, body, optional_id
from apps.core.asyncdb import database
from apps.core.sealed import opened
from apps.journal import entries
from apps.locations.guests import named
from apps.network import sites
from apps.users.models import User
from apps.users.sessions import client_ip

from . import alerts, faults, link, machine, seat, streams, wording
from .contract import Alert
from .models import Code, Computer, Manager, Opening, Order, Person, Taskbar, by_title

CHANGES = ("POST", "DELETE")
LIFETIME = timedelta(days=7)
# Without look-alikes (0/O, 1/I/L), in groups of four: read off a screen and typed on a machine.
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
GROUPS = 4
# The most rows one person's order keeps, those long gone falling off its end.
ORDERED = 1000
SECRETS = {
    "recovery-key": (Opening.Secret.RECOVERY_KEY, machine.RECOVERY_KEY),
    "backup-password": (Opening.Secret.BACKUP_PASSWORD, machine.BACKUP_PASSWORD),
}
GUEST = r"/v1/guests/(?P<guest>[^/?]+)"
ALERTS = "v1/alerts"
# The agent contract a page reads, from its `Agent-Contract` header: from 2 a snapshot policy is
# a retention.Keep object where it was a string. A page loaded before the header reads it as a
# string and breaks on an object, so a newer agent's answer is refused it, and so is its write of
# a policy, before it reaches the agent; neither is rewritten into the older form.
KEPT_SINCE = 2
KEPT_READS = [
    (re.compile(r"/v1/backup"), lambda said: "default_keep" in said),
    (re.compile(GUEST), lambda said: "snapshot_policy" not in said),
]
KEPT_WRITES = re.compile(r"/v1/datasets/.+|" + GUEST + r"/backup")
KEPT_FIELDS = {"snapshots", "keep"}
# What a guest's owner who does not manage the machine reaches of it.
OWNED = [
    ("GET", re.compile(GUEST)),
    ("POST", re.compile(GUEST + r"/console")),
    ("GET", re.compile(GUEST + r"/snapshots")),
    ("GET", re.compile(GUEST + r"/snapshots/[^/?]+/files(\?.*)?")),
    ("POST", re.compile(GUEST + r"/snapshots/[^/?]+/files/restore")),
    ("GET", re.compile(GUEST + r"/journal(\?.*)?")),
    ("GET", re.compile(GUEST + r"/journal/units")),
]
# The orders to a machine the journal keeps with who gave them, named as the machine's own tasks
# are where it has one.
ORDERS = [
    (re.compile(r"/v1/machine/restart"), "machine.restart"),
    (re.compile(r"/v1/image/(?P<what>update|rollback|channel|role)"), "image.{what}"),
    (re.compile(r"/v1/pair/take"), "pair.take"),
    (re.compile(r"/v1/transfer/copies/(?P<guest>[^/]+)/start"), "copy.start"),
    (re.compile(r"/v1/transfer/standby/(?P<guest>[^/]+)/return"), "copy.return"),
]
# What firmware leaves in the serial when the maker set none: no two machines told apart by it.
NO_SERIAL = {
    "",
    "0",
    "0123456789",
    "123456789",
    "default string",
    "n/a",
    "none",
    "not applicable",
    "not specified",
    "system serial number",
    "to be filled by o.e.m.",
}


def _person(user) -> dict:
    return {"id": user.pk, "name": user.get_full_name() or user.email, "email": user.email}


def _orphaned():
    living = Manager.objects.filter(user__is_active=True).values("computer")
    return Computer.objects.exclude(pk__in=living)


def _machine_of(found: Computer) -> tuple[str, str, str] | None:
    machine = found.facts.get("machine")
    hardware = machine.get("hardware") if isinstance(machine, dict) else None
    if not isinstance(hardware, dict):
        return None
    serial = str(hardware.get("serial") or "").strip()
    if serial.lower() in NO_SERIAL:
        return None
    return str(hardware.get("vendor") or ""), str(hardware.get("product") or ""), serial


def replaced_by(computers) -> dict:
    """The title of the record that took over each computer installed anew and enrolled again:
    the same machine's later record, whose newest key opens another disk. A linked record is the
    machine itself, never replaced."""
    machines = defaultdict(list)
    for each in computers:
        if (machine := _machine_of(each)) is not None:
            machines[machine].append(each)
    replaced = {}
    for same in machines.values():
        keyed = [each for each in same if each.recovery_key_disk and each.recovery_key_at]
        if not keyed:
            continue
        newest = max(keyed, key=lambda each: each.recovery_key_at)
        for each in same:
            if (
                each.enrolled_at < newest.enrolled_at
                and each.recovery_key_disk != newest.recovery_key_disk
                and not link.connected(each)
            ):
                replaced[each.pk] = newest.title
    return replaced


def _alike(user, found: Computer) -> list[Computer]:
    """The computer and the others the person sees that could be the same machine."""
    seen = {each.pk: each for each in Computer.objects.managed(user)}
    if user.is_staff:
        seen.update((each.pk, each) for each in _orphaned())
    return list({**seen, found.pk: found}.values())


def _described(found: Computer, replaced: dict) -> dict:
    return {
        "id": str(found.pk),
        "name": found.name,
        "title": found.title,
        "connected": link.connected(found),
        "connected_at": found.connected_at,
        "seen_at": found.seen_at,
        "agent": found.agent,
        "facts": found.facts,
        "alerts": _worded(found.alerts),
        "ignored": found.ignored,
        "enrolled_at": found.enrolled_at,
        "left_at": found.left_at,
        "recovery_key_at": found.recovery_key_at,
        "recovery_key_disk": found.recovery_key_disk,
        "replaced_by": replaced.get(found.pk),
        "backup_password_at": found.backup_password_at,
        "taskbar": found.taskbar,
    }


def _worded(given: list[Alert]) -> list[dict]:
    """A machine's alerts, each with what it says in every language of the interface where
    Ponistra words it (`said`)."""
    return [{**each, "said": wording.said(each), "brief": wording.brief(each)} for each in given]


def _code(found: Code) -> dict:
    return {
        "id": found.pk,
        "hint": found.hint,
        "made_at": found.made_at,
        "expires_at": found.expires_at,
    }


def _order(user) -> list[str]:
    return Order.objects.filter(user=user).values_list("ids", flat=True).first() or []


def _listed(user) -> dict:
    # A Linux server with the agent is shown by the watch its reports are read into.
    managed = by_title(each for each in Computer.objects.managed(user) if not each.server)
    orphaned = by_title(each for each in _orphaned() if not each.server) if user.is_staff else []
    replaced = replaced_by(managed + orphaned)
    codes = Code.objects.filter(made_by=user, used_at__isnull=True, expires_at__gt=timezone.now())
    return {
        "computers": [_described(each, replaced) for each in managed],
        "orphaned": [_described(each, replaced) for each in orphaned],
        "codes": [_code(each) for each in codes],
        "can_add": user.is_staff,
        "taskbar": seat.office(),
        "order": _order(user),
    }


def made_code() -> str:
    return "-".join("".join(secrets.choice(ALPHABET) for _ in range(GROUPS)) for _ in range(GROUPS))


def made(user) -> dict:
    if not user.is_staff:
        raise Refused(403, "forbidden")
    code = made_code()
    found = Code.objects.create(
        digest=machine.code_digest(code),
        hint=code[-4:],
        made_by=user,
        expires_at=timezone.now() + LIFETIME,
    )
    return {**_code(found), "code": code}


@api("GET", "POST", confirmed=("POST",))
def computers(request):
    """The computers the person manages, the codes they made that wait for a machine, and to an
    administrator the computers nobody manages any more; POST makes a code, shown only now."""
    if request.method == "POST":
        return JsonResponse(made(request.user), status=201)
    return JsonResponse(_listed(request.user))


@api("DELETE")
def code(request, pk: int):
    found = Code.objects.filter(pk=pk, made_by=request.user, used_at__isnull=True).first()
    if found is None:
        raise Refused(404, "not_found")
    found.delete()
    return HttpResponse(status=204)


def managed(user, pk) -> Computer:
    found = Computer.objects.managed(user).filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    return found


def _detail(user, pk) -> dict:
    found = managed(user, pk)
    people = User.objects.filter(
        pk__in=Manager.objects.filter(computer=found).values("user")
    ).order_by("first_name", "last_name", "email")
    persons = User.objects.filter(
        pk__in=Person.objects.filter(computer=found).values("user")
    ).order_by("first_name", "last_name", "email")
    openings = Opening.objects.filter(computer=found).select_related("by")[:100]
    return {
        **_described(found, replaced_by(_alike(user, found))),
        "quiet": found.quiet,
        "quiet_guests": found.quiet_guests,
        "managers": [_person(each) for each in people],
        "persons": [_person(each) for each in persons],
        "openings": [
            {
                "secret": each.secret,
                "by": each.by and _person(each.by),
                "at": each.at,
                "address": each.address,
            }
            for each in openings
        ],
    }


def _removed(user, pk) -> None:
    found = managed(user, pk)
    with transaction.atomic():
        faults.forgotten(found)
        found.delete()
        machine.forgotten(found)


def _person_of(given) -> User | None:
    if given is None:
        return None
    person = (
        User.objects.filter(pk=given, is_active=True, visitor=False, mailbox=False).first()
        if type(given) is int
        else None
    )
    if person is None:
        raise Refused(400, "invalid_user")
    return person


def _changed(user, pk, given: dict) -> tuple[Computer, list[dict]]:
    """The workstation's own taskbar as given, null back to the office's; what the machine is to
    be sent of it."""
    found = managed(user, pk)
    if "taskbar" not in given:
        raise Refused(400, "invalid_request")
    held = [*(found.taskbar or []), *seat.office()]
    found.taskbar = None if given["taskbar"] is None else seat.checked(given["taskbar"], held)
    if not seat.workstation(found):
        raise Refused(409, "not_workstation")
    found.save(update_fields=["taskbar"])
    return found, found.taskbar if found.taskbar is not None else seat.office()


def _silenced(user, pk, given: dict) -> None:
    found = managed(user, pk)
    quiet = given.get("quiet", found.quiet)
    guests = given.get("quiet_guests", found.quiet_guests)
    ignored = given.get("ignored", list(found.ignored))
    if (
        not isinstance(quiet, bool)
        or not isinstance(guests, list)
        or not isinstance(ignored, list)
        or not all(isinstance(each, str) for each in ignored)
    ):
        raise Refused(400, "invalid_request")
    found.quiet, found.quiet_guests = quiet, sorted({named(each) for each in guests})
    found.ignored = alerts.ignoring(found, ignored)
    with transaction.atomic():
        found.save(update_fields=["quiet", "quiet_guests", "ignored"])
        faults.silenced(found)


@api("GET", "PATCH", "DELETE", confirmed=("DELETE",))
async def computer(request, pk):
    """The computer, its managers and who opened its secrets; PATCH sets a workstation's taskbar
    and sends it to it, or whether a server's managers hear when it (`quiet`) or a guest
    (`quiet_guests`) goes down and which of its raised alerts they ignore (`ignored`, their ids);
    DELETE removes it from Ponistra with its key and password, which ends its link."""
    if request.method == "DELETE":
        await database(_removed)(request.user, pk)
        await link.dropped(pk)
        return HttpResponse(status=204)
    if request.method == "PATCH" and body(request).keys() & {"quiet", "quiet_guests", "ignored"}:
        await database(_silenced)(request.user, pk, body(request))
        faults.changed()
        return HttpResponse(status=204)
    if request.method == "PATCH":
        found, apps = await database(_changed)(request.user, pk, body(request))
        apps = await seat.iconed(apps, found)
        refused = await seat.sent(found, apps, link.account(request.user))
        return JsonResponse({"unsent": [found.title] if refused else []})
    return JsonResponse(await database(_detail)(request.user, pk))


@database
def _office(user, given) -> list[dict]:
    if not user.is_staff:
        raise Refused(403, "forbidden")
    apps = seat.checked(given, seat.office())
    Taskbar.objects.update_or_create(
        pk=1, defaults={"apps": apps, "changed_by": user, "changed_at": timezone.now()}
    )
    return apps


@api("PUT")
async def taskbar(request):
    """The office's taskbar, which an administrator sets for every workstation without a list of
    its own; sent at once to those linked."""
    apps = await seat.iconed(await _office(request.user, body(request).get("apps")))
    unsent = await seat.spread(apps, link.account(request.user))
    return JsonResponse({"unsent": unsent})


@api("PUT")
def order(request):
    """Puts the rows given in this order, before those the person placed earlier."""
    ids = body(request).get("ids")
    if not isinstance(ids, list) or not all(
        isinstance(each, str) and len(each) <= 200 for each in ids
    ):
        raise Refused(400, "invalid_order")
    with transaction.atomic():
        Order.objects.get_or_create(user=request.user)
        kept = Order.objects.select_for_update().get(user=request.user)
        kept.ids = list(dict.fromkeys(ids + kept.ids))[:ORDERED]
        kept.save(update_fields=["ids"])
    return HttpResponse(status=204)


@api("POST", confirmed=("POST",))
def taken_over(request, pk):
    """An administrator takes over a computer nobody manages any more, as when its last manager
    was erased."""
    if not request.user.is_staff:
        raise Refused(403, "forbidden")
    found = _orphaned().filter(pk=pk).first()
    if found is None:
        raise Refused(404, "not_found")
    Manager.objects.get_or_create(computer=found, user=request.user)
    return HttpResponse(status=204)


@api("POST")
def managers(request, pk):
    found = managed(request.user, pk)
    person = _person_of(body(request).get("user"))
    if person is None:
        raise Refused(400, "invalid_user")
    Manager.objects.get_or_create(computer=found, user=person)
    return HttpResponse(status=204)


@api("DELETE")
def manager(request, pk, user: int):
    found = managed(request.user, pk)
    with transaction.atomic():
        held = list(Manager.objects.select_for_update().filter(computer=found))
        if not any(each.user_id == user for each in held):
            raise Refused(404, "not_found")
        if len(held) == 1:
            raise Refused(409, "last_manager")
        Manager.objects.filter(computer=found, user_id=user).delete()
    return HttpResponse(status=204)


@api("POST")
def persons(request, pk):
    """Someone who may sign in at the workstation's screen; the machine asks at each sign-in, so
    a change holds from the next one without being sent."""
    found = managed(request.user, pk)
    if not seat.workstation(found):
        raise Refused(409, "not_workstation")
    person = _person_of(body(request).get("user"))
    if person is None:
        raise Refused(400, "invalid_user")
    Person.objects.get_or_create(computer=found, user=person)
    return HttpResponse(status=204)


@api("DELETE")
def person(request, pk, user: int):
    found = managed(request.user, pk)
    if not Person.objects.filter(computer=found, user_id=user).delete()[0]:
        raise Refused(404, "not_found")
    return HttpResponse(status=204)


@api("POST", confirmed=("POST",))
def secret(request, pk, which: str):
    """The computer's recovery key or backup password, for its manager freshly confirmed; each
    opening is recorded on the computer."""
    if which not in SECRETS:
        raise Refused(404, "not_found")
    kind, purpose = SECRETS[which]
    found = managed(request.user, pk)
    field = kind.value
    sealed = getattr(found, field)
    if sealed is None:
        raise Refused(404, "not_kept")
    value = opened(purpose, sealed)
    if value is None:
        raise Refused(500, "secret_unreadable")
    Opening.objects.create(
        computer=found, secret=kind, by=request.user, address=client_ip(request) or None
    )
    return JsonResponse({"value": value, "at": getattr(found, f"{field}_at")})


def _reached(user, pk) -> tuple[Computer, bool]:
    found = Computer.objects.filter(pk=pk, left_at__isnull=True).first()
    if found is None:
        raise Refused(404, "not_found")
    return found, Computer.objects.managed(user).filter(pk=pk).exists()


def _given(request):
    if not request.body:
        return None
    try:
        return json.loads(request.body)
    except ValueError:
        raise Refused(400, "invalid_json") from None


async def _owns(found: Computer, account: str, path: str, method: str) -> bool:
    for allowed, pattern in OWNED:
        if method == allowed and (matched := pattern.fullmatch(path)):
            status, _, answer = await link.requested(
                found, "GET", f"/v1/guests/{matched['guest']}", account
            )
            if status != 200:
                return False
            try:
                return json.loads(answer).get("owner") == account
            except ValueError, AttributeError:
                return False
    return False


@database
def _ordered(request, found: Computer, path: str) -> None:
    for pattern, order in ORDERS:
        if matched := pattern.fullmatch(path):
            given = matched.groupdict()
            entries.wrote(
                entries.Kind.MACHINE_ORDERED,
                request=request,
                computer=found.title,
                order=order.format(**given),
                **{key: value for key, value in given.items() if key == "guest"},
            )
            return


def _contract(request) -> int:
    given = request.headers.get("Agent-Contract", "")
    return int(given) if given.isdigit() else 1


def _newer(path: str, answer: bytes) -> bool:
    """Whether an answer to a read of a snapshot policy carries it as a newer agent does."""
    for pattern, newer in KEPT_READS:
        if pattern.fullmatch(path):
            try:
                said = json.loads(answer)
            except ValueError:
                return False
            return isinstance(said, dict) and newer(said)
    return False


def _alerts_worded(answer: bytes) -> bytes:
    try:
        given = json.loads(answer)
    except ValueError:
        return answer
    if not isinstance(given, list) or not all(isinstance(each, dict) for each in given):
        return answer
    return json.dumps(_worded(given)).encode()


@api("GET", "POST", "PUT", "DELETE")
async def agent(request, pk, rest: str):
    """The machine's API at `/v1/…`, run on the machine as the person."""
    found, manages = await database(_reached)(request.user, pk)
    path = "/" + rest
    if query := request.META.get("QUERY_STRING"):
        path += "?" + query
    account = link.account(request.user)
    if not manages and not await _owns(found, account, path, request.method):
        raise Refused(403, "forbidden")
    older = _contract(request) < KEPT_SINCE
    if older and request.method != "GET" and KEPT_WRITES.fullmatch("/" + rest):
        given = _given(request)
        if isinstance(given, dict) and KEPT_FIELDS & given.keys():
            raise Refused(409, "agent_contract")
    status, content_type, answer = await link.requested(
        found, request.method, path, account, _given(request)
    )
    if older and status == 200 and request.method == "GET" and _newer("/" + rest, answer):
        raise Refused(409, "agent_contract")
    if status == 200 and request.method == "GET" and rest == ALERTS:
        answer = _alerts_worded(answer)
    if status < 300 and request.method == "POST":
        await faults.asked(found, request.method, "/" + rest)
        await _ordered(request, found, "/" + rest)
    if status < 300 and request.method == "PUT" and re.fullmatch(GUEST, "/" + rest):
        given = _given(request)
        if isinstance(given, dict) and "nics" in given:
            sites.soon(sites.guests_changed(found.pk))
    response = HttpResponse(answer, status=status, content_type=content_type or None)
    if not answer:
        del response["Content-Type"]
    return response


@database
def _upload(user, given) -> tuple[Upload, str]:
    found = Upload.objects.filter(pk=given, user=user, blob__isnull=False).first()
    if found is None:
        raise Refused(400, "invalid_upload")
    return found, str(store.path_of(found.blob_id))


@api("POST")
async def uploaded(request, pk, rest: str):
    """A file uploaded to Ponistra (`upload` names it) sent on as the body of the machine's
    request at `/v1/…`, through a stream of its own: an ISO is larger than a frame."""
    found, manages = await database(_reached)(request.user, pk)
    if not manages:
        raise Refused(403, "forbidden")
    given = optional_id(body(request).get("upload"))
    if given is None:
        raise Refused(400, "invalid_upload")
    held, place = await _upload(request.user, given)
    path = "/" + rest
    if query := request.META.get("QUERY_STRING"):
        path += "?" + query
    try:
        status, content_type, answer = await streams.uploaded(
            found, "POST", path, link.account(request.user), store.streamed(open(place, "rb"))
        )
    except streams.Refused as refused:
        raise Refused(refused.status, refused.error) from None
    finally:
        await database(held.delete)()
    response = HttpResponse(answer, status=status, content_type=content_type or None)
    if not answer:
        del response["Content-Type"]
    return response
