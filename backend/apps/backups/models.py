from django.conf import settings
from django.db import models


class Offsite(models.Model):
    """The installation's off-site copy, in one row: the bucket its snapshots are mirrored to, the
    secret access key sealed with the installation's secret, and how the last mirroring, check
    and trial restore went."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    endpoint = models.URLField()
    bucket = models.CharField(max_length=63)
    access_key = models.CharField(max_length=128)
    secret = models.BinaryField()
    hint = models.CharField(max_length=4)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField()
    generation = models.CharField(max_length=10, blank=True)
    mirrored_at = models.DateTimeField(null=True)
    protected = models.BooleanField(null=True)
    error = models.TextField(blank=True)
    checked_at = models.DateTimeField(null=True)
    check_error = models.TextField(blank=True)
    tried_at = models.DateTimeField(null=True)
    trial = models.JSONField(null=True)
    trial_error = models.TextField(blank=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_offsite")]

    def __str__(self) -> str:
        return f"{self.endpoint}/{self.bucket}"


class Repository(models.Model):
    """How the local repository fares, in one row: the nightly snapshot and the take between
    snapshots that last failed and why, and how restic's last check of the repository went."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    snapshot_failed_at = models.DateTimeField(null=True)
    snapshot_error = models.TextField(blank=True)
    between_failed_at = models.DateTimeField(null=True)
    between_error = models.TextField(blank=True)
    checked_at = models.DateTimeField(null=True)
    check_error = models.TextField(blank=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_repository")]

    def __str__(self) -> str:
        return "repository"


class Migrated(models.Model):
    """The version that last migrated this database, in one row: a database restored to a moment
    names by it the version to run it with."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    version = models.CharField(max_length=32)
    at = models.DateTimeField()

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_migrated")]

    def __str__(self) -> str:
        return self.version


class Standby(models.Model):
    """This installation's side of a standby pair (standby.py), in one row: what its standby last
    told of the files it still lacks, and, on an installation its standby was promoted past, when
    it found that out, which keeps it from serving until it is made the new primary's standby, and
    whether it holds the pair's address."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    files_at = models.DateTimeField(null=True)
    files_missing = models.PositiveIntegerField(default=0)
    files_behind = models.DateTimeField(null=True)
    files_error = models.TextField(blank=True)
    # How far in the primary's WAL the files were complete but for the missing, and the release
    # the standby's keeper would start on if the database were promoted, empty without one.
    files_through = models.CharField(max_length=17, blank=True)
    release = models.CharField(max_length=32, blank=True)
    replaced_at = models.DateTimeField(null=True)
    # The pair's address as this installation's address service (lan.py) last reported it.
    address_at = models.DateTimeField(null=True)
    address_held = models.BooleanField(default=False)
    address_elsewhere = models.CharField(max_length=17, blank=True)
    address_error = models.TextField(blank=True)
    # The addresses of the pair's network by which a side tells that it sees it (lan.py), none
    # where a standby is promoted only by hand, and why the standby would not take over by itself,
    # empty when it would, as its address service last told.
    witnesses = models.JSONField(default=list)
    takeover = models.CharField(max_length=32, blank=True)
    takeover_at = models.DateTimeField(null=True)
    # The pair's home, where the primary runs while both servers are well: the address its
    # Postgres is reached at from the other, as PONISTRA_PEER names it there, empty for none. A
    # primary away from it notes since when the pair has been well, when it last tried to go home
    # and why that failed (standby.homeward).
    home = models.CharField(max_length=255, blank=True)
    home_ready_at = models.DateTimeField(null=True)
    home_tried_at = models.DateTimeField(null=True)
    home_error = models.TextField(blank=True)
    # What the last primary its standby was promoted past wrote that the new primary lacks, as it
    # told on its way back as the standby, or as it waits for a person (standby.diverged).
    rejoin = models.JSONField(null=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_standby")]

    def __str__(self) -> str:
        return "replaced" if self.replaced_at else "standby"
