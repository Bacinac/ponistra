"""The records as an agent reaches them (MB3): found by their words, read whole, and written
through the one entry (MB-U). A fact is written at once with its revision; a rule waits for its
owner (MB4)."""

from datetime import timedelta

from django.contrib.postgres.search import SearchHeadline, SearchQuery, SearchRank
from django.db import transaction
from django.db.models import Count, F, Max, Prefetch, Q, Sum
from django.utils import timezone

from apps.core.api import Refused
from apps.search.text import CONFIG

from . import entry, proposing
from .models import General, Record, Scope, Use
from .published import (
    BYTES_PER_TOKEN,
    CODEX_MOST,
    LOCAL,
    TOOLS,
    OverBudget,
    _given,
    _topics,
    _within,
    auto_memory,
    folded,
    plan,
    published,
    publishes,
    targets,
    tokens_of,
)
from .records import USED_DAYS, fields_of, ranked, skill_name, used
from .scopes import found as folders_found
from .scopes import named

GENERAL = "general"
MOST = 20


def scope_of(owner, key: str | None) -> Scope | None:
    if key in (None, "", GENERAL):
        return None
    found = named(owner, key)
    if found is None:
        raise Refused(404, "no_scope")
    return found


def _where(record: Record) -> str:
    return record.scope.key if record.scope_id else GENERAL


def _matching(given, query: str):
    asked = SearchQuery(query[:500], search_type="websearch", config=CONFIG)
    return given.filter(words=asked).annotate(weight=SearchRank(F("words"), asked)), asked


def found(owner, agent_id: int | None, query: str, scope: str | None, limit: int) -> list[dict]:
    """The records whose words match the query, best first, each with the passage it matched."""
    given, asked = _matching(_given(owner.pk, agent_id, LOCAL), query)
    if scope is not None:
        given = given.filter(scope=scope_of(owner, scope))
    hits = given.annotate(
        passage=SearchHeadline("body", asked, config=CONFIG, max_words=30, min_words=12),
    ).order_by("-weight", "name")[: max(1, min(limit, MOST))]
    used(owner.pk, [hit.pk for hit in hits], "served")
    return [
        {
            "scope": _where(hit),
            "name": hit.name,
            "grade": hit.grade,
            "kind": hit.kind,
            "hook": hit.hook,
            "passage": hit.passage,
        }
        for hit in hits
    ]


def _listed_files(record: Record) -> list[dict]:
    return [{"path": path, "bytes": len(text.encode())} for path, text in record.files.items()]


def read(
    owner, agent_id: int | None, scope: str | None, name: str, file: str | None = None
) -> dict:
    """A record whole, a skill's files named with their size; with `file`, that file's text."""
    visible = _given(owner.pk, agent_id, LOCAL)
    record = (
        visible.filter(scope=scope_of(owner, scope), name=name)
        .prefetch_related(Prefetch("links__target", queryset=visible.only("name", "scope")))
        .first()
    )
    if record is None:
        raise Refused(404, "no_record")
    if file:
        if file not in record.files:
            raise Refused(404, "no_file")
        return {
            "scope": _where(record),
            "name": record.name,
            "file": file,
            "text": record.files[file],
        }
    used(owner.pk, [record.pk], "fetched")
    kept = fields_of(record)
    kept["files"] = _listed_files(record)
    kept["scope"] = _where(record)
    kept["links"] = [
        {
            "name": link.name,
            "to": f"{_where(link.target)}/{link.target.name}" if link.target else None,
        }
        for link in record.links.all()
    ]
    return kept


def skills(owner, agent_id: int | None, scope_key: str | None) -> list[dict]:
    """The skills an agent working in a project (or anywhere, with none) has: the rules of a
    topic of everything, the project's host and the project, each name once, the nearest's."""
    scope = scope_of(owner, scope_key)
    layers = (
        [scope, scope.host, None] if scope and scope.host else [scope, None] if scope else [None]
    )
    return [
        {
            "scope": _where(record),
            "name": record.name,
            "hook": record.hook,
            "files": [file["path"] for file in _listed_files(record)],
        }
        for record in _topics(_given(owner.pk, agent_id, LOCAL), layers)
    ]


def health(owner, agent_id: int | None, scope_key: str) -> dict:
    """Mechanical findings on visible records only. Reading them here never raises their rank."""
    scope = scope_of(owner, scope_key)
    layers = [scope, scope.host, None] if scope and scope.host else [scope, None]
    visible = _given(owner.pk, agent_id, LOCAL)
    records = (
        visible.filter(_within(layers))
        .defer("body", "files", "words")
        .prefetch_related(Prefetch("links__target", queryset=visible.only("name", "scope")))
        .order_by("scope_id", "name")
    )
    issues = []
    hooks = {}
    skills = {}
    for record in records:
        key = f"{_where(record)}/{record.name}"
        hook = " ".join(record.hook.casefold().split())
        if not hook:
            issues.append({"record": key, "issue": "missing_hook"})
        elif hook in hooks:
            issues.append({"record": key, "issue": "same_hook", "other": hooks[hook]})
        else:
            hooks[hook] = key
        if record.grade == Record.Grade.RULE and record.load == Record.Load.TOPIC:
            name = skill_name(record)
            if name in skills:
                issues.append({"record": key, "issue": "same_skill", "other": skills[name]})
            skills[name] = key
        for link in record.links.all():
            if link.target is None:
                issues.append({"record": key, "issue": "unresolved_link", "link": link.name})
    return {"records": len(records), "skills": len(skills), "issues": issues}


def written(
    owner,
    agent: str,
    scope_key: str | None,
    name: str,
    given: dict,
    replaces: str | None = None,
    new: bool = False,
    reason: str = "",
) -> dict:
    """The record of that name written through the one entry, and the scope's instruction files
    written again; a rule only proposed, for its owner to accept."""
    scope = scope_of(owner, scope_key)
    name = name.strip() if isinstance(name, str) else ""
    given = {"origin": Record.Origin.AGENT} | given
    if isinstance(given.get("files"), dict):
        standing = Record.objects.filter(owner=owner, scope=scope, name=name).first()
        files = dict(standing.files) if standing else {}
        for path, text in given["files"].items():
            if text is None:
                files.pop(path, None)
            else:
                files[path] = text
        given["files"] = files
    if given.get("grade") == Record.Grade.RULE:
        proposal = proposing.proposed(owner, scope, name, given, reason, agent, replaces=replaces)
        return {"scope": _where_of(scope), "name": name, "proposal": proposal.pk}
    with transaction.atomic():
        record = entry.entered(owner, scope, name, given, agent, reason, replaces, new)
    return {"scope": _where_of(scope), "name": record.name} | entry.republished(owner, scope)


def scopes(owner) -> list[dict]:
    """Everything and each scope of the owner's, with how many records stand in it."""
    folders_found(owner)
    standing = Record.objects.filter(owner=owner, replaced_by__isnull=True)
    counts = dict(standing.values_list("scope__key").annotate(count=Count("pk")))
    general = publishes(owner.pk, None)
    listed = [{"key": GENERAL, "kind": GENERAL, "title": "", "folder": "", "published": general}]
    listed += [
        {
            "key": scope.key,
            "kind": scope.kind,
            "title": scope.title,
            "folder": scope.folder,
            "published": scope.published,
        }
        for scope in Scope.objects.filter(owner=owner, archived=False).order_by("kind", "key")
    ]
    counts[GENERAL] = counts.pop(None, 0)
    return [scope | {"records": counts.get(scope["key"], 0)} for scope in listed]


def shown(record: Record, use: dict | None = None) -> dict:
    kept = fields_of(record)
    kept["files"] = _listed_files(record)
    kept["scope"] = _where(record)
    kept["id"] = record.pk
    kept["held"] = entry.held_by_files(record, record.scope)
    kept["whole"] = record.kind == entry.WHOLE
    kept["use"] = use or {"served": 0, "fetched": 0, "last": None}
    return kept


def uses_of(pks: list[int]) -> dict[int, dict]:
    """How often each record was served among a search's hits and fetched whole within the last
    quarter, and the day it was last used at all; a record never used has none."""
    since = timezone.localdate() - timedelta(USED_DAYS)
    rows = (
        Use.objects.filter(record__in=pks)
        .values("record")
        .annotate(
            served=Sum("served", filter=Q(day__gt=since), default=0),
            fetched=Sum("fetched", filter=Q(day__gt=since), default=0),
            last=Max("day"),
        )
    )
    return {
        row["record"]: {
            "served": row["served"],
            "fetched": row["fetched"],
            "last": row["last"].isoformat(),
        }
        for row in rows
    }


def listed(owner, scope_key: str | None) -> dict:
    """A scope's records standing now, in the order they reach agents, each with its use."""
    scope = scope_of(owner, scope_key)
    records = ranked(
        Record.objects.filter(owner=owner, scope=scope, replaced_by__isnull=True).select_related(
            "scope"
        )
    )
    uses = uses_of([record.pk for record in records])
    return {
        "scope": _where_of(scope),
        "published": publishes(owner.pk, scope),
        "records": [shown(record, uses.get(record.pk)) for record in records],
    }


def _where_of(scope: Scope | None) -> str:
    return scope.key if scope else GENERAL


def taken_away(owner, agent: str, scope_key: str | None, name: str, reason: str) -> dict:
    """A fact removed, kept as its revision; a rule only proposed for removal."""
    scope = scope_of(owner, scope_key)
    record = Record.objects.filter(owner=owner, scope=scope, name=name).first()
    if record is None:
        raise Refused(404, "no_record")
    if record.grade == Record.Grade.RULE:
        proposal = proposing.proposed(owner, scope, name, {}, reason, agent, remove=True)
        return {"scope": _where_of(scope), "name": name, "proposal": proposal.pk}
    with transaction.atomic():
        entry.taken(owner, scope, record, agent, reason)
    return {"scope": _where_of(scope), "name": name} | entry.republished(owner, scope)


def prompted(
    owner,
    agent_id: int | None,
    scope_key: str,
    tool: str,
    budget: int | None,
    query: str = "",
) -> dict:
    """The prompt an agent of the owner's starts from in a project, within its budget of tokens."""
    if tool == "antigravity":
        tool = "codex"
    if tool not in TOOLS:
        raise Refused(400, "invalid_tool")
    scope = scope_of(owner, scope_key)
    if scope is None:
        raise Refused(400, "invalid_scope")
    most = budget if budget and budget > 0 else CODEX_MOST // BYTES_PER_TOKEN
    given = _given(owner.pk, agent_id, LOCAL)
    matches = None
    if query.strip():
        hits, _ = _matching(given.filter(_within([scope, scope.host, None])), query)
        matches = dict(hits.values_list("pk", "weight"))
    try:
        text = folded(scope, tool, given, most, plan(owner, scope), matches)
    except OverBudget as over:
        raise Refused(409, f"over_budget: {over}") from None
    return {"prompt": text, "tokens": tokens_of(text)}


def previewed(owner, scope_key: str | None) -> dict:
    """The instruction files the records would give a scope now, whether or not it publishes."""
    scope = scope_of(owner, scope_key)
    try:
        made = targets(owner, scope)
    except OverBudget as over:
        raise Refused(409, f"over_budget: {over}") from None
    return {
        "scope": scope.key if scope else GENERAL,
        "published": publishes(owner.pk, scope),
        "files": [
            {
                "folder": target.folder,
                "path": target.path,
                "tool": target.tool,
                "bytes": len(target.text.encode()),
                "tokens": tokens_of(target.text),
                "text": target.text,
            }
            for target in made
        ],
    }


def switched(owner, scope_key: str | None, on: bool) -> dict:
    """A scope's instruction files written from its records from now on, or kept by hand again.
    Turned on only once no instructions imported whole stand in it and its files fit their
    budgets; a project's tool then stops keeping a memory of its own beside them."""
    scope = scope_of(owner, scope_key)
    if (
        on
        and Record.objects.filter(
            owner=owner, scope=scope, kind=entry.WHOLE, replaced_by__isnull=True
        ).exists()
    ):
        raise Refused(409, "not_decomposed")
    written: list[str] = []
    with transaction.atomic():
        if scope is None:
            General.objects.update_or_create(owner=owner, defaults={"published": on})
        else:
            scope.published = on
            scope.save(update_fields=["published"])
        if on:
            try:
                written = published(owner, scope)
            except OverBudget:
                raise Refused(409, "over_budget") from None
            except Refused as refused:
                if refused.error.startswith("not_ignored"):
                    raise Refused(409, "not_ignored") from None
                raise
        if scope is not None and scope.kind == Scope.Kind.PROJECT and scope.folder:
            auto_memory(scope.folder, not on)
    return {"scope": _where_of(scope), "published": on, "written": written}
