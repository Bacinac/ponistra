import json

import pytest

from apps.computers import faults, views, wording
from apps.push import notices

DISK = {
    "name": "sda",
    "model": "WDC",
    "pool": "tank",
    "smart_failed": True,
    "counts": [
        {"count": "reallocated_sectors", "value": 1},
        {"count": "media_errors", "value": 53, "from": 51},
    ],
    "percent_used": 93,
}

# Each kind with detail as the agent sends it (ponistra-os agent/API.md, Alerts) and what it
# says in Croatian and in English; times in UTC, read in Zagreb's.
SAID = [
    (
        "pressure",
        "io",
        {"least": 52, "most": 80, "minutes": 5, "guests": ["web", "db"]},
        "Zadaci su čekali na diskove 52 do 80 % svake od zadnjih 5 minuta; najviše troše web, db",
        "Tasks waited for the disks 52 to 80 % of each of the last 5 minutes;"
        " most of it goes to web, db",
    ),
    (
        "filesystem",
        "/var",
        {"percent": 96, "free": 4_300_000_000, "size": 107_374_182_400},
        "/var je pun 96 %: slobodno 4,3 GB od 107,4 GB",
        "/var is 96 % full: 4.3 GB free of 107.4 GB",
    ),
    (
        "pool-space",
        "tank",
        {"percent": 91, "free": 9e10, "size": 1e12},
        "Pool tank je pun 91 %: slobodno 90,0 GB od 1000,0 GB",
        "Pool tank is 91 % full: 90.0 GB free of 1000.0 GB",
    ),
    (
        "pool-filling",
        "tank",
        {"percent": 90, "day": "2027-01-05", "days": 30},
        "Pool tank bit će pun 90 % oko 05.01.2027., punjenjem kakvo je bilo zadnjih 30 dana",
        "Pool tank reaches 90 % full around 05 Jan 2027 at its pace of the last 30 days",
    ),
    (
        "pool",
        "tank",
        {
            "state": "DEGRADED",
            "read_errors": 0,
            "write_errors": 0,
            "checksum_errors": 2,
            "scrub_errors": 3,
        },
        "Pool tank je u stanju DEGRADED; ima grešaka čitanja 0, pisanja 0 i kontrolnog zbroja 2;"
        " ima grešaka u zadnjem scrubu: 3",
        "Pool tank is DEGRADED; has 0 read, 0 write and 2 checksum errors;"
        " had 3 errors in its last scrub",
    ),
    (
        "scrub",
        "tank",
        {"since": "2026-10-01T10:00:00Z", "last": "canceled"},
        "Pool tank zadnji je put provjeren (scrub) 01.10.2026., a taj je scrub prekinut",
        "Pool tank was last scrubbed on 01 Oct 2026, and that scrub was canceled",
    ),
    (
        "disk",
        "WD-1",
        DISK,
        "Disk sda (WDC, pool tank): ne prolazi vlastitu provjeru zdravlja (SMART): zamijenite"
        " ga; premješteni sektori: 1; greške medija: porasli s 51 na 53;"
        " istrošeno 93 % izdržljivosti",
        "Disk sda (WDC, pool tank): fails its own health check (SMART): replace it;"
        " 1 reallocated sectors; media errors rose from 51 to 53; 93 % of its endurance used",
    ),
    (
        "guest",
        "web",
        {"times": 3, "minutes": 30, "last": "2026-12-14T08:05:00Z"},
        "Gost web sam se zaustavio ili ponovno pokrenuo 3 puta u zadnjih 30 minuta,"
        " zadnji put u 09:05",
        "Guest web stopped or restarted on its own 3 times in the last 30 minutes, last at 09:05",
    ),
    (
        "guest-updates",
        "web",
        {"unattended": False, "updated_days": 20, "restart_since": "2026-12-13T21:00:00Z"},
        "Gost web ne instalira sam sigurnosna ažuriranja (unattended-upgrades je isključen);"
        " zadnji se put ažurirao prije 20 dana; čeka ponovno pokretanje da dovrši ažuriranja,"
        " od 13.12.2026. 22:00",
        "Guest web does not install its security updates itself (unattended-upgrades is off);"
        " last updated itself 20 days ago; waits for a restart to finish its updates,"
        " since 13 Dec 2026 22:00",
    ),
    (
        "guest-snapshots",
        "dida",
        {"percent": 62, "snapshots": 12_400_000_000, "size": 20_000_000_000},
        "Snimke gosta dida drže 12,4 GB od 20,0 GB njegova korijena (62 %):"
        " obrišite starije snimke",
        "Snapshots of guest dida hold 12.4 GB of its root's 20.0 GB (62 %): delete older snapshots",
    ),
    (
        "guest-memory",
        "media",
        {"kills": 11, "last": "2026-12-23T07:11:00Z", "process": "gunicorn"},
        "Gost media ostao je bez memorije: jezgra je u zadnja 24 sata ubila 11 njegovih procesa,"
        " zadnji (gunicorn) u 23.12.2026. 08:11",
        "Guest media ran out of memory: the kernel killed 11 of its processes in the last 24 hours,"
        " the last (gunicorn) at 23 Dec 2026 08:11",
    ),
    (
        "battery",
        "BAT0",
        {"percent": 12},
        "Baterija BAT0 na 12 %, prazni se",
        "Battery BAT0 at 12 %, discharging",
    ),
    (
        "update",
        "",
        {"version": "0.2.151"},
        "Ponovno pokretanje primjenjuje 0.2.151",
        "A restart applies 0.2.151",
    ),
    (
        "units",
        "",
        {"units": ["a.service", "b.mount"]},
        "Neuspjele usluge: a.service, b.mount",
        "Failed services: a.service, b.mount",
    ),
    (
        "restart",
        "2026-12-14 03:10",
        {"how": "hung", "at": "2026-12-14T02:10:00Z", "watchdog": "iTCO_wdt", "seconds": 600},
        "Prethodno gašenje zapelo je u završnoj fazi nakon što je dnevnik stao u"
        " 14.12.2026. 03:10, dok watchdog (iTCO_wdt) nije resetirao računalo; ovo je"
        " pokretanje došlo 600 s kasnije",
        "The previous shutdown hung in its final stage after the journal stopped at"
        " 14 Dec 2026 03:10, until the watchdog (iTCO_wdt) reset the machine; this start came"
        " 600 s later",
    ),
    (
        "restart",
        "2026-12-14 03:10",
        {"how": "cut", "at": "2026-12-14T02:10:00Z", "last": "sshd: closed"},
        "Prethodno pokretanje završilo je bez gašenja (nestanak struje, držana tipka"
        " uključivanja ili reset); zadnji zapis, u 14.12.2026. 03:10: sshd: closed",
        "The previous start ended without finishing its shutdown (a power cut, the power button"
        " held or a reset); its last record, at 14 Dec 2026 03:10: sshd: closed",
    ),
    (
        "pool-export",
        "tank",
        {"error": "pool is busy", "holders": []},
        "Zadnje gašenje nije moglo izvesti pool tank (pool is busy), pa ga je ovo pokretanje"
        " uvezlo kao nakon pada; ništa ga nije držalo",
        "The last shutdown could not export pool tank (pool is busy), so this start imported it"
        " as after a crash; nothing was found holding it",
    ),
    (
        "network",
        "dhcp",
        {"error": "no lease"},
        "Mreža, dhcp: no lease",
        "The network's dhcp: no lease",
    ),
    (
        "carrier",
        "eno1",
        {"times": 2, "last": "2026-12-14T15:27:58Z", "seconds": 4},
        "Port eno1 danas je izgubio vezu 2 puta, zadnji put u 16:27 na 4 s: kabel, port"
        " preklopnika ili kartica ne rade kako treba",
        "Port eno1 lost its carrier 2 times today, last at 16:27 for 4 s: the cable, the"
        " switch's port or the card fails",
    ),
    (
        "carrier",
        "eno1",
        {"times": 1, "last": "2026-12-14T15:27:58Z"},
        "Port eno1 danas je izgubio vezu jednom, zadnji put u 16:27 i još je bez veze: kabel,"
        " port preklopnika ili kartica ne rade kako treba",
        "Port eno1 lost its carrier once today, last at 16:27 and is still out: the cable, the"
        " switch's port or the card fails",
    ),
    (
        "backup",
        "web",
        {
            "how": "late",
            "what": "guest",
            "name": "web",
            "since": "2026-12-12T01:00:00Z",
            "every": "1d",
            "error": "no space",
        },
        "Gost web nema kopiju od 12.12.2026. 02:00 (kopija svake noći): no space",
        "Guest web has no copy since 12 Dec 2026 02:00 (copied every night): no space",
    ),
    (
        "backup",
        "work",
        {
            "how": "late",
            "what": "dataset",
            "name": "work",
            "since": "2026-12-12T01:00:00Z",
            "every": "6h",
        },
        "Skup podataka work nema kopiju od 12.12.2026. 02:00 (kopija svakih 6 h)",
        "Dataset work has no copy since 12 Dec 2026 02:00 (copied every 6 h)",
    ),
    (
        "backup",
        "work",
        {
            "how": "failed",
            "what": "dataset",
            "name": "work",
            "at": "2026-12-14T02:00:00Z",
            "error": "boom",
        },
        "Kopija skupa podataka work nije uspjela 14.12.2026. 03:00: boom",
        "The copy of dataset work failed at 14 Dec 2026 03:00: boom",
    ),
    (
        "backup",
        "web",
        {"how": "waiting", "what": "guest", "name": "web", "reason": "no repository"},
        "Gost web se ne kopira: no repository",
        "Guest web is not copied: no repository",
    ),
    (
        "backup",
        "",
        {"how": "rule", "guests": ["web", "db"]},
        "Nema pravila kopiranja: web, db se ne kopiraju s računala",
        "No backup rule: web, db not copied off the machine",
    ),
    (
        "backup-test",
        "web",
        {"name": "web", "copy": "ab12", "at": "2026-12-14T02:00:00Z", "error": "no boot"},
        "Proba vraćanja gosta web iz kopije ab12 nije uspjela 14.12.2026. 03:00: no boot",
        "The restore test of guest web from copy ab12 failed at 14 Dec 2026 03:00: no boot",
    ),
    (
        "backup-repository",
        "",
        {"step": "check", "at": "2026-12-16T04:08:06Z", "error": "damaged"},
        "Provjera repozitorija kopija nije uspjela 16.12.2026. 05:08: damaged",
        "The check of the backup repository failed at 16 Dec 2026 05:08: damaged",
    ),
    (
        "backup-repository",
        "",
        {"step": "prune", "at": "2026-12-16T04:08:06Z", "error": "lock"},
        "Uklanjanje starih kopija iz repozitorija nije uspjelo 16.12.2026. 05:08: lock",
        "Removing old copies from the backup repository failed at 16 Dec 2026 05:08: lock",
    ),
    (
        "standby",
        "web",
        {
            "how": "standby",
            "target": "dev",
            "held": "the copy runs",
            "from": "2026-12-13T10:00:00Z",
            "differs": ["compression", "recordsize"],
        },
        "Zaustavljen kao zaštićeni gost: the copy runs. Pričuvna kopija na dev je od"
        " 13.12.2026. 11:00. Pričuvna kopija na dev razlikuje se od gosta ovdje:"
        " compression; recordsize",
        "Stopped as a protected guest: the copy runs. The standby copy on dev is from"
        " 13 Dec 2026 11:00. The standby copy on dev differs from the guest here:"
        " compression; recordsize",
    ),
    (
        "standby",
        "web",
        {"how": "standby", "target": "dev", "error": "ssh refused"},
        "Pričuvna kopija na dev ne uspijeva: ssh refused",
        "The standby copy on dev fails: ssh refused",
    ),
    (
        "standby",
        "web",
        {"how": "copy", "source": "prd", "since": "2026-12-14T08:00:00Z", "without": ["eth1"]},
        "Pričuvna kopija gosta s prd radi ovdje od 14.12.2026. 09:00, bez eth1",
        "The standby copy of prd's guest runs here since 14 Dec 2026 09:00, without its eth1",
    ),
    (
        "standby",
        "web",
        {"how": "copy", "source": "prd", "held": "its source runs"},
        "Zaustavljen kao zaštićeni gost: its source runs",
        "Stopped as a protected guest: its source runs",
    ),
    (
        "replication",
        "tank/a",
        {"how": "failed", "target": "h:backup/a", "error": "no space"},
        "Skup podataka tank/a nije repliciran na h:backup/a: no space",
        "Dataset tank/a was not replicated to h:backup/a: no space",
    ),
    (
        "replication",
        "tank/a",
        {"how": "stale", "target": "h:backup/a", "at": "2026-12-11T10:00:00Z"},
        "Skup podataka tank/a zadnji je put repliciran na h:backup/a 11.12.2026. 11:00",
        "Dataset tank/a was last replicated to h:backup/a at 11 Dec 2026 11:00",
    ),
    (
        "ups",
        "1-1",
        {
            "how": "state",
            "name": "Eaton",
            "battery": True,
            "charge": 80,
            "minutes": 12,
            "replace": True,
            "overload": False,
            "shutdown": "battery low",
        },
        "UPS Eaton radi na bateriji, napunjenost 80 %, preostalo 12 min; traži novu bateriju;"
        " ugasio je računalo (battery low)",
        "UPS Eaton runs on battery, 80 % charge, 12 min left; asks for a new battery;"
        " shut the machine down (battery low)",
    ),
    (
        "ups",
        "1-1",
        {"how": "unreadable", "name": "1-1", "error": "no hid"},
        "UPS 1-1 ne može se pročitati: no hid",
        "UPS 1-1 cannot be read: no hid",
    ),
    (
        "ups",
        "",
        {"how": "cycle", "reason": "no writable delay"},
        "UPS ne može isključiti i ponovno uključiti napajanje računala (no writable delay), pa"
        " dug nestanak struje završava naglim gašenjem",
        "A UPS cannot cycle the machine's power (no writable delay), so a long outage ends in a"
        " hard cut",
    ),
    (
        "pool-sync",
        "tank",
        {
            "seconds": 360,
            "txg": 100,
            "since": "2026-12-14T20:37:00Z",
            "state": "SUSPENDED",
            "commands": [
                {"command": "zfs snapshot tank/a@x", "seconds": 300, "pid": 42, "state": "D"}
            ],
            "more": 2,
        },
        "Pool tank ništa nije zapisao 6 min (txg 100 otvoren od 21:37), pool je u stanju"
        " SUSPENDED; čekaju na njega: zfs snapshot tank/a@x radi 5 min (pid 42, stanje D)"
        " i još 2",
        "Pool tank has written nothing for 6 min (txg 100 open since 21:37), the pool is"
        " SUSPENDED; waiting on it: zfs snapshot tank/a@x has run for 5 min (pid 42, state D)"
        " and 2 more",
    ),
    (
        "pool-sync",
        "",
        {
            "commands": [{"command": "zpool status", "seconds": 45, "pid": 7, "state": "D"}],
            "more": 0,
        },
        "Naredba zfs visi: zpool status radi 45 s (pid 7, stanje D)",
        "A zfs command hangs: zpool status has run for 45 s (pid 7, state D)",
    ),
]


@pytest.mark.parametrize(("kind", "subject", "detail", "hr", "en"), SAID)
def test_an_alert_is_worded_in_each_language_from_its_detail(kind, subject, detail, hr, en):
    alert = {"id": kind, "kind": kind, "subject": subject, "text": "English", "detail": detail}
    assert wording.said(alert) == {"hr": hr, "en": en}
    assert wording.worded(alert, "en") == en
    assert wording.worded(alert, "de") == hr


def test_an_alert_ponistra_cannot_word_keeps_the_machines_own_text():
    older = {"id": "disk:sda", "kind": "disk", "subject": "sda", "text": "Disk sda: 1 media errors"}
    whole = older | {"kind": "backup", "detail": {}}
    fault = {"id": "fault:drivers", "kind": "fault", "subject": "drivers", "text": "Drivers x"}
    # A detail of another shape, a newer agent's, rather than none at all.
    other = older | {"detail": {"name": "sda"}}
    for alert in (older, whole, other, fault, {"id": "x", "text": "Kept before kinds"}):
        assert wording.said(alert) is None
        assert wording.worded(alert, "hr") == alert["text"]


def test_the_faults_word_an_alert_as_it_is_told_and_one_kept_before_by_its_text():
    notices.FAULTS[faults.SOURCE] = faults.WORDS
    detail = {"text": "A restart applies 0.2.151", "kind": "update", "subject": ""}
    assert notices.wrong(faults.SOURCE, "alert", detail, "hr") == "A restart applies 0.2.151"
    detail["detail"] = {"version": "0.2.151"}
    assert notices.wrong(faults.SOURCE, "alert", detail, "hr") == (
        "Ponovno pokretanje primjenjuje 0.2.151"
    )
    assert notices.wrong(faults.SOURCE, "alert", {"text": "Old"}, "en") == "Old"
    assert notices.wrong(faults.SOURCE, "link", {}, "en") == "The server cannot be reached"


def test_the_machines_alerts_pass_to_the_page_with_what_they_say_in_each_language():
    given = [
        {
            "id": "update",
            "kind": "update",
            "text": "A restart applies 1",
            "detail": {"version": "1"},
        },
        {"id": "fault:x", "kind": "fault", "text": "Something"},
    ]
    passed = json.loads(views._alerts_worded(json.dumps(given).encode()))
    assert [each["said"] for each in passed] == [
        {"hr": "Ponovno pokretanje primjenjuje 1", "en": "A restart applies 1"},
        None,
    ]
    for answer in (b"not json", b'{"error": "x"}', b"[1]"):
        assert views._alerts_worded(answer) == answer


@pytest.mark.parametrize(("kind", "subject", "detail", "hr", "en"), SAID)
def test_a_listed_alert_is_its_names_and_figures(kind, subject, detail, hr, en):
    alert = {"id": kind, "kind": kind, "subject": subject, "text": "English", "detail": detail}
    brief = wording.brief(alert)
    assert brief is not None
    for language in ("hr", "en"):
        shown = brief[language]["names"] + brief[language]["figures"]
        assert all(shown)
        # Names and figures only: no word of state of the language's sentences.
        words = set((hr if language == "hr" else en).lower().replace(",", " ").split())
        assert not {"nije", "je", "ne", "not", "is", "has", "failed", "uspjela"} & {
            word for each in shown for word in each.lower().split() if word in words
        }


def test_a_lost_carrier_is_its_port_and_how_often():
    alert = {
        "id": "carrier:enp1s0",
        "kind": "carrier",
        "subject": "enp1s0",
        "text": "",
        "detail": {"last": "2026-12-24T18:41:08Z", "seconds": 13, "times": 20},
    }
    assert wording.brief(alert) == {
        "hr": {"names": ["enp1s0"], "figures": ["20×", "19:41", "13 s"]},
        "en": {"names": ["enp1s0"], "figures": ["20×", "19:41", "13 s"]},
    }
    passed = json.loads(views._alerts_worded(json.dumps([alert]).encode()))
    assert passed[0]["brief"] == wording.brief(alert)
    assert wording.brief(alert | {"detail": {"times": 2}}) is None
    assert set(wording.BRIEFS) == set(wording.KINDS)
