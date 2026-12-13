import json

from django.core.management.base import BaseCommand, CommandError
from django.db.utils import ProgrammingError
from django.utils import timezone

from apps.backups import lan, standby

# The exits by which entrypoint.sh tells a replaced installation and a standby from a fence that
# failed.
REPLACED = 3
FOLLOWING = 4
# The exit by which ponistra rejoin tells a peer that does not answer as the primary that replaced
# this installation.
SILENT = 5


class Command(BaseCommand):
    help = (
        "The installation's side of a standby pair: fence refuses to start one its standby was "
        "promoted past or a standby, allow lets the peer in, forget lets it out again, conninfo "
        "prints how the peer is reached, upstream names the release the primary runs, follow "
        "runs the standby's follower, address holds the pair's address while this installation "
        "is the primary and takes over when the primary is lost, witnesses writes down the "
        "addresses by which a side tells that it sees the network, promoted settles a "
        "promoted standby, printing the names left to point, diverged prints what a rewind of "
        "a replaced installation drops, rejoined tells it on the primary, and home writes down "
        "the pair's home, where the primary goes back to by itself."
    )
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument(
            "action",
            choices=[
                "fence",
                "allow",
                "forget",
                "conninfo",
                "upstream",
                "follow",
                "address",
                "promoted",
                "witnesses",
                "diverged",
                "rejoined",
                "home",
            ],
        )
        parser.add_argument("given", nargs="*")

    def handle(self, *args, action, given, **options):
        if action == "fence":
            self.fence()
        elif action == "allow":
            standby.allowed()
        elif action == "forget":
            standby.forgotten()
        elif action == "conninfo":
            found = standby.peer()
            if found is None:
                raise CommandError("PONISTRA_PEER names no peer")
            self.stdout.write(standby.conninfo(*found))
        elif action == "upstream":
            self.stdout.write(standby.upstream())
        elif action == "follow":
            standby.follow()
        elif action == "address":
            lan.hold()
        elif action == "witnesses":
            try:
                self.stdout.write(" ".join(lan.witnessed(given)))
            except ValueError as refused:
                raise CommandError(str(refused)) from None
        elif action == "diverged":
            self.diverged()
        elif action == "rejoined":
            if len(given) != 3:
                raise CommandError("rejoined <held|rejoined> <where its WAL is kept> <summary>")
            standby.rejoined(given[0], given[1], json.loads(given[2]))
        elif action == "home":
            try:
                self.stdout.write(standby.homed(" ".join(given)) or "none")
            except ValueError as refused:
                raise CommandError(str(refused)) from None
        else:
            for name in standby.promoted(*given[:1]):
                self.stdout.write(name)

    def diverged(self) -> None:
        """Three lines for ponistra rejoin: the verdict, the WAL files that hold what a rewind
        drops, and the summary as JSON."""
        try:
            found = standby.diverged()
        except standby.Silent as silent:
            raise CommandError(str(silent), returncode=SILENT) from None
        self.stdout.write(found["verdict"])
        self.stdout.write(" ".join(found["segments"]))
        self.stdout.write(json.dumps(found, separators=(",", ":")))

    def fence(self) -> None:
        if standby.peer() is None:
            return
        if standby.recovering():
            raise CommandError("this installation is a standby", returncode=FOLLOWING)
        try:
            found = standby.checked()
        except ProgrammingError:
            # A database the release that keeps the note has not migrated yet holds none.
            return
        if found is not None:
            at = timezone.localtime(found.replaced_at)
            raise CommandError(
                f"this installation's standby at {standby.shown(standby.peer())} was promoted "
                f"past it on {at:%d.%m.%Y. %H:%M}, so it serves nothing; "
                "ponistra standby <that address> makes it that installation's standby",
                returncode=REPLACED,
            )
