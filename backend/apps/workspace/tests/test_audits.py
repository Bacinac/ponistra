import json
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.blobs.tests.uploads import uploaded
from apps.documents.models import BoardEntry
from apps.documents.tests.test_views import create
from apps.workspace import audits, kept
from apps.workspace.models import Account, Audit, Command, Kept, Limits, Spend, Transcript

pytestmark = pytest.mark.django_db

ULTRA, OTHER = "aaaa1111", "bbbb2222"
SESSION = "5f0c3c8e-0f3a-4c1e-9d6a-1b2c3d4e5f60"
MODELS = [
    {"name": "Opus 5.5", "value": "opus", "engine": "claude", "standard": True},
    {"name": "Fable 5.2", "value": "fable", "engine": "claude", "standard": False},
    {"name": "Gemini 4 Neon", "value": "gemini-4-neon", "engine": "antigravity"},
]


@pytest.fixture
def now():
    return timezone.now().replace(microsecond=0)


def windows(week, resets, fable=18):
    found = [{"kind": "week", "name": None, "percent": week, "resets": resets.isoformat()}]
    if fable is not None:
        found.append(
            {"kind": "model", "name": "Fable", "percent": fable, "resets": resets.isoformat()}
        )
    return found


def paced(now, key, resets, start, per_hour, hours=4, fable=18):
    """Measures of the account rising by `per_hour` points an hour while chats ran on it."""
    for hour in range(hours + 1):
        Limits.objects.create(
            account=key,
            at=now - timedelta(hours=hours - hour),
            active=True,
            windows=windows(start + per_hour * hour, resets, fable),
        )


def worked(now, project, output):
    transcript = Transcript.objects.create(
        namespace=f"-w-{project}", session=project, project=project
    )
    Spend.objects.create(
        transcript=transcript, hour=now - timedelta(hours=2), model="m", output=output
    )


def plan(api, name):
    page = uploaded(api, f"<!doctype html><html><body>{name}</body></html>".encode())["sha256"]
    return create(api, "file", f"Plan {name}", blob=page, extension="html")


def listed(*projects, chats=None):
    kept.keep(
        kept.PROJECTS,
        {
            "models": MODELS,
            "projects": [
                {
                    "name": name,
                    "path": f"/mnt/docker/{name}",
                    "chats": (chats or {}).get(name, []),
                    "rounds": [{"id": f"{name}-r"}] if name.endswith("!") else [],
                }
                for name in projects
            ],
        },
    )


@pytest.fixture
def ready(owner, workspace, now):
    """One account, 20 % of its week spent at a point an hour with a day to its reset: 56 points
    would be left; Ponistra and DIDA worked on this week, each with a plan."""
    Account.objects.create(key=ULTRA, standard=True)
    paced(now, ULTRA, now + timedelta(hours=24), 16, 1)
    workspace.plans = {}
    for name, output in (("ponistra", 900), ("dida", 300)):
        worked(now, name, output)
        workspace.plans[name] = plan(owner, name)
    listed("ponistra", "dida")
    workspace.answer = (200, {"state": "sent", "session": SESSION})
    return workspace


def posted(workspace):
    return [json.loads(each.content) for each in workspace.asked if each.method == "POST"]


def test_what_the_week_would_leave_unspent_starts_an_audit_on_fable(ready, now):
    audits.considered()
    command = Command.objects.get()
    assert (command.kind, command.folder, command.auto) == ("chat", "/mnt/docker/ponistra", True)
    assert posted(ready) == [
        {
            "id": command.pk,
            "kind": "chat",
            "auto": True,
            "folder": "/mnt/docker/ponistra",
            "text": audits.PROMPT,
            "model": "fable",
        }
    ]
    audit = Audit.objects.get()
    assert (audit.account, audit.project, audit.model) == (ULTRA, "ponistra", "fable")
    # 20 % spent and 56 points the regular work would not take: stopped at 76 %.
    assert audit.stop == pytest.approx(76, abs=0.01)
    assert command.session == SESSION
    # One at a time.
    audits.considered()
    assert Command.objects.count() == 1


def test_no_audit_where_the_regular_work_would_spend_the_week(ready, now):
    Limits.objects.all().delete()
    # 80 points left, 90 hours to the reset at a point an hour.
    paced(now, ULTRA, now + timedelta(hours=90), 16, 1)
    audits.considered()
    assert not Command.objects.exists()


def test_no_audit_below_what_one_costs_or_while_the_pace_is_not_known(ready, now):
    Limits.objects.all().delete()
    # 80 points left and 79.5 taken by the regular work: less than an audit costs.
    paced(now, ULTRA, now + timedelta(hours=79.5), 16, 1)
    audits.considered()
    Limits.objects.all().delete()
    paced(now, ULTRA, now + timedelta(hours=24), 19, 0.1)
    audits.considered()
    assert not Command.objects.exists()


def test_no_audit_while_chats_run_on_another_account_or_its_own_is_switched_off(ready, now):
    Account.objects.create(key=OTHER)
    Account.objects.filter(key=ULTRA).update(off=True)
    paced(now, OTHER, now + timedelta(hours=100), 0, 1)
    Limits.objects.filter(account=ULTRA).update(active=False)
    audits.considered()
    # Chats still run on the first, but the owner chose the other: they are moving there.
    Limits.objects.filter(account=OTHER).delete()
    Limits.objects.filter(account=ULTRA).update(active=True)
    audits.considered()
    assert not Command.objects.exists()


def test_opus_once_fables_share_of_the_week_is_nearly_full(ready, now):
    Limits.objects.all().delete()
    paced(now, ULTRA, now + timedelta(hours=24), 16, 1, fable=96)
    audits.considered()
    assert posted(ready)[0]["model"] == "opus"
    assert Audit.objects.get().model == "opus"


def test_the_project_scored_longest_ago_without_a_round_or_an_audit_this_week(ready, owner, now):
    konoba = plan(owner, "konoba")
    worked(now, "konoba", 10)
    worked(now, "baba!", 5000)
    plan(owner, "baba!")
    worked(now, "web", 9000)
    listed("ponistra", "dida", "konoba", "baba!", "web")
    for name, day in (("ponistra", "2026-12-01"), ("dida", "2026-11-01")):
        BoardEntry.objects.create(node_id=ready.plans[name], collection="scores", key=day, data={})
    # Konoba never scored comes first, but a round's chat works on it.
    BoardEntry.objects.create(
        node_id=konoba, collection="sessions", key="konoba-1", data={"round": "r"}
    )
    # BABA has a round open; web has no plan.
    audits.considered()
    assert Audit.objects.get().project == "dida"
    Audit.objects.update(ended=now, end=Audit.End.FINISHED)
    audits.considered()
    assert Audit.objects.filter(ended=None).get().project == "ponistra"


def started(ready, now):
    audits.considered()
    audit = Audit.objects.get()
    Audit.objects.filter(pk=audit.pk).update(began=now - timedelta(minutes=10))
    ready.asked.clear()
    return audit


def measured(now, key, week, resets, active=True):
    Limits.objects.create(account=key, at=now, active=active, windows=windows(week, resets))


def closed(ready):
    return [each for each in posted(ready) if each["kind"] == "close"]


def test_an_audit_is_closed_once_it_spent_what_the_week_would_leave(ready, now):
    started(ready, now)
    BoardEntry.objects.create(
        node_id=ready.plans["ponistra"], collection="sessions", key="audit", data={"round": "a"}
    )
    listed("ponistra", "dida", chats={"ponistra": [{"id": SESSION, "state": "working"}]})
    measured(now + timedelta(seconds=1), ULTRA, 75, now + timedelta(hours=24))
    audits.considered()
    assert Audit.objects.get().ended is None
    measured(now + timedelta(seconds=2), ULTRA, 76.5, now + timedelta(hours=24))
    audits.considered()
    assert Audit.objects.get().end == Audit.End.LIMIT
    assert [each["session"] for each in closed(ready)] == [SESSION]
    assert not BoardEntry.objects.filter(collection="sessions", key="audit").exists()


def test_an_audit_is_closed_once_chats_move_to_another_account(ready, now):
    started(ready, now)
    Account.objects.create(key=OTHER)
    Account.objects.filter(key=ULTRA).update(off=True)
    audits.considered()
    assert Audit.objects.get().end == Audit.End.ACCOUNT
    assert len(closed(ready)) == 1


def test_an_audit_is_closed_once_its_week_resets(ready, now):
    started(ready, now)
    measured(now + timedelta(seconds=1), ULTRA, 1, now + timedelta(days=8))
    audits.considered()
    assert Audit.objects.get().end == Audit.End.RESET
    assert len(closed(ready)) == 1


def test_an_audit_ends_once_its_chat_is_idle_and_a_cut_one_waits_before_the_next(ready, now):
    started(ready, now)
    listed("ponistra", "dida", chats={"ponistra": [{"id": SESSION, "state": "working"}]})
    audits.considered()
    assert Audit.objects.get().ended is None
    listed("ponistra", "dida", chats={"ponistra": [{"id": SESSION, "state": "idle", "cut": True}]})
    audits.considered()
    assert Audit.objects.get().end == Audit.End.CUT
    assert not closed(ready)
    # Cut short, the next audit waits.
    audits.considered()
    assert Audit.objects.count() == 1


def test_an_audit_goes_on_while_the_workspace_is_away(ready, now):
    started(ready, now)
    listed("ponistra", "dida", chats={"ponistra": [{"id": SESSION, "state": "working"}]})
    stale = now - audits.LISTED_WITHIN - timedelta(minutes=1)
    Kept.objects.filter(key=kept.PROJECTS).update(at=stale)
    audits.considered()
    assert Audit.objects.get().ended is None
    # Listed again without its chat, it has ended.
    listed("ponistra", "dida")
    audits.considered()
    assert Audit.objects.get().end == Audit.End.FINISHED


def test_an_audit_whose_chat_did_not_start_ends_failed(ready, now):
    ready.answer = (409, {"error": "no_project"})
    audits.considered()
    audits.considered()
    assert Audit.objects.get().end == Audit.End.FAILED
