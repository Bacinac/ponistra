from datetime import datetime

import pytest
from django.test import Client

from apps.actions.models import ActionRun
from apps.blobs.tests.uploads import uploaded
from apps.documents.models import BoardEntry
from apps.documents.tests.test_views import create
from apps.workspace.models import Commit, Limits, Prompts, Spend, Stretch, Transcript
from apps.workspace.spend import analysed, summed
from apps.workspace.worked import CLOCKIFY, Found, Spent, committed, hours, kept, marks

pytestmark = pytest.mark.django_db

JSON = "application/json"
CHAT = "5bd35ed2-cbe6-4cab-9778-7e292e258673"
OTHER = "0244db82-f45d-4599-bad9-2c61f5d5463c"
HERE = "-work-ponistra"


def at(text: str) -> datetime:
    return datetime.fromisoformat(f"{text}+00:00")


def ms(text: str) -> int:
    return int(at(text).timestamp() * 1000)


def span(began: str, ended: str):
    return (at(began), at(ended))


def day(listed: dict, wanted: str) -> dict:
    return next(each for each in listed["days"] if each["day"] == wanted)


def test_chats_of_one_project_join_across_a_short_pause_and_projects_each_count_in_full():
    kept(HERE, CHAT, "ponistra", 10, [span("2026-11-12T08:00:00", "2026-11-12T09:00:00")])
    kept(HERE, OTHER, "ponistra", 10, [span("2026-11-12T09:15:00", "2026-11-12T10:00:00")])
    kept("-work-dida", CHAT, "dida", 10, [span("2026-11-12T09:30:00", "2026-11-12T11:00:00")])
    kept(HERE, "1", "ponistra", 10, [span("2026-11-12T10:15:01", "2026-11-12T10:30:00")])
    worked = day(hours(), "2026-11-12")
    assert worked["projects"] == {"ponistra": 2 * 3600 + 15 * 60 - 1, "dida": 5400}
    assert worked["total"] == 2 * 3600 + 15 * 60 - 1 + 5400
    assert worked["wall"] == 3 * 3600


def test_a_moment_alone_counts_as_the_least_block():
    kept(HERE, CHAT, "", 10, [span("2026-11-12T08:00:00", "2026-11-12T08:00:00")])
    assert day(hours(), "2026-11-12")["projects"] == {"": 120}


def test_a_block_counts_on_the_installations_day_it_began():
    kept(HERE, CHAT, "ponistra", 10, [span("2026-11-12T22:50:00", "2026-11-12T23:30:00")])
    listed = hours()
    assert [each["day"] for each in listed["days"]] == ["2026-11-12"]
    assert listed["days"][0]["projects"] == {"ponistra": 2400}


def test_a_transcript_read_again_counts_once_and_grows_where_it_was_read_to():
    first = [span("2026-11-12T08:00:00", "2026-11-12T08:30:00")]
    kept(HERE, CHAT, "ponistra", 100, first)
    kept(HERE, CHAT, "ponistra", 100, first)
    kept(HERE, CHAT, "ponistra", 200, [span("2026-11-12T08:40:00", "2026-11-12T09:00:00")])
    assert list(Stretch.objects.values_list("began", "ended")) == [
        span("2026-11-12T08:00:00", "2026-11-12T09:00:00")
    ]
    kept(HERE, CHAT, "ponistra", None, [span("2026-11-12T07:00:00", "2026-11-12T07:10:00")])
    assert Transcript.objects.get().read == 200
    assert Stretch.objects.count() == 2


def test_clockify_stands_for_its_projects_day_and_the_transcripts_for_the_rest():
    kept(CLOCKIFY, "a1", "dvokut", None, [span("2026-10-01T08:00:00", "2026-10-01T10:00:00")])
    kept(HERE, CHAT, "dvokut", 10, [span("2026-10-01T09:00:00", "2026-10-01T12:00:00")])
    kept(HERE, OTHER, "ponistra", 10, [span("2026-10-01T09:00:00", "2026-10-01T09:30:00")])
    kept(HERE, "1", "dvokut", 10, [span("2026-10-02T09:00:00", "2026-10-02T09:30:00")])
    listed = hours("2026-10")
    assert day(listed, "2026-10-01")["projects"] == {"dvokut": 7200, "ponistra": 1800}
    assert day(listed, "2026-10-02")["projects"] == {"dvokut": 1800}
    assert listed["months"] == [
        {
            "month": "2026-10",
            "projects": {"dvokut": 9000, "ponistra": 1800},
            "total": 10800,
            "wall": 9000,
        }
    ]


def test_one_month_is_shown_by_day_the_latest_unless_named():
    kept(HERE, CHAT, "ponistra", 10, [span("2026-10-12T08:00:00", "2026-10-12T09:00:00")])
    kept(HERE, OTHER, "ponistra", 10, [span("2026-11-12T08:00:00", "2026-11-12T09:00:00")])
    assert [each["day"] for each in hours()["days"]] == ["2026-11-12"]
    assert [each["day"] for each in hours("2026-10")["days"]] == ["2026-10-12"]
    assert hours("2025-01")["month"] == "2026-11"
    assert [each["month"] for each in hours()["months"]] == ["2026-11", "2026-10"]


def test_the_workspace_says_what_it_found_and_hears_how_far_it_read(client, settings):
    settings.WORKSPACE_TOKEN = "token"
    sent = {
        "transcripts": [
            {
                "namespace": HERE,
                "session": CHAT,
                "project": "ponistra",
                "read": 4096,
                "stretches": [[ms("2026-11-12T08:00:00"), ms("2026-11-12T08:30:00.250")]],
            },
            {
                "namespace": CLOCKIFY,
                "session": "6a0c367570fe28c08131ed2d",
                "project": "taskstreamer",
                "read": None,
                "stretches": [[ms("2026-05-04T08:00:00"), ms("2026-05-04T09:00:00")]],
            },
        ]
    }
    worked = "/api/workspace/worked"
    response = client.post(worked, sent, JSON, HTTP_AUTHORIZATION="Bearer token")
    assert response.status_code == 204
    assert client.get(worked, HTTP_AUTHORIZATION="Bearer token").json() == {
        "read": {f"{HERE}/{CHAT}": 4096},
        "last": {},
        "commits": {},
        "removal": None,
    }
    assert Stretch.objects.get(transcript__namespace=HERE).ended == at("2026-11-12T08:30:00.250")


@pytest.mark.parametrize(
    "transcript, error",
    [
        ({"namespace": "/work", "session": CHAT, "stretches": []}, "invalid_namespace"),
        ({"namespace": HERE, "session": "../x", "stretches": []}, "invalid_session"),
        (
            {"namespace": HERE, "session": CHAT, "project": "a/b", "stretches": []},
            "invalid_project",
        ),
        ({"namespace": HERE, "session": CHAT, "read": -1, "stretches": []}, "invalid_read"),
        ({"namespace": HERE, "session": CHAT, "stretches": [[2, 1]]}, "invalid_stretches"),
        ({"namespace": HERE, "session": CHAT, "stretches": [[1, 2.5]]}, "invalid_stretches"),
        ({"namespace": HERE, "session": CHAT, "stretches": [[1]]}, "invalid_stretches"),
    ],
)
def test_what_the_workspace_says_is_checked_before_any_is_kept(client, settings, transcript, error):
    settings.WORKSPACE_TOKEN = "token"
    response = client.post(
        "/api/workspace/worked",
        {"transcripts": [transcript]},
        JSON,
        HTTP_AUTHORIZATION="Bearer token",
    )
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert not Transcript.objects.exists()


def test_only_the_workspaces_token_reaches_what_it_measured(client, settings):
    settings.WORKSPACE_TOKEN = "token"
    assert client.get("/api/workspace/worked").status_code == 403
    assert client.get("/api/workspace/worked", HTTP_AUTHORIZATION="Bearer x").status_code == 403
    settings.WORKSPACE_TOKEN = ""
    assert client.get("/api/workspace/worked", HTTP_AUTHORIZATION="Bearer ").status_code == 403


def test_the_owner_alone_reads_the_hours(api, settings):
    kept(HERE, CHAT, "ponistra", 10, [span("2026-11-12T08:00:00", "2026-11-12T09:00:00")])
    settings.WORKSPACE = "owner@example.com"
    assert api.get("/api/workspace/hours").status_code == 403
    settings.WORKSPACE = api.user.email
    assert api.get("/api/workspace/hours?month=2026-13").json() == {"error": "invalid_month"}
    listed = api.get("/api/workspace/hours?month=2026-11").json()
    assert listed["days"][0]["projects"] == {"ponistra": 3600}
    assert Client().get("/api/workspace/hours").status_code in (401, 403)


def spent(hour: str, model: str = "claude-opus-5-5", tokens: int = 1000) -> Spent:
    return Spent(at(hour), model, 1, tokens, tokens, tokens, tokens)


def tokens(**where) -> int:
    return sum(Spend.objects.filter(**where).values_list("input", flat=True))


def test_tokens_count_once_from_where_the_reading_began_at_the_mark():
    hour = "2026-11-12T08:00:00"
    kept(HERE, CHAT, "ponistra", 100, [], Found(origin=0, last="msg_1", spent=[spent(hour)]))
    # Told again after its answer was lost: the reading began before the mark.
    kept(HERE, CHAT, "ponistra", 100, [], Found(origin=0, last="msg_1", spent=[spent(hour)]))
    kept(HERE, CHAT, "ponistra", 200, [], Found(origin=100, last="msg_2", spent=[spent(hour)]))
    assert tokens() == 2000
    transcript = Transcript.objects.get()
    assert (transcript.read, transcript.last, transcript.chat) == (200, "msg_2", CHAT)


def test_a_copy_counts_its_tokens_only_for_a_transcript_not_known_before():
    kept(HERE, CHAT, "ponistra", None, [], Found(spent=[spent("2026-11-12T08:00:00")]))
    kept(HERE, CHAT, "ponistra", None, [], Found(spent=[spent("2026-11-12T08:00:00")]))
    assert tokens() == 1000


def test_an_agents_tokens_belong_to_its_chat_and_each_round_keeps_its_own():
    agent = f"{CHAT}-a327d22ee4ed4e98f"
    hour = "2026-11-12T08:00:00"
    kept(HERE, CHAT, "ponistra", 10, [], Found(chat=CHAT, title="Izvoz", spent=[spent(hour)]))
    kept(HERE, agent, "ponistra", 10, [], Found(chat=CHAT, round="r1", spent=[spent(hour)]))
    shown = summed("2026-11")
    assert [(each["chat"], each["title"], each["input"]) for each in shown["chats"]] == [
        (CHAT, "Izvoz", 2000)
    ]
    assert [(each["round"], each["input"]) for each in shown["rounds"]] == [("r1", 1000)]


def test_the_spend_is_worth_the_apis_prices_and_names_the_models_without_one():
    kept(
        HERE,
        CHAT,
        "ponistra",
        10,
        [],
        Found(
            spent=[
                Spent(at("2026-11-12T08:00:00"), "claude-opus-5-5", 3, 1_000_000, 0, 0, 0),
                spent("2026-11-12T09:00:00", "claude-mythos-5-2"),
            ]
        ),
    )
    run = ActionRun.objects.create(action="text.summarise", target={}, cost="0.25")
    ActionRun.objects.filter(pk=run.pk).update(started_at=at("2026-11-12T10:00:00"))
    shown = summed()
    [month] = [each for each in shown["months"] if each["month"] == "2026-11"]
    assert (month["worth"], month["unpriced"], month["turns"]) == (4.0, ["claude-mythos-5-2"], 4)
    assert [each["name"] for each in shown["models"]] == ["claude-opus-5-5", "claude-mythos-5-2"]
    assert day(shown, "2026-11-12")["worth"] == 4.0


def test_the_week_reads_as_percent_per_dollar_spent_in_its_window():
    kept(
        HERE,
        CHAT,
        "ponistra",
        10,
        [],
        Found(spent=[Spent(at("2026-11-12T08:00:00"), "claude-opus-5-5", 1, 1_000_000, 0, 0, 0)]),
    )
    week = {"kind": "week", "name": None, "percent": 20, "resets": "2026-11-15T09:00:00+00:00"}
    session = {"kind": "session", "name": None, "percent": 5, "resets": "2026-11-12T12:00:00+00:00"}
    Limits.objects.create(at=at("2026-11-12T10:00:00"), windows=[session, week])
    shown = summed("2026-11")
    assert shown["rate"] == 5.0
    assert shown["limits"] == [{"at": "2026-11-12T10:00:00+00:00", "session": 5, "week": 20}]


@pytest.mark.parametrize(
    "spent, error",
    [
        ([{"hour": 1, "model": "claude-opus-5-5"}], "invalid_spent"),
        ([{"hour": 3_600_000, "model": "a b"}], "invalid_spent"),
        ([{"hour": 3_600_000, "model": "m", "input": -1}], "invalid_spent"),
        ([{"hour": 3_600_000, "model": "m"}, {"hour": 3_600_000, "model": "m"}], "invalid_spent"),
    ],
)
def test_the_tokens_told_are_checked(client, settings, spent, error):
    settings.WORKSPACE_TOKEN = "token"
    sent = {"transcripts": [{"namespace": HERE, "session": CHAT, "stretches": [], "spent": spent}]}
    response = client.post("/api/workspace/worked", sent, JSON, HTTP_AUTHORIZATION="Bearer token")
    assert (response.status_code, response.json()) == (400, {"error": error})


def test_the_workspace_keeps_the_limits_each_time_they_change(client, settings):
    settings.WORKSPACE_TOKEN = "token"
    week = {"kind": "week", "name": None, "percent": 41, "resets": "2026-11-15T09:00:00Z"}
    limits = {"at": "2026-11-12T10:00:00.000Z", "windows": [week], "credits": None}
    for given in (limits, limits, {**limits, "windows": [{"kind": "year"}]}):
        response = client.post(
            "/api/workspace/changed", {"limits": given}, JSON, HTTP_AUTHORIZATION="Bearer token"
        )
        assert response.status_code == 204
    [kept_limits] = Limits.objects.all()
    assert kept_limits.windows[0]["percent"] == 41


def test_only_the_owner_reads_the_spend(api, settings):
    settings.WORKSPACE = "owner@example.com"
    assert api.get("/api/workspace/spend").status_code == 403
    settings.WORKSPACE = api.user.email
    ActionRun.objects.create(action="text.summarise", target={}, cost="0.25")
    older = ActionRun.objects.create(action="text.summarise", target={}, cost="0.25")
    ActionRun.objects.filter(pk=older.pk).update(started_at=at("2026-11-12T10:00:00"))
    assert api.get("/api/workspace/spend?month=2026-11").json()["month"] == "2026-11"
    assert api.get("/api/workspace/spend?month=11").status_code == 400


def shaped(hour: str, contexts: dict[int, int], model: str = "claude-opus-5-5") -> Spent:
    turns = sum(contexts.values())
    return Spent(at(hour), model, turns, 1000, 0, 0, 0, contexts)


def test_a_transcript_read_again_counts_its_tokens_afresh_each_hour_in_its_round():
    first, second = "2026-11-12T08:00:00", "2026-11-12T09:00:00"
    kept(HERE, CHAT, "ponistra", 100, [], Found(round="r1", spent=[spent(first)]))
    Transcript.objects.update(again=True)
    assert marks()["read"] == {f"{HERE}/{CHAT}": 0}
    # A workspace not yet restarted reads on from its own mark and still adds.
    kept(HERE, CHAT, "ponistra", 150, [], Found(origin=100, round="r1", spent=[spent(first)]))
    assert tokens() == 2000
    again = Found(
        round="r2",
        last="msg_3",
        spent=[shaped(first, {20: 2}), shaped(second, {24: 1})],
        shaped=True,
        prompts=[(at(first), 2)],
        opening=30_000,
    )
    kept(HERE, CHAT, "ponistra", 300, [], again)
    transcript = Transcript.objects.get()
    assert (transcript.again, transcript.read, transcript.opening) == (False, 300, 30_000)
    assert sorted(Spend.objects.values_list("round", "turns", "input", "contexts")) == [
        ("r1", 2, 1000, {"20": 2}),
        ("r2", 1, 1000, {"24": 1}),
    ]
    assert list(Prompts.objects.values_list("round", "count")) == [("r1", 2)]
    assert marks()["last"] == {f"{HERE}/{CHAT}": "msg_3"}


def test_a_reading_anew_without_the_shape_keeps_asking_for_it():
    hour = "2026-11-12T08:00:00"
    kept(HERE, CHAT, "ponistra", 100, [], Found(spent=[spent(hour)]))
    Transcript.objects.update(again=True)
    kept(HERE, CHAT, "ponistra", 100, [], Found(spent=[spent(hour)]))
    assert (tokens(), Transcript.objects.get().again) == (1000, True)


def _week(monkeypatch, now: str = "2026-11-20T12:00:00"):
    monkeypatch.setattr("django.utils.timezone.now", lambda: at(now))


def _limit(when: str, percent: float, resets: str = "2026-11-22T09:00:00+00:00"):
    week = {"kind": "week", "name": None, "percent": percent, "resets": resets}
    Limits.objects.create(at=at(when), windows=[week])


def test_the_weeks_run_as_the_weekly_window_and_mark_one_above_those_before(monkeypatch):
    _week(monkeypatch)
    _limit("2026-11-20T10:00:00", 30)
    _limit("2026-11-20T11:00:00", 40)
    for read, hour in enumerate(
        ("2026-10-31T10:00:00", "2026-11-07T10:00:00", "2026-11-14T10:00:00")
    ):
        kept(
            HERE,
            OTHER,
            "ponistra",
            read + 1,
            [],
            Found(origin=read, chat=OTHER, spent=[spent(hour)]),
        )
    for project, chat, value in (("ponistra", CHAT, 3_000_000), ("dida", OTHER, 1_000_000)):
        hour = "2026-11-20T09:00:00"
        given = Spent(at(hour), "claude-opus-5-5", 1, value, 0, 0, 0)
        kept(
            f"-work-{project}",
            chat,
            project,
            100,
            [],
            Found(chat=chat, title="Veliki", spent=[given]),
        )
    latest, before = summed()["weeks"][:2]
    assert (latest["began"], latest["ended"]) == (
        "2026-11-15T09:00:00+00:00",
        "2026-11-22T09:00:00+00:00",
    )
    assert before["ended"] == latest["began"]
    assert (latest["percent"], latest["worth"]) == (40, 16.0)
    assert [(each["project"], each["share"]) for each in latest["projects"]] == [
        ("ponistra", 30.0),
        ("dida", 10.0),
    ]
    assert latest["cause"]["kind"] == "chat"
    assert (latest["cause"]["key"], latest["cause"]["title"]) == (CHAT, "Veliki")
    assert before["cause"] is None and before["percent"] is None


def _board(api, title: str) -> str:
    page = uploaded(api, f"<!doctype html><html><body>{title}</body></html>".encode())["sha256"]
    return create(api, "file", title, blob=page, extension="html")


def test_a_chat_of_a_round_is_matched_with_its_steps_and_keeps_them_named_anew(
    client, api, settings, monkeypatch
):
    settings.WORKSPACE_TOKEN = "token"
    settings.WORKSPACE = api.user.email
    board = _board(api, "Plan Ponistra")
    BoardEntry.objects.create(
        node_id=board,
        collection="sessions",
        key="ponistra-9c",
        data={"round": "r1", "steps": ["PJ14"]},
    )
    BoardEntry.objects.create(
        node_id=board,
        collection="sessions",
        key="ponistra-5c",
        data={"round": "r1", "steps": ["KR1"]},
    )
    BoardEntry.objects.create(
        node_id=board, collection="steps", key="pj-14", data={"ref": "PJ14", "title": "Analiza"}
    )
    worked = "/api/workspace/worked"
    hour = ms("2026-11-20T09:00:00")

    def told(name: str, round: str, read: int):
        given = {
            "namespace": HERE,
            "session": CHAT,
            "chat": CHAT,
            "project": "ponistra",
            "round": round,
            "from": read - 10,
            "read": read,
            "stretches": [[hour, hour + 1_800_000]],
            "spent": [
                {
                    "hour": hour,
                    "model": "claude-opus-5-5",
                    "turns": 2,
                    "input": 1_000_000,
                    "contexts": {"30": 2},
                }
            ],
            "prompts": [[hour, 1]],
            "opening": 20_000,
            "name": name,
        }
        response = client.post(
            worked, {"transcripts": [given]}, JSON, HTTP_AUTHORIZATION="Bearer token"
        )
        assert response.status_code == 204

    told("ponistra-9c", "r2", 10)
    assert Transcript.objects.get().steps == []
    told("ponistra-9c", "r1", 20)
    # Named anew mid-round, it is not given the steps of another chat's row.
    told("ponistra-5c", "r1", 30)
    assert (Transcript.objects.get().named, Transcript.objects.get().steps) == (
        "ponistra-9c",
        ["PJ14"],
    )
    _week(monkeypatch)
    shown = api.get("/api/workspace/spend?project=ponistra").json()
    [step] = shown["steps"]
    assert (step["ref"], step["title"], step["worth"], step["seconds"]) == (
        "PJ14",
        "Analiza",
        12.0,
        1800,
    )
    week = shown["weeks"][0]
    assert (week["turns"], week["prompts"], week["per_prompt"], week["opening"]) == (
        6,
        3,
        2.0,
        20_000,
    )
    assert 150_000 < week["median"] < 200_000 and week["p90"] == week["median"]


def test_each_commit_costs_what_was_spent_on_its_project_since_the_one_before(api, monkeypatch):
    _week(monkeypatch)
    committed(
        [
            ("ponistra", "a" * 40, at("2026-11-19T12:00:00"), "Prvi"),
            ("ponistra", "b" * 40, at("2026-11-20T08:00:00"), "Drugi"),
            ("ponistra", "b" * 40, at("2026-11-20T08:00:00"), "Drugi"),
        ]
    )
    hours = ("2026-11-19T10:00:00", "2026-11-19T15:00:00", "2026-11-20T10:00:00")
    given = [Spent(at(hour), "claude-opus-5-5", 1, 1_000_000, 0, 0, 0) for hour in hours]
    spans = [span(hour, hour.replace(":00:00", ":30:00")) for hour in hours]
    kept(HERE, CHAT, "ponistra", 10, spans, Found(spent=given))
    assert Commit.objects.count() == 2
    assert marks()["commits"] == {"ponistra": ms("2026-11-20T08:00:00")}
    shown = analysed(api.user, "ponistra")
    assert [(each["subject"], each["worth"], each["seconds"]) for each in shown["commits"]] == [
        (None, 4.0, 1800),
        ("Drugi", 4.0, 1800),
        ("Prvi", 4.0, 1800),
    ]
    assert (shown["plan"], shown["steps"], shown["unplanned"]) == (False, [], None)


@pytest.mark.parametrize(
    "given, error",
    [
        (
            {"spent": [{"hour": 3_600_000, "model": "m", "turns": 1, "contexts": {"x": 1}}]},
            "invalid_spent",
        ),
        (
            {"spent": [{"hour": 3_600_000, "model": "m", "turns": 1, "contexts": {"64": 1}}]},
            "invalid_spent",
        ),
        (
            {"spent": [{"hour": 3_600_000, "model": "m", "turns": 1, "contexts": {"3": 2}}]},
            "invalid_spent",
        ),
        ({"prompts": [[1, 1]]}, "invalid_prompts"),
        ({"prompts": [[3_600_000, 0]]}, "invalid_prompts"),
        ({"prompts": [], "opening": -1}, "invalid_opening"),
        ({"prompts": [], "name": "a/b"}, "invalid_name"),
    ],
)
def test_the_shape_told_is_checked(client, settings, given, error):
    settings.WORKSPACE_TOKEN = "token"
    sent = {"transcripts": [{"namespace": HERE, "session": CHAT, "stretches": [], **given}]}
    response = client.post("/api/workspace/worked", sent, JSON, HTTP_AUTHORIZATION="Bearer token")
    assert (response.status_code, response.json()) == (400, {"error": error})


@pytest.mark.parametrize(
    "commit",
    [
        {"project": "a/b", "hash": "a" * 40, "at": 1},
        {"project": "p", "hash": "xyz", "at": 1},
        {"project": "p", "hash": "a" * 40, "at": -1},
    ],
)
def test_the_commits_told_are_checked(client, settings, commit):
    settings.WORKSPACE_TOKEN = "token"
    sent = {"transcripts": [], "commits": [commit]}
    response = client.post("/api/workspace/worked", sent, JSON, HTTP_AUTHORIZATION="Bearer token")
    assert (response.status_code, response.json()) == (400, {"error": "invalid_commits"})
