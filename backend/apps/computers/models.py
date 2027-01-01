"""Machines running Ponistra OS that joined the installation (C4.8): each enrolled with a one-time
code an administrator made, dials out to Ponistra and keeps that link up, and is managed by the
people its managers name. Its recovery key and backup password are kept sealed for them, and its
page signs them in with their accounts here through an application of its own."""

import uuid

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


class Computers(models.Manager):
    def managed(self, user):
        """The machines with Ponistra OS the user manages. A Linux server with the agent answers
        none of their API and is its administrators' to see, by the watch it reports into."""
        if not user.is_authenticated or not user.is_active:
            return self.none()
        return self.filter(managers=user).exclude(facts__contains={"mode": "server"})


class Computer(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=63)
    # The sha256 of the machine's bearer token, empty once it left.
    token = models.CharField(max_length=64, blank=True, db_index=True)
    managers = models.ManyToManyField(
        settings.AUTH_USER_MODEL, through="Manager", related_name="computers_managed"
    )
    agent = models.CharField(max_length=64, blank=True)
    facts = models.JSONField(default=dict)
    alerts = models.JSONField(default=list)
    connected_at = models.DateTimeField(null=True)
    seen_at = models.DateTimeField(null=True)
    enrolled_at = models.DateTimeField(auto_now_add=True)
    enrolled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    left_at = models.DateTimeField(null=True)
    recovery_key = models.BinaryField(null=True)
    recovery_key_at = models.DateTimeField(null=True)
    # The LUKS UUID of the root the key opens, empty for a key handed over before Ponistra kept it.
    recovery_key_disk = models.CharField(max_length=36, blank=True)
    backup_password = models.BinaryField(null=True)
    backup_password_at = models.DateTimeField(null=True)
    # Who may sign in at the workstation's screen with their Ponistra password (W13).
    persons = models.ManyToManyField(
        settings.AUTH_USER_MODEL, through="Person", related_name="workstations"
    )
    # The apps of its taskbar when they differ from the office's; null follows the office.
    taskbar = models.JSONField(null=True)
    # The client its page signs Ponistra's accounts in with (C4.20), its managers alone let in.
    application = models.OneToOneField(
        "identity.Application", null=True, on_delete=models.DB_SET_NULL, related_name="computer"
    )

    # When a manager last asked it here for what ends in its restart; null once it came back.
    restart_at = models.DateTimeField(null=True)
    # The guests seen running and not stopped by anyone since, by name.
    running = models.JSONField(default=list)
    # Whether its managers hear when it, or which of its guests, goes down (AL2).
    quiet = models.BooleanField(default=False)
    quiet_guests = models.JSONField(default=list)
    # What each ignored alert said when it was ignored, by the alert's id.
    ignored = models.JSONField(default=dict)
    # What the server itself watches and tells Telegram of (AL4): `ponistra`, and in `computers`
    # the address of each other server by its id.
    watches = models.JSONField(default=dict)

    objects = Computers()

    class Meta:
        ordering = [Lower("name")]
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                condition=models.Q(left_at__isnull=True),
                name="one_computer_per_name",
            )
        ]

    def __str__(self) -> str:
        return self.name

    @property
    def title(self) -> str:
        """What people read for the computer: the name given to it, which the machine keeps and
        tells with its facts, or its hostname with a capital."""
        machine = self.facts.get("machine")
        given = machine.get("title") if isinstance(machine, dict) else None
        return given if isinstance(given, str) and given else self.name[:1].upper() + self.name[1:]

    @property
    def server(self) -> bool:
        """Whether it is a Linux server with the agent in server mode (ponistra-os
        `agent/API.md`, Server mode), which Ponistra shows by its reports and not as a machine
        with Ponistra OS."""
        return self.facts.get("mode") == "server"


def by_title(computers) -> list[Computer]:
    return sorted(computers, key=lambda each: each.title.lower())


class Manager(models.Model):
    computer = models.ForeignKey(Computer, on_delete=models.DB_CASCADE, related_name="+")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["computer", "user"], name="one_manager_per_computer")
        ]

    def __str__(self) -> str:
        return f"{self.user_id} manages {self.computer_id}"


class Person(models.Model):
    computer = models.ForeignKey(Computer, on_delete=models.DB_CASCADE, related_name="+")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["computer", "user"], name="one_person_per_computer")
        ]

    def __str__(self) -> str:
        return f"{self.user_id} uses {self.computer_id}"


class InventoryProbe(models.Model):
    """Temporary invitation to submit a single computer's installation inventory."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    digest = models.CharField(max_length=64)
    expires_at = models.DateTimeField(db_index=True)
    inventory = models.JSONField(null=True)

    def __str__(self) -> str:
        return str(self.pk)


class SeatApproval(models.Model):
    """A password accepted at a workstation, waiting for the same person's passkey."""

    person = models.OneToOneField(Person, on_delete=models.DB_CASCADE, related_name="+")
    reference = models.CharField(max_length=16, unique=True)
    digest = models.CharField(max_length=64)
    expires_at = models.DateTimeField(db_index=True)
    approved_by = models.ForeignKey(
        "users.Passkey", on_delete=models.DB_CASCADE, null=True, related_name="+"
    )

    def __str__(self) -> str:
        return f"Approval for workstation user {self.person_id}"


class SeatCode(models.Model):
    """A one-time code a workstation hands the browser of the person who just signed in at its
    screen, kept as its sha256: it opens their Ponistra session once, within minutes."""

    digest = models.CharField(max_length=64, unique=True)
    computer = models.ForeignKey(Computer, on_delete=models.DB_CASCADE, related_name="+")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    expires_at = models.DateTimeField()

    def __str__(self) -> str:
        return f"{self.user_id} at {self.computer_id}"


class Taskbar(models.Model):
    """The apps every workstation's taskbar pins unless its own list differs, in one row."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    apps = models.JSONField(default=list)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_taskbar")]

    def __str__(self) -> str:
        return f"{len(self.apps)} apps"


class Order(models.Model):
    """The servers, workstations and Docker hosts of Infrastructure in the order the person put
    them, by the ids the page gives them; those not here follow by name."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, primary_key=True, on_delete=models.DB_CASCADE, related_name="+"
    )
    ids = models.JSONField(default=list)

    def __str__(self) -> str:
        return f"{self.user_id}: {len(self.ids)}"


class Code(models.Model):
    """A one-time code a machine enrolls with, kept as its sha256: shown once to whoever made it."""

    digest = models.CharField(max_length=64, unique=True)
    hint = models.CharField(max_length=4)
    remote_grant = models.CharField(max_length=135, blank=True, default="")
    made_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    made_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True)
    computer = models.ForeignKey(
        Computer, null=True, on_delete=models.DB_SET_NULL, related_name="codes"
    )

    class Meta:
        ordering = ["-made_at"]

    def __str__(self) -> str:
        return f"…{self.hint}"


class Opening(models.Model):
    """Each time a manager read a computer's recovery key or backup password."""

    class Secret(models.TextChoices):
        RECOVERY_KEY = "recovery_key"
        BACKUP_PASSWORD = "backup_password"

    computer = models.ForeignKey(Computer, on_delete=models.DB_CASCADE, related_name="openings")
    secret = models.CharField(max_length=16, choices=Secret)
    by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    at = models.DateTimeField(auto_now_add=True)
    address = models.GenericIPAddressField(null=True)

    class Meta:
        ordering = ["-at"]

    def __str__(self) -> str:
        return f"{self.secret} {self.at:%Y-%m-%d %H:%M}"
