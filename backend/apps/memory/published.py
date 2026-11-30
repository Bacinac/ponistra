"""What the records give each tool to read (MB3): the instruction files of a host or a project,
written from the records whenever they change, and the prompt an agent asks for. Each layer is
held to a budget of tokens and set in the order of its records' standing, the same text whenever
nothing changed, so that a tool's cache of the prompt holds. A file kept in git carries only what
is public; what stays on the machine goes into the file each tool reads beside it and git ignores.
A rule over its budget is refused, never cut: rules are read in every session."""

import re
from dataclasses import dataclass

from asgiref.sync import async_to_sync
from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from apps.access.models import Role
from apps.core.api import Refused
from apps.documents.printing import compact
from apps.documents.views import live
from apps.workspace.remote import FILES_PASSED, asked, put

from .models import Record, Scope
from .records import ranked

BYTES_PER_TOKEN = 4
# Tokens each layer may take: about what each holds now, so that it grows only by curation.
BUDGETS = {"general": 4000, "host": 2500, "project": 7500, "index": 1500, "plan": 800}
# Codex stops reading a project's instructions once they reach `project_doc_max_bytes`.
CODEX_MOST = 32 * 1024
HEADER = (
    "<!-- Published from the memory in Ponistra; written again on every change, so never edited"
    " here. Change it with {write}. -->\n\n"
)
TOOLS = {
    "claude": {
        "ask": "`AskUserQuestion`",
        "search": "the `memory_search` tool",
        "read": "the `memory_read` tool",
        "write": "the `memory_write` tool",
    },
    "codex": {
        "ask": "a question at the end of the reply",
        "search": "the `memory_search` tool",
        "read": "the `memory_read` tool",
        "write": "the `memory_write` tool",
    },
}
WORD = re.compile(r"\{\{(\w+)\}\}")
LOCAL = {Record.Sensitivity.PUBLIC, Record.Sensitivity.INTERNAL}
IGNORED = ("CLAUDE.local.md", "AGENTS.override.md")
WORKING = ("wip", "local", "staging", "blocked")
NEXT = 8


class OverBudget(Exception):
    def __init__(self, layer: str, tokens: int, most: int):
        super().__init__(f"{layer} takes {tokens} tokens of its {most}")
        self.layer, self.tokens, self.most = layer, tokens, most


@dataclass
class Target:
    folder: str
    path: str
    tool: str
    text: str


def tokens_of(text: str) -> int:
    return -(-len(text.encode()) // BYTES_PER_TOKEN)


def said(text: str, tool: str) -> str:
    """The text in the words of the tool that reads it; a word it does not know stays."""
    words = TOOLS[tool]
    return WORD.sub(lambda found: words.get(found[1], found[0]), text)


def _given(owner_id: int, agent_id: int | None, kept: set[str]):
    """The records that reach a file (no agent) or an agent: not replaced, not expired, never the
    index a store kept as a file; a record given to some agents alone reaches only them, and
    whatever its sensitivity."""
    today = timezone.localdate()
    found = (
        Record.objects.filter(owner_id=owner_id, replaced_by__isnull=True)
        .exclude(kind="index")
        .exclude(valid_until__lt=today)
        .select_related("scope")
    )
    open_to_all = Q(agents__isnull=True, sensitivity__in=kept)
    if agent_id is None:
        return found.filter(open_to_all)
    return found.filter(open_to_all | Q(agents=agent_id)).distinct()


def _rules(given, scope: Scope | None) -> list[Record]:
    return ranked(given.filter(grade=Record.Grade.RULE, scope=scope))


def _rule_text(record: Record) -> str:
    if record.kind == "instructions":
        return record.body.rstrip("\n") + "\n"
    parts = [f"## {record.title or record.name}\n", record.body.rstrip("\n") + "\n"]
    if record.why:
        parts.append(f"**Why:** {record.why}\n")
    if record.how:
        parts.append(f"**How to apply:** {record.how}\n")
    return "\n".join(parts)


def rules(records: list[Record], layer: str, tool: str, most: int | None = None) -> str:
    text = "\n".join(said(_rule_text(record), tool) for record in records)
    most = BUDGETS[layer] if most is None else most
    if tokens_of(text) > most:
        raise OverBudget(layer, tokens_of(text), most)
    return text


def index(records: list[Record], tool: str, most: int) -> str:
    """One line for each fact in the order of its standing, as many as the budget holds."""
    if not records:
        return ""
    words = TOOLS[tool]
    head = (
        f"## Memory\n\nRead a record with {words['read']}, find others with {words['search']}.\n\n"
    )
    more = f"- … {{}} more, found with {words['search']}\n"
    widest = more.format(len(records))
    lines: list[str] = []
    for number, record in enumerate(records, 1):
        where = record.scope.key if record.scope_id else "general"
        line = f"- `{where}/{record.name}` — {said(record.hook, tool)}\n".replace("\n\n", " ")
        tail = "" if number == len(records) else widest
        if tokens_of(head + "".join(lines) + line + tail) > most:
            break
        lines.append(line)
    left = len(records) - len(lines)
    if left:
        if tokens_of(head + widest) > most:
            return ""
        lines.append(more.format(left))
    return head + "".join(lines)


def plan(owner, scope: Scope, most: int) -> str:
    """What the scope's plan says now: its status, the steps under way, the next ones and the
    decisions waiting for its owner. The plan stays on its board; this is read from it."""
    if scope.plan_id is None:
        return ""
    try:
        node, _ = live(owner, scope.plan_id, Role.READ)
    except Refused:
        return f"## Plan\n\nThe plan of `{scope.key}` cannot be read.\n"
    url = f"{settings.PUBLIC_URL}/p/{compact(node.pk)}"
    status = next(
        (entry.data for entry in node.board_entries.filter(collection="meta", key="status")), {}
    )
    tracks = {entry.key: entry.data for entry in node.board_entries.filter(collection="tracks")}
    groups = {entry.key: entry.data for entry in node.board_entries.filter(collection="groups")}

    def placed(step: dict) -> tuple:
        group = groups.get(step.get("group"), {})
        track = tracks.get(group.get("track") or step.get("track"), {})
        return (track.get("order", 0), group.get("order", 0), step.get("order", 0))

    steps = sorted(
        (entry.data for entry in node.board_entries.filter(collection="steps")), key=placed
    )
    lines = [f"## Plan\n\n{node.title}: {url}\n"]
    if status.get("summary"):
        lines.append(f"\n{status['summary']}\n")
    working = [step for step in steps if step.get("stage") in WORKING]
    waiting = [step for step in steps if step.get("stage") == "todo"][:NEXT]
    decisions = [
        entry.data
        for entry in node.board_entries.filter(collection="decisions")
        if entry.data.get("open")
    ]
    for title, shown in (
        (
            "Under way",
            [f"{step.get('ref')} {step.get('title')} ({step.get('stage')})" for step in working],
        ),
        ("Next", [f"{step.get('ref')} {step.get('title')}" for step in waiting]),
        ("Waiting for the owner", [decision.get("title", "") for decision in decisions]),
    ):
        if not shown:
            continue
        block = f"\n{title}:\n" + "".join(f"- {line}\n" for line in shown)
        if tokens_of("".join(lines) + block) > most:
            lines.append(f"\n{title}: on the plan.\n")
            continue
        lines.append(block)
    return "".join(lines)


def _facts(given, scopes: list[Scope | None]) -> list[Record]:
    keys = [scope.pk for scope in scopes if scope is not None]
    within = Q(scope__in=keys) | (Q(scope__isnull=True) if None in scopes else Q(pk__in=[]))
    return ranked(given.filter(within, grade=Record.Grade.FACT))


def _joined(*parts: str) -> str:
    return "\n".join(part for part in parts if part)


def targets(owner, scope: Scope | None) -> list[Target]:
    """The instruction files the records give a project, a host or (no scope) everything."""
    files = _given(owner.pk, None, LOCAL)
    if scope is None:
        claude = HEADER.format(**TOOLS["claude"]) + _joined(
            rules(_rules(files, None), "general", "claude"),
            index(_facts(files, [None]), "claude", BUDGETS["index"]),
        )
        return [Target("global", "CLAUDE.md", "claude", claude)]
    if not scope.folder:
        return []
    if scope.kind == Scope.Kind.HOST:
        claude = HEADER.format(**TOOLS["claude"]) + _joined(
            rules(_rules(files, scope), "host", "claude"),
            index(_facts(files, [scope]), "claude", BUDGETS["index"]),
        )
        return [Target(scope.folder, "CLAUDE.md", "claude", claude)]
    mine = _rules(files, scope)
    rules(mine, "project", "claude")
    public = [record for record in mine if record.sensitivity == Record.Sensitivity.PUBLIC]
    internal = [record for record in mine if record.sensitivity != Record.Sensitivity.PUBLIC]
    planned = plan(owner, scope, BUDGETS["plan"])
    made = [
        Target(
            scope.folder, file, tool, HEADER.format(**TOOLS[tool]) + rules(public, "project", tool)
        )
        for file, tool in (("CLAUDE.md", "claude"), ("AGENTS.md", "codex"))
    ]
    made.append(
        Target(
            scope.folder,
            "CLAUDE.local.md",
            "claude",
            HEADER.format(**TOOLS["claude"])
            + _joined(
                rules(internal, "project", "claude"),
                index(_facts(files, [scope]), "claude", BUDGETS["index"]),
                planned,
            ),
        )
    )
    made.append(
        Target(
            scope.folder,
            "AGENTS.override.md",
            "codex",
            folded(owner, scope, "codex", files, CODEX_MOST // BYTES_PER_TOKEN, planned),
        )
    )
    return made


def folded(owner, scope: Scope, tool: str, given, most: int, planned: str | None = None) -> str:
    """Every layer in one text, as a tool that reads one file or an agent that asks for its
    prompt is given them: the rules for everything, the host's and the project's, then the plan
    and the facts of all three in what the budget leaves."""
    host = scope.host
    text = HEADER.format(**TOOLS[tool]) + _joined(
        rules(_rules(given, None), "general", tool),
        rules(_rules(given, host), "host", tool) if host else "",
        rules(_rules(given, scope), "project", tool),
    )
    if tokens_of(text) > most:
        raise OverBudget("rules", tokens_of(text), most)
    planned = plan(owner, scope, BUDGETS["plan"]) if planned is None else planned
    if planned and tokens_of(text + planned) <= most:
        text = _joined(text, planned)
    left = most - tokens_of(text) - 1
    facts = _facts(given, [scope, host, None] if host else [scope, None])
    return _joined(text, index(facts, tool, left)) if left > 0 else text


def prompt(owner, scope: Scope, tool: str, agent_id: int | None, most: int) -> str:
    """The prompt for an agent of the owner's: every layer it may read, within `most` tokens."""
    return folded(owner, scope, tool, _given(owner.pk, agent_id, LOCAL), most)


def _ignored(folder: str) -> None:
    """A file that stays on the machine is written only where git ignores it."""
    try:
        found = async_to_sync(asked)(
            "GET",
            "files/read",
            params={"folder": folder, "path": ".gitignore"},
            passed=FILES_PASSED,
        )
    except Refused as refused:
        if refused.status != 404:
            raise
        found = {"text": ""}
    lines = {line.strip().lstrip("/") for line in (found.get("text") or "").splitlines()}
    missing = [name for name in IGNORED if name not in lines]
    if missing:
        raise Refused(409, f"not_ignored: {', '.join(missing)}")


def _written(target: Target) -> bool:
    where = {"folder": target.folder, "path": target.path}
    try:
        now = async_to_sync(asked)("GET", "files/read", params=where, passed=FILES_PASSED)
    except Refused as refused:
        if refused.status != 404:
            raise
        now = None
    if now is None:

        async def parts():
            yield target.text.encode()

        async_to_sync(put)({"folder": target.folder, "path": ""}, target.path, parts())
        return True
    if now.get("text") == target.text:
        return False
    async_to_sync(asked)(
        "POST",
        "files/write",
        {**where, "text": target.text, "hash": now["hash"]},
        passed=FILES_PASSED,
    )
    return True


def published(owner, scope: Scope) -> list[str]:
    """The scope's instruction files written from its records, those that changed named."""
    if not scope.published:
        raise Refused(409, "not_published")
    made = targets(owner, scope)
    if scope.kind == Scope.Kind.PROJECT:
        _ignored(scope.folder)
    return [f"{target.folder}/{target.path}" for target in made if _written(target)]
