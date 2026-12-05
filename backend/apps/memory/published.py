"""What the records give each tool to read (MB3): the instruction files of a host or a project,
written from the records whenever they change, and the prompt an agent asks for. Each layer is
held to a budget of tokens and set in the order of its records' standing, the same text whenever
nothing changed, so that a tool's cache of the prompt holds. A file kept in git carries only what
is public; what stays on the machine goes into the file each tool reads beside it and git ignores.
A rule over its budget is refused, never cut: rules are read in every session."""

import hashlib
import json
import re
from dataclasses import dataclass
from urllib.parse import urlencode

from asgiref.sync import async_to_sync
from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from apps.access.models import Role
from apps.core.api import Refused
from apps.documents.printing import compact
from apps.documents.views import live
from apps.workspace.remote import FILES_PASSED, asked, put

from .models import SKILL, General, Imported, Record, Scope
from .records import ranked

BYTES_PER_TOKEN = 4
# Tokens each layer may take: about what each holds now, so that it grows only by curation.
BUDGETS = {"general": 4000, "host": 2500, "project": 7500, "index": 1500, "plan": 800}
# Codex stops reading a project's instructions once they reach `project_doc_max_bytes`.
CODEX_MOST = 32 * 1024
# Antigravity, Google's CLI, reads a project's AGENTS.md and skills as Codex does, and beside them
# every always-on rule in `.agents/rules`, cutting each file at 24,000 bytes; the project's folder
# is its root, so the host's layer never reaches it but through this file.
ANTIGRAVITY_RULES = ".agents/rules/memory.md"
ANTIGRAVITY_MOST = 24_000 // BYTES_PER_TOKEN
ANTIGRAVITY_FRONT = (
    "---\ntrigger: always_on\n"
    "description: \"The host's rules, the project's that stay on the machine, its plan and its"
    ' records."\n---\n\n'
)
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
SKILLS = {"claude": ".claude/skills", "codex": ".agents/skills"}
PREFIX = "memory-"
IGNORED = (
    "CLAUDE.local.md",
    "AGENTS.override.md",
    ANTIGRAVITY_RULES,
    *(f"{folder}/{PREFIX}*" for folder in SKILLS.values()),
)
# The skills of everything stand in the home, where each engine looks for those of every folder:
# Claude Code in ~/.claude/skills, Codex in ~/.agents/skills and Antigravity's CLI in
# ~/.gemini/config/skills, which its app shares. A skill's folder there is ours by the header of
# its SKILL.md; one of the owner's own is replaced only while it is still what the import took.
HOME = "home"
HOME_SKILLS = (
    (".claude/skills", "claude"),
    (".agents/skills", "codex"),
    (".gemini/config/skills", "codex"),
)
SLUG = re.compile(r"[^a-z0-9]+")
# Agent Skills hold a skill's name to 64 characters and its description to 1,024.
SKILL_NAME = 64
SKILL_SAID = 1024
WORKING = ("wip", "local", "staging", "blocked")
NEXT = 8
TIERS = ((100, "Hard limits"), (50, "Working rules"), (-101, "Further rules"))
TIER_TITLES = [title for _, title in TIERS]
# The workspace's name for the files every session reads, wherever the owner keeps them: Claude
# Code its CLAUDE.md, Codex and Antigravity the one AGENTS.md through links in their homes
# (workspace/memory.mjs), as both read ~/.<their folder>/AGENTS.md.
GLOBAL = "global"
GLOBAL_FILES = {"claude": "CLAUDE.md", "codex": "AGENTS.md"}
SETTINGS = ".claude/settings.local.json"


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
    return ranked(given.filter(grade=Record.Grade.RULE, load=Record.Load.ALWAYS, scope=scope))


def _where(record: Record) -> str:
    return record.scope.key if record.scope_id else "general"


def _line(record: Record, tool: str) -> str:
    """A rule as every session reads it: its hook, and where its whole text is when it has more."""
    hook = said(" ".join(record.hook.split()), tool)
    more = record.body.strip() not in ("", record.hook.strip()) or record.why or record.how
    return f"- {hook} `[{_where(record)}/{record.name}]`\n" if more else f"- {hook}\n"


def tier_of(record: Record) -> str:
    return next(title for least, title in TIERS if record.priority >= least)


def rules(records: list[Record], layer: str, tool: str, most: int | None = None) -> str:
    """Instructions a store kept as one file stand whole; each rule of its own stands as its hook,
    its whole text read by the name in brackets, under the tier of its priority where the rules
    fall into more than one."""
    whole = [
        said(record.body.rstrip("\n") + "\n", tool)
        for record in records
        if record.kind == "instructions"
    ]
    tiers: dict[str, list[str]] = {}
    for record in records:
        if record.kind != "instructions":
            tiers.setdefault(tier_of(record), []).append(_line(record, tool))
    several = len(tiers) > 1
    listed = (
        f"## Rules\n\nThe whole text of a rule in brackets: {TOOLS[tool]['read']}.\n\n"
        + "\n".join(
            (f"### {title}\n\n" if several else "") + "".join(tiers[title])
            for title in TIER_TITLES
            if title in tiers
        )
        if tiers
        else ""
    )
    text = _joined(*whole, listed)
    most = BUDGETS[layer] if most is None else most
    if tokens_of(text) > most:
        raise OverBudget(layer, tokens_of(text), most)
    return text


def index(records: list[Record], tool: str, most: int, head: str | None = None) -> str:
    """One line for each record in the order of its standing, as many as the budget holds."""
    if not records:
        return ""
    words = TOOLS[tool]
    head = head or (
        f"## Memory\n\nRead a record with {words['read']}, find others with {words['search']}.\n\n"
    )
    more = f"- … {{}} more, found with {words['search']}\n"
    widest = more.format(len(records))
    lines: list[str] = []
    for number, record in enumerate(records, 1):
        line = f"- `{_where(record)}/{record.name}` — {said(record.hook, tool)}\n".replace(
            "\n\n", " "
        )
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


def _within(scopes: list[Scope | None]) -> Q:
    keys = [scope.pk for scope in scopes if scope is not None]
    return Q(scope__in=keys) | (Q(scope__isnull=True) if None in scopes else Q(pk__in=[]))


def _facts(given, scopes: list[Scope | None]) -> list[Record]:
    """The facts and the rules read only when asked for, which the index lists."""
    asked = Q(grade=Record.Grade.FACT) | Q(grade=Record.Grade.RULE, load=Record.Load.DEMAND)
    return ranked(given.filter(_within(scopes), asked))


def _topics(given, scopes: list[Scope | None]) -> list[Record]:
    """The rules of a topic, each once by its skill's name, the nearest scope's where two meet."""
    found = ranked(given.filter(_within(scopes), grade=Record.Grade.RULE, load=Record.Load.TOPIC))
    order = {scope.pk if scope else None: place for place, scope in enumerate(scopes)}
    kept: dict[str, Record] = {}
    for record in sorted(found, key=lambda record: order[record.scope_id]):
        kept.setdefault(skill_name(record), record)
    return [record for record in found if kept.get(skill_name(record)) is record]


def skill_name(record: Record, home: bool = False) -> str:
    """A skill's folder: a skill of everything by its own name, as its owner calls it, every
    other with the prefix a project's .gitignore names."""
    if home and record.kind == SKILL:
        return record.name
    return (PREFIX + SLUG.sub("-", record.name.lower()).strip("-"))[:SKILL_NAME].rstrip("-")


def skill(record: Record, tool: str, name: str) -> str:
    """A rule of a topic as a skill: its hook says when it holds, its body loads only then."""
    said_when = said(" ".join(record.hook.split()), tool)[:SKILL_SAID]
    head = "" if record.kind == SKILL else f"# {record.title or record.name}\n"
    parts = [
        f"---\nname: {name}\n"
        f"description: {json.dumps(said_when, ensure_ascii=False)}\n---\n\n"
        + (HEADER.format(**TOOLS[tool]) + head).rstrip("\n")
        + "\n",
        said(record.body.strip("\n"), tool) + "\n",
    ]
    if record.why:
        parts.append(f"**Why:** {said(record.why, tool)}\n")
    if record.how:
        parts.append(f"**How to apply:** {said(record.how, tool)}\n")
    return "\n".join(parts)


def _joined(*parts: str) -> str:
    return "\n".join(part for part in parts if part)


def _skill_files(folder: str, skills: str, tool: str, record: Record, name: str) -> list[Target]:
    """A skill's SKILL.md and the files beside it, those of Markdown in the tool's words."""
    return [Target(folder, f"{skills}/{name}/SKILL.md", tool, skill(record, tool, name))] + [
        Target(
            folder,
            f"{skills}/{name}/{path}",
            tool,
            said(text, tool) if path.endswith(".md") else text,
        )
        for path, text in record.files.items()
    ]


def targets(owner, scope: Scope | None) -> list[Target]:
    """The instruction files the records give a project, a host or (no scope) everything."""
    files = _given(owner.pk, None, LOCAL)
    if scope is None:
        made = [
            Target(
                GLOBAL,
                path,
                tool,
                HEADER.format(**TOOLS[tool])
                + _joined(
                    rules(_rules(files, None), "general", tool),
                    index(_facts(files, [None]), tool, BUDGETS["index"]),
                ),
            )
            for tool, path in GLOBAL_FILES.items()
        ]
        for record in _topics(files, [None]):
            for skills, tool in HOME_SKILLS:
                made += _skill_files(HOME, skills, tool, record, skill_name(record, home=True))
        return made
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
    made.append(
        Target(scope.folder, ANTIGRAVITY_RULES, "codex", beside(scope, files, internal, planned))
    )
    for record in _topics(files, [scope, scope.host] if scope.host else [scope]):
        for tool, skills in SKILLS.items():
            made += _skill_files(scope.folder, skills, tool, record, skill_name(record))
    return made


def folded(
    owner,
    scope: Scope,
    tool: str,
    given,
    most: int,
    planned: str | None = None,
    topics: bool = False,
) -> str:
    """Every layer in one text, as a tool that reads one file or an agent that asks for its
    prompt is given them: the rules for everything, the host's and the project's, then the plan,
    for an agent without skills the rules of each topic, and the facts of all three in what the
    budget leaves."""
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
    layers = [scope, host, None] if host else [scope, None]
    if topics:
        head = f"## Rules by topic\n\nRead the one a task needs with {TOOLS[tool]['read']}.\n\n"
        listed = index(_topics(given, layers), tool, most - tokens_of(text) - 1, head)
        text = _joined(text, listed)
    left = most - tokens_of(text) - 1
    return _joined(text, index(_facts(given, layers), tool, left)) if left > 0 else text


def beside(scope: Scope, given, internal: list[Record], planned: str) -> str:
    """What Antigravity reads beside the project's AGENTS.md and its global one: the host's rules
    and the project's that stay on the machine, then the plan and the facts of every layer in what
    is left of its file."""
    host = scope.host
    text = (
        ANTIGRAVITY_FRONT
        + HEADER.format(**TOOLS["codex"])
        + _joined(
            rules(_rules(given, host), "host", "codex") if host else "",
            rules(internal, "project", "codex"),
        )
    )
    if tokens_of(text) > ANTIGRAVITY_MOST:
        raise OverBudget("rules", tokens_of(text), ANTIGRAVITY_MOST)
    if planned and tokens_of(text + planned) <= ANTIGRAVITY_MOST:
        text = _joined(text, planned)
    layers = [scope, host, None] if host else [scope, None]
    left = ANTIGRAVITY_MOST - tokens_of(text) - 1
    return _joined(text, index(_facts(given, layers), "codex", left)) if left > 0 else text


def prompt(owner, scope: Scope, tool: str, agent_id: int | None, most: int) -> str:
    """The prompt for an agent of the owner's: every layer it may read, within `most` tokens."""
    return folded(owner, scope, tool, _given(owner.pk, agent_id, LOCAL), most, topics=True)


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
    lines = {line.strip().strip("/") for line in (found.get("text") or "").splitlines()}
    missing = [name for name in IGNORED if name not in lines]
    if missing:
        raise Refused(409, f"not_ignored: {', '.join(missing)}")


def auto_memory(folder: str, on: bool) -> None:
    """Claude Code's own memory of the project, which it keeps in files beside these, left on or
    turned off in the project's local settings."""
    where = {"folder": folder, "path": SETTINGS}
    try:
        now = async_to_sync(asked)("GET", "files/read", params=where, passed=FILES_PASSED)
    except Refused as refused:
        if refused.status != 404:
            raise
        now = None
    held = json.loads(now["text"]) if now and now.get("text") else {}
    if on:
        held.pop("autoMemoryEnabled", None)
    else:
        held["autoMemoryEnabled"] = False
    text = json.dumps(held, indent=2, ensure_ascii=False) + "\n"
    if now is None:
        if on:
            return

        async def parts():
            yield text.encode()

        above, _, name = SETTINGS.rpartition("/")
        _made(folder, above)
        async_to_sync(put)({"folder": folder, "path": above}, name, parts())
        return
    if now.get("text") != text:
        async_to_sync(asked)(
            "POST", "files/write", {**where, "text": text, "hash": now["hash"]}, passed=FILES_PASSED
        )


def _made(folder: str, path: str) -> None:
    """Each folder of the path made where it is missing."""
    above = ""
    for name in [part for part in path.split("/") if part]:
        try:
            async_to_sync(asked)(
                "POST",
                "files/folder",
                {"folder": folder, "path": above, "name": name},
                passed=FILES_PASSED,
            )
        except Refused as refused:
            if refused.error != "file_exists":
                raise
        above = f"{above}/{name}" if above else name


def _written_globally(target: Target) -> bool:
    where = urlencode({"store": target.folder, "file": target.path})
    now = async_to_sync(asked)("GET", f"memory/file?{where}")
    if now["text"] == target.text:
        return False
    async_to_sync(asked)(
        "POST",
        "memory/write",
        {"store": target.folder, "file": target.path, "hash": now["hash"], "text": target.text},
    )
    return True


def _written(target: Target) -> bool:
    if target.folder in (GLOBAL, HOME):
        return _written_globally(target)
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

        above, _, name = target.path.rpartition("/")
        _made(target.folder, above)
        async_to_sync(put)({"folder": target.folder, "path": above}, name, parts())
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


def _swept(folder: str, made: list[Target]) -> list[str]:
    """The skills of rules no longer of a topic removed, and named."""
    kept = {target.path.rpartition("/")[0] for target in made}
    gone = []
    for skills in SKILLS.values():
        try:
            listed = async_to_sync(asked)(
                "GET", "files", params={"folder": folder, "path": skills}, passed=FILES_PASSED
            )
        except Refused as refused:
            if refused.status != 404:
                raise
            continue
        gone += [
            f"{skills}/{entry['name']}"
            for entry in listed["entries"]
            if entry["name"].startswith(PREFIX) and f"{skills}/{entry['name']}" not in kept
        ]
    if gone:
        async_to_sync(asked)(
            "POST", "files/remove", {"folder": folder, "paths": gone}, passed=FILES_PASSED
        )
    return [f"{folder}/{path}" for path in gone]


def folder_hash(files: dict[str, str]) -> str:
    """One hash of a skill's folder from the hashes of its files, as the workspace lists them."""
    return hashlib.sha256(
        "".join(f"{path}\0{files[path]}\n" for path in sorted(files)).encode()
    ).hexdigest()


def _home_published(owner_id: int, made: list[Target]) -> list[str]:
    """The skills of everything written into the home, each skill's SKILL.md first, as it makes
    the folder ours; the files of ours no longer made removed. A folder of the owner's own that
    the import did not take as it is now stays, and is named in the refusal once the rest is
    written."""
    listed = {
        f"{each['root']}/{each['name']}": each
        for each in async_to_sync(asked)("GET", "memory/skills")["skills"]
    }
    taken = dict(Imported.objects.filter(owner_id=owner_id, store=HOME).values_list("file", "hash"))
    by_folder: dict[str, list[Target]] = {}
    for target in made:
        by_folder.setdefault(_folder_of(target.path), []).append(target)
    changed, kept, gone = [], [], []
    for folder, targets_of in by_folder.items():
        now = listed.get(folder)
        if now and not now["ours"] and taken.get(f"{folder}/SKILL.md") != folder_hash(now["files"]):
            kept.append(folder)
            continue
        changed += [f"~/{target.path}" for target in targets_of if _written(target)]
        written = {target.path.removeprefix(folder + "/") for target in targets_of}
        gone += [f"{folder}/{path}" for path in (now or {}).get("files", {}) if path not in written]
    gone += [folder for folder, now in listed.items() if now["ours"] and folder not in by_folder]
    if gone:
        async_to_sync(asked)("POST", "memory/skills/remove", {"paths": gone})
    if kept:
        raise Refused(409, f"skills_kept: {', '.join(kept)}")
    return changed + [f"~/{path}" for path in gone]


def _folder_of(path: str) -> str:
    """The skill's folder in the home a published path lies in: its root and the skill's name."""
    root = next(skills for skills, _ in HOME_SKILLS if path.startswith(skills + "/"))
    return f"{root}/{path.removeprefix(root + '/').split('/')[0]}"


def publishes(owner_id: int, scope: Scope | None) -> bool:
    """Whether the scope's instruction files are written from its records rather than kept by
    hand; no scope stands for everything."""
    if scope is not None:
        return scope.published
    return General.objects.filter(owner_id=owner_id, published=True).exists()


def published(owner, scope: Scope | None) -> list[str]:
    """The scope's instruction files written from its records, those that changed or went named."""
    if not publishes(owner.pk, scope):
        raise Refused(409, "not_published")
    made = targets(owner, scope)
    if scope is None:
        written = [target for target in made if target.folder == GLOBAL]
        changed = [f"{target.folder}/{target.path}" for target in written if _written(target)]
        return changed + _home_published(
            owner.pk, [target for target in made if target.folder == HOME]
        )
    if scope.kind != Scope.Kind.PROJECT or not scope.folder:
        return [f"{target.folder}/{target.path}" for target in made if _written(target)]
    _ignored(scope.folder)
    changed = [f"{target.folder}/{target.path}" for target in made if _written(target)]
    return changed + _swept(scope.folder, made)
