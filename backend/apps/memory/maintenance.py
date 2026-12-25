"""Keep replaced rows for their readers and revisions during deterministic maintenance."""

from collections import Counter

from django.db import transaction
from django.utils import timezone

from .entry import held_by_files, republished
from .models import Link, Record
from .records import fields_of, revised


@transaction.atomic
def inspect_records(owner_id: int, *, apply: bool = False) -> dict:
    records = (
        Record.objects.filter(owner_id=owner_id, replaced_by=None)
        .select_related("scope", "owner")
        .prefetch_related("agents")
        .order_by("pk")
    )
    if apply:
        records = records.select_for_update(of=("self",))
    counts = Counter()
    seen = {}
    touched = {}
    today = timezone.localtime().date()
    for record in records.iterator(chunk_size=100):
        counts["records"] += 1
        if record.state != Record.State.VERIFIED:
            counts[record.state] += 1
            continue
        if record.origin == Record.Origin.AGENT and not record.cause:
            counts["missing_source"] += 1
        if record.valid_until and record.valid_until < today:
            issue = "expired"
        elif record.kind in {"reference", "trap", "decision", "measurement"}:
            identity = (
                record.scope_id,
                record.kind,
                record.hook,
                record.body,
                record.title,
                record.why,
                record.how,
                record.valid_until,
                record.sensitivity,
                record.origin,
                record.cause,
                record.said_on,
                record.step,
                frozenset(agent.pk for agent in record.agents.all()),
            )
            if identity not in seen:
                seen[identity] = record
                continue
            issue = "duplicate"
        else:
            continue
        counts[issue] += 1
        if not apply or held_by_files(record, record.scope) or record.kind == "instructions":
            continue
        before = fields_of(record)
        if issue == "duplicate":
            canonical = seen[identity]
            record.replaced_by = canonical
            Link.objects.filter(target=record, source__owner_id=owner_id).update(target=canonical)
        else:
            record.state = Record.State.OBSOLETE
        record.save(update_fields=["state", "replaced_by", "changed_at"])
        revised(record, before, "maintenance", issue)
        touched[record.scope_id] = (record.owner, record.scope)
        counts["changed"] += 1
    for owner, scope in touched.values():
        transaction.on_commit(lambda owner=owner, scope=scope: republished(owner, scope))
    return dict(counts)
