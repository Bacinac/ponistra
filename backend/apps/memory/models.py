from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField
from django.db import models

from apps.search.text import MemoryWords


class Proposal(models.Model):
    """A change to one file of the agent's memory (MEM2), as the whole text it would have: found
    by the workspace's mechanical reading or proposed by an analysing session. Accepted, it is
    written only while the file is still the one it was read from (`base_hash`); otherwise it goes
    stale and is read again. An applied change is the history, taken back the same way."""

    class Source(models.TextChoices):
        MECHANICAL = "mechanical"
        SESSION = "session"

    class State(models.TextChoices):
        OPEN = "open"
        APPLIED = "applied"
        REJECTED = "rejected"
        STALE = "stale"
        REVERTED = "reverted"

    store = models.CharField(max_length=200)
    file = models.CharField(max_length=200)
    source = models.CharField(max_length=10, choices=Source.choices)
    kind = models.CharField(max_length=20)
    reason = models.TextField(blank=True)
    session = models.CharField(max_length=36, blank=True)
    before = models.TextField(blank=True)
    after = models.TextField(blank=True)
    removes = models.BooleanField(default=False)
    base_hash = models.CharField(max_length=64, blank=True)
    after_hash = models.CharField(max_length=64, blank=True)
    written_hash = models.CharField(max_length=64, blank=True)
    state = models.CharField(max_length=8, choices=State.choices, default=State.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True)
    # A proposal for a record (MB4) rather than a file: whose record and the fields it would have;
    # the revision its acceptance made names it, and takes it back.
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.DB_CASCADE,
        related_name="+",
    )
    values = models.JSONField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["state", "-created_at"], name="memory_proposal_state")]
        constraints = [
            models.UniqueConstraint(
                fields=["store", "file", "kind", "base_hash", "after_hash"],
                condition=models.Q(source="mechanical"),
                name="memory_mechanical_once",
            )
        ]

    def __str__(self) -> str:
        return f"{self.store}/{self.file} {self.kind} {self.state}"


class Advice(models.Model):
    """One group of open proposals an analysing session put together (MEM6), with what it advises
    doing with all of them at once. A new review replaces every group before it."""

    class Action(models.TextChoices):
        ACCEPT = "accept"
        REJECT = "reject"
        LOOK = "look"

    position = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=200)
    reason = models.TextField()
    action = models.CharField(max_length=6, choices=Action.choices)
    proposals = models.ManyToManyField(Proposal, related_name="advice", through="Advised")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position"]

    def __str__(self) -> str:
        return f"{self.title} {self.action}"


class Advised(models.Model):
    advice = models.ForeignKey(Advice, on_delete=models.DB_CASCADE, related_name="+")
    proposal = models.ForeignKey(Proposal, on_delete=models.DB_CASCADE, related_name="+")

    class Meta:
        db_table = "memory_advice_proposals"
        unique_together = [("advice", "proposal")]

    def __str__(self) -> str:
        return f"{self.advice_id}: {self.proposal_id}"


class Analysed(models.Model):
    """The text of a memory file an analysing session was last given (MEM4), so that the next
    analysis reads only what changed since."""

    store = models.CharField(max_length=200)
    file = models.CharField(max_length=200)
    hash = models.CharField(max_length=64)
    at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["store", "file"], name="memory_analysed_once")
        ]

    def __str__(self) -> str:
        return f"{self.store}/{self.file}"


class Nightly(models.Model):
    """Whether the memory is read and analysed each night (MEM5), off until its owner turns it on,
    and the night it last was."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    on = models.BooleanField(default=False)
    last = models.DateField(null=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(id=1), name="one_memory_nightly")]

    def __str__(self) -> str:
        return "nightly"


class Scope(models.Model):
    """What a record of memory holds for besides everything (MB1): a host or a project of its
    owner's, known by a key of its own (`dida`) rather than the folder a tool names it by. A
    project retired keeps its records, archived."""

    class Kind(models.TextChoices):
        HOST = "host"
        GUEST = "guest"
        BINDING = "binding"
        PROJECT = "project"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    key = models.SlugField(max_length=100)
    kind = models.CharField(max_length=7, choices=Kind.choices)
    title = models.CharField(max_length=200, blank=True)
    folder = models.CharField(max_length=500, blank=True)
    archived = models.BooleanField(default=False)
    host = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="projects"
    )
    computer = models.ForeignKey(
        "computers.Computer", null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    project = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.DB_CASCADE, related_name="bindings"
    )
    purpose = models.CharField(max_length=32, blank=True)
    plan = models.ForeignKey(
        "documents.Node", null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="+"
    )
    # Its instruction files are written from the records (MB3); until then the files are the
    # memory and the records only their import.
    published = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "key"], name="memory_scope_once")]

    def __str__(self) -> str:
        return self.key


class General(models.Model):
    """The owner's records for everything (no scope) publishing as a scope does (MB5): the global
    instruction files then written from them, no longer kept by hand and imported."""

    owner = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    published = models.BooleanField(default=False)

    def __str__(self) -> str:
        return "general"


# The kind of a rule that is a skill of its own, as Agent Skills hold one: its hook the skill's
# description, its body the SKILL.md after it and its files beside that.
SKILL = "skill"


class Unwritten(models.Model):
    """A scope whose files the workspace could not be given while it did not answer, or the
    owner's general ones, written once it answers again (PJ13)."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    scope = models.ForeignKey(
        Scope, null=True, blank=True, on_delete=models.DB_CASCADE, related_name="+"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["owner", "scope"], nulls_distinct=False, name="memory_unwritten_once"
            )
        ]

    def __str__(self) -> str:
        return str(self.scope or "general")


class Record(models.Model):
    """One thing an owner's agents keep knowing (MB1), the store of it being this table alone:
    for everything (no scope), a host or a project. A rule is given to every session within the
    budget of its layer, a fact stands in the index by its rank and is found by search beyond it.
    Empty `agents` lets every agent of the owner's read it."""

    class State(models.TextChoices):
        VERIFIED = "verified"
        UNVERIFIED = "unverified"
        OBSOLETE = "obsolete"

    class Kind(models.TextChoices):
        RULE = "rule"
        SKILL = "skill"
        REFERENCE = "reference"
        TRAP = "trap"
        DECISION = "decision"
        MEASUREMENT = "measurement"

    LEVELS = {"mandatory": 100, "standard": 50, "preference": 0}

    class Grade(models.TextChoices):
        RULE = "rule"
        FACT = "fact"

    class Load(models.TextChoices):
        ALWAYS = "always"
        TOPIC = "topic"
        DEMAND = "demand"

    class Origin(models.TextChoices):
        OWNER = "owner"
        AGENT = "agent"
        IMPORT = "import"

    class Sensitivity(models.TextChoices):
        PUBLIC = "public"
        INTERNAL = "internal"
        SECRET = "secret"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    scope = models.ForeignKey(
        Scope, null=True, blank=True, on_delete=models.DB_CASCADE, related_name="records"
    )
    grade = models.CharField(max_length=7, choices=Grade.choices)
    # When a rule reaches the agent: its hook in every session, its body as a skill when the task
    # is its topic, or only when asked for; facts and history keep the default.
    load = models.CharField(max_length=6, choices=Load.choices, default=Load.ALWAYS)
    kind = models.CharField(max_length=20, blank=True)
    state = models.CharField(max_length=10, choices=State.choices, default=State.VERIFIED)
    name = models.CharField(max_length=200)
    title = models.CharField(max_length=300, blank=True)
    hook = models.TextField(blank=True)
    body = models.TextField(blank=True)
    why = models.TextField(blank=True)
    how = models.TextField(blank=True)
    # A skill's files beside its SKILL.md, each a text by its path within the skill's folder.
    files = models.JSONField(default=dict, blank=True)
    priority = models.SmallIntegerField(default=0)
    valid_until = models.DateField(null=True, blank=True)
    verified_on = models.DateField(null=True, blank=True)
    replaced_by = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="replaces"
    )
    session = models.CharField(max_length=64, blank=True)
    step = models.CharField(max_length=100, blank=True)
    # Who decided it, on which day and after what stand here alone, never in its text (MB-U).
    origin = models.CharField(max_length=6, choices=Origin.choices, default=Origin.OWNER)
    said_on = models.DateField(null=True, blank=True)
    cause = models.CharField(max_length=300, blank=True)
    sensitivity = models.CharField(
        max_length=8, choices=Sensitivity.choices, default=Sensitivity.INTERNAL
    )
    agents = models.ManyToManyField("agents.Client", through="Reader", blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    changed_at = models.DateTimeField(auto_now=True)
    words = models.GeneratedField(
        expression=MemoryWords("name", "hook", "body"),
        output_field=SearchVectorField(),
        db_persist=True,
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=models.Q(state__in=["verified", "unverified", "obsolete"]),
                name="memory_valid_state",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    grade="rule",
                    kind__in=["rule", "skill", "instructions"],
                    priority__in=[0, 50, 100],
                )
                | models.Q(
                    grade="fact", kind__in=["reference", "trap", "decision", "measurement", "index"]
                ),
                name="memory_valid_kind",
            ),
            models.UniqueConstraint(
                fields=["owner", "scope", "name"], name="memory_record_once", nulls_distinct=False
            ),
        ]
        indexes = [
            models.Index(fields=["owner", "scope", "grade"], name="memory_record_layer"),
            GinIndex(fields=["words"], name="memory_record_words"),
        ]

    def __str__(self) -> str:
        return f"{self.scope or 'general'}/{self.name}"

    def save(self, *args, **kwargs):
        if not self.kind:
            self.kind = self.Kind.RULE if self.grade == self.Grade.RULE else self.Kind.REFERENCE
        super().save(*args, **kwargs)


class Reader(models.Model):
    """An agent a record is given to, where it is given to some alone."""

    record = models.ForeignKey(Record, on_delete=models.DB_CASCADE, related_name="+")
    agent = models.ForeignKey("agents.Client", on_delete=models.DB_CASCADE, related_name="+")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["record", "agent"], name="memory_reader_once")
        ]

    def __str__(self) -> str:
        return f"{self.record_id} {self.agent_id}"


class Use(models.Model):
    """How often a record reached an agent on one day (MB7): served among a search's hits, or
    fetched whole. A file or a prompt every session reads tells nothing of what is needed, so only
    these count."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    record = models.ForeignKey(Record, on_delete=models.DB_CASCADE, related_name="uses")
    day = models.DateField()
    served = models.PositiveIntegerField(default=0)
    fetched = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["record", "day"], name="memory_use_once")]

    def __str__(self) -> str:
        return f"{self.record_id} {self.day}"


class Link(models.Model):
    """A record naming another (`[[name]]`), kept as written while nothing of that name exists."""

    source = models.ForeignKey(Record, on_delete=models.DB_CASCADE, related_name="links")
    name = models.CharField(max_length=200)
    target = models.ForeignKey(
        Record, null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="linked"
    )

    class Meta:
        constraints = [models.UniqueConstraint(fields=["source", "name"], name="memory_link_once")]

    def __str__(self) -> str:
        return f"{self.source_id} → {self.name}"


class Revision(models.Model):
    """One change of a record, as its fields were before and after (none before for one made,
    none after for one removed), so that any can be taken back; a record removed keeps these."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    record = models.ForeignKey(
        Record, null=True, on_delete=models.DB_SET_NULL, related_name="revisions"
    )
    proposal = models.ForeignKey(
        Proposal, null=True, blank=True, on_delete=models.DB_SET_NULL, related_name="revisions"
    )
    by = models.CharField(max_length=100)
    reason = models.TextField(blank=True)
    before = models.JSONField(null=True)
    after = models.JSONField(null=True)
    at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["record", "-at"], name="memory_revision_record")]

    def __str__(self) -> str:
        return f"{self.record_id} {self.by} {self.at:%Y-%m-%d}"


class Imported(models.Model):
    """The file a record came from while files still keep the memory (MB2): the store and file,
    the hash and size of the text, and its frontmatter as written, which with the record's body
    is that text again. An import repeated passes over files whose hash it already holds."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.DB_CASCADE, related_name="+"
    )
    store = models.CharField(max_length=500)
    file = models.CharField(max_length=200)
    record = models.OneToOneField(Record, on_delete=models.DB_CASCADE, related_name="imported")
    hash = models.CharField(max_length=64)
    bytes = models.PositiveIntegerField()
    front = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["owner", "store", "file"], name="memory_imported_once")
        ]

    def __str__(self) -> str:
        return f"{self.store}/{self.file}"
