from datetime import timedelta

import pytest
from django.utils import timezone

from apps.computers.models import Computer
from apps.core.api import Refused
from apps.memory import entry, ledger, recall
from apps.memory.maintenance import inspect_records
from apps.memory.models import Link, Record
from apps.memory.scopes import bind, layers_for
from apps.memory.tests.workspace import _fact, _rule

pytestmark = pytest.mark.django_db

DECISION = {"confirmed": True, "session": "evidence-session", "at": "2026-01-01T10:00:00Z"}
RULE = {
    "grade": "rule",
    "hook": "Use English for documentation.",
    "why": "Shared vocabulary.",
    "level": "standard",
}


def test_confirmed_decision_applies_and_can_be_reversed(owner, scopes, files):
    result = recall.written(
        owner, "Astra", "ponistra", "docs", RULE, reason="Owner decision", source=DECISION
    )
    record = Record.objects.get(name="docs")
    assert record.priority == 50 and record.kind == "rule" and record.origin == "owner"
    revision = record.revisions.get(pk=result["revision"])
    assert revision.proposal.state == "applied"
    assert DECISION["session"] in record.cause
    ledger.reverted(revision.proposal_id)
    assert not Record.objects.filter(name="docs").exists()


def test_a_source_claim_alone_cannot_publish_or_replace_a_rule(owner, scopes):
    _, project = scopes
    data = {
        "grade": "fact",
        "hook": "Read the deployment log.",
        "cause": "I checked",
        "origin": "owner",
    }
    result = recall.written(owner, "Astra", "ponistra", "log", data)
    assert result["state"] == "unverified"
    assert not recall.found(owner, None, "deployment", None, 10)
    with pytest.raises(Refused, match="no_record"):
        recall.read(owner, None, "ponistra", "log")
    rule = _rule(owner, project, "access", "Keep access.", priority=100)
    for name, replaces in [(rule.name, None), ("another", rule.name)]:
        with pytest.raises(Refused, match="rule_requires_decision"):
            recall.written(
                owner, "Astra", "ponistra", name, data, replaces=replaces, source=DECISION
            )
    with pytest.raises(Refused, match="unverified_source"):
        recall.written(owner, "Astra", "ponistra", "other", RULE, source={"confirmed": False})
    assert "proposal" in recall.written(
        owner, "Astra", "ponistra", "access", RULE, reason="Change boundary", source=DECISION
    )


HOOK = "What the next audit must not flag again."


def test_a_change_to_a_verified_record_is_reviewed_by_the_lines_it_adds(owner, scopes):
    _, project = scopes
    body = "- Marks on a tablet are dense.\n- The gate runs at night."
    Record.objects.create(
        owner=owner, scope=project, name="ledger", grade="fact", hook=HOOK, body=body
    )
    given = {
        "grade": "fact",
        "origin": "owner",
        "hook": HOOK,
        "body": body + "\n- The density of floor plan marks on a phone is intentional.",
    }
    standing = recall.reviewed(owner, None, "ponistra", "ledger", given)
    added = {
        "removed": [],
        "added": ["- The density of floor plan marks on a phone is intentional."],
    }
    assert standing == {
        "stands": HOOK,
        "change": {"body": added},
    }
    with pytest.raises(Refused, match="unverified_source: evidence_required"):
        recall.written(owner, "Astra", "ponistra", "ledger", given)
    stale = DECISION | {"change": {"body": {"removed": [], "added": ["- Other."]}}}
    with pytest.raises(Refused, match="record_changed_while_reviewed"):
        recall.written(owner, "Astra", "ponistra", "ledger", given, source=stale)
    refused = DECISION | {"confirmed": False, "why": "The answer is about tablets.", "change": None}
    with pytest.raises(Refused, match="not_confirmed: The answer is about tablets."):
        recall.written(owner, "Astra", "ponistra", "ledger", given, source=refused)
    recall.written(owner, "Astra", "ponistra", "ledger", given, source=DECISION | standing)
    record = Record.objects.get(name="ledger")
    assert record.body.endswith("is intentional.") and record.state == Record.State.VERIFIED
    assert recall.reviewed(owner, None, "ponistra", "new-one", given) is None


def test_controlled_kinds_levels_and_language():
    for field, value in [
        ("level", "huge"),
        ("kind", "reference"),
        ("kind", "other"),
        ("priority", 25),
    ]:
        with pytest.raises(Refused):
            entry.checked(RULE | {field: value}, name="docs")
    with pytest.raises(Refused, match="memory_english"):
        entry.english(
            entry.checked(
                RULE | {"hook": "Svaki zapis treba sadržavati točan izvor i vrijeme mjerenja."},
                name="docs",
            )
        )


@pytest.mark.parametrize("key", ["hook", "title", "body", "why", "how"])
def test_short_croatian_in_a_field_cannot_hide_behind_english(owner, scopes, key):
    values = RULE | {"body": "Read the documentation. " * 60, key: "Provjeri izvor."}
    with pytest.raises(Refused, match="memory_english"):
        recall.written(owner, "Astra", "ponistra", "docs", values, reason="Review")
    assert not ledger.Proposal.objects.filter(file="docs").exists()


def test_memory_checks_late_prose_but_keeps_examples_and_commands():
    entry.english({"hook": "Run tests.", "body": "Use “Provjeri izvor” or `Novi zapis`."})
    entry.english({"body": "dev: `/mnt/data`, mlaka: `/mnt/docker`."})
    with pytest.raises(Refused, match="memory_english"):
        entry.english({"body": "Read it.  " * 100 + "Ovo je test."})


@pytest.mark.parametrize("text", ["Novi zapis", "Push čeka testove.", "Ne briši."])
def test_short_facts_are_checked_before_writing(owner, scopes, text):
    with pytest.raises(Refused, match="memory_english"):
        entry.entered(owner, None, "docs", {"grade": "fact", "hook": text}, "Astra")


def test_rebinding_one_installation_keeps_the_others(owner, scopes):
    _, project = scopes
    a = Computer.objects.create(name="a", running=["guest"])
    b = Computer.objects.create(name="b")
    with pytest.raises(Refused, match="no_computer"):
        bind(owner, project.key, a.pk, "production")
    for machine in (a, b):
        machine.managers.add(owner)
    initial = bind(owner, project.key, a.pk, "production", "guest")
    standby = bind(owner, project.key, b.pk, "standby")
    assert initial.host in layers_for(project)
    assert initial.host.host in layers_for(project)
    moved = bind(owner, project.key, b.pk, "production")
    assert initial.pk == moved.pk and initial.host not in layers_for(project)
    assert standby in layers_for(project) and moved.host in layers_for(project)


def test_maintenance_is_repeatable_and_keeps_links_and_revisions(owner, scopes):
    _, project = scopes
    kept = _fact(owner, project, "one", "Same text.")
    other = _fact(owner, project, "two", "Same text.")
    _fact(owner, project, "private", "Same text.", sensitivity="secret")
    old = _fact(
        owner, project, "expired", "Old.", valid_until=timezone.localdate() - timedelta(days=1)
    )
    link = Link.objects.create(source=old, target=other, name="two")
    assert inspect_records(owner.pk) == {"records": 4, "expired": 1, "duplicate": 1}
    assert inspect_records(owner.pk, apply=True)["changed"] == 2
    link.refresh_from_db()
    old.refresh_from_db()
    assert link.target_id == kept.pk and other.revisions.count() == 1
    assert old.state == Record.State.OBSOLETE
    assert "changed" not in inspect_records(owner.pk, apply=True)
