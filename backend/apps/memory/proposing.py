"""A record proposed rather than written (MB4): a rule an agent writes, or one it takes away, waits
for the owner in the same list as the proposals for files, shown as the text the record would
have. Accepted, it is written while the record is still the one it was proposed over, with a
revision that names the proposal and takes it back."""

from datetime import date

from django.db import transaction

from apps.core.api import Refused

from .entry import checked, english, held_by_files, replaced_ones, republished
from .models import Advice, Proposal, Record, Scope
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
    "files",
    "priority",
    "sensitivity",
    "step",
    "origin",
    "said_on",
    "cause",
)


USUAL = {
    "sensitivity": Record.Sensitivity.INTERNAL,
    "priority": 0,
    "origin": Record.Origin.OWNER,
}


def rendered(values: dict | None) -> str:
    """The record as the owner reads a proposal for it: what decides how it reaches the agent,
    where it differs from the usual, then its text."""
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
            "replaces",
        )
        if values.get(name) not in (None, "", USUAL.get(name))
    )
    parts = [head, f"hook: {values.get('hook', '')}"]
    if values.get("title"):
        parts.append(f"title: {values['title']}")
    parts.append("")
    parts.append(values.get("body", "").rstrip("\n"))
    for name, label in (("why", "Why"), ("how", "How to apply")):
        if values.get(name):
            parts += ["", f"{label}: {values[name]}"]
    for path, text in sorted((values.get("files") or {}).items()):
        parts += ["", f"file: {path}", "", text.rstrip("\n")]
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
    owner,
    scope: Scope | None,
    name: str,
    values: dict,
    reason: str,
    by: str,
    remove: bool = False,
    replaces: str | list[str] | None = None,
    tell: bool = True,
) -> Proposal:
    """A record's change waiting for its owner: `values` over the record there, or it taken away;
    accepted, it stands in place of the records `replaces` names, in its scope or any other. The
    owner hears of it unless the caller tells them of many at once."""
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
        english(after)
    if replaces is not None:
        if remove:
            raise Refused(404, "no_replaced")
        after["replaces"] = ", ".join(
            str(old) for old in replaced_ones(owner.pk, scope, replaces, name)
        )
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
    if tell:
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
    touched: set[Scope | None] = {scope}
    if proposal.removes:
        if held_by_files(record, scope):
            raise Refused(409, "kept_in_files")
        removed(record, by, why, proposal)
    else:
        values = {name: proposal.values[name] for name in WRITTEN if name in proposal.values}
        english(values)
        before = fields_of(record) if record else None
        if record is None:
            record = Record(owner_id=proposal.owner_id, scope=scope, name=proposal.file)
        for name, value in values.items():
            setattr(record, name, _typed(name, value))
        record.save()
        revised(record, before, by, why, proposal)
        linked(proposal.owner_id, [record])
        touched |= _replace(proposal, scope, record, by)
    proposal.written_hash = "" if proposal.removes else hash_of(rendered(_kept(record)))
    transaction.on_commit(lambda: [republished(proposal.owner, each) for each in touched])
    return True


def _replace(proposal: Proposal, scope: Scope | None, record: Record, by: str) -> set[Scope | None]:
    """The records the proposal replaces set aside for it, each named in its own scope or as
    `scope/name`; the scopes they stood in."""
    touched: set[Scope | None] = set()
    for each in filter(None, (proposal.values.get("replaces") or "").split(", ")):
        where, _, name = each.rpartition("/")
        place = _scope(proposal.owner_id, where) if where else scope
        old = _record(proposal.owner_id, place, name)
        if old is None or old.replaced_by_id is not None:
            continue
        before = fields_of(old)
        old.replaced_by = record
        old.save(update_fields=["replaced_by", "changed_at"])
        revised(old, before, by, f"replaced by {record.name}", proposal)
        touched.add(place)
    return touched


def _restored(proposal: Proposal, record: Record, by: str) -> set[Scope | None]:
    """The records the proposal replaced standing again; the scopes they stand in."""
    touched: set[Scope | None] = set()
    for revision in proposal.revisions.exclude(record=record).exclude(record=None):
        old = Record.objects.select_for_update().get(pk=revision.record_id)
        if old.replaced_by_id != record.pk:
            continue
        before = fields_of(old)
        old.replaced_by = None
        old.save(update_fields=["replaced_by", "changed_at"])
        revised(old, before, by, "taken back")
        touched.add(old.scope)
    return touched


def taken_back(proposal: Proposal) -> None:
    """What an accepted proposal wrote undone, while the record is still what it wrote."""
    from .ledger import hash_of

    scope = _scope(proposal.owner_id, proposal.store)
    record = _record(proposal.owner_id, scope, proposal.file)
    now = rendered(_kept(record)) if record else ""
    wrote = "" if proposal.removes else proposal.written_hash
    if (hash_of(now) if record else "") != wrote:
        raise Refused(409, "memory_changed")
    by, why = f"proposal {proposal.pk}", "taken back"
    revisions = proposal.revisions.order_by("-at", "-pk")
    touched: set[Scope | None] = {scope}
    if record is not None:
        touched |= _restored(proposal, record, by)
        revisions = revisions.filter(record=record)
    revision = revisions.first()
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
    transaction.on_commit(lambda: [republished(proposal.owner, each) for each in touched])


def proposed_together(owner, groups: list, by: str) -> list[Proposal]:
    """Many records proposed at once, each group of them advised as one beside the groups already
    waiting, and the owner told of them all once; any refused leaves nothing proposed."""
    from .ledger import advised, tell_owner

    if not isinstance(groups, list) or not groups:
        raise Refused(400, "invalid_groups")
    made: list[Proposal] = []
    asked = []
    with transaction.atomic():
        for group in groups:
            ids = []
            for given in group.get("records") or []:
                values = dict(given)
                where, name = values.pop("scope", GENERAL), values.pop("name", "")
                reason = values.pop("reason", "") or group.get("reason", "")
                replaces = values.pop("replaces", None)
                try:
                    proposal = proposed(
                        owner,
                        _scope(owner.pk, where),
                        name,
                        values,
                        reason,
                        by,
                        replaces=replaces,
                        tell=False,
                    )
                except Refused as refused:
                    raise Refused(refused.status, f"{refused.error}: {where}/{name}") from None
                made.append(proposal)
                ids.append(proposal.pk)
            asked.append(
                {**{k: group.get(k) for k in ("title", "reason", "action")}, "proposals": ids}
            )
        waiting = [
            {
                "title": advice.title,
                "reason": advice.reason,
                "action": advice.action,
                "proposals": [
                    each.pk for each in advice.proposals.filter(state=Proposal.State.OPEN)
                ],
            }
            for advice in Advice.objects.prefetch_related("proposals")
        ]
        advised([group for group in waiting if group["proposals"]] + asked)
        transaction.on_commit(lambda: tell_owner(made))
    return made
