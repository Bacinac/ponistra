import json
from datetime import UTC, datetime, timedelta

import pytest
from django.test import Client

from apps.workspace import accounts
from apps.workspace.models import Account, Command, Limits, Switch
from apps.workspace.views import limits_kept

pytestmark = pytest.mark.django_db

JSON = "application/json"
ULTRA, MAX = "aaaa1111", "bbbb2222"
NOW = datetime(2026, 12, 10, 16, 0, tzinfo=UTC)
# Ultra's week resets on Sunday at 22:00 and Max's on Friday at 04:00, both of Zagreb.
ULTRA_RESETS = datetime(2026, 12, 13, 21, 0, tzinfo=UTC)
MAX_RESETS = datetime(2026, 12, 11, 3, 0, tzinfo=UTC)


def windows(week, resets, session=None, session_resets=None):
    found = [{"kind": "week", "name": None, "percent": week, "resets": resets.isoformat()}]
    if session is not None:
        found.insert(
            0,
            {
                "kind": "session",
                "name": None,
                "percent": session,
                "resets": (session_resets or NOW + timedelta(hours=3)).isoformat(),
            },
        )
    return found


def measured(key, at, week, resets, session=None, active=False, session_resets=None):
    Limits.objects.create(
        account=key, at=at, active=active, windows=windows(week, resets, session, session_resets)
    )


@pytest.fixture
def both():
    Account.objects.create(key=MAX)
    Account.objects.create(key=ULTRA, standard=True)
    measured(ULTRA, NOW - timedelta(minutes=5), 78, ULTRA_RESETS)


def paced(key, resets, start, per_hour, hours, active=True, session_per_hour=None):
    """Measures of the account rising by `per_hour` points an hour while chats ran on it."""
    for hour in range(hours + 1):
        at = NOW - timedelta(hours=hours - hour)
        session = None if session_per_hour is None else min(99, session_per_hour * hour)
        session_resets = NOW + timedelta(hours=1) if session_per_hour is not None else None
        measured(key, at, start + per_hour * hour, resets, session, active, session_resets)


def test_the_standard_takes_the_work_while_the_other_spends_its_week_in_time(both):
    paced(MAX, MAX_RESETS + timedelta(days=5), 10, 1.5, 4)
    assert accounts.chosen(NOW) == (ULTRA, Switch.Why.STANDARD)


def test_the_other_takes_the_work_once_its_week_would_not_be_spent_before_it_resets(both):
    # 11 hours to Max's reset, 70 points left at 2 points an hour: 35 hours would be needed.
    paced(MAX, MAX_RESETS, 22, 2, 4)
    assert accounts.chosen(NOW) == (MAX, Switch.Why.URGENT)


def test_an_account_whose_pace_is_not_known_takes_the_work_to_learn_it(both):
    measured(MAX, NOW - timedelta(minutes=1), 2, MAX_RESETS + timedelta(days=5))
    assert accounts.chosen(NOW) == (MAX, Switch.Why.URGENT)


def test_the_five_hour_window_holds_the_pace_and_so_the_other_starts_sooner(both):
    resets = NOW + timedelta(hours=50)
    # The week rises 4 points an hour while its window rises 20: a window holds 20 points of the
    # week, 4 an hour, so 56 points left take 14 hours and the account can wait.
    paced(MAX, resets, 40, 4, 1, session_per_hour=20)
    assert accounts.pace(MAX, NOW) == pytest.approx(4.0)
    assert accounts.chosen(NOW) == (ULTRA, Switch.Why.STANDARD)
    Limits.objects.filter(account=MAX).delete()
    # A window rising 80 while the week rises 4 holds 5 points of the week, one an hour: 56
    # points left take 56 hours, more than the 50 left.
    paced(MAX, resets, 40, 4, 1, session_per_hour=80)
    assert accounts.pace(MAX, NOW) == pytest.approx(1.0)
    assert accounts.chosen(NOW) == (MAX, Switch.Why.URGENT)


def test_an_account_near_its_five_hour_limit_gives_the_work_back(both):
    measured(MAX, NOW - timedelta(minutes=1), 30, MAX_RESETS, session=96, active=True)
    assert accounts.chosen(NOW) == (ULTRA, Switch.Why.STANDARD)


def test_with_the_standard_full_the_other_takes_the_work_and_with_none_nobody(both):
    paced(MAX, MAX_RESETS + timedelta(days=6), 0, 1, 4)
    measured(ULTRA, NOW, 100, ULTRA_RESETS)
    assert accounts.chosen(NOW) == (MAX, Switch.Why.FULL)
    measured(MAX, NOW + timedelta(minutes=1), 100, MAX_RESETS + timedelta(days=6))
    assert accounts.chosen(NOW) == (None, None)


def test_an_account_that_took_the_work_for_its_week_keeps_it_until_it_resets(both):
    paced(MAX, MAX_RESETS + timedelta(days=5), 10, 1.5, 4)
    Switch.objects.create(account=MAX, why=Switch.Why.URGENT)
    assert accounts.chosen(NOW) == (MAX, Switch.Why.URGENT)
    Switch.objects.update(at=NOW - timedelta(days=8))
    assert accounts.chosen(NOW) == (ULTRA, Switch.Why.STANDARD)


def test_the_only_account_left_on_is_the_one_whatever_its_limits(both):
    Account.objects.filter(key=ULTRA).update(off=True)
    measured(MAX, NOW, 100, MAX_RESETS)
    assert accounts.chosen(NOW) == (MAX, Switch.Why.PINNED)


def test_the_first_account_is_the_standard_unless_the_owner_names_another(both):
    Account.objects.update(standard=False)
    assert accounts.standard_of(list(Account.objects.order_by("pk"))).key == MAX


def told(given):
    return Client().post(
        "/api/workspace/changed",
        json.dumps({"accounts": given}),
        JSON,
        HTTP_AUTHORIZATION="Bearer token",
    )


def test_the_workspace_tells_its_accounts_and_is_told_where_chats_run(
    owner, workspace, settings, monkeypatch
):
    # The rule weighs each week's time left, so the clock must stand at the measures' NOW.
    monkeypatch.setattr(accounts.timezone, "now", lambda: NOW)
    workspace.answer = (200, {"state": "done", "projects": []})
    measures = [
        {
            "account": ULTRA,
            "active": False,
            "at": NOW.isoformat(),
            "windows": windows(78, ULTRA_RESETS),
        },
        {
            "account": MAX,
            "active": True,
            "at": NOW.isoformat(),
            "windows": windows(2, MAX_RESETS, 7),
        },
    ]
    Account.objects.create(key="gone0000")
    assert told({"active": MAX, "known": [ULTRA, MAX], "measured": measures}).status_code == 204
    assert sorted(Account.objects.values_list("key", flat=True)) == [ULTRA, MAX]
    assert Limits.objects.get(account=MAX).active is True
    # Max's pace is not known yet, so the work stays where it is.
    assert not Command.objects.exists()

    Account.objects.filter(key=ULTRA).update(standard=True)
    Limits.objects.filter(account=MAX).delete()
    paced(MAX, MAX_RESETS + timedelta(days=6), 0, 1, 3)
    assert told({"active": MAX, "known": [ULTRA, MAX], "measured": []}).status_code == 204
    command = Command.objects.get()
    assert (command.kind, command.text, command.auto) == ("account", ULTRA, True)
    posted = [json.loads(each.content) for each in workspace.asked if each.method == "POST"]
    assert posted == [{"id": command.pk, "kind": "account", "auto": True, "text": ULTRA}]
    assert Switch.objects.get().why == Switch.Why.STANDARD
    # Told again before it is carried out, it is not sent twice.
    Command.objects.update(state=Command.State.SENT)
    told({"active": MAX, "known": [ULTRA, MAX], "measured": []})
    assert Command.objects.count() == 1


def test_accounts_told_in_a_shape_not_known_change_nothing(owner, workspace):
    Account.objects.create(key=MAX)
    told({"active": MAX, "known": ["../x"], "measured": []})
    told({"active": MAX, "known": [MAX], "measured": [{"account": MAX, "at": "now"}]})
    assert list(Account.objects.values_list("key", flat=True)) == [MAX]
    assert not Limits.objects.exists()


def test_the_owner_names_the_standard_and_switches_an_account_off_and_on(owner, workspace, both):
    workspace.answer = (200, {"state": "done"})
    paced(MAX, MAX_RESETS + timedelta(days=6), 0, 1, 3)
    assert (
        owner.post("/api/workspace/account", {"key": ULTRA, "off": True}, JSON).status_code == 204
    )
    assert Account.objects.get(key=ULTRA).off
    assert accounts.chosen(NOW) == (MAX, Switch.Why.PINNED)
    refused = owner.post("/api/workspace/account", {"key": MAX, "off": True}, JSON)
    assert (refused.status_code, refused.json()["error"]) == (409, "last_account")
    assert not Account.objects.get(key=MAX).off
    assert (
        owner.post("/api/workspace/account", {"key": ULTRA, "off": False}, JSON).status_code == 204
    )
    assert not Account.objects.filter(off=True).exists()
    assert (
        owner.post("/api/workspace/account", {"key": MAX, "off": 1}, JSON).json()["error"]
        == "invalid_off"
    )
    owner.post("/api/workspace/account", {"key": MAX, "standard": True}, JSON)
    assert list(Account.objects.filter(standard=True).values_list("key", flat=True)) == [MAX]
    assert owner.post("/api/workspace/account", {"key": "x"}, JSON).json()["error"] == "no_account"
    assert (
        owner.post("/api/workspace/account", {"key": MAX, "standard": False}, JSON).json()["error"]
        == "invalid_standard"
    )


def test_the_page_lists_the_accounts_with_what_the_owner_chose(owner, workspace, both):
    Account.objects.filter(key=MAX).update(off=True)
    listed = [{"id": MAX, "name": "Max", "active": True, "usage": None}]
    workspace.answer = (200, {"projects": [], "accounts": listed, "adding": None})
    answer = owner.get("/api/workspace/projects").json()
    assert answer["accounts"] == [{**listed[0], "standard": False, "off": True}]


def test_an_account_is_added_by_its_sign_in_and_forgotten_by_the_owner(owner, workspace, both):
    workspace.answer = (200, {"state": "done"})
    owner.post(
        "/api/workspace/commands", {"kind": "signin", "text": "claude", "account": " Max "}, JSON
    )
    owner.post("/api/workspace/commands", {"kind": "account", "text": MAX, "remove": True}, JSON)
    sent = [json.loads(each.content) for each in workspace.asked]
    assert [
        (each["kind"], each["text"], each.get("account"), each.get("remove")) for each in sent
    ] == [
        ("signin", "claude", "Max", None),
        ("account", MAX, None, True),
    ]
    refused = owner.post("/api/workspace/commands", {"kind": "account", "text": MAX}, JSON)
    assert refused.json()["error"] == "invalid_command"
    named = owner.post(
        "/api/workspace/commands", {"kind": "signin", "text": "claude", "account": "x" * 41}, JSON
    )
    assert named.json()["error"] == "invalid_name"


def test_the_weeks_are_read_by_the_standard_with_the_sign_ins_measures_on_its_schedule(both):
    limits_kept({"at": (NOW - timedelta(days=3)).isoformat(), "windows": windows(40, ULTRA_RESETS)})
    limits_kept({"at": (NOW - timedelta(hours=1)).isoformat(), "windows": windows(1, MAX_RESETS)})
    measured(MAX, NOW, 2, MAX_RESETS)
    read = accounts.standard_limits()
    assert [windows_[0]["percent"] for _, windows_ in read] == [40, 78]
    Account.objects.all().delete()
    assert [each[-1]["percent"] for _, each in accounts.standard_limits()] == [40, 1]
