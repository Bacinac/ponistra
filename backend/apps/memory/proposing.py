"""A record proposed rather than written (MB4): a rule an agent writes, or one it takes away, waits
for the owner in the same list as the proposals for files, shown as the text the record would
have. Accepted, it is written while the record is still the one it was proposed over, with a
revision that names the proposal and takes it back."""

from datetime import date

from django.db import transaction

from apps.core.api import Refused

from .entry import checked, held_by_files, republished
from .models import Proposal, Record, Scope
from .records import fields_of, linked, removed, revised

GENERAL = "general"
WRITTEN = (
    "grade",
    "load",
    "kind",
    "title",
    "hook",
    "body",
    "why",
    "how",
    "priority",
    "sensitivity",
    "step",
    "origin",
    "said_on",
    "cause",
)


def rendered(values: dict | None) -> str:
    """The record as the owner reads a proposal for it: what decides how it reaches the agent,
    then its text."""
    if not values:
        return ""
    head = " · ".join(
        f"{name}: {values[name]}"
        for name in (
            "grade",
            "load",
            "sensitivity",
            "priority",
            "kind",
            "step",
            "origin",
            "said_on",
            "cause",
        )
        if values.get(name) not in (None, "")
    )
    parts = [head, f"hook: {values.get('hook', '')}"]
    if values.get("title"):
        parts.append(f"title: {values['title']}")
    parts.append("")
    parts.append(values.get("body", "").rstrip("\n"))
    for name, label in (("why", "Why"), ("how", "How to apply")):
        if values.get(name):
            parts += ["", f"{label}: {values[name]}"]
    return "\n".join(parts) + "\n"


def _kept(record: Record | None) -> dict | None:
    if record is None:
        return None
    return _stored({name: getattr(record, name) for name in WRITTEN})


def _stored(values: dict) -> dict:
    return {
        name: value.isoformat() if isinstance(value, date) else value
        for name, value in values.items()
        if name in WRITTEN
    }


def _typed(name: str, value):
    if name == "said_on" and isinstance(value, str):
        return date.fromisoformat(value)
    return value


def _record(owner_id: int, scope: Scope | None, name: str) -> Record | None:
    return (
        Record.objects.select_for_update().filter(owner_id=owner_id, scope=scope, name=name).first()
    )


def _scope(owner_id: int, key: str) -> Scope | None:
    if key == GENERAL:
        return None
    found = Scope.objects.filter(owner_id=owner_id, key=key).first()
    if found is None:
        raise Refused(404, "no_scope")
    return found


def proposed(
    owner, scope: Scope | None, name: str, values: dict, reason: str, by: str, remove=False
) -> Proposal:
    """A record's change waiting for its owner: `values` over the record there, or it taken away."""
    from .ledger import hash_of, tell_owner

    if not isinstance(reason, str) or not reason.strip():
        raise Refused(400, "invalid_reason")
    record = Record.objects.filter(owner=owner, scope=scope, name=name).first()
    if held_by_files(record, scope):
        raise Refused(409, "kept_in_files")
    current = _kept(record)
    if remove:
        if current is None:
            raise Refused(404, "no_record")
        after = None
    else:
        after = _stored(checked(values, record, name))
    before, shown = rendered(current), rendered(after)
    if after is not None and shown == before:
        raise Refused(400, "unchanged")
    proposal = Proposal.objects.create(
        owner=owner,
        store=scope.key if scope else GENERAL,
        file=name,
        source=Proposal.Source.SESSION,
        kind="record",
        reason=reason.strip(),
        session=by[:36],
        before=before,
        after=shown,
        removes=remove,
        base_hash=hash_of(before) if current else "",
        after_hash=hash_of(shown),
        values=after or {},
    )
    tell_owner([proposal])
    return proposal


def applied(proposal: Proposal) -> bool:
    """The record written as the proposal says, within the caller's transaction, while it is still
    the one proposed over; False once it moved on."""
    from .ledger import hash_of

    scope = _scope(proposal.owner_id, proposal.store)
    record = _record(proposal.owner_id, scope, proposal.file)
    now = rendered(_kept(record)) if record else ""
    if (hash_of(now) if record else "") != proposal.base_hash:
        return False
    by, why = f"proposal {proposal.pk}", proposal.reason
    if proposal.removes:
        if held_by_files(record, scope):
            raise Refused(409, "kept_in_files")
        removed(record, by, why, proposal)
    else:
        values = {name: proposal.values[name] for name in WRITTEN if name in proposal.values}
        before = fields_of(record) if record else None
        if record is None:
            record = Record(owner_id=proposal.owner_id, scope=scope, name=proposal.file)
        for name, value in values.items():
            setattr(record, name, _typed(name, value))
        record.save()
        revised(record, before, by, why, proposal)
        linked(proposal.owner_id, [record])
    proposal.written_hash = proposal.after_hash
    transaction.on_commit(lambda: republished(proposal.owner, scope))
    return True


def taken_back(proposal: Proposal) -> None:
    """What an accepted proposal wrote undone, while the record is still what it wrote."""
    from .ledger import hash_of

    scope = _scope(proposal.owner_id, proposal.store)
    record = _record(proposal.owner_id, scope, proposal.file)
    now = rendered(_kept(record)) if record else ""
    wrote = "" if proposal.removes else proposal.written_hash
    if (hash_of(now) if record else "") != wrote:
        raise Refused(409, "memory_changed")
    revision = proposal.revisions.order_by("-at", "-pk").first()
    by, why = f"proposal {proposal.pk}", "taken back"
    if revision is None or revision.before is None:
        removed(record, by, why)
    else:
        before = fields_of(record) if record else None
        if record is None:
            record = Record(owner_id=proposal.owner_id, scope=scope, name=proposal.file)
        for name in WRITTEN:
            if name in revision.before:
                setattr(record, name, _typed(name, revision.before[name]))
        record.save()
        revised(record, before, by, why)
        linked(proposal.owner_id, [record])
    transaction.on_commit(lambda: republished(proposal.owner, scope))
