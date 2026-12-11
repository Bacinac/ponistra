"""What is wrong on the Docker hosts, as a source of `health.faults` (AL2): a container that should
work and does not, and a host whose Docker does not answer. Read from what the hosts' watch
(`live`) and sampling (`course`) last found, with no request of its own."""

from datetime import timedelta

from django.utils import timezone

from apps.computers import link
from apps.computers.models import Computer, Manager
from apps.core.asyncdb import database
from apps.health.faults import CRITICAL, Fault, Held, administrators
from apps.health.models import Problem
from apps.locations.reach import roles
from apps.users.models import User

from . import course, live, titles
from .models import Host

SOURCE = "containers"
WORDS = {
    "hr": {
        "unhealthy": "Kontejner nije ispravan: {container}",
        "loops": "Kontejner se stalno ponovno pokreće: {container}",
        "ended": "Kontejner ne radi: {container}",
        "silent": "Docker ne odgovara",
    },
    "en": {
        "unhealthy": "A container is unhealthy: {container}",
        "loops": "A container restarts over and over: {container}",
        "ended": "A container is down: {container}",
        "silent": "Docker does not answer",
    },
}
# A container made anew by an update is unhealthy or restarts for a moment.
AILS = timedelta(minutes=2)
SILENT = timedelta(minutes=10)
# The hosts are found and read again within this long of Ponistra's own start.
SETTLING = timedelta(minutes=5)

_started = timezone.now()


def _guest_hosts(hosts: list[str]) -> dict[str, tuple[str, list[int]]]:
    """Each guest's name and who is told of it: its machine's managers, of one with an owner only
    the owner."""
    found = {}
    names = {each.pk: each.title for each in Computer.objects.filter(left_at__isnull=True)}
    managers = list(Manager.objects.filter(user__is_active=True).select_related("user"))
    for host in hosts:
        computer, _, guest = host.partition("/")
        owner = live.watched[host].owner if host in live.watched else ""
        for pk, name in names.items():
            if str(pk) == computer:
                told = [
                    each.user_id
                    for each in managers
                    if each.computer_id == pk and owner in ("", link.account(each.user))
                ]
                found[host] = (f"{name} / {guest}", told)
    return found


def _locations(hosts: list[str]) -> dict[str, tuple[str, list[int]]]:
    """Each location's name and the administrators who reach it."""
    held = Host.objects.select_related("location").filter(location__in=hosts)
    found = {str(each.location_id): (each.location.name, []) for each in held}
    for user in User.objects.filter(pk__in=administrators()):
        for pk in held.filter(location__in=roles(user)).values_list("location", flat=True):
            found[str(pk)][1].append(user.pk)
    return found


def _of_guests() -> set[str]:
    """The locations whose daemon is a guest's: one that does not answer is told of as the guest,
    its Docker or its server, and not at all where someone stopped or removed the guest."""
    enrolled = {
        str(pk) for pk in Computer.objects.filter(left_at=None).values_list("pk", flat=True)
    }
    known = course.daemons()
    theirs = {daemon for host, daemon in known.items() if host.partition("/")[0] in enrolled}
    return {host for host, daemon in known.items() if "/" not in host and daemon in theirs}


def _read() -> list[Fault | Held]:
    now = timezone.now()
    if now - _started < SETTLING:
        return [Held()]
    hosts = list(live.watched)
    named = _guest_hosts([each for each in hosts if "/" in each])
    named |= _locations([each for each in hosts if "/" not in each])
    of_guests = _of_guests()
    given = titles.of_containers()
    found: list[Fault | Held] = []
    for host, (name, users) in named.items():
        if course.twinned(host):
            continue
        held = course.course(host)
        stale = held is None or now.timestamp() - held.read_at > course.STALE
        if host in of_guests and (stale or host in live.silent):
            continue
        url = f"/computers/containers/{host}"
        if host in live.silent:
            found.append(
                Fault(
                    f"{host}/:docker",
                    "silent",
                    users,
                    name=name,
                    severity=CRITICAL,
                    url=url,
                    since=live.silent[host],
                    grace=SILENT,
                )
            )
        if stale:
            found.append(Held(f"{host}/"))
            continue
        found += [
            Fault(
                f"{host}/{each.name}",
                each.why,
                users,
                name=name,
                severity=CRITICAL,
                detail={"container": given.get((held.daemon[0], each.name), each.name)},
                url=f"{url}/c/{each.name}",
                grace=AILS,
            )
            for each in held.ailing
        ]
    return found + _away(set(named))


def _away(known: set[str]) -> list[Held]:
    """The guests that are no hosts now because their server is off its link, or because they
    went down themselves, which is told of as theirs."""
    down = set(
        Problem.objects.filter(source="computers", kind="guest").values_list("key", flat=True)
    )
    found = []
    for pk in Computer.objects.filter(left_at__isnull=True).values_list("pk", flat=True):
        if not link.connected(pk):
            found.append(Held(f"{pk}/"))
        found += [
            Held(f"{pk}/{name}/")
            for name in (key.split("/")[2] for key in down if key.startswith(f"{pk}/guest/"))
            if f"{pk}/{name}" not in known
        ]
    return found


read = database(_read, own_thread=True)
