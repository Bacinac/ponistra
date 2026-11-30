"""The records as an agent reaches them (MB3): found by their words, read whole, and written
through the one entry (MB-U). A fact or history is written at once with its revision; a rule
waits for its owner (MB4)."""

from django.contrib.postgres.search import SearchHeadline, SearchQuery, SearchRank
from django.db import transaction
from django.db.models import Count, F

from apps.core.api import Refused
from apps.search.text import CONFIG

from . import entry, proposing
from .models import Record, Scope
from .published import (
    BYTES_PER_TOKEN,
    CODEX_MOST,
    LOCAL,
    TOOLS,
    OverBudget,
    _given,
    prompt,
    targets,
    tokens_of,
)
from .records import fields_of, ranked

GENERAL = "general"
MOST = 20


def scope_of(owner, key: str | None) -> Scope | None:
    if key in (None, "", GENERAL):
        return None
    found = Scope.objects.filter(owner=owner, key=key).first()
    if found is None:
        raise Refused(404, "no_scope")
    return found


def _where(record: Record) -> str:
    return record.scope.key if record.scope_id else GENERAL


def found(owner, agent_id: int | None, query: str, scope: str | None, limit: int) -> list[dict]:
    """The records whose words match the query, best first, each with the passage it matched."""
    asked = SearchQuery(query[:500], search_type="websearch", config=CONFIG)
    given = _given(owner.pk, agent_id, LOCAL).filter(words=asked)
    if scope is not None:
        given = given.filter(scope=scope_of(owner, scope))
    hits = given.annotate(
        weight=SearchRank(F("words"), asked),
        passage=SearchHeadline("body", asked, config=CONFIG, max_words=30, min_words=12),
    ).order_by("-weight", "name")[: max(1, min(limit, MOST))]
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


def read(owner, agent_id: int | None, scope: str | None, name: str) -> dict:
    record = (
        _given(owner.pk, agent_id, LOCAL)
        .filter(scope=scope_of(owner, scope), name=name)
        .prefetch_related("links__target__scope")
        .first()
    )
    if record is None:
        raise Refused(404, "no_record")
    kept = fields_of(record)
    kept["scope"] = _where(record)
    kept["links"] = [
        {
            "name": link.name,
            "to": f"{_where(link.target)}/{link.target.name}" if link.target else None,
        }
        for link in record.links.all()
    ]
    return kept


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
    if given.get("grade") == Record.Grade.RULE:
        proposal = proposing.proposed(owner, scope, name, given, reason, agent, replaces=replaces)
        return {"scope": _where_of(scope), "name": name, "proposal": proposal.pk}
    with transaction.atomic():
        record = entry.entered(owner, scope, name, given, agent, reason, replaces, new)
    return {"scope": _where_of(scope), "name": record.name} | entry.republished(owner, scope)


def scopes(owner) -> list[dict]:
    """Everything and each scope of the owner's, with how many records stand in it."""
    standing = Record.objects.filter(owner=owner, replaced_by__isnull=True)
    counts = dict(standing.values_list("scope__key").annotate(count=Count("pk")))
    listed = [{"key": GENERAL, "kind": GENERAL, "title": "", "folder": "", "published": False}]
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


def shown(record: Record) -> dict:
    kept = fields_of(record)
    kept["scope"] = _where(record)
    kept["id"] = record.pk
    kept["held"] = entry.held_by_files(record, record.scope)
    kept["whole"] = record.kind == entry.WHOLE
    return kept


def listed(owner, scope_key: str | None) -> dict:
    """A scope's records standing now, in the order they reach agents."""
    scope = scope_of(owner, scope_key)
    records = Record.objects.filter(owner=owner, scope=scope, replaced_by__isnull=True)
    return {
        "scope": _where_of(scope),
        "published": bool(scope and scope.published),
        "records": [shown(record) for record in ranked(records.select_related("scope"))],
    }


def _where_of(scope: Scope | None) -> str:
    return scope.key if scope else GENERAL


def taken_away(owner, agent: str, scope_key: str | None, name: str, reason: str) -> dict:
    """A fact or history removed, kept as its revision; a rule only proposed for removal."""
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


def prompted(owner, agent_id: int | None, scope_key: str, tool: str, budget: int | None) -> dict:
    """The prompt an agent of the owner's starts from in a project, within its budget of tokens."""
    if tool not in TOOLS:
        raise Refused(400, "invalid_tool")
    scope = scope_of(owner, scope_key)
    if scope is None:
        raise Refused(400, "invalid_scope")
    most = budget if budget and budget > 0 else CODEX_MOST // BYTES_PER_TOKEN
    try:
        text = prompt(owner, scope, tool, agent_id, most)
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
        "published": bool(scope and scope.published),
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
