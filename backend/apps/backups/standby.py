"""The installation's standby (PR): a second installation of the same release on another machine
that follows this one, promoted by this one when its server goes down in order (ponistra
handover), by itself when this one is lost while the pair has witnesses (lan.py), and else by
hand. Its Postgres is a hot standby
streaming the WAL through the replication slot SLOT, and its follower fetches the files the
replicated database names. Both reach this installation's Postgres at the peer's address as the
role ROLE, over TLS with the password bound to the channel, the password derived from the
installation's secret, which the two share: the published port lets in no one without it. Each
side names the other in PONISTRA_PEER.

Two machines have no third to judge between them, so a primary asks its peer whether it was
promoted past it: a primary on a later timeline of the same cluster replaced it. One that finds so
writes it down (Standby.replaced_at) and serves nothing again, its peer reachable or not, until
`ponistra standby` makes it the new primary's standby, which replaces its database and the note."""

import hashlib
import hmac
import os
import re
import signal
import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from logging import getLogger
from pathlib import Path

import psycopg
from anyio import sleep
from django.conf import settings
from django.db import connection
from django.db.models import Q
from django.utils import timezone

from apps.blobs import store
from apps.blobs.models import Blob
from apps.core.asyncdb import database
from apps.core.views import shipped
from apps.journal import entries
from apps.journal.entries import Kind

from .models import Standby

log = getLogger(__name__)

ROLE = "standby"
SLOT = "standby"
PORT = 5432
TIMEOUT = 5
# How often a primary asks its peer, and the follower looks for new files and reports.
LOOK = timedelta(seconds=30)
FOLLOW = timedelta(seconds=10)
# The follower's pass over every file the database names, for what an earlier pass could not
# fetch, and for the files no row names any more, which it lays aside as the primary does.
SWEEP = timedelta(hours=1)
# New rows are read back this far, since a row committed late may carry an earlier upload time.
OVERLAP = timedelta(minutes=10)
PIECE = 8 * 1024 * 1024
# The standby's database replays the WAL within seconds and its files follow within a pass or two:
# past these it has stopped following.
DATABASE_LATE = timedelta(minutes=5)
FILES_LATE = timedelta(minutes=30)
REPORT_LATE = timedelta(minutes=5)
SHA256 = re.compile(r"[0-9a-f]{64}")
PURPOSE = b"ponistra standby"
# What ponistra handover tells the follower, so that it does not wait out FOLLOW.
CHANNEL = "standby"
# Where the standby's keeper (ponistra keeper) names its release while it watches for a promotion,
# every few seconds (compose.yaml).
KEEPER = Path("/keeper/ready")
KEEPER_SILENT = timedelta(seconds=15)
# The advisory lock a primary's command holds on its standby while it takes Postgres down on
# purpose, as its two keys.
HOLD = (7646, 1)
# What a standby that took over by itself leaves in Standby.takeover for promoted to find.
TAKEN = "taken"


@dataclass(frozen=True)
class Side:
    system: int
    timeline: int
    recovering: bool


def peer() -> tuple[str, int] | None:
    """The other installation's Postgres, as PONISTRA_PEER names it: a host, an IPv4 address or an
    IPv6 one in brackets, with a port after a colon or PORT."""
    given = os.environ.get("PONISTRA_PEER", "").strip()
    if not given:
        return None
    if given.startswith("["):
        host, _, rest = given[1:].partition("]")
        return host, int(rest.removeprefix(":") or PORT)
    if given.count(":") == 1:
        host, _, port = given.partition(":")
        return host, int(port)
    return given, PORT


def shown(found: tuple[str, int]) -> str:
    host, port = found
    return f"[{host}]:{port}" if ":" in host else f"{host}:{port}"


def password() -> str:
    return hmac.new(settings.SECRET_KEY.encode(), PURPOSE, hashlib.sha256).hexdigest()


def conninfo(host: str, port: int, timeout: int = TIMEOUT) -> str:
    """How the peer is reached as ROLE: TLS, and SCRAM bound to the TLS channel, so a server
    in between that does not know the password cannot pose as the peer though its certificate
    is its own."""
    return psycopg.conninfo.make_conninfo(
        host=host,
        port=port,
        dbname=settings.DATABASES["default"]["NAME"],
        user=ROLE,
        password=password(),
        sslmode="require",
        channel_binding="require",
        connect_timeout=timeout,
        keepalives_idle=10,
        keepalives_interval=5,
        keepalives_count=3,
        tcp_user_timeout=25000,
        application_name=SLOT,
    )


def side(cursor) -> Side:
    cursor.execute("SELECT system_identifier FROM pg_control_system()")
    (system,) = cursor.fetchone()
    cursor.execute("SELECT pg_is_in_recovery()")
    (recovering,) = cursor.fetchone()
    timeline = 0
    if not recovering:
        # The timeline being written now: the last checkpoint's names the one before a promotion
        # until the first checkpoint after it, which may take minutes.
        cursor.execute("SELECT pg_walfile_name(pg_current_wal_lsn())")
        timeline = int(cursor.fetchone()[0][:8], 16)
    return Side(int(system), timeline, recovering)


def recovering() -> bool:
    with connection.cursor() as cursor:
        return side(cursor).recovering


def replaced(own: Side, other: Side) -> bool:
    return other.system == own.system and not other.recovering and other.timeline > own.timeline


def asked(quiet: bool = False, timeout: int = TIMEOUT) -> Side | None:
    """The peer's side, none while it cannot be reached; quiet for a caller asking often, which
    tells of the peer only as it comes and goes."""
    found = peer()
    if found is None:
        return None
    try:
        with psycopg.connect(conninfo(*found, timeout)) as other, other.cursor() as cursor:
            return side(cursor)
    except psycopg.Error as failed:
        if not quiet:
            log.warning("standby: the peer at %s:%s does not answer: %s", *found, failed)
        return None


def vouched() -> bool:
    """Whether the peer answers and was not promoted past this installation."""
    other = asked()
    if other is None:
        return False
    with connection.cursor() as cursor:
        return not replaced(side(cursor), other)


def waiting() -> bool:
    """Whether the peer is the primary this installation replaced, up but not yet its standby."""
    other = asked(quiet=True)
    if other is None or other.recovering:
        return False
    with connection.cursor() as cursor:
        return replaced(other, side(cursor))


def noted() -> Standby | None:
    return Standby.objects.filter(pk=1, replaced_at__isnull=False).first()


def checked() -> Standby | None:
    """The note that this installation was replaced, written now if its peer says so."""
    if peer() is None:
        return None
    if found := noted():
        return found
    other = asked()
    if other is None:
        return None
    with connection.cursor() as cursor:
        own = side(cursor)
    return fenced(own, other)


def fenced(own: Side, other: Side) -> Standby | None:
    """The note that this installation was replaced, written now if the peer's side says so."""
    if own.recovering or not replaced(own, other):
        return None
    log.critical("standby: the peer was promoted past this installation, which stops serving")
    found, _ = Standby.objects.update_or_create(pk=1, defaults={"replaced_at": timezone.now()})
    return found


# What the address service (lan.py) does to the database as it guards the pair.


def writing(cursor) -> None:
    """The session's own writes let through a closed Postgres: the service's notes and reports."""
    cursor.execute("SET default_transaction_read_only = off")


def closed(shut: bool) -> None:
    """Postgres closed to writes, or opened again. Closed, every session starts its transactions
    read-only from the reload on, and the open connections end, so that what was being written
    is not committed after it; the standby's stream is no client's and stays."""
    with connection.cursor() as cursor:
        if shut:
            cursor.execute("ALTER SYSTEM SET default_transaction_read_only = on")
        else:
            cursor.execute("ALTER SYSTEM RESET default_transaction_read_only")
        cursor.execute("SELECT pg_reload_conf()")
        if shut:
            cursor.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()"
            )


def shut() -> bool:
    """Whether Postgres is closed to writes, as a session that set nothing finds it."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT reset_val = 'on' FROM pg_settings WHERE name = 'default_transaction_read_only'"
        )
        return cursor.fetchone()[0]


def streaming() -> bool:
    with connection.cursor() as cursor:
        cursor.execute("SELECT status = 'streaming' FROM pg_stat_wal_receiver")
        found = cursor.fetchone()
    return bool(found and found[0])


def held() -> bool:
    """Whether the primary asked this standby not to take over while it is down on purpose
    (deploy/ponistra's `held`): a session of its holds HOLD here for as long."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT EXISTS (SELECT FROM pg_locks WHERE locktype = 'advisory' AND classid = %s "
            "AND objid = %s AND granted)",
            HOLD,
        )
        return cursor.fetchone()[0]


def migrated() -> str:
    with connection.cursor() as cursor:
        cursor.execute("SELECT version FROM backups_migrated")
        found = cursor.fetchone()
    return found[0] if found else ""


def taken_over() -> None:
    """The standby's database promoted by its own address service, the primary lost: with the
    slot the old primary follows from once it is back, made first as in a handover. The keeper
    beside it sees the promotion and starts the rest (ponistra promote)."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots "
            "WHERE slot_name = %s AND NOT active",
            [SLOT],
        )
        cursor.execute("SELECT pg_create_physical_replication_slot(%s, true)", [SLOT])
        cursor.execute("SELECT pg_promote(true, 30)")
        if not cursor.fetchone()[0]:
            raise RuntimeError("Postgres was not promoted within 30 s")
        writing(cursor)
    Standby.objects.update_or_create(pk=1, defaults={"takeover": TAKEN})


def told(unready: str) -> bool:
    """Written on the primary: why this standby would not take over by itself, empty when it
    would; false while the primary does not take it."""
    found = peer()
    try:
        with psycopg.connect(conninfo(*found, 2), autocommit=True) as primary:
            primary.execute(
                "UPDATE backups_standby SET takeover = %s, takeover_at = now() WHERE id = 1",
                [unready],
            )
        return True
    except psycopg.Error:
        return False


async def watch() -> None:
    """Asks the peer every LOOK while the server runs, and ends the server once it was replaced:
    the container starts again and waits at the entrypoint's fence."""
    if peer() is None:
        return
    allowing = True
    while True:
        try:
            if await database(checked, own_thread=True)():
                os.kill(os.getpid(), signal.SIGTERM)
                return
            if allowing:
                # A slot an update to another major of Postgres or a promotion left without.
                await database(allowed, own_thread=True)()
                allowing = False
        except Exception:
            log.exception("standby: asking the peer failed")
        await sleep(LOOK.total_seconds())


def allowed() -> None:
    """Lets the peer in as ROLE, with what its follower and pg_rewind read, and keeps in SLOT the
    WAL its standby has not yet received, up to max_slot_wal_keep_size (compose.yaml)."""
    Standby.objects.get_or_create(pk=1)
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [ROLE])
        verb = "ALTER" if cursor.fetchone() else "CREATE"
        cursor.execute(f"{verb} ROLE {ROLE} LOGIN REPLICATION PASSWORD %s", [password()])
        # Reading files by path is the role's on purpose, not a grant to narrow: the follower
        # fetches the files beside the database through it, and pg_rewind the cluster's. A role
        # that streams the WAL holds the whole database already, and the peer holds the same
        # secret, so it reads nothing the installation would keep from it.
        cursor.execute(f"GRANT pg_read_server_files TO {ROLE}")
        for function in (
            "pg_read_binary_file(text)",
            "pg_read_binary_file(text, bigint, bigint, boolean)",
            "pg_ls_dir(text, boolean, boolean)",
            "pg_stat_file(text, boolean)",
            # ponistra handover promotes the standby through it.
            "pg_promote(boolean, integer)",
        ):
            cursor.execute(f"GRANT EXECUTE ON FUNCTION {function} TO {ROLE}")
        cursor.execute(f"GRANT SELECT ON backups_migrated TO {ROLE}")
        cursor.execute(f"GRANT SELECT (id) ON backups_standby TO {ROLE}")
        cursor.execute(
            "GRANT UPDATE (files_at, files_missing, files_behind, files_error, files_through, "
            f"release, takeover, takeover_at) ON backups_standby TO {ROLE}"
        )
        cursor.execute("SELECT wal_status FROM pg_replication_slots WHERE slot_name = %s", [SLOT])
        slot = cursor.fetchone()
        if slot is not None and slot[0] == "lost":
            dropped(cursor)
            slot = None
        if slot is None:
            cursor.execute("SELECT pg_create_physical_replication_slot(%s, true)", [SLOT])


def dropped(cursor) -> None:
    cursor.execute(
        "SELECT pg_terminate_backend(active_pid) FROM pg_replication_slots "
        "WHERE slot_name = %s AND active_pid IS NOT NULL",
        [SLOT],
    )
    cursor.execute(
        "SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots WHERE slot_name = %s",
        [SLOT],
    )


def forgotten() -> None:
    """The peer let out again: its slot, which would hold the WAL for nobody, and its role."""
    with connection.cursor() as cursor:
        dropped(cursor)
        cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [ROLE])
        if cursor.fetchone():
            cursor.execute(f"DROP OWNED BY {ROLE}")
            cursor.execute(f"DROP ROLE {ROLE}")
    Standby.objects.filter(pk=1, replaced_at__isnull=True).delete()


def promoted(cause: str = "promote") -> list[str]:
    """Settles a promoted standby: drops the reports its follower and the primary's address
    service wrote on its primary's side, which are no longer of anything, writes the change into
    the journal and points the installation's names at it; returns those left to point by hand.
    Its peer is now the primary it replaced, for which watch keeps a slot here against when it
    comes back as this one's standby. The cause is as ponistra promote found it, `handover` or
    `promote`, but for a database its own address service promoted, which left TAKEN."""
    from apps.network import address

    if Standby.objects.filter(pk=1, takeover=TAKEN).exists():
        cause = "takeover"

    Standby.objects.filter(pk=1).update(
        files_at=None,
        files_missing=0,
        files_behind=None,
        files_error="",
        files_through="",
        release="",
        takeover="",
        takeover_at=None,
        address_at=None,
        address_held=False,
        address_elsewhere="",
        address_error="",
    )
    entries.wrote(Kind.PRIMARY_CHANGED, peer=shown(found) if (found := peer()) else "", cause=cause)
    return address.taken()


def upstream() -> str:
    """The release that last migrated the primary's database, which its standby runs."""
    found = peer()
    if found is None:
        raise RuntimeError("PONISTRA_PEER names no primary")
    with psycopg.connect(conninfo(*found)) as primary, primary.cursor() as cursor:
        cursor.execute("SELECT version FROM backups_migrated")
        return cursor.fetchone()[0]


def state() -> dict | None:
    """What the health page shows of the standby, none where the installation names no peer: where
    it is, when its database and its files were last as here and how far behind, why it is late,
    if it is, and who holds the pair's address."""
    from . import lan

    found = peer()
    if found is None:
        return None
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT wal_status, active FROM pg_replication_slots WHERE slot_name = %s", [SLOT]
        )
        slot = cursor.fetchone()
        cursor.execute(
            """
            SELECT r.reply_time, pg_wal_lsn_diff(pg_current_wal_lsn(), r.replay_lsn),
                extract(epoch FROM r.replay_lag)
            FROM pg_stat_replication r JOIN pg_replication_slots s ON s.active_pid = r.pid
            WHERE s.slot_name = %s
            """,
            [SLOT],
        )
        streaming = cursor.fetchone()
    row = Standby.objects.filter(pk=1).first() or Standby()
    now = timezone.now()
    database = None
    if streaming is not None:
        heard, behind, lag = streaming
        behind = int(behind or 0)
        # Postgres stops measuring the lag once the standby has replayed everything.
        lag = timedelta(seconds=float(lag)) if lag is not None and behind else timedelta(0)
        database = {
            "at": heard - lag if heard else None,
            "lag": lag.total_seconds(),
            "behind": behind,
        }
    files = None
    if row.files_at is not None:
        lag = now - row.files_behind if row.files_missing and row.files_behind else timedelta(0)
        files = {
            "at": row.files_at - lag,
            "reported": row.files_at,
            "lag": lag.total_seconds(),
            "missing": row.files_missing,
            "error": row.files_error,
            "release": row.release,
        }
    reason = problem(slot, database, files, now)
    if database is None and waiting():
        reason = "replaced"
    return {
        "peer": shown(found),
        "database": database,
        "files": files,
        "problem": reason,
        "address": lan.state(row),
        "takeover": lan.readiness(row),
    }


def problem(slot, database: dict | None, files: dict | None, now: datetime) -> str:
    """Why the standby is late, by the first of the reasons that holds, empty while it follows."""
    if slot is None:
        return "no_slot"
    if slot[0] == "lost":
        # Behind by more than max_slot_wal_keep_size: the primary let go of WAL the standby
        # needs, and only a new base backup brings it back.
        return "slot_lost"
    if database is None:
        return "disconnected"
    if database["lag"] > DATABASE_LATE.total_seconds():
        return "database_late"
    if slot[0] == "unreserved":
        return "slot_unreserved"
    if files is None or now - files["reported"] > REPORT_LATE:
        return "files_silent"
    if files["error"]:
        return "files_failed"
    if files["lag"] > FILES_LATE.total_seconds():
        return "files_late"
    if not files["release"]:
        return "keeper_silent"
    if files["release"] != shipped():
        return "other_release"
    return ""


# The follower, on the standby: the database it reads is the hot standby's, the files it fetches
# and the reports it writes are the primary's.


def path_there(sha256: str) -> str:
    """Where the primary keeps a file, as its Postgres sees the files (compose.standby.yaml)."""
    return str(store.root() / sha256[:2] / sha256[2:4] / sha256)


def fetched(cursor, sha256: str, size: int) -> bool:
    """A file from the primary, whole and checked against its name before it takes its place;
    false where the primary no longer keeps it."""
    if not SHA256.fullmatch(sha256):
        raise ValueError(f"{sha256} names no file")
    incoming = store.root() / "incoming"
    incoming.mkdir(parents=True, exist_ok=True)
    part = incoming / f"standby-{sha256}"
    digest = hashlib.sha256()
    try:
        with part.open("wb") as written:
            offset = 0
            while True:
                cursor.execute(
                    "SELECT pg_read_binary_file(%s, %s, %s, true)",
                    [path_there(sha256), offset, PIECE],
                )
                (piece,) = cursor.fetchone()
                if piece is None:
                    return False
                piece = bytes(piece)
                written.write(piece)
                digest.update(piece)
                offset += len(piece)
                if len(piece) < PIECE:
                    break
        if offset != size:
            raise ValueError(f"the primary's file {sha256} holds {offset} bytes, not {size}")
        if digest.hexdigest() != sha256:
            raise ValueError(f"the primary's file {sha256} does not match its name")
        target = store.path_of(sha256)
        target.parent.mkdir(parents=True, exist_ok=True)
        part.rename(target)
        return True
    finally:
        part.unlink(missing_ok=True)


def present(sha256: str) -> bool:
    return store.path_of(sha256).exists() or store.revive(sha256)


def laid_aside(known: set[str]) -> None:
    """The files no row names any more moved into dead/, and those dead for KEPT deleted, as the
    primary's collector does: promoted, this installation restores to its moments from them."""
    today = timezone.localdate()
    for path in store.root().glob("??/??/*"):
        if path.name not in known:
            (store.dead() / today.isoformat()).mkdir(parents=True, exist_ok=True)
            path.rename(store.dead() / today.isoformat() / path.name)
    for day in store.dead().glob("*"):
        if day.name < (today - store.KEPT).isoformat():
            for path in day.iterdir():
                path.unlink()
            day.rmdir()


def replayed() -> str:
    """How far the standby's database is in the primary's WAL."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_last_wal_replay_lsn()::text")
        return cursor.fetchone()[0] or ""


def kept_by() -> str:
    """The release the keeper beside this standby starts once the database is promoted, empty
    while none watches."""
    try:
        if time.time() - KEEPER.stat().st_mtime > KEEPER_SILENT.total_seconds():
            return ""
        return KEEPER.read_text().strip()
    except OSError:
        return ""


@dataclass
class Follower:
    since: datetime | None = None
    swept: datetime | None = None
    lacking: frozenset[str] = frozenset()

    def named(self, full: bool) -> list[tuple[str, int, datetime]]:
        rows = Blob.objects.order_by("uploaded_at")
        if not full and self.since is not None:
            rows = rows.filter(
                Q(uploaded_at__gte=self.since - OVERLAP) | Q(sha256__in=self.lacking)
            )
        return list(rows.values_list("sha256", "size", "uploaded_at"))

    def passed(self, primary) -> tuple[int, datetime | None, str]:
        """One pass: the files the database names that are not here fetched from the primary;
        returns how many are still missing, the upload time of the oldest of them and what kept
        them, if anything did."""
        now = timezone.now()
        full = self.swept is None or now - self.swept >= SWEEP
        named = self.named(full)
        lacking, behind, error = set(), None, ""
        with primary.cursor(binary=True) as cursor:
            for sha256, size, uploaded in named:
                if present(sha256):
                    continue
                try:
                    if fetched(cursor, sha256, size):
                        continue
                except (OSError, ValueError) as failed:
                    error = str(failed)
                lacking.add(sha256)
                behind = uploaded if behind is None else min(behind, uploaded)
        if full:
            laid_aside({sha256 for sha256, _, _ in named})
            self.swept = now
        if named:
            self.since = max(uploaded for _, _, uploaded in named)
        self.lacking = frozenset(lacking)
        return len(lacking), behind, error

    def reported(
        self, primary, through: str, missing: int, behind: datetime | None, error: str
    ) -> None:
        with primary.cursor() as cursor:
            cursor.execute(
                "UPDATE backups_standby SET files_at = now(), files_missing = %s, "
                "files_behind = %s, files_error = %s, files_through = %s, release = %s "
                "WHERE id = 1",
                [missing, behind, error, through, kept_by()],
            )


def follow() -> None:
    """The follower's loop, on the standby while it is one: a pass every FOLLOW, or at once when
    the primary hands over, and on any failure the connections opened anew."""
    found = peer()
    if found is None:
        raise RuntimeError("PONISTRA_PEER names no primary to follow")
    follower = Follower()
    while True:
        try:
            # Each read its own transaction: one held through a pass would hold back the
            # primary's vacuum.
            with psycopg.connect(conninfo(*found), autocommit=True) as primary:
                primary.execute(f"LISTEN {CHANNEL}")
                while True:
                    through = replayed()
                    follower.reported(primary, through, *follower.passed(primary))
                    for _ in primary.notifies(timeout=FOLLOW.total_seconds(), stop_after=1):
                        pass
        except Exception:
            log.exception("standby: following the primary at %s:%s failed", *found)
            connection.close()
            time.sleep(FOLLOW.total_seconds())
