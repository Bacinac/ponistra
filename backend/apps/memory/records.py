"""The agent's memory as records in the database (MB1): a record's fields as one revision keeps
them, each change kept as a revision, and where a record stands among the others of its layer."""

from datetime import date

from .models import Record, Revision

FIELDS = (
    "grade",
    "kind",
    "name",
    "title",
    "hook",
    "body",
    "why",
    "how",
    "priority",
    "valid_until",
    "verified_on",
    "session",
    "sensitivity",
)
GRADES = {Record.Grade.RULE: 2, Record.Grade.FACT: 1, Record.Grade.HISTORY: 0}


def fields_of(record: Record) -> dict:
    kept = {name: getattr(record, name) for name in FIELDS}
    for name in ("valid_until", "verified_on"):
        kept[name] = kept[name].isoformat() if kept[name] else None
    kept["scope"] = record.scope.key if record.scope_id else None
    kept["replaced_by"] = record.replaced_by_id
    return kept


def revised(record: Record, before: dict | None, by: str, reason: str = "") -> Revision:
    """The change just made to the record, from its fields `before`; none for one just made."""
    return Revision.objects.create(
        owner_id=record.owner_id,
        record=record,
        by=by,
        reason=reason,
        before=before,
        after=fields_of(record),
    )


def removed(record: Record, by: str, reason: str = "") -> None:
    Revision.objects.create(
        owner_id=record.owner_id,
        record=record,
        by=by,
        reason=reason,
        before=fields_of(record),
        after=None,
    )
    record.delete()


def standing(record: Record) -> dict:
    """Why the record stands where it does, each part in the order it weighs: the priority its
    owner gave it, then its grade, then the day it was last found true. How often it is read joins
    them once that is recorded (MB7), never alone."""
    seen = record.verified_on or (record.changed_at.date() if record.changed_at else date.min)
    return {"priority": record.priority, "grade": GRADES[record.grade], "seen": seen.isoformat()}


def ranked(records) -> list[Record]:
    """The records in the order of their standing, the same order whenever nothing changed."""

    def key(record: Record):
        parts = standing(record)
        return (-parts["priority"], -parts["grade"], _descending(parts["seen"]), record.name)

    return sorted(records, key=key)


def _descending(day: str) -> tuple:
    return tuple(-int(part) for part in day.split("-"))
