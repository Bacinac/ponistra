from datetime import timedelta

import pytest
from django.utils import timezone

from apps.core.api import Refused
from apps.documents.models import BoardEntry
from apps.documents.tests.test_boards import board
from apps.memory import entry, ledger, published, recall
from apps.memory.models import General, Imported, Record, Revision, Scope
from apps.memory.records import linked
from apps.memory.tests.workspace import FOLDER, _fact, _imported, _rule, _written, hash_of

pytestmark = pytest.mark.django_db


def _texts(owner, scope) -> dict[str, str]:
    return {target.path: target.text for target in published.targets(owner, scope)}


def test_a_project_keeps_its_public_rules_in_git_and_the_rest_beside_them(owner, scopes):
    host, project = scopes
    _rule(owner, project, "licences", "Permisivne licence; pitaj {{ask}}.", sensitivity="public")
    _rule(owner, project, "deploy", "Izdanje kroz release.sh.", priority=50)
    _rule(owner, project, "keys", "Ključ je u sefu.", sensitivity="secret")
    _rule(owner, None, "instructions", "# Global\n\nHrvatski.\n", kind="instructions")
    _rule(owner, host, "zfs", "Snimke svakih 30 min.")
    _fact(owner, project, "project-gate", "vrata noću")
    old = _fact(owner, project, "project-old", "staro")
    old.replaced_by = _fact(owner, project, "project-new", "novo", priority=3)
    old.save()
    _fact(
        owner,
        project,
        "project-expired",
        "isteklo",
        valid_until=timezone.localdate() - timedelta(1),
    )
    _fact(owner, project, "memory-index", "kazalo", kind="index")

    texts = _texts(owner, project)

    assert set(texts) == {
        "CLAUDE.md",
        "AGENTS.md",
        "CLAUDE.local.md",
        "AGENTS.override.md",
        ".agents/rules/memory.md",
    }
    assert "pitaj `AskUserQuestion`." in texts["CLAUDE.md"]
    assert "pitaj a question at the end of the reply." in texts["AGENTS.md"]
    beside = texts[".agents/rules/memory.md"]
    assert beside.startswith("---\ntrigger: always_on\n")
    assert "Snimke" in beside and "release.sh" in beside and "`ponistra/project-new`" in beside
    assert "Permisivne" not in beside and "Hrvatski" not in beside
    for path, text in texts.items():
        assert text.startswith("<!-- Published from the memory in Ponistra") or path == (
            ".agents/rules/memory.md"
        )
        assert "Ključ je u sefu" not in text
        for gone in ("project-old", "project-expired", "memory-index"):
            assert gone not in text
    assert "release.sh" not in texts["CLAUDE.md"] + texts["AGENTS.md"]
    local = texts["CLAUDE.local.md"]
    assert "release.sh" in local and "Permisivne" not in local
    assert local.index("`ponistra/project-new`") < local.index("`ponistra/project-gate`")
    folded = texts["AGENTS.override.md"]
    assert [
        folded.index(part) for part in ("Hrvatski", "Snimke", "release.sh", "Permisivne")
    ] == sorted(folded.index(part) for part in ("Hrvatski", "Snimke", "release.sh", "Permisivne"))
    assert _texts(owner, project) == texts


def test_each_engine_reads_each_published_layer_once(owner, scopes):
    host, project = scopes
    General.objects.create(owner=owner, published=True)
    for scope, label in ((None, "common"), (host, "machine"), (project, "local")):
        _rule(owner, scope, label, f"rule-{label}")
        _fact(owner, scope, f"{label}-fact", f"hook-{label}")
    _rule(owner, project, "open", "rule-public", sensitivity="public")
    home, parent, here = (_texts(owner, scope) for scope in (None, host, project))
    for text in (
        home["CLAUDE.md"] + parent["CLAUDE.md"] + here["CLAUDE.md"] + here["CLAUDE.local.md"],
        home["AGENTS.md"] + here["AGENTS.override.md"],
        home["AGENTS.md"] + here["AGENTS.md"] + here[".agents/rules/memory.md"],
        recall.prompted(owner, None, "ponistra", "codex", None)["prompt"],
    ):
        for label in ("common", "machine", "local"):
            assert text.count(f"rule-{label}") == text.count(f"hook-{label}") == 1
        assert text.count("rule-public") == 1


@pytest.mark.parametrize("tool", ["claude", "codex", "antigravity"])
def test_task_keywords_only_filter_the_index(owner, scopes, tool):
    host, project = scopes
    _rule(owner, None, "common", "Required regardless of task.")
    _rule(owner, host, "disks", "Storage layout", load="topic")
    _rule(owner, project, "other", "Other topic", load="topic")
    _fact(owner, project, "storage", "Storage location")
    _fact(owner, project, "private", "Storage secret", sensitivity="secret")
    _fact(owner, project, "irrelevant", "Anything else", priority=100)

    text = recall.prompted(owner, None, "ponistra", tool, 500, "storage")["prompt"]
    assert "Required regardless" in text
    assert "Storage layout" in text and "Storage location" in text
    assert all(word not in text for word in ("secret", "Anything", "Other topic"))
    empty = recall.prompted(owner, None, "ponistra", tool, 500, "unrelated")["prompt"]
    assert "Required regardless" in empty and "Storage" not in empty


def test_health_checks_visible_layers_without_changing_records_or_rank(owner, scopes):
    host, project = scopes
    _rule(owner, host, "disk", "Disk space", load="topic")
    _rule(owner, project, "disk", "Disk  SPACE", load="topic")
    _fact(owner, project, "empty", "")
    _fact(owner, None, "secret", "Disk space", sensitivity="secret")
    written = "See [[nowhere]], not `[[an example]]` nor\n```\ndomain = [['user', '=', False]]\n```"
    linked(owner.pk, [_fact(owner, project, "reference", written)])
    report = recall.health(owner, None, "ponistra")
    assert [each["link"] for each in report["issues"] if each["issue"] == "unresolved_link"] == [
        "nowhere"
    ]
    assert report["records"] == 4 and report["skills"] == 1
    assert {issue["issue"] for issue in report["issues"]} == {
        "same_hook",
        "same_skill",
        "missing_hook",
        "unresolved_link",
    }
    assert recall.health(owner, None, "general")["records"] == 0
    assert not published.ranked(project.records.all())[0].uses.exists()


def test_rules_over_their_budget_are_refused_and_never_cut(owner, scopes):
    _, project = scopes
    _rule(owner, project, "long", "riječ " * 7000)

    with pytest.raises(published.OverBudget) as over:
        published.targets(owner, project)

    assert over.value.layer == "project" and over.value.tokens > over.value.most


def test_rules_stand_under_the_tier_of_their_priority_once_they_fall_into_more_than_one(
    owner, scopes
):
    _, project = scopes
    _rule(owner, project, "tests", "Pokreni testove.")
    alone = published.rules(published.ranked(Record.objects.all()), "project", "claude")
    assert "###" not in alone

    _rule(owner, project, "production", "Ne piši u produkciju bez pitanja.", priority=100)
    _rule(owner, project, "language", "Odgovaraj na hrvatskom.", priority=50)
    text = published.rules(published.ranked(Record.objects.all()), "project", "claude")
    assert [line for line in text.splitlines() if line.startswith(("###", "- "))] == [
        "### Hard limits",
        "- Ne piši u produkciju bez pitanja.",
        "### Working rules",
        "- Odgovaraj na hrvatskom.",
        "### Further rules",
        "- Pokreni testove.",
    ]


def test_links_resolve_published_skills_and_qualified_names_only_for_their_reader(owner, scopes):
    host, project = scopes
    _rule(owner, project, "gate", "Run checks", load="topic")
    _fact(owner, host, "log", "Local log")
    _fact(owner, host, "private", "Restricted", sensitivity="secret")
    _fact(owner, project, "log", "Another log")
    source = _fact(owner, project, "links", "[[memory-gate]] [[docker/log]] [[private]]")
    linked(owner.pk, [source])
    read = recall.read(owner, None, "ponistra", "links")
    assert {link["name"]: link["to"] for link in read["links"]} == {
        "memory-gate": "ponistra/gate",
        "docker/log": "docker/log",
        "private": None,
    }
    assert recall.health(owner, None, "ponistra")["issues"] == [
        {"record": "ponistra/links", "issue": "unresolved_link", "link": "private"}
    ]


def test_the_index_takes_what_its_budget_holds_and_counts_the_rest(owner, scopes):
    _, project = scopes
    for number in range(40):
        _fact(owner, project, f"fact-{number:02}", f"činjenica broj {number} " + "x" * 60)

    shown = published.index(published.ranked(project.records.all()), "claude", 300)

    assert published.tokens_of(shown) <= 320
    assert "more, found with the `memory_search` tool" in shown


def test_the_plan_names_its_board_and_copies_nothing_of_it(api, upload, owner, scopes):
    _, project = scopes
    node = board(api, upload)
    project.plan_id = node
    project.save()
    BoardEntry.objects.create(
        node_id=node, collection="meta", key="status", data={"summary": "Prod 1.0.1"}
    )
    BoardEntry.objects.create(
        node_id=node, collection="steps", key="MB-3", data={"ref": "MB3", "title": "Izdavanje"}
    )
    BoardEntry.objects.create(
        node_id=node, collection="decisions", key="mb4", data={"open": True, "title": "Pravila?"}
    )

    shown = published.plan(owner, project)

    assert shown.startswith("## Plan\n\n")
    assert "`read_board_data`, `meta/status`" in shown
    for copied in ("Prod 1.0.1", "Izdavanje", "Pravila?"):
        assert copied not in shown


def test_files_are_written_only_where_git_ignores_the_local_ones_and_only_when_changed(
    owner, scopes, files
):
    _, project = scopes
    _rule(owner, project, "licences", "Permisivne licence.", sensitivity="public")

    assert published.published(owner, project) == [
        f"{FOLDER}/{name}"
        for name in (
            "CLAUDE.md",
            "AGENTS.md",
            "CLAUDE.local.md",
            "AGENTS.override.md",
            ".agents/rules/memory.md",
        )
    ]
    assert "Permisivne" in files.files[(FOLDER, "CLAUDE.md")]
    assert published.published(owner, project) == []

    _rule(owner, project, "deploy", "Izdanje kroz release.sh.")
    assert published.published(owner, project) == [
        f"{FOLDER}/CLAUDE.local.md",
        f"{FOLDER}/AGENTS.override.md",
        f"{FOLDER}/.agents/rules/memory.md",
    ]

    files.files[(FOLDER, ".gitignore")] = "CLAUDE.local.md\n"
    with pytest.raises(Refused, match="not_ignored: AGENTS.override.md"):
        published.published(owner, project)
    project.published = False
    with pytest.raises(Refused, match="not_published"):
        published.published(owner, project)


def test_an_agent_writes_facts_anywhere_but_over_what_the_files_still_keep(owner, scopes, files):
    host, project = scopes
    _imported(_fact(owner, host, "host-zfs", "snimke"))

    for scope, name, error in (
        ("docker", "host-zfs", "kept_in_files"),
        ("nema", "x", "no_scope"),
        ("ponistra", "Project_MB", "invalid_record_name"),
    ):
        with pytest.raises(Refused, match=error):
            _written(owner, scope, name, "tijelo", "kuka")
    assert "published" not in _written(owner, "docker", "host-new", "new", "new hook")

    done = _written(
        owner, "ponistra", "project-mb", "MB in the database", "MB database memory", step="MB-3"
    )
    assert done["name"] == "project-mb" and f"{FOLDER}/CLAUDE.local.md" in done["published"]
    record = Record.objects.get(name="project-mb")
    assert (record.grade, record.step, record.scope) == ("fact", "MB-3", project)
    assert (record.origin, record.said_on) == ("agent", timezone.localdate())
    with pytest.raises(Refused, match="alike: project-mb"):
        _written(owner, "ponistra", "project-mb2", "x", "MB database memory")

    _written(
        owner,
        "ponistra",
        "project-mb2",
        "Publisher",
        "Database memory publisher",
        new=True,
        replaces="project-mb",
    )
    record.refresh_from_db()
    assert record.replaced_by.name == "project-mb2"
    assert list(Revision.objects.filter(record=record).values_list("by", "reason")) == [
        ("Claude", ""),
        ("Claude", "replaced by project-mb2"),
    ]
    assert "project-mb`" not in files.files[(FOLDER, "CLAUDE.local.md")]


def test_an_agent_finds_records_by_their_words_and_reads_one_whole(owner, scopes):
    _, project = scopes
    gate = _fact(owner, project, "project-gate", "vrata prije pusha")
    gate.body = "Push čeka statiku i odabrane testove; preglednik ide u pozadini. [[project-mb]]"
    gate.save()
    _fact(owner, project, "project-mb", "memorija u bazi")
    _fact(owner, project, "project-secret", "tajna vrata", sensitivity="secret")
    gate.refresh_from_db()
    linked(owner.pk, [gate])

    found = recall.found(owner, None, "testovi preglednik", "ponistra", 10)

    assert [hit["name"] for hit in found] == ["project-gate"]
    assert "<b>" in found[0]["passage"]
    assert [hit["name"] for hit in recall.found(owner, None, "vrata", None, 10)] == ["project-gate"]
    read = recall.read(owner, None, "ponistra", "project-gate")
    assert read["links"] == [{"name": "project-mb", "to": "ponistra/project-mb"}]
    with pytest.raises(Refused, match="no_record"):
        recall.read(owner, None, "ponistra", "project-secret")


def test_what_agents_find_and_read_rises_within_its_grade_and_the_unread_shows(owner, scopes):
    _, project = scopes
    gate = _fact(owner, project, "project-gate", "vrata prije pusha", priority=0)
    _fact(owner, project, "project-alpha", "alfa")
    pinned = _fact(owner, project, "project-pinned", "pribadača", priority=1)
    Record.objects.update(verified_on=timezone.localdate())

    assert [each["name"] for each in recall.listed(owner, "ponistra")["records"]] == [
        "project-pinned",
        "project-alpha",
        "project-gate",
    ]
    recall.found(owner, None, "vrata", "ponistra", 10)
    recall.read(owner, None, "ponistra", "project-gate")
    recall.read(owner, None, "ponistra", "project-gate")

    shown = recall.listed(owner, "ponistra")["records"]
    assert [each["name"] for each in shown] == ["project-pinned", "project-gate", "project-alpha"]
    today = timezone.localdate().isoformat()
    assert shown[1]["use"] == {"served": 1, "fetched": 2, "last": today}
    assert shown[2]["use"] == {"served": 0, "fetched": 0, "last": None}
    assert gate.uses.count() == 1 and not pinned.uses.exists()

    gate.uses.update(day=timezone.localdate() - timedelta(100))
    shown = recall.listed(owner, "ponistra")["records"]
    assert [each["name"] for each in shown][1:] == ["project-alpha", "project-gate"]
    assert shown[2]["use"]["served"] == 0 and shown[2]["use"]["last"] is not None


def test_the_prompt_holds_every_layer_within_its_budget(owner, scopes):
    host, project = scopes
    _rule(owner, None, "instructions", "Hrvatski.", kind="instructions")
    _rule(owner, host, "zfs", "Snimke.")
    _rule(owner, project, "deploy", "release.sh")
    for number in range(30):
        _fact(owner, project, f"fact-{number:02}", "x" * 80)

    done = recall.prompted(owner, None, "ponistra", "claude", 400)

    assert done["tokens"] <= 400
    assert all(part in done["prompt"] for part in ("Hrvatski", "Snimke", "release.sh", "more"))
    with pytest.raises(Refused, match="over_budget"):
        recall.prompted(owner, None, "ponistra", "claude", 20)
    with pytest.raises(Refused, match="invalid_tool"):
        recall.prompted(owner, None, "ponistra", "gemini", 400)


def test_the_owner_previews_what_a_scope_would_publish(api, owner, scopes, client):
    _, project = scopes
    _rule(owner, project, "licences", "Permisivne licence.", sensitivity="public")

    shown = api.get("/api/memory/published?scope=ponistra").json()
    assert (shown["scope"], shown["published"]) == ("ponistra", True)
    assert [file["path"] for file in shown["files"]][:2] == ["CLAUDE.md", "AGENTS.md"]
    assert all(file["tokens"] == published.tokens_of(file["text"]) for file in shown["files"])
    prompt = api.get("/api/memory/prompt?scope=ponistra&tool=codex&budget=500").json()
    assert "Permisivne" in prompt["prompt"]
    assert api.get("/api/memory/prompt?scope=ponistra&budget=x").status_code == 400
    owner.email = "drugi@example.com"
    owner.save()
    assert api.get("/api/memory/published?scope=ponistra").status_code == 403


def test_a_rule_reaches_the_agent_by_its_hook_its_topic_or_when_asked(owner, scopes, files):
    host, project = scopes
    _rule(owner, project, "jezik", "Odgovaraj na hrvatskom.")
    deploy = _rule(owner, project, "deploy", "x", load="topic", why="Produkcija.")
    deploy.hook, deploy.body = "Kad se izdaje: release.sh pa update.", "Koraci izdanja: {{ask}}."
    deploy.save()
    _rule(owner, host, "Railway logs", "Kad se čita Railway: samo rep.", load="topic")
    _rule(owner, None, "povijest-zfs", "Zašto ZFS snimke svakih 30 min.", load="demand")
    times = _rule(owner, None, "vrijeme", "Sva vremena u CET/CEST.")
    times.body = "Logovi, baza i git rade u UTC; pretvori prije pisanja."
    times.save()

    texts = _texts(owner, project)

    local = texts["CLAUDE.local.md"]
    assert "- Odgovaraj na hrvatskom.\n" in local
    assert "release.sh" not in local and "Koraci izdanja" not in texts["AGENTS.override.md"]
    assert "- `general/povijest-zfs` — Zašto ZFS" in texts["AGENTS.override.md"]
    assert "- Sva vremena u CET/CEST. `[general/vrijeme]`" in texts["AGENTS.override.md"]
    claude = texts[".claude/skills/memory-deploy/SKILL.md"]
    assert claude.startswith(
        '---\nname: memory-deploy\ndescription: "Kad se izdaje: release.sh pa update."\n---\n'
    )
    assert "Koraci izdanja: `AskUserQuestion`." in claude and "**Why:** Produkcija." in claude
    assert "a question at the end" in texts[".agents/skills/memory-deploy/SKILL.md"]
    assert ".claude/skills/memory-railway-logs/SKILL.md" in texts
    prompt = recall.prompted(owner, None, "ponistra", "codex", 2000)["prompt"]
    assert "## Rules by topic" in prompt and "`ponistra/deploy` — Kad se izdaje" in prompt

    written = published.published(owner, project)
    assert f"{FOLDER}/.agents/skills/memory-railway-logs/SKILL.md" in written
    deploy.load = "always"
    deploy.save()
    assert published.published(owner, project) == [
        f"{FOLDER}/CLAUDE.local.md",
        f"{FOLDER}/AGENTS.override.md",
        f"{FOLDER}/.agents/rules/memory.md",
        f"{FOLDER}/.claude/skills/memory-deploy",
        f"{FOLDER}/.agents/skills/memory-deploy",
    ]
    assert (FOLDER, ".claude/skills/memory-deploy/SKILL.md") not in files.files
    assert (FOLDER, ".claude/skills/memory-railway-logs/SKILL.md") in files.files


def test_a_rule_an_agent_writes_waits_for_the_owner_and_is_taken_back_as_it_came(
    owner, scopes, files, django_capture_on_commit_callbacks
):
    _, project = scopes
    asked = _written(
        owner,
        "ponistra",
        "deploy",
        "Release steps.",
        "Run release.sh before updating.",
        "rule",
        load="topic",
        reason="Ponavlja se u svakoj sesiji.",
        origin="owner",
        cause="incident izdanja",
    )
    proposal = ledger.Proposal.objects.get(pk=asked["proposal"])
    assert (proposal.store, proposal.file, proposal.kind, proposal.state) == (
        "ponistra",
        "deploy",
        "record",
        "open",
    )
    assert not Record.objects.filter(name="deploy").exists()
    assert "load: topic" in proposal.after and proposal.before == ""
    head = proposal.after.splitlines()[0]
    assert "origin" not in head and "cause: incident izdanja" in head
    assert ledger.shown(proposal)["creates"] is True
    with pytest.raises(Refused, match="invalid_reason"):
        _written(owner, "general", "x", "y", "z", "rule")

    ledger.synced({"stores": [], "proposals": []})
    proposal.refresh_from_db()
    assert proposal.state == "open"

    with django_capture_on_commit_callbacks(execute=True):
        assert ledger.decided(proposal.pk, True).state == "applied"
    record = Record.objects.get(name="deploy")
    assert (record.grade, record.load, record.scope) == ("rule", "topic", project)
    assert (record.origin, record.cause) == ("owner", "incident izdanja")
    assert record.revisions.get().proposal == proposal
    assert (FOLDER, ".claude/skills/memory-deploy/SKILL.md") in files.files

    with django_capture_on_commit_callbacks(execute=True):
        ledger.reverted(proposal.pk)
    assert not Record.objects.filter(name="deploy").exists()
    assert (FOLDER, ".claude/skills/memory-deploy/SKILL.md") not in files.files


def test_a_proposal_over_a_record_that_moved_on_goes_stale_and_a_removal_waits_too(owner, scopes):
    _, project = scopes
    rule = _rule(owner, project, "jezik", "Odgovaraj na hrvatskom.")
    changed = _written(
        owner, "ponistra", "jezik", "Croatian.", "Use Croatian only.", "rule", reason="r"
    )["proposal"]
    removal = recall.taken_away(owner, "Claude", "ponistra", "jezik", "Zastarjelo.")["proposal"]
    rule.hook = "Odgovaraj na hrvatskom jeziku."
    rule.save()

    assert ledger.decided(changed, False).state == "rejected"
    assert ledger.decided(removal, True).state == "stale"
    rule.refresh_from_db()

    again = recall.taken_away(owner, "Claude", "ponistra", "jezik", "Zastarjelo.")["proposal"]
    assert ledger.decided(again, True).state == "applied"
    assert not Record.objects.filter(name="jezik").exists()
    ledger.reverted(again)
    restored = Record.objects.get(name="jezik")
    assert (restored.hook, restored.grade) == ("Odgovaraj na hrvatskom jeziku.", "rule")


def test_a_fact_is_removed_at_once_unless_the_files_still_keep_it(owner, scopes, files):
    host, project = scopes
    _fact(owner, project, "project-old", "staro")
    _imported(_fact(owner, host, "host-old", "staro"))

    done = recall.taken_away(owner, "Claude", "ponistra", "project-old", "Zastarjelo.")
    assert done["scope"] == "ponistra" and "published" in done
    assert not Record.objects.filter(name="project-old").exists()
    assert Revision.objects.filter(after__isnull=True, by="Claude").count() == 1
    with pytest.raises(Refused, match="kept_in_files"):
        recall.taken_away(owner, "Claude", "docker", "host-old", "Zastarjelo.")


def test_a_project_without_a_folder_switches_on_writing_nothing(owner, files):
    retired = Scope.objects.create(
        owner=owner, key="porat", kind=Scope.Kind.PROJECT, folder="", archived=True
    )
    held = _imported(_fact(owner, retired, "project-old", "staro"))

    assert recall.switched(owner, "porat", True) == {
        "scope": "porat",
        "published": True,
        "written": [],
    }
    retired.refresh_from_db()
    assert not entry.held_by_files(held, retired)
    assert not [where for where in files.files if where[0] == ""]


def test_a_project_begun_since_has_its_scope_from_the_workspaces_folders(owner, scopes, files):
    host, _ = scopes
    files.projects += [
        {"name": "public-gate", "path": "/mnt/docker/_tools/public-gate"},
        {"name": "dida-remote", "path": "/mnt/docker/dida-remote/"},
    ]

    _written(owner, "dida-remote", "remote-port", "8443", "Port 8443")
    assert Record.objects.get(name="remote-port").scope.key == "dida-remote"
    listed = [(scope["key"], scope["kind"], scope["folder"]) for scope in recall.scopes(owner)]

    assert listed == [
        ("general", "general", ""),
        ("docker", "host", "/mnt/docker"),
        ("dida-remote", "project", "/mnt/docker/dida-remote"),
        ("ponistra", "project", FOLDER),
        ("public-gate", "project", "/mnt/docker/_tools/public-gate"),
    ]
    made = Scope.objects.get(key="public-gate")
    assert (made.host, made.published, made.archived) == (host, False, False)
    with pytest.raises(Refused, match="no_scope"):
        _written(owner, "nema", "x", "tijelo", "kuka")


def test_a_scope_publishes_once_switched_on_and_only_when_taken_apart(owner, scopes, files):
    _, project = scopes
    project.published = False
    project.save()
    whole = _imported(_rule(owner, None, "instructions", "Cijele upute.", kind="instructions"))
    _rule(owner, None, "croatian", "Odgovaraj na hrvatskom.", why="Ivo čita hrvatski.")
    _imported(_fact(owner, None, "hosts", "dev i mlaka"))

    with pytest.raises(Refused, match="not_decomposed"):
        recall.switched(owner, "general", True)
    assert entry.held_by_files(whole, None)

    whole.replaced_by = Record.objects.get(name="croatian")
    whole.save()
    done = recall.switched(owner, "general", True)
    assert done["written"] == ["global/CLAUDE.md", "global/AGENTS.md"]
    assert "Odgovaraj na hrvatskom" in files.files[("global", "CLAUDE.md")]
    assert "`AskUserQuestion`" not in files.files[("global", "AGENTS.md")]
    assert recall.scopes(owner)[0]["published"] and not entry.held_by_files(whole, None)
    assert "published" in _written(
        owner, "general", "hosts", "`dev`, `mlaka`", "Hosts dev and mlaka", new=True
    )

    done = recall.switched(owner, "ponistra", True)
    assert f"{FOLDER}/CLAUDE.local.md" in done["written"]
    settings = files.files[(FOLDER, ".claude/settings.local.json")]
    assert '"autoMemoryEnabled": false' in settings

    files.files[(FOLDER, ".claude/settings.local.json")] = settings.replace(
        "{", '{\n  "permissions": {},', 1
    )
    assert recall.switched(owner, "ponistra", False) == {
        "scope": "ponistra",
        "published": False,
        "written": [],
    }
    assert files.files[(FOLDER, ".claude/settings.local.json")] == '{\n  "permissions": {}\n}\n'
    project.refresh_from_db()
    assert not project.published


def test_the_skills_of_everything_stand_in_each_engines_home_and_keep_the_owners_own(
    owner, scopes, files
):
    _, project = scopes
    General.objects.create(owner=owner, published=True)
    plan = _rule(owner, None, "plan", "Plan aplikacije; pitaj {{ask}}.", load="topic", kind="skill")
    plan.body, plan.files = (
        "# Plan\n\nPitaj {{ask}}.",
        {"page.html": "<p>{{ask}}</p>\n", "a.md": "{{ask}}"},
    )
    plan.save()
    _rule(owner, None, "vrijeme", "Kad se piše vrijeme: CET.", load="topic", why="Ivo je u CET.")
    taken = _rule(owner, None, "objedini", "Završetak kruga.", load="topic", kind="skill")
    own = "---\nname: objedini\n---\nIvin tekst.\n"
    files.files[("home", ".claude/skills/objedini/SKILL.md")] = own
    files.files[("home", ".agents/skills/objedini/SKILL.md")] = own + "drugi"
    Imported.objects.create(
        owner=owner,
        store="home",
        file=".claude/skills/objedini/SKILL.md",
        record=taken,
        hash=published.folder_hash({"SKILL.md": hash_of(own)}),
        bytes=len(own),
    )
    files.files[("home", ".claude/skills/stara/SKILL.md")] = (
        "---\nname: stara\n---\n<!-- Published from the memory in Ponistra; -->\n"
    )
    files.files[("home", ".claude/skills/moja/SKILL.md")] = "---\nname: moja\n---\nMoja.\n"

    with pytest.raises(Refused, match="skills_kept: .agents/skills/objedini$"):
        published.published(owner, None)

    home = {path: text for (store, path), text in files.files.items() if store == "home"}
    claude = home[".claude/skills/plan/SKILL.md"]
    assert claude.startswith(
        '---\nname: plan\ndescription: "Plan aplikacije; pitaj `AskUserQuestion`."'
    )
    assert "# Plan\n\nPitaj `AskUserQuestion`." in claude
    assert home[".claude/skills/plan/page.html"] == "<p>{{ask}}</p>\n"
    assert home[".claude/skills/plan/a.md"] == "`AskUserQuestion`"
    for root in (".agents/skills", ".gemini/config/skills"):
        assert "Pitaj a question at the end of the reply." in home[f"{root}/plan/SKILL.md"]
        assert home[f"{root}/memory-vrijeme/SKILL.md"].startswith("---\nname: memory-vrijeme\n")
    assert "Završetak kruga" in home[".claude/skills/objedini/SKILL.md"]
    assert home[".agents/skills/objedini/SKILL.md"] == own + "drugi"
    assert "Završetak kruga" in home[".gemini/config/skills/objedini/SKILL.md"]
    assert ".claude/skills/stara/SKILL.md" not in home
    assert home[".claude/skills/moja/SKILL.md"] == "---\nname: moja\n---\nMoja.\n"
    assert not any("skills/" in path and "plan" in path for path in _texts(owner, project))

    del files.files[("home", ".agents/skills/objedini/SKILL.md")]
    plan.files = {"page.html": "<p>novo</p>\n"}
    plan.save()
    assert set(published.published(owner, None)) == {
        "~/.claude/skills/plan/page.html",
        "~/.agents/skills/plan/page.html",
        "~/.gemini/config/skills/plan/page.html",
        "~/.agents/skills/objedini/SKILL.md",
        "~/.claude/skills/plan/a.md",
        "~/.agents/skills/plan/a.md",
        "~/.gemini/config/skills/plan/a.md",
    }
    assert ("home", ".claude/skills/plan/a.md") not in files.files
    skills = recall.skills(owner, None, "ponistra")
    assert sorted((each["scope"], each["name"], each["files"]) for each in skills) == [
        ("general", "objedini", []),
        ("general", "plan", ["page.html"]),
        ("general", "vrijeme", []),
    ]
    read = recall.read(owner, None, "general", "plan")
    assert read["files"] == [{"path": "page.html", "bytes": 12}]
    assert recall.read(owner, None, "general", "plan", "page.html")["text"] == "<p>novo</p>\n"
    with pytest.raises(Refused, match="no_file"):
        recall.read(owner, None, "general", "plan", "nema.html")


def test_the_skills_of_everything_go_into_the_roots_the_workspace_names_in_their_words(
    owner, files
):
    General.objects.create(owner=owner, published=True)
    _rule(owner, None, "plan", "Plan; pitaj {{ask}}.", load="topic", kind="skill")
    files.roots = [
        {"root": ".claude/skills", "words": "claude"},
        {"root": ".novi/skills", "words": "codex"},
    ]
    assert set(published.published(owner, None)) >= {
        "~/.claude/skills/plan/SKILL.md",
        "~/.novi/skills/plan/SKILL.md",
    }
    assert "a question at the end" in files.files[("home", ".novi/skills/plan/SKILL.md")]
    assert ("home", ".agents/skills/plan/SKILL.md") not in files.files

    files.roots = None
    with pytest.raises(Refused, match="workspace_outdated"):
        published.published(owner, None)
