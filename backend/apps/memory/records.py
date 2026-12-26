"""The agent's memory as records in the database (MB1): a record's fields as one revision keeps
them, each change kept as a revision, and where a record stands among the others of its layer."""

import re
from datetime import date, timedelta

from django.db.models import F, Sum
from django.utils import timezone

from .models import SKILL, Imported, Link, Record, Revision, Use

PREFIX = "memory-"
SKILL_NAME = 64
SLUG = re.compile(r"[^a-z0-9]+")
LINK = re.compile(r"\[\[([^\[\]\n|]+?)\]\]")
CODE = re.compile(r"```.*?```|`[^`\n]*`", re.S)

FIELDS = (
    "grade",
    "state",
    "load",
    "kind",
    "name",
    "title",
    "hook",
    "body",
    "why",
    "how",
    "files",
    "priority",
    "valid_until",
    "verified_on",
    "session",
    "step",
    "sensitivity",
    "origin",
    "said_on",
    "cause",
)
GRADES = {Record.Grade.RULE: 2, Record.Grade.FACT: 1}
# Use counts over the last quarter, so that what was needed once and never again sinks.
USED_DAYS = 90


def fields_of(record: Record) -> dict:
    kept = {name: getattr(record, name) for name in FIELDS}
    for name in ("valid_until", "verified_on", "said_on"):
        kept[name] = kept[name].isoformat() if kept[name] else None
    kept["scope"] = record.scope.key if record.scope_id else None
    kept["replaced_by"] = record.replaced_by_id
    return kept


def revised(
    record: Record, before: dict | None, by: str, reason: str = "", proposal=None
) -> Revision:
    """The change just made to the record, from its fields `before`; none for one just made."""
    return Revision.objects.create(
        owner_id=record.owner_id,
        record=record,
        proposal=proposal,
        by=by,
        reason=reason,
        before=before,
        after=fields_of(record),
    )


def removed(record: Record, by: str, reason: str = "", proposal=None) -> None:
    Revision.objects.create(
        owner_id=record.owner_id,
        record=record,
        proposal=proposal,
        by=by,
        reason=reason,
        before=fields_of(record),
        after=None,
    )
    record.delete()


def standing(record: Record, uses: int = 0) -> dict:
    """Why the record stands where it does, each part in the order it weighs: the priority its
    owner gave it, then its grade, then how often agents used it, by powers of two so that one
    more use rarely moves it, then the day it was last found true. Use never outranks what its
    owner set."""
    seen = record.verified_on or (record.changed_at.date() if record.changed_at else date.min)
    return {
        "priority": record.priority,
        "grade": GRADES[record.grade],
        "used": uses.bit_length(),
        "seen": seen.isoformat(),
    }


def ranked(records) -> list[Record]:
    """The records in the order of their standing, the same order whenever nothing changed."""
    records = list(records)
    counted = used_lately([record.pk for record in records])

    def key(record: Record):
        parts = standing(record, counted.get(record.pk, 0))
        return (
            -parts["priority"],
            -parts["grade"],
            -parts["used"],
            _descending(parts["seen"]),
            record.name,
        )

    return sorted(records, key=key)


def used_lately(pks: list[int]) -> dict[int, int]:
    """How often each record was served or fetched within the last quarter."""
    since = timezone.localdate() - timedelta(USED_DAYS)
    return dict(
        Use.objects.filter(record__in=pks, day__gt=since)
        .values("record")
        .annotate(count=Sum(F("served") + F("fetched")))
        .values_list("record", "count")
    )


def used(owner_id: int, pks: list[int], how: str) -> None:
    """These records served among a search's hits or fetched whole today."""
    if not pks:
        return
    today = timezone.localdate()
    Use.objects.bulk_create(
        [Use(owner_id=owner_id, record_id=pk, day=today) for pk in pks], ignore_conflicts=True
    )
    Use.objects.filter(record__in=pks, day=today).update(**{how: F(how) + 1})


def _descending(day: str) -> tuple:
    return tuple(-int(part) for part in day.split("-"))


def skill_name(record: Record) -> str:
    """A skill's folder: a skill of everything by its own name, as its owner calls it, every
    other with the prefix a project's .gitignore names."""
    if record.scope_id is None and record.kind == SKILL:
        return record.name
    return (PREFIX + SLUG.sub("-", record.name.lower()).strip("-"))[:SKILL_NAME].rstrip("-")


def links_of(body: str) -> list[str]:
    """The names a body links to, each once; double brackets it writes as code are an example or
    code of their own, never a link."""
    return list(dict.fromkeys(found.strip() for found in LINK.findall(CODE.sub(" ", body))))


def linked(owner_id: int, records: list[Record]) -> None:
    """Each of these records' links as its body names them, then every link of the owner's
    without a target found where it can be: in the record's own scope, among those for
    everything, by a name no other record has, or by the stem of the file a record of that scope
    came from."""
    Link.objects.filter(source__in=[record.pk for record in records]).delete()
    Link.objects.bulk_create(
        Link(source=record, name=name) for record in records for name in links_of(record.body)
    )
    owned = Record.objects.filter(owner_id=owner_id)
    rows = list(owned.values("pk", "scope", "scope__key", "name"))
    by_place = {(each["scope"], each["name"]): each["pk"] for each in rows}
    qualified = {f"{each['scope__key'] or 'general'}/{each['name']}": each["pk"] for each in rows}
    skills: dict[tuple[int | None, str], list[int]] = {}
    for skill in owned.filter(
        grade=Record.Grade.RULE, load=Record.Load.TOPIC, replaced_by__isnull=True
    ).only("scope", "kind", "name"):
        skills.setdefault((skill.scope_id, skill_name(skill)), []).append(skill.pk)
    by_name: dict[str, list[int]] = {}
    for each in rows:
        by_name.setdefault(each["name"], []).append(each["pk"])
    by_stem = {
        (scope, file.removesuffix(".md")): pk
        for pk, scope, file in Imported.objects.filter(owner_id=owner_id).values_list(
            "record", "record__scope", "file"
        )
    }
    found = []
    for link in Link.objects.filter(source__owner_id=owner_id, target__isnull=True).select_related(
        "source"
    ):
        scope = link.source.scope_id
        named = by_name.get(link.name, [])
        local = skills.get((scope, link.name), [])
        target = (
            by_place.get((scope, link.name))
            or qualified.get(link.name)
            or by_place.get((None, link.name))
            or (local[0] if len(local) == 1 else None)
            or (named[0] if len(named) == 1 else None)
            or by_stem.get((scope, link.name))
        )
        if target and target != link.source_id:
            link.target_id = target
            found.append(link)
    Link.objects.bulk_update(found, ["target"])
