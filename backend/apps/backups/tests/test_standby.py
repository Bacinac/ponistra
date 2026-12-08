import hashlib
import os
import signal
import subprocess
from datetime import timedelta
from pathlib import Path

import pytest
from django.core.management import CommandError, call_command
from django.db import connection
from django.utils import timezone

from apps.backups import standby
from apps.backups.models import Migrated, Standby
from apps.blobs import store
from apps.blobs.models import Blob
from config import warm

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def paired(monkeypatch):
    monkeypatch.setenv("PONISTRA_PEER", "standby.example.org")


@pytest.fixture
def own_side():
    with connection.cursor() as cursor:
        return standby.side(cursor)


@pytest.mark.parametrize(
    "given, found",
    [
        ("", None),
        ("standby.example.org", ("standby.example.org", 5432)),
        ("10.0.0.7:6432", ("10.0.0.7", 6432)),
        ("[2001:db8::7]", ("2001:db8::7", 5432)),
        ("[2001:db8::7]:6432", ("2001:db8::7", 6432)),
    ],
)
def test_the_peer_is_named_by_host_and_port(monkeypatch, given, found):
    monkeypatch.setenv("PONISTRA_PEER", given)
    assert standby.peer() == found


def test_an_ipv6_peer_is_shown_in_brackets():
    assert standby.shown(("2001:db8::7", 5432)) == "[2001:db8::7]:5432"
    assert standby.shown(("10.0.0.7", 5432)) == "10.0.0.7:5432"


def test_the_peer_is_reached_over_tls_with_the_password_bound_to_the_channel(settings):
    settings.SECRET_KEY = "kept"
    info = standby.conninfo("10.0.0.7", 6432)
    assert "sslmode=require" in info and "channel_binding=require" in info
    assert "user=standby" in info and f"password={standby.password()}" in info
    settings.SECRET_KEY = "another"
    assert f"password={standby.password()}" not in info


def test_a_primary_is_replaced_only_by_a_promoted_peer_of_its_own_cluster(own_side):
    assert own_side.timeline >= 1 and not own_side.recovering
    later = standby.Side(own_side.system, own_side.timeline + 1, False)
    assert standby.replaced(own_side, later)
    assert not standby.replaced(own_side, standby.Side(own_side.system, 0, True))
    assert not standby.replaced(own_side, standby.Side(own_side.system + 1, 9, False))
    assert not standby.replaced(own_side, own_side)


def test_the_fence_passes_at_once_without_a_peer(monkeypatch):
    monkeypatch.delenv("PONISTRA_PEER", raising=False)
    monkeypatch.setattr(standby, "asked", lambda: pytest.fail("no peer is asked"))
    call_command("standby", "fence")


def test_a_replaced_primary_keeps_its_note_though_its_peer_is_gone(paired, own_side, monkeypatch):
    later = standby.Side(own_side.system, own_side.timeline + 1, False)
    monkeypatch.setattr(standby, "asked", lambda: standby.Side(own_side.system, 0, True))
    call_command("standby", "fence")
    assert standby.noted() is None
    monkeypatch.setattr(standby, "asked", lambda: later)
    with pytest.raises(CommandError, match="standby.example.org:5432 was promoted past it") as held:
        call_command("standby", "fence")
    assert held.value.returncode == 3
    monkeypatch.setattr(standby, "asked", lambda: None)
    with pytest.raises(CommandError, match="ponistra standby <that address>"):
        call_command("standby", "fence")
    assert standby.vouched() is False


def test_a_peer_that_answers_vouches_until_it_was_promoted_past_this_one(own_side, monkeypatch):
    monkeypatch.setattr(standby, "asked", lambda: standby.Side(own_side.system, 0, True))
    assert standby.vouched() is True
    later = standby.Side(own_side.system, own_side.timeline + 1, False)
    monkeypatch.setattr(standby, "asked", lambda: later)
    assert standby.vouched() is False


class _Stopped(Exception):
    pass


@pytest.mark.anyio
async def test_the_watch_survives_every_failure_and_ends_the_server_once_replaced(
    paired, monkeypatch
):
    looks = []

    def checked():
        looks.append("checked")
        asked = looks.count("checked")
        if asked == 1:
            raise RuntimeError("the peer's answer broke")
        return Standby(replaced_at=timezone.now()) if asked == 3 else None

    async def slept(seconds):
        looks.append("slept")

    killed = []
    monkeypatch.setattr(standby, "checked", checked)
    monkeypatch.setattr(standby, "allowed", lambda: looks.append("allowed"))
    monkeypatch.setattr(standby, "sleep", slept)
    monkeypatch.setattr(standby.os, "kill", lambda pid, sent: killed.append(sent))
    await standby.watch()
    assert looks == ["checked", "slept", "checked", "allowed", "slept", "checked"]
    assert killed == [signal.SIGTERM]


@pytest.mark.anyio
async def test_the_watch_ends_at_once_without_a_peer(monkeypatch):
    monkeypatch.delenv("PONISTRA_PEER", raising=False)
    monkeypatch.setattr(standby, "checked", lambda: pytest.fail("no peer is asked"))
    await standby.watch()


# The role and slot are the server's, shared by every worker's database: a name of one worker's own
# keeps a worker from dropping the role while another's database still grants it something.
OWN = f"standby_test_{os.environ.get('PYTEST_XDIST_WORKER', 'main')}"


@pytest.fixture
def own_role(monkeypatch):
    """The peer's role and slot under names of this test's own: both are the server's, not the
    test database's, and a slot left behind would keep the server's WAL."""
    monkeypatch.setattr(standby, "ROLE", OWN)
    monkeypatch.setattr(standby, "SLOT", OWN)
    yield
    standby.forgotten()


def test_the_primary_it_replaced_is_told_from_a_standby_that_is_gone(
    paired, own_role, own_side, monkeypatch
):
    standby.allowed()
    earlier = standby.Side(own_side.system, own_side.timeline - 1, False)
    for other, reason in [
        (earlier, "replaced"),
        (standby.Side(own_side.system, 0, True), "disconnected"),
        (standby.Side(own_side.system + 1, 0, False), "disconnected"),
        (None, "disconnected"),
    ]:
        monkeypatch.setattr(standby, "asked", lambda quiet=False, other=other: other)
        assert standby.state()["problem"] == reason


ENTRYPOINT = Path(__file__).resolve().parents[3] / "entrypoint.sh"


@pytest.mark.parametrize(
    "fence, command, ran, code",
    [
        (3, "uvicorn", ["python manage.py standby fence", "sleep infinity"], 0),
        (3, "backup", ["python manage.py standby fence"], 3),
        (4, "uvicorn", ["python manage.py standby fence", "python -m config.warm uvicorn"], 0),
        (4, "backup", ["python manage.py standby fence"], 4),
        (1, "uvicorn", ["python manage.py standby fence"], 1),
        (
            0,
            "uvicorn",
            ["python manage.py standby fence", "python manage.py migrate --noinput", "uvicorn "],
            0,
        ),
    ],
)
def test_only_the_server_of_a_replaced_installation_waits(tmp_path, fence, command, ran, code):
    said = tmp_path / "said"
    for name in ("python", "sleep", "uvicorn", "backup"):
        stand_in = tmp_path / name
        stand_in.write_text(
            f'#!/bin/sh\necho "{name} $*" >> {said}\n[ "${{3:-}}" != fence ] || exit {fence}\n'
        )
        stand_in.chmod(0o755)
    # The folders it asks to write to are the container's own.
    script = tmp_path / "entrypoint.sh"
    kept = "blobs:/data/blobs backup:/backup wal:/wal"
    script.write_text(ENTRYPOINT.read_text().replace(kept, f"blobs:{tmp_path}"))
    path = f"{tmp_path}:{os.environ['PATH']}"
    ended = subprocess.run(["sh", script, command], env={"PATH": path}, timeout=20)
    assert ended.returncode == code
    assert said.read_text().splitlines() == ran


def test_the_peer_is_let_in_with_a_slot_and_out_again(paired, own_role, monkeypatch):
    monkeypatch.setattr(standby, "asked", lambda quiet=False: None)
    standby.allowed()
    standby.allowed()
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT rolreplication, pg_has_role(%s, 'pg_read_server_files', 'MEMBER') "
            "FROM pg_roles WHERE rolname = %s",
            [OWN, OWN],
        )
        assert cursor.fetchone() == (True, True)
        cursor.execute(
            "SELECT has_function_privilege(%s, "
            "'pg_read_binary_file(text, bigint, bigint, boolean)', 'EXECUTE'), "
            "has_column_privilege(%s, 'backups_standby', 'files_at', 'UPDATE'), "
            "has_column_privilege(%s, 'backups_standby', 'replaced_at', 'UPDATE'), "
            "has_table_privilege(%s, 'backups_migrated', 'SELECT'), "
            "has_function_privilege(%s, 'pg_promote(boolean, integer)', 'EXECUTE')",
            [OWN] * 5,
        )
        assert cursor.fetchone() == (True, True, False, True, True)
        cursor.execute("SELECT wal_status FROM pg_replication_slots WHERE slot_name = %s", [OWN])
        assert cursor.fetchone() == ("reserved",)
    state = standby.state()
    assert state["peer"] == "standby.example.org:5432"
    assert (state["database"], state["files"], state["problem"]) == (None, None, "disconnected")

    standby.forgotten()
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [OWN])
        assert cursor.fetchone() is None
        cursor.execute("SELECT 1 FROM pg_replication_slots WHERE slot_name = %s", [OWN])
        assert cursor.fetchone() is None
    assert not Standby.objects.exists()


def test_no_state_without_a_peer_and_no_slot_is_a_problem(monkeypatch, own_role):
    monkeypatch.delenv("PONISTRA_PEER", raising=False)
    assert standby.state() is None
    monkeypatch.setenv("PONISTRA_PEER", "standby.example.org")
    monkeypatch.setattr(standby, "asked", lambda quiet=False: None)
    assert standby.state()["problem"] == "no_slot"


def _following(lag=0.0, reported_ago=timedelta(0), error="", files_lag=0.0, release="1.2.3"):
    now = timezone.now()
    database = {"at": now, "lag": lag, "behind": 0}
    files = {
        "reported": now - reported_ago,
        "error": error,
        "lag": files_lag,
        "release": release,
    }
    return database, files, now


@pytest.mark.parametrize(
    "slot, following, reason",
    [
        (None, _following(), "no_slot"),
        (("lost", False), _following(), "slot_lost"),
        (("reserved", True), _following(lag=301), "database_late"),
        (("unreserved", True), _following(), "slot_unreserved"),
        (("reserved", True), _following(reported_ago=timedelta(minutes=6)), "files_silent"),
        (
            ("reserved", True),
            _following(error="the primary's file … does not match"),
            "files_failed",
        ),
        (("reserved", True), _following(files_lag=1801), "files_late"),
        (("reserved", True), _following(release=""), "keeper_silent"),
        (("reserved", True), _following(release="0.0.1"), "other_release"),
        (("reserved", True), _following(), ""),
    ],
)
def test_the_standby_is_late_by_the_first_reason_that_holds(monkeypatch, slot, following, reason):
    monkeypatch.setattr(standby, "shipped", lambda: "1.2.3")
    database, files, now = following
    assert standby.problem(slot, database, files, now) == reason


def test_a_slot_lost_is_its_reason_though_the_standby_is_gone():
    assert standby.problem(("lost", False), None, None, timezone.now()) == "slot_lost"
    assert standby.problem(("reserved", False), None, None, timezone.now()) == "disconnected"


def test_the_files_lag_from_the_oldest_still_missing(paired, own_role, monkeypatch):
    monkeypatch.setattr(standby, "asked", lambda quiet=False: None)
    reported = timezone.now()
    Standby.objects.create(
        files_at=reported,
        files_missing=2,
        files_behind=reported - timedelta(minutes=40),
        files_error="",
    )
    files = standby.state()["files"]
    assert files["missing"] == 2 and files["lag"] >= 40 * 60
    assert files["at"] <= reported - timedelta(minutes=40)


class _Primary:
    """The primary's Postgres as the follower reads its files, from what it keeps."""

    def __init__(self, kept: dict[str, bytes]):
        self.kept = kept
        self.reads = []

    def cursor(self, binary=False):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, query, params):
        path, offset, length = params[:3]
        self.reads.append((path, offset, length))
        data = self.kept.get(path)
        self.row = (None if data is None else data[offset : offset + length],)

    def fetchone(self):
        return self.row


@pytest.fixture
def blobs(settings, tmp_path):
    settings.BLOB_ROOT = str(tmp_path / "blobs")
    return tmp_path / "blobs"


def _named(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_a_file_is_fetched_in_pieces_and_checked_before_it_takes_its_place(blobs, monkeypatch):
    monkeypatch.setattr(standby, "PIECE", 4)
    data = b"ten bytes!"
    sha256 = _named(data)
    primary = _Primary({standby.path_there(sha256): data})
    assert standby.fetched(primary, sha256, len(data)) is True
    assert store.path_of(sha256).read_bytes() == data
    assert [offset for _, offset, _ in primary.reads] == [0, 4, 8]
    assert list((blobs / "incoming").iterdir()) == []


def test_a_file_that_does_not_match_its_name_or_size_is_refused(blobs):
    data = b"the primary's"
    sha256 = _named(data)
    primary = _Primary({standby.path_there(sha256): b"tampered"})
    with pytest.raises(ValueError, match="does not match its name"):
        standby.fetched(primary, sha256, len(b"tampered"))
    with pytest.raises(ValueError, match="holds 8 bytes, not 13"):
        standby.fetched(primary, sha256, len(data))
    assert not store.path_of(sha256).exists()
    assert list((blobs / "incoming").iterdir()) == []
    with pytest.raises(ValueError, match="names no file"):
        standby.fetched(primary, "../../etc/passwd", 1)
    assert standby.fetched(_Primary({}), sha256, len(data)) is False


def test_a_pass_fetches_what_is_missing_lays_aside_the_unnamed_and_reports_it(
    blobs, paired, tmp_path, monkeypatch
):
    here, there, gone = b"already here", b"on the primary", b"gone from the primary"
    old = timezone.now() - timedelta(hours=2)
    for data in (here, there, gone):
        Blob.objects.create(
            sha256=_named(data), size=len(data), media_type="text/plain", uploaded_at=old
        )
    store.path_of(_named(here)).parent.mkdir(parents=True)
    store.path_of(_named(here)).write_bytes(here)
    unnamed = store.path_of(_named(b"no row names me"))
    unnamed.parent.mkdir(parents=True)
    unnamed.write_bytes(b"no row names me")
    primary = _Primary({standby.path_there(_named(there)): there})

    follower = standby.Follower()
    missing, behind, error = follower.passed(primary)
    assert (missing, behind, error) == (1, old, "")
    assert store.path_of(_named(there)).read_bytes() == there
    assert not unnamed.exists()
    assert (store.dead() / timezone.localdate().isoformat() / unnamed.name).exists()
    assert follower.since == old and follower.swept is not None

    Standby.objects.create()
    monkeypatch.setattr(standby, "KEEPER", tmp_path / "ready")
    follower.reported(connection, "0/3000060", missing, behind, error)
    row = Standby.objects.get()
    assert (row.files_missing, row.files_behind, row.files_error) == (1, old, "")
    assert (row.files_through, row.release) == ("0/3000060", "")
    assert row.files_at is not None and row.replaced_at is None

    # A file it lacks stays missing in the passes that read only what is new, until it is here.
    Blob.objects.create(
        sha256=_named(b"new"), size=3, media_type="text/plain", uploaded_at=timezone.now()
    )
    primary.kept[standby.path_there(_named(b"new"))] = b"new"
    assert follower.passed(primary)[0] == 1
    assert follower.passed(primary)[0] == 1
    primary.kept[standby.path_there(_named(gone))] = gone
    assert follower.passed(primary) == (0, None, "")


def test_a_standby_names_its_keepers_release_only_while_the_keeper_watches(tmp_path, monkeypatch):
    ready = tmp_path / "ready"
    monkeypatch.setattr(standby, "KEEPER", ready)
    assert standby.kept_by() == ""
    ready.write_text("1.2.3\n")
    assert standby.kept_by() == "1.2.3"
    long_ago = ready.stat().st_mtime - 60
    os.utime(ready, (long_ago, long_ago))
    assert standby.kept_by() == ""


def test_the_waiting_server_starts_once_the_promoted_database_is_of_its_release(monkeypatch, db):
    Migrated.objects.all().delete()
    Migrated.objects.create(version="1.2.2", at=timezone.now())
    monkeypatch.setattr("apps.core.views.shipped", lambda: "1.2.3")
    waits = []

    def slept(seconds):
        waits.append(seconds)
        Migrated.objects.update(version="1.2.3")

    monkeypatch.setattr(warm.time, "sleep", slept)
    warm.promoted()
    assert waits == [warm.LOOK]
