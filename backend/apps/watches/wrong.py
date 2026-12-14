"""The watches' faults as `health.faults` reads them: an address, a tunnel or a job that is down,
a server that fell silent, and what a server reported wrong on itself."""

from datetime import datetime, timedelta

from apps.core.asyncdb import database
from apps.health.faults import CRITICAL, Fault, Held, administrators

from . import ignoring, report
from .models import Watch

SOURCE = "watches"
# As much of a job's own words as leaves Ponistra with the alarm.
SAID = 100
WORDS = {
    "hr": {
        "timeout": "Ne odgovara na vrijeme.",
        "refused": "Odbija vezu.",
        "name": "Ime poslužitelja nije pronađeno.",
        "certificate": "Certifikat nije valjan: {detail}",
        "connection": "Nije dostupno: {detail}",
        "status": "Odgovara statusom {detail}.",
        "word": "U odgovoru nema traženog teksta.",
        "slow": "Odgovara sporo: {detail}.",
        "tunnel_down": "Tunel nema nijednu vezu.",
        "tunnel_degraded": "Tunel je oslabljen, broj veza: {detail}.",
        "tunnel_missing": "Tunel više ne postoji.",
        "tunnel_token": "Nema tokena kojim se čita stanje tunela.",
        "tunnel_unread": "Stanje tunela nije pročitano: {detail}",
        "silent": "Ne javlja se.",
        "reported": "Javlja grešku: {detail}",
        "disk": "Disk {name} popunjen je {detail}.",
        "memory": "Memorija je zauzeta {detail}.",
        "array": "Polje diskova {name} nije ispravno: {detail}",
        "unit": "Servis {name} je pao.",
        "container": "Kontejner {name} ne radi: {detail}",
        "unread": "Stanje nije pročitano: {name}",
    },
    "en": {
        "timeout": "Does not answer in time.",
        "refused": "Refuses the connection.",
        "name": "The server's name was not found.",
        "certificate": "The certificate is not valid: {detail}",
        "connection": "Cannot be reached: {detail}",
        "status": "Answers with status {detail}.",
        "word": "The answer does not hold the text expected.",
        "slow": "Answers slowly: {detail}.",
        "tunnel_down": "The tunnel holds no connection.",
        "tunnel_degraded": "The tunnel is weakened, connections: {detail}.",
        "tunnel_missing": "The tunnel is no longer there.",
        "tunnel_token": "There is no token to read the tunnel's state with.",
        "tunnel_unread": "The tunnel's state was not read: {detail}",
        "silent": "Does not report.",
        "reported": "Reports an error: {detail}",
        "disk": "Disk {name} is {detail} full.",
        "memory": "Memory is {detail} used.",
        "array": "Disk array {name} is not in order: {detail}",
        "unit": "Service {name} failed.",
        "container": "Container {name} does not work: {detail}",
        "unread": "State not read: {name}",
    },
}


def url(watch: Watch) -> str:
    kept = "servers" if watch.kind == Watch.Kind.SERVER else "watches"
    return f"/computers/{kept}/{watch.pk}"


def found() -> list[Fault | Held]:
    told = administrators()
    wrong: list[Fault | Held] = []
    for watch in Watch.objects.filter(paused=False):
        if watch.state == Watch.State.DOWN:
            wrong.append(
                Fault(
                    key=f"{watch.pk}/down",
                    kind=watch.error,
                    users=told,
                    name=watch.name,
                    severity=CRITICAL,
                    detail={"detail": watch.detail[:SAID]},
                    url=url(watch),
                    since=watch.since,
                )
            )
            # A silent server says nothing of what was wrong on it.
            wrong.append(Held(f"{watch.pk}/"))
            continue
        wrong += [
            Fault(
                key=f"{watch.pk}/{key}",
                kind=fault["kind"],
                users=told,
                name=watch.name,
                severity=fault["severity"],
                detail={"name": fault["name"], "detail": fault["detail"]},
                url=url(watch),
                since=datetime.fromisoformat(fault["since"]),
                grace=report.GRACE.get(fault["kind"], timedelta(0)),
            )
            for key, fault in watch.faults.items()
            if not ignoring.ignored(watch, key, fault)
        ]
    return wrong


read = database(found, own_thread=True)
