from datetime import date
from functools import partial
from io import StringIO
from urllib.parse import parse_qs, urlsplit

import httpx2
import pytest
from django.core.management import CommandError, call_command

from apps.memory import importing, ledger
from apps.memory.models import General, Imported, Link, Record, Revision, Scope
from apps.memory.records import ranked, standing
from apps.memory.tests.workspace import HOME_ROOTS, skills_of

pytestmark = pytest.mark.django_db

ROOT = "/mnt/docker"
PONISTRA = "-mnt-docker-ponistra"
DOCKER = "-mnt-docker"
DEV = "-mnt-docker-_proxmox-dev"
GONE = "-mnt-docker-porat"
MEM = (
    "---\n"
    "name: project-mem\n"
    'description: "MEM1–MEM6 na produ"\n'
    "metadata:\n"
    "  node_type: memory\n"
    "  type: project\n"
    "  originSessionId: 0542f9d9-fa7a-4713-9fc6-f60b57453a29\n"
    "  modified: 2026-11-12T23:49:42.868Z\n"
    "---\n\n"
    "MEM na produ; vidi [[feedback-subscription-over-api]], [[project_gate]] i [[nema-ga]].\n"
)
FEEDBACK = (
    "---\nname: feedback-subscription-over-api\n"
    "description: pretplata\ntype: feedback\n---\nTekst.\n"
)
GATE = "---\nname: project-gate\ndescription: vrata\nmetadata:\n  type: project\n---\nVrata.\n"
BARE = "Pregled koda bez frontmattera.\n\nDrugi odlomak [[host-rule]].\n"
INDEX = "# Memory Index\n\n- [project-mem](project_mem.md) — MEM\n"
HOST = "---\nname: host-rule\ndescription: domaćin\ntype: reference\n---\nZFS.\n"


class Workspace:
    """The workspace as it answers an import: each store's files, the global instructions and the
    `CLAUDE.md` of each project folder."""

    def __init__(self):
        self.files = {
            (PONISTRA, "project_mem.md"): MEM,
            (PONISTRA, "feedback_subscription_over_api.md"): FEEDBACK,
            (PONISTRA, "project_gate.md"): GATE,
            (PONISTRA, "code_review_2026-10-05.md"): BARE,
            (PONISTRA, "MEMORY.md"): INDEX,
            (DOCKER, "host_rule.md"): HOST,
            (DEV, "reference_zfs.md"): HOST.replace("host-rule", "zfs"),
            (GONE, "project_porat.md"): GATE.replace("project-gate", "project-porat"),
            ("global", "CLAUDE.md"): "# Global\n\nHrvatski.\n",
        }
        self.folders = {ROOT: "# Docker host\n", f"{ROOT}/ponistra": "# PONISTRA\n\nPravila.\n"}

    def listed(self) -> dict:
        stores = []
        for store, folder in (
            (PONISTRA, f"{ROOT}/ponistra"),
            (DOCKER, ROOT),
            (DEV, None),
            (GONE, None),
            ("-home-bacinac", None),
        ):
            mine = {file: text for (each, file), text in self.files.items() if each == store}
            files = {file: text for file, text in mine.items() if file != "MEMORY.md"}
            hashes = {file: ledger.hash_of(text) for file, text in files.items()}
            hashes["MEMORY.md"] = ledger.hash_of(mine.get("MEMORY.md"))
            stores.append(
                {
                    "store": store,
                    "folder": folder,
                    "files": len(files),
                    "bytes": sum(len(text.encode()) for text in files.values()),
                    "hashes": hashes,
                }
            )
        return {"root": ROOT, "stores": stores, "proposals": [], "global": {"hash": ""}}

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        path = urlsplit(str(request.url)).path.removeprefix("/ponistra/")
        asked = {key: values[0] for key, values in parse_qs(request.url.query.decode()).items()}
        if path == "memory":
            return httpx2.Response(200, json=self.listed())
        if path == "memory/file":
            text = self.files.get((asked["store"], asked["file"]))
            return httpx2.Response(200, json={"text": text, "hash": ledger.hash_of(text)})
        if path == "memory/skills":
            return httpx2.Response(200, json={"roots": HOME_ROOTS, "skills": skills_of(self.files)})
        if path == "files/read":
            text = self.folders.get(asked["folder"])
            if text is None:
                return httpx2.Response(404, json={"error": "not_found"})
            return httpx2.Response(200, json={"kind": "text", "text": text})
        return httpx2.Response(404, json={"error": "not_found"})


@pytest.fixture
def workspace(settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    held = Workspace()
    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(held)),
    )
    return held


@pytest.fixture
def owner(django_user_model, settings):
    user = django_user_model.objects.create_user(email="ivo@example.com", password="x")
    settings.WORKSPACE = user.email
    return user


def _record(owner, scope, name) -> Record:
    return Record.objects.get(owner=owner, scope__key=scope, name=name)


def test_each_file_becomes_one_record_that_gives_it_back_to_the_byte(owner, workspace):
    done = importing.imported(owner.pk)

    assert done["added"] == len(workspace.files) + len(workspace.folders)
    for row in done["stores"]:
        assert (row["records"], row["kept"], row["differ"]) == (row["files"], row["bytes"], [])
    assert {row["store"] for row in done["stores"]} == {
        "global",
        PONISTRA,
        DOCKER,
        DEV,
        GONE,
        ROOT,
        f"{ROOT}/ponistra",
    }
    mem = _record(owner, "ponistra", "project-mem")
    assert (mem.grade, mem.kind, mem.hook, mem.session, mem.verified_on) == (
        Record.Grade.FACT,
        "reference",
        "MEM1–MEM6 na produ",
        "0542f9d9-fa7a-4713-9fc6-f60b57453a29",
        date(2026, 11, 13),
    )
    assert mem.imported.front + mem.body == MEM
    bare = _record(owner, "ponistra", "code_review_2026-10-05")
    assert (bare.kind, bare.body, bare.imported.front) == ("reference", BARE, "")
    assert _record(owner, "ponistra", "memory-index").kind == "index"
    rules = Record.objects.filter(grade=Record.Grade.RULE, name="instructions")
    assert {(rule.scope.key if rule.scope else None, rule.body) for rule in rules} == {
        (None, "# Global\n\nHrvatski.\n"),
        ("docker", "# Docker host\n"),
        ("ponistra", "# PONISTRA\n\nPravila.\n"),
    }
    assert Revision.objects.filter(by="import", before__isnull=True).count() == done["added"]


def test_a_store_holds_for_a_host_or_a_project_by_a_key_of_its_own(owner, workspace):
    importing.imported(owner.pk)

    scopes = {
        scope.key: (scope.kind, scope.folder, scope.archived)
        for scope in Scope.objects.filter(owner=owner)
    }
    assert scopes == {
        "ponistra": ("project", f"{ROOT}/ponistra", False),
        "docker": ("host", ROOT, False),
        "dev": ("host", "", False),
        "porat": ("project", "", True),
    }


def test_links_reach_a_record_by_name_or_file_stem_and_keep_a_missing_name(owner, workspace):
    importing.imported(owner.pk)

    mem = _record(owner, "ponistra", "project-mem")
    found = {link.name: link.target for link in Link.objects.filter(source=mem)}
    assert found == {
        "feedback-subscription-over-api": _record(
            owner, "ponistra", "feedback-subscription-over-api"
        ),
        "project_gate": _record(owner, "ponistra", "project-gate"),
        "nema-ga": None,
    }
    [elsewhere] = Link.objects.filter(source__name="code_review_2026-10-05")
    assert elsewhere.target == _record(owner, "docker", "host-rule")


def test_an_import_again_writes_only_what_changed_and_removes_what_is_gone(owner, workspace):
    importing.imported(owner.pk)
    workspace.files[(PONISTRA, "project_gate.md")] = GATE.replace("Vrata.", "Vrata, nova.")
    del workspace.files[(PONISTRA, "feedback_subscription_over_api.md")]
    workspace.files[(PONISTRA, "feedback_nova.md")] = FEEDBACK

    done = importing.imported(owner.pk)

    assert (done["added"], done["changed"], done["gone"]) == (1, 1, 1)
    assert all(not row["differ"] and row["files"] == row["records"] for row in done["stores"])
    gate = _record(owner, "ponistra", "project-gate")
    [change] = Revision.objects.filter(record=gate).exclude(before__isnull=True)
    assert (change.before["body"], change.after["body"]) == ("Vrata.\n", "Vrata, nova.\n")
    gone = Revision.objects.get(after__isnull=True)
    assert (gone.record, gone.before["name"]) == (None, "feedback-subscription-over-api")
    mem = _record(owner, "ponistra", "project-mem")
    link = Link.objects.get(source=mem, name="feedback-subscription-over-api")
    assert link.target == Imported.objects.get(file="feedback_nova.md").record


def test_a_published_scope_whose_store_is_emptied_keeps_its_records(owner, workspace):
    importing.imported(owner.pk)
    Scope.objects.filter(owner=owner, key="ponistra").update(published=True)
    held = set(
        Record.objects.filter(owner=owner, scope__key="ponistra").values_list("pk", flat=True)
    )
    for gone in [key for key in workspace.files if key[0] == PONISTRA]:
        del workspace.files[gone]

    done = importing.imported(owner.pk)

    assert done["gone"] == 0
    assert held and held == set(
        Record.objects.filter(owner=owner, scope__key="ponistra").values_list("pk", flat=True)
    )


def test_the_command_reports_each_store_against_its_files(owner, workspace):
    out = StringIO()
    call_command("import_memory", stdout=out)

    lines = out.getvalue().splitlines()
    assert lines[0] == "added 11, changed 0, unchanged 0, removed 0"
    assert all(line.startswith("ok ") for line in lines[1:-1])
    out = StringIO()
    call_command("import_memory", stdout=out)
    assert out.getvalue().splitlines()[0] == "added 0, changed 0, unchanged 11, removed 0"


def test_records_stand_by_priority_then_grade_then_the_day_last_found_true(owner):
    def made(name, **given):
        return Record.objects.create(owner=owner, name=name, grade=Record.Grade.FACT, **given)

    old = made("old", verified_on=date(2026, 1, 1))
    new = made("new", verified_on=date(2026, 11, 1))
    rule = Record.objects.create(
        owner=owner, name="rule", grade=Record.Grade.RULE, verified_on=date(2025, 1, 1)
    )
    pinned = made("pinned", priority=5, verified_on=date(2020, 1, 1))

    assert ranked([old, new, rule, pinned]) == [pinned, rule, new, old]
    assert standing(pinned) == {"priority": 5, "grade": 1, "used": 0, "seen": "2020-01-01"}
    assert standing(old, 5)["used"] == 3


def test_frontmatter_is_read_line_by_line_as_its_writers_wrote_it():
    text = (
        "---\n"
        "name: reference-ci\n"
        'description: "Ivo 5 October 2026: test locally; „Loading" ostaje"\n'
        "metadata:\n"
        "  type: reference\n"
        "---\n"
        "Tijelo.\n"
    )
    front, said, body = importing.parsed(text)

    assert front + body == text
    assert said == {
        "name": "reference-ci",
        "description": 'Ivo 5 October 2026: test locally; „Loading" ostaje',
        "type": "reference",
    }
    with pytest.raises(importing.ImportFailed):
        importing.parsed("---\nname: a\n  nastavak bez polja\n---\n")


def test_an_import_whose_records_differ_from_the_files_leaves_nothing(
    owner, workspace, monkeypatch
):
    real = importing.compared

    def wrong(owner_id, sources, skipped):
        rows = real(owner_id, sources, skipped)
        rows[0]["differ"] = ["CLAUDE.md"]
        return rows

    monkeypatch.setattr(importing, "compared", wrong)
    err = StringIO()
    with pytest.raises(CommandError, match="nothing was written"):
        call_command("import_memory", stdout=StringIO(), stderr=err)

    assert "differ CLAUDE.md" in err.getvalue()
    assert not Record.objects.exists() and not Scope.objects.exists()


PLAN = (
    "---\nname: plan\n"
    'description: Plan aplikacije na ploči — "plan", "ažuriraj plan".\n---\n\n'
    "# Plan\n\nPitaj {{ask}}; stranica je page.html.\n"
)


def test_the_owners_skills_become_records_with_their_files(owner, workspace):
    workspace.files |= {
        ("home", ".claude/skills/plan/SKILL.md"): PLAN,
        ("home", ".claude/skills/plan/page.html"): "<main>plan</main>\n",
        ("home", ".agents/skills/plan/SKILL.md"): PLAN.replace("Plan", "Drugi"),
        ("home", ".claude/skills/synced/abc/SKILL.md"): "nije vještina",
        ("home", ".agents/skills/memory-x/SKILL.md"): (
            "---\nname: memory-x\n---\n<!-- Published from the memory in Ponistra; -->\n"
        ),
    }

    done = importing.imported(owner.pk)

    plan = Record.objects.get(owner=owner, scope=None, name="plan")
    assert (plan.grade, plan.load, plan.kind, plan.origin) == ("rule", "topic", "skill", "import")
    assert plan.hook == 'Plan aplikacije na ploči — "plan", "ažuriraj plan".'
    assert plan.body == "\n# Plan\n\nPitaj {{ask}}; stranica je page.html.\n"
    assert plan.files == {"page.html": "<main>plan</main>\n"}
    [home] = [row for row in done["stores"] if row["store"] == "home"]
    assert (home["files"], home["records"], home["differ"]) == (2, 2, [])
    assert not Record.objects.filter(name__in=["synced", "memory-x"]).exists()
    assert importing.imported(owner.pk)["unchanged"] == done["added"]

    workspace.files[("home", ".claude/skills/plan/page.html")] = "<main>novo</main>\n"
    assert importing.imported(owner.pk)["changed"] == 1
    plan.refresh_from_db()
    assert plan.files == {"page.html": "<main>novo</main>\n"}

    del workspace.files[("home", ".claude/skills/plan/page.html")]
    del workspace.files[("home", ".claude/skills/plan/SKILL.md")]
    importing.imported(owner.pk)
    assert Record.objects.get(owner=owner, scope=None, name="plan").body.startswith("\n# Drugi")


def test_the_owners_own_skills_are_taken_while_the_general_memory_is_published(owner, workspace):
    General.objects.create(owner=owner, published=True)
    workspace.files |= {
        ("home", ".claude/skills/plan/SKILL.md"): PLAN,
        ("home", ".claude/skills/plan/page.html"): "<main>plan</main>\n",
        ("home", ".claude/skills/memory-x/SKILL.md"): (
            "---\nname: memory-x\n---\n<!-- Published from the memory in Ponistra; -->\n"
        ),
    }

    done = importing.imported(owner.pk)

    plan = Record.objects.get(owner=owner, scope=None, name="plan")
    assert (plan.kind, plan.load, plan.files) == (
        "skill",
        "topic",
        {"page.html": "<main>plan</main>\n"},
    )
    [home] = [row for row in done["stores"] if row["store"] == "home"]
    assert (home["files"], home["records"], home["differ"]) == (2, 2, [])
    assert not Record.objects.filter(name="instructions", scope=None).exists()

    workspace.files[("home", ".claude/skills/plan/SKILL.md")] = (
        "---\nname: plan\n---\n<!-- Published from the memory in Ponistra; -->\n"
    )
    del workspace.files[("home", ".claude/skills/plan/page.html")]
    importing.imported(owner.pk)
    plan.refresh_from_db()
    assert plan.files == {"page.html": "<main>plan</main>\n"}


def test_a_skill_holding_a_file_that_is_not_text_is_refused_by_name(owner, workspace):
    workspace.files |= {
        ("home", ".claude/skills/slike/SKILL.md"): PLAN.replace("name: plan", "name: slike"),
        ("home", ".claude/skills/slike/logo.png"): None,
    }

    with pytest.raises(importing.ImportFailed, match="slike holds files that are not text: logo"):
        importing.imported(owner.pk)
