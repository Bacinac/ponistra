from django.conf import settings
from django.db import models


class Problem(models.Model):
    """Something wrong that a source of faults found (`faults`), from when it began; told to
    `users` once it has held for its grace and again while it lasts, and gone when its source no
    longer finds it."""

    class Severity(models.TextChoices):
        WARNING = "warning"
        CRITICAL = "critical"

    source = models.CharField(max_length=32, default="health")
    key = models.TextField()
    kind = models.CharField(max_length=32)
    name = models.TextField(blank=True)
    severity = models.CharField(max_length=8, choices=Severity, default=Severity.WARNING)
    detail = models.JSONField(default=dict)
    url = models.TextField(default="/health")
    users = models.JSONField(default=list)
    since = models.DateTimeField()
    raised_at = models.DateTimeField(null=True)
    # When its users last heard of it, by its raise, its severity or a reminder.
    told_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["source", "key"], name="one_problem_per_key")
        ]

    def __str__(self) -> str:
        return f"{self.source} {self.key}"


class Beacon(models.Model):
    """The address of an outside monitor called every minute while the faults are read, in one
    row; none where the address is empty."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    url = models.TextField(blank=True)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    changed_at = models.DateTimeField(null=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_beacon")]

    def __str__(self) -> str:
        return self.url
