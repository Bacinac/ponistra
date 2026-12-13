"""The pair comes home by itself (V3.P5, V3.P6): a replaced primary tells what its rewind drops and
becomes the standby, and a primary away from the pair's home goes back once the pair is well."""

from datetime import timedelta

import pytest
from django.core.management import CommandError, call_command
from django.db import connection
from django.utils import timezone

from apps.backups import standby
from apps.backups.models import Migrated, Standby
from apps.journal.entries import Kind
from apps.journal.models import Entry
from apps.meetings.models import Meeting

pytestmark = pytest.mark.django_db(transaction=True)

HOME = "192.168.1.104"


@pytest.fixture
def own_side():
    with connection.cursor() as cursor:
        return standby.side(cursor)


@pytest.fixture
def paired(monkeypatch):
    monkeypatch.setenv("PONISTRA_PEER", HOME)


# What a rewind of a replaced primary drops.


def test_the_fork_is_where_the_peers_history_left_this_timeline():
    history = "1\t0/3000000\tno recovery target specified\n\n2\t0/5A00160\tbefore 2026-12-12\n"
    assert standby.branched(history, 1) == "0/3000000"
    assert standby.branched(history, 2) == "0/5A00160"
    assert standby.branched(history, 3) is None
    assert standby.branched("", 1) is None


COMMIT = "2026-12-12 19:08:01.5+00"


@pytest.mark.parametrize(
    "touched, person, tables",
    [
        # The fence's note and the address service's reports, with their index.
        ([("7", "backups_standby", True, False), ("7", "pg_class", True, False)], False, []),
        # A write of another database of the cluster is not Ponistra's.
        ([("7", "", False, True)], False, []),
        ([("7", "documents_node", False, False)], True, ["documents_node"]),
        ([("7", "backups_standby", True, False), ("7", "", False, False)], True, ["?"]),
        # Nothing seen of it in the stretch: nothing tells, so it counts.
        ([], True, []),
        # A savepoint's write, under the subtransaction's id.
        ([("8", "mail_message", False, False)], True, ["mail_message"]),
    ],
)
def test_a_commit_is_a_persons_unless_all_it_wrote_is_bookkeeping_or_elsewhere(
    touched, person, tables
):
    persons, found = standby.judged([("7", f"{COMMIT}; subxacts: 8")], touched)
    assert (persons == ["2026-12-12T19:08:01.500000+00:00"]) is person
    assert found == tables


@pytest.fixture
def replaced_by(own_side, monkeypatch, paired):
    """A peer promoted past this installation, whose timeline left this one's at the LSN given."""

    def at(fork: str) -> None:
        theirs = standby.Side(own_side.system, own_side.timeline + 1, False)
        history = f"{own_side.timeline}\t{fork}\tno recovery target specified\n"
        monkeypatch.setattr(standby, "lineage", lambda found: (theirs, history))

    return at


def flushed() -> str:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_current_wal_flush_lsn()::text")
        return cursor.fetchone()[0]


def test_the_rewind_would_drop_a_persons_write_but_not_the_fences_notes(replaced_by):
    replaced_by(flushed())
    Standby.objects.update_or_create(pk=1, defaults={"replaced_at": timezone.now()})
    Migrated.objects.update(version="0.1.100")
    found = standby.diverged()
    assert found["verdict"] == "hold"
    assert found["commits"] >= 1 and found["records"] >= 2
    assert "backups_migrated" in found["tables"]
    assert "backups_standby" not in found["tables"]
    assert found["segments"] and found["first"] <= found["last"]


def test_nothing_past_the_fork_rejoins_at_once(replaced_by):
    replaced_by("FFFFFFF/0")
    found = standby.diverged()
    assert (found["verdict"], found["records"], found["segments"]) == ("rejoin", 0, [])


def test_a_peer_that_never_ran_on_this_timeline_holds(own_side, monkeypatch, paired):
    theirs = standby.Side(own_side.system, own_side.timeline + 1, False)
    monkeypatch.setattr(standby, "lineage", lambda found: (theirs, ""))
    found = standby.diverged()
    assert (found["verdict"], found["reason"]) == ("hold", "unrelated")


def test_a_peer_not_promoted_past_this_one_is_waited_for(own_side, monkeypatch, paired):
    theirs = standby.Side(own_side.system, own_side.timeline, True)
    monkeypatch.setattr(standby, "lineage", lambda found: (theirs, ""))
    with pytest.raises(standby.Silent):
        standby.diverged()
    with pytest.raises(CommandError) as raised:
        call_command("standby", "diverged")
    assert raised.value.returncode == 5


def test_the_primary_journals_each_telling_of_the_old_primary_once(paired):
    told = {"state": "held", "records": 40, "commits": 2, "tables": ["mail_message"], "kept": "/k"}
    Standby.objects.create(pk=1, rejoin=told)
    standby.journaled()
    standby.journaled()
    (entry,) = Entry.objects.filter(kind=Kind.STANDBY_REJOINED)
    assert entry.detail == {
        "peer": f"{HOME}:5432",
        "state": "held",
        "records": 40,
        "commits": 2,
        "tables": ["mail_message"],
        "kept": "/k",
    }
    Standby.objects.filter(pk=1).update(rejoin={**told, "state": "rejoined"})
    standby.journaled()
    assert Entry.objects.filter(kind=Kind.STANDBY_REJOINED).count() == 2


# The pair's home.


def test_the_home_is_written_down_and_named_by_the_peer(paired):
    call_command("standby", "home", HOME)
    row = Standby.objects.get(pk=1)
    assert row.home == HOME and standby.away(row)
    call_command("standby", "home", "10.0.0.9")
    assert not standby.away(Standby.objects.get(pk=1))
    call_command("standby", "home", "none")
    assert Standby.objects.get(pk=1).home == ""
    for wrong in ("[2001:db8::7]:x", "--help", "-x", "a b", "host:0", "[no:v6]:5432"):
        with pytest.raises(CommandError):
            call_command("standby", "home", "--", wrong)
    assert Standby.objects.get(pk=1).home == ""


@pytest.fixture
def away(paired, monkeypatch):
    monkeypatch.setattr(standby, "held_there", lambda: False)
    return Standby.objects.create(pk=1, home=HOME)


def test_a_primary_away_from_home_stays_for_the_first_reason_that_holds(away, monkeypatch):
    now = timezone.now()
    assert standby.staying(away, "files_late", now) == "standby"
    assert standby.staying(away, "", now) == "settling"
    away.home_ready_at = now - standby.SETTLED + timedelta(seconds=1)
    assert standby.staying(away, "", now) == "settling"
    away.home_ready_at = now - standby.SETTLED
    meeting = Meeting.objects.made("Stand-up")
    Meeting.objects.filter(pk=meeting.pk).update(live=True)
    assert standby.staying(away, "", now) == "meeting"
    Meeting.objects.filter(pk=meeting.pk).update(live=False)
    away.home_tried_at = now - standby.AGAIN + timedelta(seconds=1)
    assert standby.staying(away, "", now) == "failed"
    away.home_tried_at = now - standby.AGAIN
    monkeypatch.setattr(standby, "held_there", lambda: True)
    assert standby.staying(away, "", now) == "held"
    monkeypatch.setattr(standby, "held_there", lambda: False)
    assert standby.staying(away, "", now) == ""


def test_the_pair_well_for_ten_minutes_takes_the_try_home(away, monkeypatch):
    trouble = {"problem": "files_late"}
    monkeypatch.setattr(standby, "state", lambda: trouble)
    monkeypatch.setattr(standby, "shut", lambda: False)
    standby.settling()
    assert Standby.objects.get(pk=1).home_ready_at is None
    trouble["problem"] = ""
    standby.settling()
    row = Standby.objects.get(pk=1)
    assert row.home_ready_at is not None and row.home_tried_at is None
    Standby.objects.filter(pk=1).update(home_ready_at=timezone.now() - standby.SETTLED)
    standby.settling()
    assert Standby.objects.get(pk=1).home_tried_at is not None
    trouble["problem"] = "disconnected"
    standby.settling()
    assert Standby.objects.get(pk=1).home_ready_at is None


def test_a_primary_at_home_notes_nothing(paired, monkeypatch):
    Standby.objects.create(pk=1, home="10.0.0.9", home_ready_at=timezone.now())
    monkeypatch.setattr(standby, "state", lambda: pytest.fail("asked the standby"))
    standby.settling()
    assert Standby.objects.get(pk=1).home_ready_at is None


@pytest.mark.parametrize(
    "tried, error, cause",
    [
        (timedelta(minutes=1), "", "home"),
        (timedelta(minutes=1), "the peer lags", "handover"),
        (standby.HOMED + timedelta(minutes=1), "", "handover"),
    ],
)
def test_a_handover_home_is_journaled_as_going_home(paired, monkeypatch, tried, error, cause):
    Standby.objects.create(pk=1, home=HOME, home_tried_at=timezone.now() - tried, home_error=error)
    monkeypatch.setattr("apps.network.address.taken", lambda: [])
    standby.promoted("handover")
    (entry,) = Entry.objects.filter(kind=Kind.PRIMARY_CHANGED)
    assert entry.detail["cause"] == cause
    row = Standby.objects.get(pk=1)
    assert (row.home, row.home_tried_at, row.home_error) == (HOME, None, "")
