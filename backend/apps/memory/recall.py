"""The records as an agent reaches them (MB3): found by their words, read whole, and written. A
fact or history is written at once with its revision; a rule waits for its owner (MB4). Nothing
is written where the files still keep the memory, as the next import would overwrite it, and a
new record like one already there is refused until the agent says it is new."""

from django.contrib.postgres.search import SearchHeadline, SearchQuery, SearchRank
from django.db import transaction
from django.db.models import F, FloatField, Func, Value

from apps.core.api import Refused
from apps.search.text import CONFIG, Folded

from . import proposing
from .models import Record, Scope
from .published import (
    BYTES_PER_TOKEN,
    CODEX_MOST,
    LOCAL,
    TOOLS,
    OverBudget,
    _given,
    prompt,
    published,
    targets,
    tokens_of,
)
from .records import fields_of, linked, removed, revised

GENERAL = "general"
MOST = 20
# Trigram likeness of two hooks above which a new record is taken for one already there.
ALIKE = 0.5
NAME = 200
HOOK = 500
BODY = 256 * 1024
WRITTEN = {Record.Grade.RULE, Record.Grade.FACT, Record.Grade.HISTORY}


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


def _alike(owner, scope: Scope | None, name: str, hook: str) -> list[str]:
    likeness = Func(
        Folded("hook"), Folded(Value(hook)), function="similarity", output_field=FloatField()
    )
    near = (
        Record.objects.filter(owner=owner, scope=scope, replaced_by__isnull=True)
        .annotate(likeness=likeness)
        .filter(likeness__gte=ALIKE)
        .order_by("-likeness")[:5]
    )
    return [record.name for record in near if record.name != name]


def written(
    owner,
    agent: str,
    scope_key: str | None,
    name: str,
    body: str,
    hook: str,
    grade: str = Record.Grade.FACT,
    kind: str = "",
    why: str = "",
    how: str = "",
    replaces: str | None = None,
    new: bool = False,
    step: str = "",
    load: str = Record.Load.ALWAYS,
    reason: str = "",
) -> dict:
    """The record of that name written, a new one or a change of the one there, and the scope's
    instruction files written again; a rule only proposed, for its owner to accept."""
    if grade not in WRITTEN:
        raise Refused(400, "invalid_grade")
    if load not in Record.Load.values:
        raise Refused(400, "invalid_load")
    name, hook = name.strip(), " ".join(hook.split())
    if not name or len(name) > NAME or "/" in name:
        raise Refused(400, "invalid_name")
    if not hook or len(hook) > HOOK:
        raise Refused(400, "invalid_hook")
    if len(body.encode()) > BODY:
        raise Refused(413, "too_large")
    scope = scope_of(owner, scope_key)
    if grade == Record.Grade.RULE:
        values = {"grade": grade, "load": load, "hook": hook, "body": body, "why": why, "how": how}
        values |= {"kind": kind[:20], "step": step.strip()[:100]}
        proposal = proposing.proposed(owner, scope, name, values, reason, agent)
        return {"scope": _where_of(scope), "name": name, "proposal": proposal.pk}
    if scope is None or not scope.published:
        raise Refused(409, "kept_in_files")
    values = {
        "body": body,
        "hook": hook,
        "grade": grade,
        "kind": kind[:20],
        "why": why,
        "how": how,
        "step": step.strip()[:100],
    }
    with transaction.atomic():
        record = (
            Record.objects.select_for_update().filter(owner=owner, scope=scope, name=name).first()
        )
        if record is None:
            alike = [] if new else _alike(owner, scope, name, hook)
            if alike:
                raise Refused(409, f"alike: {', '.join(alike)}")
            record = Record.objects.create(owner=owner, scope=scope, name=name, **values)
            revised(record, None, agent)
        else:
            before = fields_of(record)
            for field, value in values.items():
                setattr(record, field, value)
            record.save()
            revised(record, before, agent)
        if replaces:
            old = Record.objects.filter(owner=owner, scope=scope, name=replaces).first()
            if old is None or old.pk == record.pk:
                raise Refused(404, "no_replaced")
            before = fields_of(old)
            old.replaced_by = record
            old.save(update_fields=["replaced_by", "changed_at"])
            revised(old, before, agent, f"replaced by {name}")
        linked(owner.pk, [record])
    done = {"scope": scope.key, "name": record.name}
    try:
        done["published"] = published(owner, scope)
    except (Refused, OverBudget) as failed:
        done["not_published"] = str(failed)
    return done


def _where_of(scope: Scope | None) -> str:
    return scope.key if scope else GENERAL


def taken_away(owner, agent: str, scope_key: str | None, name: str, reason: str) -> dict:
    """A fact or history removed where the records publish, kept as its revision; a rule only
    proposed for removal."""
    scope = scope_of(owner, scope_key)
    record = Record.objects.filter(owner=owner, scope=scope, name=name).first()
    if record is None:
        raise Refused(404, "no_record")
    if record.grade == Record.Grade.RULE:
        proposal = proposing.proposed(owner, scope, name, {}, reason, agent, remove=True)
        return {"scope": _where_of(scope), "name": name, "proposal": proposal.pk}
    if scope is None or not scope.published:
        raise Refused(409, "kept_in_files")
    with transaction.atomic():
        removed(record, agent, reason)
    done = {"scope": scope.key, "name": name}
    try:
        done["published"] = published(owner, scope)
    except (Refused, OverBudget) as failed:
        done["not_published"] = str(failed)
    return done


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
