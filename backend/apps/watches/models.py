"""What Ponistra watches beside its own computers: addresses it asks, tunnels whose keeper it asks
(AL9), jobs that must report to a secret address (AL3), and servers without Ponistra OS that send
their state there (AL6). An
administrator sets them up, and the administrators hear of what fails."""

from django.conf import settings
from django.db import models
from django.db.models.functions import Lower


class Watch(models.Model):
    class Kind(models.TextChoices):
        ADDRESS = "address"
        TUNNEL = "tunnel"
        JOB = "job"
        SERVER = "server"

    class State(models.TextChoices):
        WAITING = "waiting"
        UP = "up"
        DOWN = "down"

    kind = models.CharField(max_length=8, choices=Kind)
    name = models.CharField(max_length=100)
    paused = models.BooleanField(default=False)
    # An address: `http(s)://…` with the status expected and a word its answer holds, or
    # `tcp://host:port`; asked every `every` seconds, down once `retries` more asks failed too.
    target = models.CharField(max_length=2000, blank=True)
    status = models.PositiveSmallIntegerField(default=200)
    word = models.CharField(max_length=200, blank=True)
    verified = models.BooleanField(default=True)
    every = models.PositiveIntegerField(default=60)
    timeout = models.PositiveIntegerField(default=48)
    retries = models.PositiveSmallIntegerField(default=2)
    # An address that answers, yet takes more than `slow` milliseconds, is slow; 0 judges no time.
    slow = models.PositiveIntegerField(default=0)
    # A tunnel: `target` is its name with the `provider` that keeps it (`tunnels.ADAPTERS`), in
    # the `account` it was found in.
    provider = models.CharField(max_length=16, blank=True)
    account = models.CharField(max_length=64, blank=True)
    # A job or a server: the secret of its address, and the seconds it may stay silent.
    digest = models.CharField(max_length=64, blank=True)
    secret = models.BinaryField(null=True)
    silence = models.PositiveIntegerField(default=600)

    state = models.CharField(max_length=8, choices=State, default=State.WAITING)
    since = models.DateTimeField(null=True)
    error = models.CharField(max_length=16, blank=True)
    detail = models.CharField(max_length=250, blank=True)
    heard_at = models.DateTimeField(null=True)
    # What every ask of an address writes, so a change of these alone tells the pages nothing
    # (migration 0002): `took` is the milliseconds of its last answer, `times` those of its last
    # `state.TIMES` answers.
    checked_at = models.DateTimeField(null=True)
    failures = models.PositiveIntegerField(default=0)
    took = models.PositiveIntegerField(null=True)
    times = models.JSONField(default=list)
    # A server's last report as read, and what is wrong there by its key.
    report = models.JSONField(default=dict)
    faults = models.JSONField(default=dict)
    # What each fault its administrators ignore said when ignored, by its key (`ignoring.said`).
    ignored = models.JSONField(default=dict)
    # When the server's `ponistra-server listen` last asked for a command.
    listened_at = models.DateTimeField(null=True)
    # The computer whose agent in server mode reports here through its link; the script's address
    # answers no more while one does.
    computer = models.OneToOneField(
        "computers.Computer", null=True, on_delete=models.DB_SET_NULL, related_name="record"
    )

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = [Lower("name"), "pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["digest"], condition=~models.Q(digest=""), name="one_watch_per_digest"
            )
        ]

    def __str__(self) -> str:
        return self.name


class Outage(models.Model):
    watch = models.ForeignKey(Watch, on_delete=models.DB_CASCADE, related_name="outages")
    began_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True)
    error = models.CharField(max_length=16)
    detail = models.CharField(max_length=250, blank=True)

    class Meta:
        ordering = ["-began_at", "-pk"]
        constraints = [
            models.UniqueConstraint(
                fields=["watch"],
                condition=models.Q(ended_at__isnull=True),
                name="one_open_outage_per_watch",
            )
        ]

    def __str__(self) -> str:
        return f"{self.watch_id} {self.error} {self.began_at:%Y-%m-%d %H:%M}"


class Sample(models.Model):
    """What a server's report measured, kept for the course its line draws."""

    watch = models.ForeignKey(Watch, on_delete=models.DB_CASCADE, related_name="samples")
    at = models.DateTimeField()
    cpu = models.FloatField(null=True)
    memory = models.FloatField(null=True)
    network = models.FloatField(null=True)
    receive = models.FloatField(null=True)
    send = models.FloatField(null=True)
    read = models.FloatField(null=True)
    write = models.FloatField(null=True)
    gpus = models.JSONField(null=True)

    class Meta:
        ordering = ["at"]
        indexes = [models.Index(fields=["watch", "at"])]

    def __str__(self) -> str:
        return f"{self.watch_id} {self.at:%Y-%m-%d %H:%M}"


class Command(models.Model):
    """What an administrator asks of a server without Ponistra OS: its `ponistra-server listen`
    takes it, runs it from a fixed list and sends back how it ended with what it printed."""

    class Of(models.TextChoices):
        CONTAINER = "container"
        UNIT = "unit"

    class Action(models.TextChoices):
        START = "start"
        STOP = "stop"
        RESTART = "restart"
        LOGS = "logs"

    watch = models.ForeignKey(Watch, on_delete=models.DB_CASCADE, related_name="commands")
    of = models.CharField(max_length=9, choices=Of)
    action = models.CharField(max_length=8, choices=Action)
    name = models.CharField(max_length=200)
    asked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    asked_at = models.DateTimeField()
    taken_at = models.DateTimeField(null=True)
    ended_at = models.DateTimeField(null=True)
    code = models.SmallIntegerField(null=True)
    output = models.TextField(blank=True)

    class Meta:
        ordering = ["-asked_at", "-pk"]
        indexes = [models.Index(fields=["watch", "asked_at"])]

    def __str__(self) -> str:
        return f"{self.watch_id} {self.action} {self.of} {self.name}"
