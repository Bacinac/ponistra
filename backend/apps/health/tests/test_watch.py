import string
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.backups import backups
from apps.backups.models import Repository
from apps.health import faults, watch
from apps.health.models import Problem
from apps.identity.models import Provider
from apps.jobs.models import Job
from apps.journal.models import Entry
from apps.push import notices
from apps.push.models import Notice
from apps.users.models import User

pytestmark = pytest.mark.django_db

DISK = {"holds": ["files"], "free": 50, "total": 100}


@pytest.fixture
def installation(monkeypatch):
    """An installation whose services, snapshots and disk the test sets, and the notices it
    hands its administrators."""
    state = {
        "services": {"database": True, "converter": True},
        "late": False,
        "archive": {"at": None, "error": "", "late": False},
        "disk": DISK,
    }
    told: list[tuple[list[int], str, str]] = []
    monkeypatch.setattr(watch.views, "services", lambda: dict(state["services"]))
    monkeypatch.setattr(
        watch.views, "snapshots", lambda: {"late": state["late"], "newest": None, "count": 0}
    )
    monkeypatch.setattr(watch.views, "archive", lambda: state["archive"])
    monkeypatch.setattr(watch.views, "disks", lambda: [state["disk"]])
    monkeypatch.setattr(watch.offsite, "offsite", lambda: None)

    def tell(users, kind, data, **_):
        if kind == Notice.Kind.FAULT:
            told.append((sorted(users), data["event"], data["kind"]))

    monkeypatch.setattr(faults.notices, "tell", tell)
    state["told"] = told
    return state


def checked() -> None:
    faults.settle("health", watch.read())


def worded(key: str, language: str, detail: dict | None = None) -> str:
    """What the browser's notification says of the problem."""
    fault = watch._fault(key, detail or {}, [])
    data = {
        "source": "health",
        "kind": fault.kind,
        "name": "",
        "severity": fault.severity,
        "detail": fault.detail,
        "event": "raised",
        "url": fault.url,
    }
    return notices.worded(Notice(kind=Notice.Kind.FAULT, data=data), language, 0)["body"]


def aged(key: str, by: timedelta) -> None:
    Problem.objects.filter(key=key).update(since=timezone.now() - by)


def test_a_silent_service_is_raised_only_after_its_grace(installation):
    admin = User.objects.create_superuser("ivo@example.com", "x")
    User.objects.create_user("ana@example.com", "x")
    installation["services"]["converter"] = False
    checked()
    assert Problem.objects.get().raised_at is None
    assert not Entry.objects.exists() and not installation["told"]
    aged("service:converter", watch.GRACE["service"])
    checked()
    checked()
    entry = Entry.objects.get()
    assert (entry.kind, entry.detail) == (Entry.Kind.PROBLEM, {"problem": "service:converter"})
    assert installation["told"] == [([admin.pk], "raised", "service:converter")]


def test_a_problem_over_is_written_as_resolved_and_one_never_raised_goes_quietly(installation):
    installation["late"] = True
    installation["services"]["converter"] = False
    checked()
    aged("snapshots", watch.GRACE["snapshots"])
    checked()
    installation["late"] = False
    installation["services"]["converter"] = True
    checked()
    assert list(Entry.objects.order_by("pk").values_list("kind", "detail")) == [
        (Entry.Kind.PROBLEM, {"problem": "snapshots", "error": ""}),
        (Entry.Kind.RESOLVED, {"problem": "snapshots"}),
    ]
    assert not Problem.objects.exists()


def test_archiving_that_stops_or_falls_behind_is_a_problem(installation):
    installation["archive"] = {"at": None, "error": "Postgres cannot archive 0001", "late": True}
    assert watch.found() == {"archive": {"error": "Postgres cannot archive 0001"}}


def test_a_disk_almost_full_is_a_problem(installation):
    installation["disk"] = {"holds": ["files", "snapshots"], "free": 9, "total": 100}
    assert watch.found() == {"disk:files+snapshots": {"free": 9, "total": 100}}


def test_a_queue_stalls_when_work_waits_and_none_finished_within_the_hour(installation):
    user = User.objects.create_user("ana@example.com", "x")
    Job.objects.create(user=user, kind="export")
    assert watch.found() == {"queue:jobs": {}}
    Job.objects.create(
        user=user,
        kind="export",
        state=Job.State.DONE,
        finished_at=timezone.now() - timedelta(minutes=5),
    )
    assert watch.found() == {}


def test_each_is_listed_the_raised_faults_they_are_told_of_the_critical_first(client):
    ivo = User.objects.create_superuser("ivo@example.com", "x")
    ana = User.objects.create_user("ana@example.com", "x")
    now = timezone.now()

    def wrong(key, users, **more):
        given = {"kind": key, "since": now, "raised_at": now, "users": users, **more}
        Problem.objects.create(key=key, **given)

    wrong("queue:text", [ivo.pk])
    wrong("queue:jobs", [ivo.pk], raised_at=None)
    wrong(
        "7/down",
        [ivo.pk, ana.pk],
        source="watches",
        kind="status",
        name="Web",
        severity="critical",
        detail={"detail": "502"},
        url="/computers/watches/7",
    )

    def listed(user):
        client.force_login(user)
        found = client.get("/api/health/problems?language=en").json()["problems"]
        return [(each["name"], each["text"], each["critical"], each["url"]) for each in found]

    web = ("Web", "Answers with status 502.", True, "/computers/watches/7")
    assert listed(ivo) == [web, ("Ponistra", worded("queue:text", "en"), False, "/health")]
    assert listed(ana) == [web]
    client.force_login(ana)
    found = client.get("/api/health/problems").json()["problems"]
    assert [(each["source"], each["key"]) for each in found] == [("watches", "7/down")]


def test_a_problem_is_worded_for_the_administrators_browser():
    assert worded("queue:text", "hr") == "Red stoji: čitanje teksta datoteka"
    assert worded("disk:files+snapshots", "en", {"free": 1, "total": 9}) == "A disk is almost full"


def test_every_problem_has_its_words_in_both_languages():
    kinds = {f"service:{name}" for name in [*watch.views.SERVICES, "relay", "outside", "dns"]}
    kinds |= {f"queue:{name}" for name in watch.QUEUES}
    kinds |= (watch.GRACE.keys() | watch.GRAVE) - {"service", "queue"}
    fields = {}
    for language, words in watch.WORDS.items():
        assert words.keys() == kinds
        fields[language] = {
            kind: [each[1] for each in string.Formatter().parse(text)]
            for kind, text in words.items()
        }
    assert fields["hr"] == fields["en"]


def test_a_user_source_that_cannot_be_read_is_raised_after_its_grace_and_resolved(installation):
    source = Provider.objects.create(name="AD", kind=Provider.Kind.LDAP, error="directory_refused")
    Provider.objects.create(name="Off", kind=Provider.Kind.LDAP, enabled=False, error="x")
    checked()
    assert Problem.objects.get().raised_at is None
    aged("source:AD", watch.GRACE["source"])
    checked()
    source.error = ""
    source.save()
    checked()
    assert list(Entry.objects.order_by("pk").values_list("kind", "detail")) == [
        (Entry.Kind.PROBLEM, {"problem": "source:AD", "name": "AD", "error": "directory_refused"}),
        (Entry.Kind.RESOLVED, {"problem": "source:AD"}),
    ]
    assert worded("source:AD", "hr") == "Izvor korisnika se ne može pročitati: AD"


def test_a_standby_that_stopped_following_is_a_problem(installation, monkeypatch):
    following = {"peer": "standby.example.org:5432", "problem": "slot_lost", "address": None}
    monkeypatch.setattr(watch.standby, "state", lambda: following)
    assert watch.found() == {"standby": {"error": "slot_lost"}}
    following["problem"] = "replaced"
    assert watch.found() == {"replaced": {}}
    following["problem"] = ""
    assert watch.found() == {}


def test_a_pair_address_the_primary_does_not_hold_is_a_problem_of_its_own(
    installation, monkeypatch
):
    address = {"address": "192.168.1.106", "held": False, "problem": "address_elsewhere"}
    following = {"peer": "standby.example.org:5432", "problem": "", "address": address}
    monkeypatch.setattr(watch.standby, "state", lambda: following)
    assert watch.found() == {"address": {"error": "address_elsewhere"}}
    assert watch.grace("address") == timedelta(minutes=2)
    address["problem"] = ""
    assert watch.found() == {}
    assert worded("address", "hr") == "Adresa instalacije nije na glavnoj"


@pytest.mark.parametrize(
    ("problem", "expected"),
    [
        ("blind", {"takeover": {"error": "blind"}}),
        ("takeover_silent", {"takeover": {"error": "takeover_silent"}}),
        ("old_pair", {"takeover": {"error": "old_pair"}}),
        ("no_keeper", {"takeover": {"error": "no_keeper"}}),
        ("other_release", {"takeover": {"error": "other_release"}}),
        # A pair set up to be promoted by hand.
        ("no_witnesses", {}),
        ("", {}),
    ],
)
def test_a_standby_that_would_not_take_over_by_itself_is_a_problem_but_for_a_pair_without_witnesses(
    installation, monkeypatch, problem, expected
):
    takeover = {"witnesses": ["10.0.0.2"], "problem": problem}
    following = {"peer": "standby.example.org:5432", "problem": "", "address": None}
    monkeypatch.setattr(watch.standby, "state", lambda: following | {"takeover": takeover})
    assert watch.found() == expected


def test_a_standby_that_would_not_take_over_is_told_as_a_warning_once_it_has_held(
    installation, monkeypatch
):
    admin = User.objects.create_superuser("ivo@example.com", "x")
    takeover = {"witnesses": ["10.0.0.2"], "problem": "blind"}
    following = {"peer": "s:5432", "problem": "", "address": None, "takeover": takeover}
    monkeypatch.setattr(watch.standby, "state", lambda: following)
    monkeypatch.setattr(watch.standby, "peer", lambda: ("s", 5432))
    monkeypatch.setattr(watch.standby, "shut", lambda: False)
    checked()
    assert not installation["told"]
    aged("takeover", watch.GRACE["takeover"])
    checked()
    assert installation["told"] == [([admin.pk], "raised", "takeover")]
    assert Problem.objects.get().severity == faults.WARNING
    assert worded("takeover", "hr") == "Pričuvna instalacija ne bi preuzela sama"
    assert worded("takeover", "en") == "The standby installation would not take over by itself"
    takeover["problem"] = ""
    checked()
    assert list(Entry.objects.order_by("pk").values_list("kind", "detail")) == [
        (Entry.Kind.PROBLEM, {"problem": "takeover", "error": "blind"}),
        (Entry.Kind.RESOLVED, {"problem": "takeover"}),
    ]


def test_a_primary_closed_to_writes_keeps_its_problems_as_they_are(installation, monkeypatch):
    User.objects.create_superuser("ivo@example.com", "x")
    installation["services"]["converter"] = False
    checked()
    aged("service:converter", watch.GRACE["service"])
    checked()
    installation["services"]["converter"] = True
    monkeypatch.setattr(watch.standby, "state", lambda: None)
    monkeypatch.setattr(watch.standby, "peer", lambda: ("s", 5432))
    monkeypatch.setattr(watch.standby, "shut", lambda: True)
    assert watch.read() == [faults.Held()]
    checked()
    assert Problem.objects.get().key == "service:converter"
    assert [event for _, event, _ in installation["told"]] == ["raised"]
    monkeypatch.setattr(watch.standby, "shut", lambda: False)
    checked()
    assert not Problem.objects.exists()
    assert [event for _, event, _ in installation["told"]] == ["raised", "over"]


def test_a_failed_snapshot_and_a_damaged_repository_are_told_at_once_as_critical(installation):
    admin = User.objects.create_superuser("ivo@example.com", "x")
    backups.failed("snapshot", "restic backup: LoadRaw(<index/9406d701f8>): invalid data returned")
    Repository.objects.filter(pk=1).update(
        checked_at=timezone.now(),
        check_error="pack 084d696e: does not exist\n\nThe repository contains damaged pack files.",
    )
    checked()
    raised = {problem.key: problem for problem in Problem.objects.exclude(raised_at=None)}
    assert raised.keys() == {"snapshot", "repository"}
    assert {problem.severity for problem in raised.values()} == {faults.CRITICAL}
    assert raised["repository"].detail == {"error": "pack 084d696e: does not exist"}
    assert sorted(installation["told"]) == [
        ([admin.pk], "raised", "repository"),
        ([admin.pk], "raised", "snapshot"),
    ]
    assert (
        worded("repository", "hr", raised["repository"].detail)
        == "Spremište sigurnosnih kopija je oštećeno: pack 084d696e: does not exist"
    )
