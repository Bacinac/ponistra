from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.api import Refused
from apps.memory import ledger
from apps.memory.entry import attributed, checked, dated
from apps.memory.models import Record, Revision
from apps.memory.proposing import proposed_together
from apps.memory.tests.workspace import FOLDER, _fact, _imported, _rule

pytestmark = pytest.mark.django_db

RULE = {"grade": "rule", "hook": "Answer in Croatian.", "why": "The reader speaks Croatian."}


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("Od 29.11.2026 vrijedi.", True),
        ("Od 2026-11-29 vrijedi.", True),
        ("Od 29. studenoga vrijedi.", True),
        ("Od 3 November vrijedi.", True),
        ("Limit potrošen u Sept 2026.", True),
        ("Django 6.1 i Postgres 18, izdanje 1.0.84.", False),
        ("Datum u kodu `2026-11-29` ostaje.", False),
        ("Noću u 03:00 CET.", False),
    ],
)
def test_a_date_is_found_in_prose_and_left_in_code(text, found):
    assert dated(text) is found


@pytest.mark.parametrize(
    ("text", "found"),
    [
        ("Ivo je rekao da se ne pusha.", True),
        ("Korisnik tražio kraće odgovore.", True),
        ("The user asked for shorter replies.", True),
        ("Ivo decided on Postgres.", True),
        ("Tako je (Ivo 12.11.) i ostaje.", True),
        ("Kad korisnik traži izvoz, ponudi CSV.", False),
        ("Pitaj korisnika gumbom.", False),
    ],
)
def test_who_said_it_is_found_in_prose(text, found):
    assert attributed(text) is found


def test_one_check_holds_every_entry(owner, scopes):
    host, _ = scopes
    for given, error in (
        ({**RULE, "why": ""}, "memory_why"),
        ({**RULE, "hook": "Hrvatski od 29.11.2026."}, "memory_dated"),
        ({**RULE, "body": "Vrijedi od 29.11.2026."}, "memory_dated"),
        ({**RULE, "body": "Ivo je rekao tako."}, "memory_attributed"),
        ({**RULE, "hook": "Dva\nretka"}, "invalid_record_hook"),
        ({**RULE, "hook": "x" * 301}, "invalid_record_hook"),
        ({**RULE, "load": "sometimes"}, "invalid_load"),
        ({**RULE, "origin": "import"}, "invalid_record_origin"),
        ({**RULE, "priority": 101}, "invalid_priority"),
        ({**RULE, "said_on": "sutra"}, "invalid_said_on"),
        ({**RULE, "said_on": (timezone.localdate() + timedelta(1)).isoformat()}, "invalid_said_on"),
        ({**RULE, "cause": "dva\nretka"}, "invalid_cause"),
        ({**RULE, "owner": 2}, "invalid_owner"),
    ):
        with pytest.raises(Refused, match=error):
            checked(given, None, "jezik")
    with pytest.raises(Refused, match="invalid_record_name"):
        checked(RULE, None, "Jezik_HR")

    fact = checked(
        {"grade": "fact", "hook": "Stanje", "body": "Na produ od 29.11.2026."}, None, "x"
    )
    assert (fact["load"], fact["origin"], fact["said_on"]) == (
        "always",
        "owner",
        timezone.localdate(),
    )

    imported = _imported(_fact(owner, host, "host-zfs", "snimke"))
    imported.origin = "import"
    assert checked({"hook": "snimke svakih 30 min"}, imported)["origin"] == "import"
    whole = _rule(owner, None, "instructions", "# Global", kind="instructions")
    with pytest.raises(Refused, match="kept_whole"):
        checked({"hook": "x"}, whole)


def test_the_owner_lists_writes_changes_and_removes_records_at_once(owner, scopes, files, api):
    host, project = scopes
    _imported(_fact(owner, host, "host-zfs", "snimke"))
    _rule(owner, project, "licences", "Samo permisivne licence.", priority=50)

    listed = api.get("/api/memory/scopes").json()["scopes"]
    assert [(scope["key"], scope["records"]) for scope in listed] == [
        ("general", 0),
        ("docker", 1),
        ("ponistra", 1),
    ]
    held = api.get("/api/memory/records?scope=docker").json()["records"][0]
    assert (held["name"], held["held"], held["whole"]) == ("host-zfs", True, False)

    made = api.post(
        "/api/memory/records",
        {"scope": "ponistra", "name": "jezik", **RULE, "load": "topic", "cause": "sesija MB-U"},
        content_type="application/json",
    )
    assert made.status_code == 201, made.json()
    record = Record.objects.get(name="jezik")
    assert (record.origin, record.load, record.cause) == ("owner", "topic", "sesija MB-U")
    assert (FOLDER, ".claude/skills/memory-jezik/SKILL.md") in files.files
    again = api.post(
        "/api/memory/records",
        {"scope": "ponistra", "name": "jezik", **RULE},
        content_type="application/json",
    )
    assert again.json()["error"] == "record_exists"
    dated_rule = api.post(
        "/api/memory/records",
        {"scope": "ponistra", "name": "jezik2", **RULE, "body": "Od 29.11.2026."},
        content_type="application/json",
    )
    assert (dated_rule.status_code, dated_rule.json()["error"]) == (400, "memory_dated")

    names = [
        each["name"] for each in api.get("/api/memory/records?scope=ponistra").json()["records"]
    ]
    assert names == ["licences", "jezik"]

    changed = api.patch(
        f"/api/memory/records/{record.pk}",
        {"load": "always", "reason": "Treba svugdje."},
        content_type="application/json",
    )
    assert changed.json()["load"] == "always"
    assert Revision.objects.filter(record=record, by="owner").count() == 2
    assert (FOLDER, ".claude/skills/memory-jezik/SKILL.md") not in files.files
    zfs = Record.objects.get(name="host-zfs")
    refused = api.patch(
        f"/api/memory/records/{zfs.pk}", {"hook": "nove snimke"}, content_type="application/json"
    )
    assert refused.json()["error"] == "kept_in_files"

    assert api.delete(f"/api/memory/records/{record.pk}").status_code == 200
    assert not Record.objects.filter(name="jezik").exists()
    assert api.delete(f"/api/memory/records/{zfs.pk}").json()["error"] == "kept_in_files"


def test_a_decomposition_is_proposed_at_once_and_stands_in_place_of_the_instructions(
    owner, scopes, monkeypatch, django_capture_on_commit_callbacks
):
    told: list[int] = []
    monkeypatch.setattr("apps.memory.ledger.tell_owner", lambda made: told.append(len(made)))
    whole = _imported(
        _rule(owner, None, "instructions", "# Global\n\nHrvatski.", kind="instructions")
    )
    waiting = ledger.Proposal.objects.create(
        store="s", file="f", source="session", kind="session", after="x", owner=owner
    )
    ledger.advised([{"title": "Staro", "reason": "r", "action": "look", "proposals": [waiting.pk]}])
    groups = [
        {
            "title": "Komunikacija",
            "reason": "Razlaganje globalnih uputa.",
            "action": "accept",
            "records": [
                {**RULE, "name": "jezik", "replaces": "instructions", "said_on": None},
                {**RULE, "name": "vrijeme", "hook": "Vrijeme u CET/CEST.", "load": "topic"},
            ],
        }
    ]
    with pytest.raises(Refused, match="memory_dated: general/datum"):
        proposed_together(
            owner,
            [{**groups[0], "records": [{**RULE, "name": "datum", "hook": "Od 1.12.2026."}]}],
            "decomposition",
        )
    assert not ledger.Proposal.objects.filter(kind="record").exists()

    with django_capture_on_commit_callbacks(execute=True):
        made = proposed_together(owner, groups, "decomposition")
    assert told == [2]
    assert [advice.title for advice in ledger.Advice.objects.all()] == ["Staro", "Komunikacija"]
    head = made[0].after.splitlines()[0]
    assert head == "grade: rule · load: always · kind: rule · replaces: general/instructions"
    assert "load: topic" in made[1].after and "said_on" in made[1].after

    with django_capture_on_commit_callbacks(execute=True):
        assert ledger.decided(made[0].pk, True).state == "applied"
    whole.refresh_from_db()
    assert whole.replaced_by.name == "jezik"
    assert Record.objects.get(name="jezik").said_on is None
    with django_capture_on_commit_callbacks(execute=True):
        ledger.reverted(made[0].pk)
    whole.refresh_from_db()
    assert whole.replaced_by is None and not Record.objects.filter(name="jezik").exists()


def test_duplicates_of_several_scopes_give_way_to_one_general_rule_and_come_back_with_it(
    owner, scopes, files, django_capture_on_commit_callbacks
):
    host, project = scopes
    _imported(_fact(owner, host, "feedback-pitaj-jednom", "Rizik navesti jednom."))
    _fact(owner, project, "feedback-jedan-oprez", "Jedan oprez pa izvrši.")
    record = {**RULE, "name": "one-caution", "hook": "Navedi rizik jednom, pa izvrši."}

    for wrong in ("docker/nema", "nema/feedback-jedan-oprez", "feedback-jedan-oprez", []):
        with pytest.raises(Refused, match="no_replaced|invalid_replaces"):
            proposed_together(
                owner,
                [
                    {
                        "title": "t",
                        "reason": "r",
                        "action": "accept",
                        "records": [record | {"replaces": wrong}],
                    }
                ],
                "c",
            )
    replaces = ["docker/feedback-pitaj-jednom", "ponistra/feedback-jedan-oprez"]
    made = proposed_together(
        owner,
        [
            {
                "title": "t",
                "reason": "r",
                "action": "accept",
                "records": [record | {"replaces": replaces}],
            }
        ],
        "c",
    )
    assert "replaces: docker/feedback-pitaj-jednom, ponistra/feedback-jedan-oprez" in made[0].after

    with django_capture_on_commit_callbacks(execute=True):
        assert ledger.decided(made[0].pk, True).state == "applied"
    rule = Record.objects.get(name="one-caution")
    assert rule.scope is None
    assert set(rule.replaces.values_list("name", flat=True)) == {
        "feedback-pitaj-jednom",
        "feedback-jedan-oprez",
    }
    assert "feedback-jedan-oprez" not in files.files[(FOLDER, "CLAUDE.local.md")]

    with django_capture_on_commit_callbacks(execute=True):
        ledger.reverted(made[0].pk)
    assert not Record.objects.filter(replaced_by__isnull=False).exists()
    assert "feedback-jedan-oprez" in files.files[(FOLDER, "CLAUDE.local.md")]


def test_a_skill_is_a_rule_of_a_topic_with_a_longer_description_and_its_files():
    skill = {
        "grade": "rule",
        "load": "topic",
        "kind": "skill",
        "hook": "h" * 1024,
        "body": "Koraci.",
    }

    done = checked(skill | {"files": {"b.md": "b", "page.html": "<p>"}}, name="plan")

    assert done["why"] == "" and list(done["files"]) == ["b.md", "page.html"]
    for wrong, code in (
        ({"hook": "h" * 1025}, "invalid_record_hook"),
        ({"load": "always"}, "invalid_skill"),
        ({"files": {"../x": "x"}}, "invalid_skill_files"),
        ({"files": {"SKILL.md": "x"}}, "invalid_skill_files"),
        ({"files": {".git/x": "x"}}, "invalid_skill_files"),
        ({"files": {"x": 1}}, "invalid_skill_files"),
        ({"files": {"x": "x" * (1024 * 1024 + 1)}}, "skill_too_large"),
    ):
        with pytest.raises(Refused, match=code):
            checked(skill | wrong, name="plan")
    with pytest.raises(Refused, match="invalid_skill"):
        checked(skill, name="n" * 65)
    with pytest.raises(Refused, match="invalid_skill_files"):
        checked({"grade": "fact", "hook": "h", "files": {"a": "b"}}, name="a")
