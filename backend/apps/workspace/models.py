from django.conf import settings
from django.db import models


class Seen(models.Model):
    """What the workspace last showed of its rounds and checks, in one row, so that its owner hears
    of each once, across restarts."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    shown = models.JSONField(default=dict)
    at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_workspace_seen")]

    def __str__(self) -> str:
        return "seen"


class Command(models.Model):
    """What the workspace's owner asked of it from the page of code, and how far it got (KR8):
    sent to the workspace, taken by whatever carries it out there, done or failed. The workspace
    has one owner, the installation's, so a command names nobody."""

    class Kind(models.TextChoices):
        CHAT = "chat"
        START = "start"
        CONSOLIDATE = "consolidate"
        PUSH = "push"
        AUTO = "auto"
        SAY = "say"
        ANSWER = "answer"
        RENAME = "rename"
        MODEL = "model"
        EFFORT = "effort"
        CLOSE = "close"
        ARCHIVE = "archive"
        RESTART = "restart"
        STOP = "stop"
        MOVE = "move"
        CANCEL = "cancel"
        SIGNIN = "signin"
        ACCOUNT = "account"

    class State(models.TextChoices):
        SENT = "sent"
        WAITING = "waiting"
        TAKEN = "taken"
        DONE = "done"
        FAILED = "failed"

    kind = models.CharField(max_length=12, choices=Kind.choices)
    folder = models.CharField(max_length=500, blank=True)
    round = models.CharField(max_length=100, blank=True)
    session = models.CharField(max_length=36, blank=True)
    text = models.TextField(blank=True)
    images = models.PositiveSmallIntegerField(default=0)
    # Asked by the workspace's own rule rather than the owner: a round consolidated by itself.
    auto = models.BooleanField(default=False)
    # The condition a round or a chat starts on rather than at once (PJ4).
    when = models.JSONField(null=True, blank=True)
    state = models.CharField(max_length=8, choices=State.choices, default=State.SENT)
    error = models.CharField(max_length=60, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    changed_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["-created_at"], name="workspace_command_recent")]

    def __str__(self) -> str:
        return f"{self.kind} {self.state}"


class Aside(models.Model):
    """A project its owner put under Others, by its folder's name, and when: it stays there until
    anything in it runs after that (KR31)."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=255)
    at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["owner", "name"], name="workspace_aside_once")
        ]

    def __str__(self) -> str:
        return self.name


class Hidden(models.Model):
    """An engine whose plan's limits its owner took out of the side bar of Projects (SA9)."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    engine = models.CharField(max_length=20)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["owner", "engine"], name="workspace_hidden_once")
        ]

    def __str__(self) -> str:
        return self.engine


class Transcript(models.Model):
    """A chat's transcript the workspace measured the time worked from (VT1): the folder of
    `~/.claude/projects` it is kept in, the project that folder belongs to (blank for the
    workspace's own root), and how many bytes of it have been read. Time brought from Clockify
    for the days before the transcripts begin is kept as a transcript of the namespace
    `clockify`, one for each of its entries, read by nobody. An agent a chat started has a
    transcript of its own, belonging to the chat (`chat`), which counts toward its tokens (PJ3);
    `last` is the answer counted last, `title` the chat's as its transcript last gave it."""

    namespace = models.CharField(max_length=255)
    session = models.CharField(max_length=64)
    chat = models.CharField(max_length=64, blank=True)
    project = models.CharField(max_length=255, blank=True)
    title = models.CharField(max_length=200, blank=True)
    read = models.BigIntegerField(default=0)
    last = models.CharField(max_length=100, blank=True)
    named = models.CharField(max_length=100, blank=True)
    steps = models.JSONField(default=list)
    opening = models.PositiveBigIntegerField(null=True)
    again = models.BooleanField(default=False)
    at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["namespace", "session"], name="workspace_transcript_once"
            )
        ]

    def __str__(self) -> str:
        return f"{self.namespace}/{self.session}"


class Stretch(models.Model):
    """Time a transcript shows worked: from its first moment to its last, no two of them further
    apart than the pause that ends work (`worked.IDLE`)."""

    transcript = models.ForeignKey(Transcript, on_delete=models.CASCADE, related_name="stretches")
    began = models.DateTimeField()
    ended = models.DateTimeField()

    class Meta:
        indexes = [models.Index(fields=["began"], name="workspace_stretch_began")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ended__gte=models.F("began")), name="workspace_stretch_forward"
            )
        ]

    def __str__(self) -> str:
        return f"{self.began}–{self.ended}"


class Spend(models.Model):
    """The tokens a transcript's answers took in one hour on one model while its chat was in a
    round (blank for none): read anew, written, read from the cache and written to it (PJ3),
    and how many answers read a context of each size (`contexts`, by `worked.BUCKETS`, PJ14)."""

    transcript = models.ForeignKey(Transcript, on_delete=models.CASCADE, related_name="spent")
    hour = models.DateTimeField()
    model = models.CharField(max_length=100)
    round = models.CharField(max_length=100, blank=True)
    turns = models.PositiveIntegerField(default=0)
    input = models.PositiveBigIntegerField(default=0)
    output = models.PositiveBigIntegerField(default=0)
    cache_read = models.PositiveBigIntegerField(default=0)
    cache_write = models.PositiveBigIntegerField(default=0)
    contexts = models.JSONField(default=dict)

    class Meta:
        indexes = [models.Index(fields=["hour"], name="workspace_spend_hour")]
        constraints = [
            models.UniqueConstraint(
                fields=["transcript", "hour", "model", "round"], name="workspace_spend_once"
            )
        ]

    def __str__(self) -> str:
        return f"{self.transcript} {self.hour} {self.model}"


class Prompts(models.Model):
    """How many prompts the chat's owner gave in one hour while it was in a round (PJ14)."""

    transcript = models.ForeignKey(Transcript, on_delete=models.CASCADE, related_name="prompts")
    hour = models.DateTimeField()
    round = models.CharField(max_length=100, blank=True)
    count = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [models.Index(fields=["hour"], name="workspace_prompts_hour")]
        constraints = [
            models.UniqueConstraint(
                fields=["transcript", "hour", "round"], name="workspace_prompts_once"
            )
        ]

    def __str__(self) -> str:
        return f"{self.transcript} {self.hour}"


class Commit(models.Model):
    """A commit on the line of a project's tree the workspace follows (PJ14), by which the
    tokens and the time worked on the project read as what each commit cost."""

    project = models.CharField(max_length=255)
    hash = models.CharField(max_length=40)
    at = models.DateTimeField()
    subject = models.CharField(max_length=200, blank=True)

    class Meta:
        indexes = [models.Index(fields=["project", "at"], name="workspace_commit_at")]
        constraints = [
            models.UniqueConstraint(fields=["project", "hash"], name="workspace_commit_once")
        ]

    def __str__(self) -> str:
        return f"{self.project} {self.hash[:8]}"


class Limits(models.Model):
    """The plan's limits as the workspace measured them, each time they changed (PJ3): its
    windows, {kind, name, percent, resets}, and the extra usage it spent, if any; of one of its
    accounts and whether chats ran on it then (PJ17), or blank for Claude Code's own sign-in."""

    at = models.DateTimeField()
    account = models.CharField(max_length=8, blank=True)
    active = models.BooleanField(default=False)
    windows = models.JSONField(default=list)
    credits = models.JSONField(null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["account", "at"], name="workspace_limits_once")
        ]

    def __str__(self) -> str:
        return f"{self.account} {self.at}"


class Account(models.Model):
    """A Claude subscription of the workspace's (PJ17), by the key the workspace names it with:
    whether chats run on it unless another must (`standard`), and whether its owner switched it
    off, so that no chat runs on it. Its name, its token and its limits are the workspace's."""

    key = models.CharField(max_length=8, unique=True)
    standard = models.BooleanField(default=False)
    off = models.BooleanField(default=False)

    def __str__(self) -> str:
        return self.key


class Switch(models.Model):
    """When chats were moved onto an account, and by which part of the rule (PJ17)."""

    class Why(models.TextChoices):
        PINNED = "pinned"
        URGENT = "urgent"
        STANDARD = "standard"
        FULL = "full"

    at = models.DateTimeField(auto_now_add=True)
    account = models.CharField(max_length=8)
    why = models.CharField(max_length=8, choices=Why.choices)

    class Meta:
        indexes = [models.Index(fields=["account", "at"], name="workspace_switch_account")]

    def __str__(self) -> str:
        return f"{self.account} {self.why}"


class Sheet(models.Model):
    """Where the time worked is written for others to read (VT2): Clockify's time entries or a
    TaskStreamer's time sheets, each kind once. Our projects are written to the project of the sheet
    each is mapped to, from `since` on, the entries named by `label` taken as its own; what anyone
    else entered is never touched. Written each night only when `nightly`, otherwise on asking."""

    class Kind(models.TextChoices):
        CLOCKIFY = "clockify"
        TASKSTREAMER = "taskstreamer"

    kind = models.CharField(max_length=12, choices=Kind.choices, unique=True)
    key = models.BinaryField()
    address = models.URLField(blank=True)
    person = models.EmailField(blank=True)
    space = models.CharField(max_length=64, blank=True)
    account = models.CharField(max_length=64, blank=True)
    offered = models.JSONField(default=list)
    projects = models.JSONField(default=dict)
    excluded = models.JSONField(default=list)
    label = models.CharField(max_length=100)
    since = models.DateField()
    nightly = models.BooleanField(default=False)
    asked = models.JSONField(default=list)
    error = models.CharField(max_length=60, blank=True)
    written_at = models.DateTimeField(null=True)

    def __str__(self) -> str:
        return self.kind


class Written(models.Model):
    """What a sheet holds of one day's time on one of its projects as it was last written there:
    the blocks, and the entries Clockify gave them."""

    sheet = models.ForeignKey(Sheet, on_delete=models.CASCADE, related_name="written")
    day = models.DateField()
    project = models.CharField(max_length=255)
    spans = models.JSONField(default=list)
    entries = models.JSONField(default=list)
    at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["sheet", "day", "project"], name="workspace_written_once"
            )
        ]

    def __str__(self) -> str:
        return f"{self.sheet} {self.day} {self.project}"


class Removal(models.Model):
    """When the workspace removes an archived chat's transcript (VT3): that many days after the
    chat was archived, none meaning never, and always only once the time worked was read from it
    to its last line."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    after = models.PositiveSmallIntegerField(null=True)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(id=1), name="one_workspace_removal")
        ]

    def __str__(self) -> str:
        return "removal"


class Kept(models.Model):
    """What the workspace last answered, shown while it does not answer (PJ13): its projects, its
    reading of the agent's memory, and the last turns of each chat it lists, by the chat's
    session. `mark` is the state of the chat they were read at."""

    key = models.CharField(max_length=64, primary_key=True)
    answer = models.JSONField()
    mark = models.CharField(max_length=100, blank=True)
    at = models.DateTimeField()

    def __str__(self) -> str:
        return self.key


class Held(models.Model):
    """A command that waits for the workspace to answer again, with what only goes along with it
    there, which is gone once it is handed on."""

    command = models.OneToOneField(
        Command, on_delete=models.CASCADE, primary_key=True, related_name="held"
    )
    carried = models.JSONField(default=dict)

    def __str__(self) -> str:
        return str(self.command_id)


class Audit(models.Model):
    """An audit a week's remainder started by itself (PJ18): the account whose remainder it spends,
    the project and model, the chat that runs it, the weekly percent of that account at which it
    is stopped and the week it belongs to, and when and why it ended."""

    class End(models.TextChoices):
        FINISHED = "finished"
        CUT = "cut"
        LIMIT = "limit"
        ACCOUNT = "account"
        RESET = "reset"
        FAILED = "failed"

    account = models.CharField(max_length=8)
    project = models.CharField(max_length=255)
    model = models.CharField(max_length=40)
    command = models.OneToOneField(Command, on_delete=models.CASCADE, related_name="audit")
    stop = models.FloatField()
    resets = models.DateTimeField()
    began = models.DateTimeField(auto_now_add=True)
    ended = models.DateTimeField(null=True)
    end = models.CharField(max_length=8, choices=End.choices, blank=True)

    class Meta:
        indexes = [models.Index(fields=["-began"], name="workspace_audit_recent")]

    def __str__(self) -> str:
        return f"{self.project} {self.began:%Y-%m-%d}"
