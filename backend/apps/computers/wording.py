"""A machine's alert in its reader's language (ponistra-os `agent/API.md`, Alerts): Ponistra's own
words for its kind, filled from the values the agent sends in `detail`. An alert without them,
an older agent's or a `fault`, whose text another unit wrote freely, keeps the agent's own
text."""

from collections.abc import Callable
from datetime import date, datetime
from logging import getLogger

from django.utils import timezone

log = getLogger(__name__)

LANGUAGES = ("hr", "en")

WORDS = {
    "hr": {
        "resource": {"cpu": "procesor", "memory": "memoriju", "io": "diskove"},
        "pressure": (
            "Zadaci su čekali na {resource} {least} do {most} % svake od zadnjih {minutes} minuta"
        ),
        "pressure.guests": "; najviše troše {guests}",
        "filesystem": "{subject} je pun {percent} %: slobodno {free} od {size}",
        "pool-space": "Pool {subject} je pun {percent} %: slobodno {free} od {size}",
        "pool-filling": (
            "Pool {subject} bit će pun {percent} % oko {day}, punjenjem kakvo je bilo"
            " zadnjih {days} dana"
        ),
        "pool": "Pool {subject} {parts}",
        "pool.state": "je u stanju {state}",
        "pool.errors": (
            "ima grešaka čitanja {read}, pisanja {write} i kontrolnog zbroja {checksum}"
        ),
        "pool.scrub": "ima grešaka u zadnjem scrubu: {errors}",
        "scrub.finished": "Pool {subject} zadnji je put provjeren (scrub) {since}",
        "scrub.canceled": (
            "Pool {subject} zadnji je put provjeren (scrub) {since}, a taj je scrub prekinut"
        ),
        "scrub.never": "Pool {subject} napravljen je {since} i otad nije provjeren (scrub)",
        "disk": "Disk {name}: {parts}",
        "disk.failed": "ne prolazi vlastitu provjeru zdravlja (SMART): zamijenite ga",
        "disk.count": "{what}: {value}",
        "disk.rose": "{what}: porasli s {from} na {value}",
        "disk.worn": "istrošeno {percent} % izdržljivosti",
        "disk.counts": {
            "pending_sectors": "sektori koji čekaju premještanje",
            "reallocated_sectors": "premješteni sektori",
            "media_errors": "greške medija",
        },
        "guest": (
            "Gost {subject} sam se zaustavio ili ponovno pokrenuo {times} puta u zadnjih"
            " {minutes} minuta, zadnji put u {last}"
        ),
        "guest-updates": "Gost {subject} {parts}",
        "guest-updates.unattended": (
            "ne instalira sam sigurnosna ažuriranja (unattended-upgrades je isključen)"
        ),
        "guest-updates.made": "nije se ažurirao otkad je napravljen prije {days} dana",
        "guest-updates.updated": "zadnji se put ažurirao prije {days} dana",
        "guest-updates.restart": "čeka ponovno pokretanje da dovrši ažuriranja, od {since}",
        "guest-snapshots": (
            "Snimke gosta {subject} drže {snapshots} od {size} njegova korijena ({percent} %):"
            " obrišite starije snimke"
        ),
        "guest-memory": (
            "Gost {subject} ostao je bez memorije: jezgra je u zadnja 24 sata ubila"
            " {kills} njegovih procesa, zadnji{process} u {last}"
        ),
        "battery": "Baterija {subject} na {percent} %, prazni se",
        "update": "Ponovno pokretanje primjenjuje {version}",
        "units": "Neuspjele usluge: {units}",
        "restart.hung": (
            "Prethodno gašenje zapelo je u završnoj fazi nakon što je dnevnik stao u {at}, dok"
            " watchdog{watchdog} nije resetirao računalo; ovo je pokretanje došlo {seconds} s"
            " kasnije"
        ),
        "restart.watchdog": (
            "Watchdog{watchdog} resetirao je računalo dok je radilo; zadnji zapis prethodnog"
            " pokretanja, u {at}: {last}"
        ),
        "restart.panic": (
            "Jezgra je pala u prethodnom pokretanju ({panic}); njezin zadnji zapis, u {at}: {last}"
        ),
        "restart.cut": (
            "Prethodno pokretanje završilo je bez gašenja (nestanak struje, držana tipka"
            " uključivanja ili reset); zadnji zapis, u {at}: {last}"
        ),
        "pool-export": (
            "Zadnje gašenje nije moglo izvesti pool {subject} ({error}), pa ga je ovo pokretanje"
            " uvezlo kao nakon pada; {held}"
        ),
        "pool-export.held": "drži ga: {holders}",
        "pool-export.free": "ništa ga nije držalo",
        "network": "Mreža, {subject}: {error}",
        "carrier": (
            "Port {subject} danas je izgubio vezu {times}, zadnji put u {last} {lasted}: kabel,"
            " port preklopnika ili kartica ne rade kako treba"
        ),
        "carrier.once": "jednom",
        "carrier.times": "{times} puta",
        "carrier.lasted": "na {seconds} s",
        "carrier.out": "i još je bez veze",
        "backup.what": {"guest": "Gost", "dataset": "Skup podataka"},
        "backup.of": {"guest": "gosta", "dataset": "skupa podataka"},
        "backup.late": "{what} {name} nema kopiju od {since} (kopija {every})",
        "backup.failed": "Kopija {of} {name} nije uspjela {at}: {error}",
        "backup.waiting": "Gost {name} se ne kopira: {reason}",
        "backup.rule": "Nema pravila kopiranja: {guests} se ne kopiraju s računala",
        "every.night": "svake noći",
        "every.h": "svakih {n} h",
        "every.d": "svakih {n} dana",
        "backup-test": "Proba vraćanja gosta {name} iz kopije {copy} nije uspjela {at}: {error}",
        "backup-repository.check": "Provjera repozitorija kopija nije uspjela {at}: {error}",
        "backup-repository.prune": (
            "Uklanjanje starih kopija iz repozitorija nije uspjelo {at}: {error}"
        ),
        "standby.held": "Zaustavljen kao zaštićeni gost: {held}",
        "standby.error": "Pričuvna kopija na {target} ne uspijeva: {error}",
        "standby.from": "Pričuvna kopija na {target} je od {from}",
        "standby.differs": "Pričuvna kopija na {target} razlikuje se od gosta ovdje: {differs}",
        "standby.copy": "Pričuvna kopija gosta s {source} radi ovdje od {since}",
        "standby.without": ", bez {without}",
        "replication.failed": "Skup podataka {subject} nije repliciran na {target}: {error}",
        "replication.stale": "Skup podataka {subject} zadnji je put repliciran na {target} {at}",
        "ups.state": "UPS {name} {parts}",
        "ups.battery": "radi na bateriji",
        "ups.charge": ", napunjenost {charge} %",
        "ups.minutes": ", preostalo {minutes} min",
        "ups.replace": "traži novu bateriju",
        "ups.overload": "preopterećen je",
        "ups.shutdown": "ugasio je računalo ({reason})",
        "ups.unreadable": "UPS {name} ne može se pročitati: {error}",
        "ups.cycle": (
            "UPS ne može isključiti i ponovno uključiti napajanje računala ({reason}), pa dug"
            " nestanak struje završava naglim gašenjem"
        ),
        "pool-sync.stalled": (
            "Pool {subject} ništa nije zapisao {lasted} (txg {txg} otvoren od {since})"
        ),
        "pool-sync.state": ", pool je u stanju {state}",
        "pool-sync.waiting": "; čekaju na njega: {commands}",
        "pool-sync.hangs": "Naredba zfs na poolu {subject} visi: {commands}",
        "pool-sync.hangs.any": "Naredba zfs visi: {commands}",
        "pool-sync.command": "{command} radi {lasted} (pid {pid}, stanje {state})",
        "pool-sync.more": " i još {more}",
        "minutes": "{n} min",
        "seconds": "{n} s",
        "date": "%d.%m.%Y.",
        "time": "%d.%m.%Y. %H:%M",
        "decimal": ",",
    },
    "en": {
        "resource": {"cpu": "the CPU", "memory": "memory", "io": "the disks"},
        "pressure": (
            "Tasks waited for {resource} {least} to {most} % of each of the last {minutes} minutes"
        ),
        "pressure.guests": "; most of it goes to {guests}",
        "filesystem": "{subject} is {percent} % full: {free} free of {size}",
        "pool-space": "Pool {subject} is {percent} % full: {free} free of {size}",
        "pool-filling": (
            "Pool {subject} reaches {percent} % full around {day} at its pace of the last"
            " {days} days"
        ),
        "pool": "Pool {subject} {parts}",
        "pool.state": "is {state}",
        "pool.errors": "has {read} read, {write} write and {checksum} checksum errors",
        "pool.scrub": "had {errors} errors in its last scrub",
        "scrub.finished": "Pool {subject} was last scrubbed on {since}",
        "scrub.canceled": (
            "Pool {subject} was last scrubbed on {since}, and that scrub was canceled"
        ),
        "scrub.never": "Pool {subject} was made on {since} and never scrubbed since",
        "disk": "Disk {name}: {parts}",
        "disk.failed": "fails its own health check (SMART): replace it",
        "disk.count": "{value} {what}",
        "disk.rose": "{what} rose from {from} to {value}",
        "disk.worn": "{percent} % of its endurance used",
        "disk.counts": {
            "pending_sectors": "sectors waiting to be reallocated",
            "reallocated_sectors": "reallocated sectors",
            "media_errors": "media errors",
        },
        "guest": (
            "Guest {subject} stopped or restarted on its own {times} times in the last"
            " {minutes} minutes, last at {last}"
        ),
        "guest-updates": "Guest {subject} {parts}",
        "guest-updates.unattended": (
            "does not install its security updates itself (unattended-upgrades is off)"
        ),
        "guest-updates.made": "has not updated itself since it was made {days} days ago",
        "guest-updates.updated": "last updated itself {days} days ago",
        "guest-updates.restart": "waits for a restart to finish its updates, since {since}",
        "guest-snapshots": (
            "Snapshots of guest {subject} hold {snapshots} of its root's {size} ({percent} %):"
            " delete older snapshots"
        ),
        "guest-memory": (
            "Guest {subject} ran out of memory: the kernel killed {kills} of its processes"
            " in the last 24 hours, the last{process} at {last}"
        ),
        "battery": "Battery {subject} at {percent} %, discharging",
        "update": "A restart applies {version}",
        "units": "Failed services: {units}",
        "restart.hung": (
            "The previous shutdown hung in its final stage after the journal stopped at {at},"
            " until the watchdog{watchdog} reset the machine; this start came {seconds} s later"
        ),
        "restart.watchdog": (
            "The watchdog{watchdog} reset the machine while it ran; the previous start's last"
            " record, at {at}: {last}"
        ),
        "restart.panic": (
            "The kernel panicked in the previous start ({panic}); its last record, at {at}: {last}"
        ),
        "restart.cut": (
            "The previous start ended without finishing its shutdown (a power cut, the power"
            " button held or a reset); its last record, at {at}: {last}"
        ),
        "pool-export": (
            "The last shutdown could not export pool {subject} ({error}), so this start"
            " imported it as after a crash; {held}"
        ),
        "pool-export.held": "held by: {holders}",
        "pool-export.free": "nothing was found holding it",
        "network": "The network's {subject}: {error}",
        "carrier": (
            "Port {subject} lost its carrier {times} today, last at {last} {lasted}: the cable,"
            " the switch's port or the card fails"
        ),
        "carrier.once": "once",
        "carrier.times": "{times} times",
        "carrier.lasted": "for {seconds} s",
        "carrier.out": "and is still out",
        "backup.what": {"guest": "Guest", "dataset": "Dataset"},
        "backup.of": {"guest": "guest", "dataset": "dataset"},
        "backup.late": "{what} {name} has no copy since {since} (copied {every})",
        "backup.failed": "The copy of {of} {name} failed at {at}: {error}",
        "backup.waiting": "Guest {name} is not copied: {reason}",
        "backup.rule": "No backup rule: {guests} not copied off the machine",
        "every.night": "every night",
        "every.h": "every {n} h",
        "every.d": "every {n} days",
        "backup-test": "The restore test of guest {name} from copy {copy} failed at {at}: {error}",
        "backup-repository.check": "The check of the backup repository failed at {at}: {error}",
        "backup-repository.prune": (
            "Removing old copies from the backup repository failed at {at}: {error}"
        ),
        "standby.held": "Stopped as a protected guest: {held}",
        "standby.error": "The standby copy on {target} fails: {error}",
        "standby.from": "The standby copy on {target} is from {from}",
        "standby.differs": "The standby copy on {target} differs from the guest here: {differs}",
        "standby.copy": "The standby copy of {source}'s guest runs here since {since}",
        "standby.without": ", without its {without}",
        "replication.failed": "Dataset {subject} was not replicated to {target}: {error}",
        "replication.stale": "Dataset {subject} was last replicated to {target} at {at}",
        "ups.state": "UPS {name} {parts}",
        "ups.battery": "runs on battery",
        "ups.charge": ", {charge} % charge",
        "ups.minutes": ", {minutes} min left",
        "ups.replace": "asks for a new battery",
        "ups.overload": "is overloaded",
        "ups.shutdown": "shut the machine down ({reason})",
        "ups.unreadable": "UPS {name} cannot be read: {error}",
        "ups.cycle": (
            "A UPS cannot cycle the machine's power ({reason}), so a long outage ends in a hard cut"
        ),
        "pool-sync.stalled": (
            "Pool {subject} has written nothing for {lasted} (txg {txg} open since {since})"
        ),
        "pool-sync.state": ", the pool is {state}",
        "pool-sync.waiting": "; waiting on it: {commands}",
        "pool-sync.hangs": "A zfs command on pool {subject} hangs: {commands}",
        "pool-sync.hangs.any": "A zfs command hangs: {commands}",
        "pool-sync.command": "{command} has run for {lasted} (pid {pid}, state {state})",
        "pool-sync.more": " and {more} more",
        "minutes": "{n} min",
        "seconds": "{n} s",
        "date": "%d %b %Y",
        "time": "%d %b %Y %H:%M",
        "decimal": ".",
    },
}


class _Words:
    """One language's words and the shapes it gives sizes and times."""

    def __init__(self, language: str):
        self.words = WORDS[language]

    def __getitem__(self, key: str):
        return self.words[key]

    def say(self, key: str, **given) -> str:
        return self.words[key].format(**given)

    def space(self, size: int) -> str:
        """In GB, the one unit space has everywhere."""
        return f"{size / 1e9:.1f}".replace(".", self.words["decimal"]) + " GB"

    def moment(self, given: str) -> datetime:
        return timezone.localtime(datetime.fromisoformat(given))

    def time(self, given: str) -> str:
        return self.moment(given).strftime(self.words["time"])

    def clock(self, given: str) -> str:
        return self.moment(given).strftime("%H:%M")

    def date(self, given: str) -> str:
        return self.moment(given).strftime(self.words["date"])

    def day(self, given: str) -> str:
        return date.fromisoformat(given).strftime(self.words["date"])


def _pressure(w: _Words, subject: str, d: dict) -> str:
    said = w.say(
        "pressure",
        resource=w["resource"][subject],
        least=int(d["least"]),
        most=int(d["most"]),
        minutes=int(d["minutes"]),
    )
    if guests := d.get("guests"):
        said += w.say("pressure.guests", guests=", ".join(guests))
    return said


def _space(kind: str) -> Callable[[_Words, str, dict], str]:
    def said(w: _Words, subject: str, d: dict) -> str:
        return w.say(
            kind,
            subject=subject,
            percent=int(d["percent"]),
            free=w.space(d["free"]),
            size=w.space(d["size"]),
        )

    return said


def _filling(w: _Words, subject: str, d: dict) -> str:
    return w.say(
        "pool-filling",
        subject=subject,
        percent=int(d["percent"]),
        day=w.day(d["day"]),
        days=int(d["days"]),
    )


def _pool(w: _Words, subject: str, d: dict) -> str:
    parts = []
    if d["state"] != "ONLINE":
        parts.append(w.say("pool.state", state=d["state"]))
    read, write, checksum = d["read_errors"], d["write_errors"], d["checksum_errors"]
    if read + write + checksum > 0:
        parts.append(w.say("pool.errors", read=read, write=write, checksum=checksum))
    if d["scrub_errors"] > 0:
        parts.append(w.say("pool.scrub", errors=d["scrub_errors"]))
    return w.say("pool", subject=subject, parts="; ".join(parts))


def _scrub(w: _Words, subject: str, d: dict) -> str:
    return w.say(f"scrub.{d['last']}", subject=subject, since=w.date(d["since"]))


def _disk(w: _Words, subject: str, d: dict) -> str:
    parts = [w["disk.failed"]] if d["smart_failed"] else []
    for each in d["counts"]:
        what = w["disk.counts"][each["count"]]
        if "from" in each:
            parts.append(
                w.say("disk.rose", what=what, value=each["value"], **{"from": each["from"]})
            )
        else:
            parts.append(w.say("disk.count", what=what, value=each["value"]))
    if "percent_used" in d:
        parts.append(w.say("disk.worn", percent=d["percent_used"]))
    of = [each for each in (d["model"], d["pool"] and f"pool {d['pool']}") if each]
    name = f"{d['name']} ({', '.join(of)})" if of else d["name"]
    return w.say("disk", name=name, parts="; ".join(parts))


def _guest(w: _Words, subject: str, d: dict) -> str:
    return w.say(
        "guest", subject=subject, times=d["times"], minutes=d["minutes"], last=w.clock(d["last"])
    )


def _updates(w: _Words, subject: str, d: dict) -> str:
    parts = [] if d["unattended"] else [w["guest-updates.unattended"]]
    if "made_days" in d:
        parts.append(w.say("guest-updates.made", days=d["made_days"]))
    if "updated_days" in d:
        parts.append(w.say("guest-updates.updated", days=d["updated_days"]))
    if "restart_since" in d:
        parts.append(w.say("guest-updates.restart", since=w.time(d["restart_since"])))
    return w.say("guest-updates", subject=subject, parts="; ".join(parts))


def _snapshots(w: _Words, subject: str, d: dict) -> str:
    return w.say(
        "guest-snapshots",
        subject=subject,
        percent=int(d["percent"]),
        snapshots=w.space(d["snapshots"]),
        size=w.space(d["size"]),
    )


def _memory(w: _Words, subject: str, d: dict) -> str:
    process = f" ({d['process']})" if d.get("process") else ""
    return w.say(
        "guest-memory",
        subject=subject,
        kills=d["kills"],
        process=process,
        last=w.time(d["last"]),
    )


def _restart(w: _Words, subject: str, d: dict) -> str:
    how = d["how"]
    watchdog = f" ({d['watchdog']})" if d.get("watchdog") else ""
    return w.say(
        f"restart.{how}",
        at=w.time(d["at"]),
        watchdog=watchdog,
        seconds=d.get("seconds", ""),
        panic=d.get("panic", ""),
        last=d.get("last", ""),
    )


def _export(w: _Words, subject: str, d: dict) -> str:
    holders = d["holders"]
    held = (
        w.say("pool-export.held", holders="; ".join(holders)) if holders else w["pool-export.free"]
    )
    return w.say("pool-export", subject=subject, error=d["error"], held=held)


def _carrier(w: _Words, subject: str, d: dict) -> str:
    times = d["times"]
    return w.say(
        "carrier",
        subject=subject,
        times=w["carrier.once"] if times == 1 else w.say("carrier.times", times=times),
        last=w.clock(d["last"]),
        lasted=(
            w.say("carrier.lasted", seconds=d["seconds"]) if "seconds" in d else w["carrier.out"]
        ),
    )


def _every(w: _Words, every: str) -> str:
    if every in ("", "1d"):
        return w["every.night"]
    return w.say(f"every.{every[-1]}", n=int(every[:-1]))


def _backup(w: _Words, subject: str, d: dict) -> str:
    how = d["how"]
    if how == "rule":
        return w.say("backup.rule", guests=", ".join(d["guests"]))
    if how == "waiting":
        return w.say("backup.waiting", name=d["name"], reason=d["reason"])
    what, name = d["what"], d["name"]
    if how == "failed":
        return w.say(
            "backup.failed",
            of=w["backup.of"][what],
            name=name,
            at=w.time(d["at"]),
            error=d["error"],
        )
    said = w.say(
        "backup.late",
        what=w["backup.what"][what],
        name=name,
        since=w.time(d["since"]),
        every=_every(w, d["every"]),
    )
    return f"{said}: {d['error']}" if d.get("error") else said


def _tested(w: _Words, subject: str, d: dict) -> str:
    return w.say(
        "backup-test", name=d["name"], copy=d["copy"], at=w.time(d["at"]), error=d["error"]
    )


def _upkept(w: _Words, subject: str, d: dict) -> str:
    return w.say(f"backup-repository.{d['step']}", at=w.time(d["at"]), error=d["error"])


def _standby(w: _Words, subject: str, d: dict) -> str:
    if d["how"] == "copy":
        if "since" not in d:
            return w.say("standby.held", held=d["held"])
        said = w.say("standby.copy", source=d["source"], since=w.time(d["since"]))
        if without := d.get("without"):
            said += w.say("standby.without", without=", ".join(without))
        return said
    target, parts = d["target"], []
    if "held" in d:
        parts.append(w.say("standby.held", held=d["held"]))
    if "error" in d:
        parts.append(w.say("standby.error", target=target, error=d["error"]))
    if "from" in d:
        parts.append(w.say("standby.from", target=target, **{"from": w.time(d["from"])}))
    if differs := d.get("differs"):
        parts.append(w.say("standby.differs", target=target, differs="; ".join(differs)))
    return ". ".join(parts)


def _replication(w: _Words, subject: str, d: dict) -> str:
    if d["how"] == "failed":
        return w.say("replication.failed", subject=subject, target=d["target"], error=d["error"])
    return w.say("replication.stale", subject=subject, target=d["target"], at=w.time(d["at"]))


def _ups(w: _Words, subject: str, d: dict) -> str:
    how = d["how"]
    if how == "cycle":
        return w.say("ups.cycle", reason=d["reason"])
    if how == "unreadable":
        return w.say("ups.unreadable", name=d["name"], error=d["error"])
    parts = []
    if d["battery"]:
        battery = w["ups.battery"]
        if "charge" in d:
            battery += w.say("ups.charge", charge=d["charge"])
        if "minutes" in d:
            battery += w.say("ups.minutes", minutes=d["minutes"])
        parts.append(battery)
    parts += [w[f"ups.{each}"] for each in ("replace", "overload") if d[each]]
    if "shutdown" in d:
        parts.append(w.say("ups.shutdown", reason=d["shutdown"]))
    return w.say("ups.state", name=d["name"], parts="; ".join(parts))


def _lasted(w: _Words, seconds: int) -> str:
    return w.say("minutes", n=seconds // 60) if seconds >= 60 else w.say("seconds", n=seconds)


def _synced(w: _Words, subject: str, d: dict) -> str:
    commands = d.get("commands")
    if commands is not None:
        commands = "; ".join(
            w.say(
                "pool-sync.command",
                command=each["command"],
                lasted=_lasted(w, each["seconds"]),
                pid=each["pid"],
                state=each["state"],
            )
            for each in commands
        )
        if d["more"]:
            commands += w.say("pool-sync.more", more=d["more"])
    if "txg" not in d:
        key = "pool-sync.hangs" if subject else "pool-sync.hangs.any"
        return w.say(key, subject=subject, commands=commands)
    said = w.say(
        "pool-sync.stalled",
        subject=subject,
        lasted=_lasted(w, d["seconds"]),
        txg=d["txg"],
        since=w.clock(d["since"]),
    )
    if "state" in d:
        said += w.say("pool-sync.state", state=d["state"])
    if commands is not None:
        said += w.say("pool-sync.waiting", commands=commands)
    return said


KINDS: dict[str, Callable[[_Words, str, dict], str]] = {
    "pressure": _pressure,
    "filesystem": _space("filesystem"),
    "pool-space": _space("pool-space"),
    "pool-filling": _filling,
    "pool": _pool,
    "scrub": _scrub,
    "disk": _disk,
    "guest": _guest,
    "guest-updates": _updates,
    "guest-snapshots": _snapshots,
    "guest-memory": _memory,
    "battery": lambda w, subject, d: w.say("battery", subject=subject, percent=d["percent"]),
    "update": lambda w, subject, d: w.say("update", version=d["version"]),
    "units": lambda w, subject, d: w.say("units", units=", ".join(d["units"])),
    "restart": _restart,
    "pool-export": _export,
    "network": lambda w, subject, d: w.say("network", subject=subject, error=d["error"]),
    "carrier": _carrier,
    "backup": _backup,
    "backup-test": _tested,
    "backup-repository": _upkept,
    "standby": _standby,
    "replication": _replication,
    "ups": _ups,
    "pool-sync": _synced,
}


# An alert where it is listed: the names it is about and the figures that measure it, no words of
# state; its icon says what kind and how grave, and its sentence stands in the icon's tooltip.
RESOURCES = {
    "hr": {"cpu": "Procesor", "memory": "Memorija", "io": "Diskovi"},
    "en": {"cpu": "CPU", "memory": "Memory", "io": "Disks"},
}

Brief = tuple[list[str], list[str]]


class _Brief(_Words):
    def __init__(self, language: str):
        super().__init__(language)
        self.resources = RESOURCES[language]

    def percent(self, value) -> str:
        return f"{value} %"

    def times(self, value) -> str:
        return f"{value}×"

    def days(self, value) -> str:
        return f"{value} d"


def _figures(*given) -> list[str]:
    return [str(each) for each in given if each not in (None, "")]


def _pressure_brief(w: _Brief, subject: str, d: dict) -> Brief:
    return [w.resources[subject], *d.get("guests", [])], [
        f"{d['least']}–{d['most']} %",
        w.say("minutes", n=d["minutes"]),
    ]


def _space_brief(w: _Brief, subject: str, d: dict) -> Brief:
    return [subject], [w.percent(d["percent"]), w.space(d["free"])]


def _pool_brief(w: _Brief, subject: str, d: dict) -> Brief:
    errors = sum(
        d[key] for key in ("read_errors", "write_errors", "checksum_errors", "scrub_errors")
    )
    return [subject], _figures(errors or None)


def _disk_brief(w: _Brief, subject: str, d: dict) -> Brief:
    counts = [each["value"] for each in d["counts"]]
    worn = w.percent(d["percent_used"]) if "percent_used" in d else None
    return [d["name"]], _figures(*counts, worn)


def _updates_brief(w: _Brief, subject: str, d: dict) -> Brief:
    days = d.get("updated_days", d.get("made_days"))
    since = w.time(d["restart_since"]) if "restart_since" in d else None
    return [subject], _figures(None if days is None else w.days(days), since)


def _carrier_brief(w: _Brief, subject: str, d: dict) -> Brief:
    lasted = w.say("seconds", n=d["seconds"]) if "seconds" in d else None
    return [subject], _figures(w.times(d["times"]), w.clock(d["last"]), lasted)


def _backup_brief(w: _Brief, subject: str, d: dict) -> Brief:
    how = d["how"]
    if how == "rule":
        return list(d["guests"]), []
    if how == "waiting":
        return [d["name"]], []
    if how == "failed":
        return [d["name"]], [w.time(d["at"])]
    return [d["name"]], [w.time(d["since"])]


def _standby_brief(w: _Brief, subject: str, d: dict) -> Brief:
    if d["how"] == "copy":
        return [subject, *_figures(d.get("source"))], _figures(
            w.time(d["since"]) if "since" in d else None
        )
    return [subject, d["target"]], _figures(w.time(d["from"]) if "from" in d else None)


def _ups_brief(w: _Brief, subject: str, d: dict) -> Brief:
    if d["how"] == "cycle":
        return [], []
    if d["how"] == "unreadable":
        return [d["name"]], []
    charge = w.percent(d["charge"]) if "charge" in d else None
    left = w.say("minutes", n=d["minutes"]) if "minutes" in d else None
    return [d["name"]], _figures(charge, left)


def _synced_brief(w: _Brief, subject: str, d: dict) -> Brief:
    if "txg" not in d:
        return _figures(subject), [each["command"] for each in d.get("commands") or []]
    return [subject], [_lasted(w, d["seconds"])]


BRIEFS: dict[str, Callable[[_Brief, str, dict], Brief]] = {
    "pressure": _pressure_brief,
    "filesystem": _space_brief,
    "pool-space": _space_brief,
    "pool-filling": lambda w, subject, d: ([subject], [w.percent(d["percent"]), w.day(d["day"])]),
    "pool": _pool_brief,
    "scrub": lambda w, subject, d: ([subject], [w.date(d["since"])]),
    "disk": _disk_brief,
    "guest": lambda w, subject, d: ([subject], [w.times(d["times"]), w.clock(d["last"])]),
    "guest-updates": _updates_brief,
    "guest-snapshots": lambda w, subject, d: (
        [subject],
        [w.space(d["snapshots"]), w.percent(int(d["percent"]))],
    ),
    "guest-memory": lambda w, subject, d: (
        _figures(subject, d.get("process")),
        [w.times(d["kills"]), w.clock(d["last"])],
    ),
    "battery": lambda w, subject, d: ([subject], [w.percent(d["percent"])]),
    "update": lambda w, subject, d: ([d["version"]], []),
    "units": lambda w, subject, d: (list(d["units"]), []),
    "restart": lambda w, subject, d: ([], [w.time(d["at"])]),
    "pool-export": lambda w, subject, d: ([subject], []),
    "network": lambda w, subject, d: ([subject], []),
    "carrier": _carrier_brief,
    "backup": _backup_brief,
    "backup-test": lambda w, subject, d: ([d["name"]], [w.time(d["at"])]),
    "backup-repository": lambda w, subject, d: ([], [w.time(d["at"])]),
    "standby": _standby_brief,
    "replication": lambda w, subject, d: (
        [subject, d["target"]],
        [] if d["how"] == "failed" else [w.time(d["at"])],
    ),
    "ups": _ups_brief,
    "pool-sync": _synced_brief,
}


def brief(alert: dict) -> dict[str, dict] | None:
    """The alert where it is listed in each language of the interface, {names, figures}: what it
    is about and what measures it, without words; none where Ponistra cannot read its detail."""
    each = {language: _brief(alert, language) for language in LANGUAGES}
    return None if None in each.values() else each


def _brief(alert: dict, language: str) -> dict | None:
    detail, make = alert.get("detail"), BRIEFS.get(alert.get("kind"))
    if not isinstance(detail, dict) or make is None:
        return None
    try:
        names, figures = make(_Brief(language), alert.get("subject") or "", detail)
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        log.warning("alert %s does not read as its kind: %r", alert.get("id"), error)
        return None
    return {"names": [str(each) for each in names], "figures": figures}


def worded(alert: dict, language: str) -> str:
    """The alert in `language`, its text as the machine wrote it where Ponistra cannot word it."""
    said = _said(alert, language if language in WORDS else "hr")
    return alert["text"] if said is None else said


def said(alert: dict) -> dict[str, str] | None:
    """The alert in each language of the interface; none where Ponistra cannot word it."""
    each = {language: _said(alert, language) for language in LANGUAGES}
    return None if None in each.values() else each


def _said(alert: dict, language: str) -> str | None:
    detail, make = alert.get("detail"), KINDS.get(alert.get("kind"))
    if not isinstance(detail, dict) or make is None:
        return None
    try:
        return make(_Words(language), alert.get("subject") or "", detail)
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        # An agent newer than these words, whose detail reads otherwise, keeps its own text.
        log.warning("alert %s does not read as its kind: %r", alert.get("id"), error)
        return None
