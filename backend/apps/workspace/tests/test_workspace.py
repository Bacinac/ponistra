import base64
import io
import json
import zipfile
from functools import partial
from uuid import UUID

import httpx2
import pytest
from anyio import create_task_group, fail_after, move_on_after, sleep
from asgiref.sync import async_to_sync
from django.db import connection
from django.test import Client
from django.utils import timezone

from apps.blobs.tests.uploads import uploaded
from apps.collab import live
from apps.core.asyncdb import database
from apps.documents.address import compact
from apps.documents.tests.test_views import create
from apps.meetings.tests.test_rings import Tab, colleague_cookie
from apps.users import sessions
from apps.users.models import User
from apps.users.sessions import CONFIRMED
from apps.workspace.models import Aside, Command, Hidden
from apps.workspace.tests.conftest import LISTED
from apps.workspace.views import CONFIRMED_FOR

pytestmark = pytest.mark.django_db

JSON = "application/json"


def test_the_app_knows_whether_the_user_holds_the_workspace(owner, settings):
    def workspace():
        return owner.get("/api/auth/session").json()["user"]["workspace"]

    assert workspace() is True
    settings.WORKSPACE_URL = "https://code.example.com"
    assert workspace() is True
    settings.WORKSPACE = "owner@example.com"
    assert workspace() is False


def test_the_owner_reads_the_projects_with_the_workspaces_token(owner, workspace):
    response = owner.get("/api/workspace/projects")
    assert response.json() == {
        **LISTED,
        "projects": [{**project, "plan": None, "aside": False} for project in LISTED["projects"]],
        "hidden": [],
    }
    [asked] = workspace.asked
    assert (asked.method, str(asked.url)) == ("GET", "http://workspace:8081/ponistra/projects")
    assert asked.headers["Authorization"] == "Bearer token"


def test_a_workspace_elsewhere_is_asked_at_its_own_address(owner, settings, workspace):
    settings.WORKSPACE_URL = "https://code.example.com/"
    assert owner.get("/api/workspace/projects").status_code == 200
    assert [str(each.url) for each in workspace.asked] == [
        "https://code.example.com/ponistra/projects"
    ]


def test_the_owner_has_the_limits_measured_before_the_projects_are_listed(owner, workspace):
    assert owner.get("/api/workspace/projects?measured").status_code == 200
    [asked] = workspace.asked
    assert str(asked.url) == "http://workspace:8081/ponistra/projects?measured=1"


def test_nobody_but_the_owner_reads_the_projects(api, settings):
    settings.WORKSPACE = "owner@example.com"
    settings.WORKSPACE_TOKEN = "token"
    response = api.get("/api/workspace/projects")
    assert response.status_code == 403
    assert response.json() == {"error": "not_the_owner"}


def test_a_workspace_without_a_token_says_it_is_not_linked(owner, settings):
    settings.WORKSPACE_TOKEN = ""
    response = owner.get("/api/workspace/projects")
    assert response.status_code == 503
    assert response.json()["error"] == "workspace_not_linked"


@pytest.mark.parametrize(
    "answer", [(200, httpx2.ConnectError("no route")), (500, {"error": "unread"})]
)
def test_a_workspace_that_does_not_answer_is_reported(owner, workspace, answer):
    workspace.answer = answer
    response = owner.get("/api/workspace/projects")
    assert response.status_code == 502
    assert response.json()["error"] == "workspace_unreachable"


ROUND = "ponistra-20261111-1428"
SESSION = "b73e6843-731b-4bca-bcf1-154fcb205dba"
PNG = b"\x89PNG\r\n\x1a\n" + bytes(range(256))


def test_the_owner_reads_a_chat_through_the_workspace(owner, workspace):
    said = {"id": SESSION, "title": "Pult", "state": "idle", "waitingFor": None, "said": []}
    workspace.answer = (200, said)
    assert owner.get(f"/api/workspace/chats/{SESSION}").json() == said
    assert [each.url.path for each in workspace.asked] == [f"/ponistra/chats/{SESSION}"]
    assert owner.get("/api/workspace/chats/projects").status_code == 400


def test_the_owner_reads_a_chat_on_from_a_place_in_its_transcript(owner, workspace):
    workspace.answer = (200, {"id": SESSION, "said": [], "earlier": None})
    owner.get(f"/api/workspace/chats/{SESSION}?before=700")
    owner.get(f"/api/workspace/chats/{SESSION}?from=700")
    assert [dict(each.url.params) for each in workspace.asked] == [
        {"before": "700"},
        {"from": "700"},
    ]
    assert owner.get(f"/api/workspace/chats/{SESSION}?before=-1").status_code == 400
    assert len(workspace.asked) == 2


@pytest.mark.parametrize(
    ("given", "sent"),
    [
        ({"kind": "start", "round": ROUND}, {"round": ROUND}),
        ({"kind": "consolidate", "round": ROUND}, {"round": ROUND}),
        ({"kind": "auto", "round": ROUND, "text": "off"}, {"round": ROUND, "text": "off"}),
        ({"kind": "say", "session": SESSION, "text": " bok "}, {"session": SESSION, "text": "bok"}),
        ({"kind": "answer", "session": SESSION, "text": "no"}, {"session": SESSION, "text": "no"}),
        (
            {"kind": "answer", "session": SESSION, "text": '{"Pushati?": "Pushaj"}'},
            {"session": SESSION, "text": '{"Pushati?": "Pushaj"}'},
        ),
        ({"kind": "archive", "session": SESSION}, {"session": SESSION}),
        ({"kind": "stop", "session": SESSION}, {"session": SESSION}),
        (
            {"kind": "move", "session": SESSION, "round": ROUND},
            {"session": SESSION, "round": ROUND},
        ),
        ({"kind": "close", "session": SESSION}, {"session": SESSION}),
        (
            {"kind": "rename", "session": SESSION, "text": " Izvoz "},
            {"session": SESSION, "text": "Izvoz"},
        ),
        (
            {"kind": "model", "session": SESSION, "text": "sonnet"},
            {"session": SESSION, "text": "sonnet"},
        ),
        (
            {"kind": "effort", "session": SESSION, "text": "xhigh"},
            {"session": SESSION, "text": "xhigh"},
        ),
        (
            {"kind": "chat", "folder": "/work/alpha", "text": "nastavi"},
            {"folder": "/work/alpha", "text": "nastavi"},
        ),
        (
            {"kind": "chat", "folder": "/work/alpha", "text": "nastavi", "model": "fable"},
            {"folder": "/work/alpha", "text": "nastavi", "model": "fable"},
        ),
        (
            {"kind": "chat", "folder": "/work/alpha", "text": "pregledaj", "model": None},
            {"folder": "/work/alpha", "text": "pregledaj"},
        ),
        (
            {
                "kind": "chat",
                "folder": "/work/alpha",
                "text": "nastavi",
                "engine": "codex",
                "model": "gpt-5.5-codex",
            },
            {
                "folder": "/work/alpha",
                "text": "nastavi",
                "engine": "codex",
                "model": "gpt-5.5-codex",
            },
        ),
        (
            {"kind": "chat", "from": SESSION, "engine": "codex", "model": "gpt-5.5-codex"},
            {"from": SESSION, "engine": "codex", "model": "gpt-5.5-codex"},
        ),
        ({"kind": "chat", "from": SESSION}, {"from": SESSION}),
        ({"kind": "signin", "text": "codex"}, {"text": "codex"}),
        (
            {
                "kind": "signin",
                "text": "codex",
                "address": " http://localhost:1455/auth/callback?code=a&state=b ",
            },
            {"text": "codex", "address": "http://localhost:1455/auth/callback?code=a&state=b"},
        ),
        (
            {
                "kind": "chat",
                "folder": "/work/alpha",
                "text": "pregledaj",
                "when": {"on": "time", "at": "2026-11-16T03:30:00+01:00", "every": "day"},
            },
            {
                "folder": "/work/alpha",
                "text": "pregledaj",
                "when": {"on": "time", "at": "2026-11-16T02:30:00+00:00", "every": "day"},
            },
        ),
        (
            {"kind": "start", "round": ROUND, "when": {"on": "below", "percent": 40, "pause": 90}},
            {"round": ROUND, "when": {"on": "below", "percent": 40, "pause": 90}},
        ),
        (
            {"kind": "start", "round": ROUND, "when": {"on": "round", "round": "drugi.krug"}},
            {"round": ROUND, "when": {"on": "round", "round": "drugi.krug"}},
        ),
        ({"kind": "cancel", "round": ROUND}, {"round": ROUND}),
        ({"kind": "cancel", "text": "42"}, {"text": "42"}),
    ],
)
def test_each_command_is_kept_and_handed_to_the_workspace(owner, workspace, given, sent):
    workspace.answer = (200, {"state": "sent"})
    answer = owner.post("/api/workspace/commands", given, JSON).json()
    command = Command.objects.get()
    assert (answer["id"], answer["kind"], answer["state"]) == (command.pk, given["kind"], "sent")
    [asked] = workspace.asked
    assert (asked.method, asked.url.path) == ("POST", "/ponistra/commands")
    assert json.loads(asked.content) == {
        "id": command.pk,
        "kind": given["kind"],
        "auto": False,
        **sent,
    }
    assert owner.get("/api/workspace/commands").json()["commands"] == [answer]


def test_a_new_chat_keeps_the_session_the_workspace_gave_it(owner, workspace):
    workspace.answer = (200, {"state": "done", "session": SESSION})
    given = {"kind": "chat", "folder": "/work/alpha", "text": "nastavi"}
    answer = owner.post("/api/workspace/commands", given, JSON).json()
    assert (answer["session"], answer["state"]) == (SESSION, "done")


def test_round_worker_is_scoped_to_the_coordinator_and_needs_workspace_support(owner, workspace):
    pair = {"engine": "codex", "model": "gpt-6.3-astra"}
    given = {"kind": "chat", "folder": "/work/alpha", "text": "nastavi", **pair, "worker": pair}
    refused = owner.post("/api/workspace/commands", given, JSON).json()
    assert (refused["state"], refused["error"]) == ("failed", "round_workers_unavailable")
    assert [r.method for r in workspace.asked] == ["GET"]
    workspace.answer = (200, {"roundWorkers": True, "state": "done", "session": SESSION})
    answer = owner.post("/api/workspace/commands", given, JSON).json()
    assert answer["session"] == SESSION
    assert json.loads(workspace.asked[-1].content) == {**given, "id": answer["id"], "auto": False}
    for worker, error in (
        ({}, "invalid_worker"),
        (None, "invalid_worker"),
        ({**pair, "engine": "!"}, "invalid_engine"),
        ({**pair, "model": ""}, "invalid_model"),
    ):
        result = owner.post("/api/workspace/commands", {**given, "worker": worker}, JSON)
        assert (result.status_code, result.json()) == (400, {"error": error})
    assert len(workspace.asked) == 3
    other = {"kind": "chat", "folder": "/work/beta", "text": "nastavi"}
    owner.post("/api/workspace/commands", other, JSON)
    assert len(workspace.asked) == 4
    assert "worker" not in json.loads(workspace.asked[-1].content)


def test_only_the_owner_can_store_and_start_an_engine_favorite(api, settings, workspace):
    settings.WORKSPACE = "owner@example.com"
    change = {"favorite": {"action": "pin", "folder": "/work/alpha", "id": None}}
    assert api.post("/api/workspace/defaults", change, JSON).status_code == 403
    assert workspace.asked == []


def test_a_favorite_uses_the_linked_workspace_and_checks_the_two_roles(owner, workspace):
    url = "/api/workspace/defaults"
    role = {"engine": "codex", "model": "sample", "effort": "high"}
    pair = {"action": "save", "name": "Deep", "coordinator": role, "worker": role}
    response = owner.post(url, {"favorite": pair}, JSON)
    assert response.status_code == 409
    assert response.json()["error"] == "round_favorites_unavailable"
    assert [r.method for r in workspace.asked] == ["GET"]
    workspace.answer = (200, {"roundFavorites": True, "state": "done", "session": SESSION})
    assert owner.post(url, {"favorite": pair}, JSON).status_code == 200
    assert json.loads(workspace.asked[-1].content) == {"favorite": pair}
    bad = {**pair, "worker": {**role, "effort": "bad!"}}
    assert owner.post(url, {"favorite": bad}, JSON).status_code == 400
    given = {"kind": "chat", "folder": "/work/alpha", "text": "nastavi", "favorite": SESSION}
    commands = "/api/workspace/commands"
    assert owner.post(commands, {**given, "model": "other"}, JSON).status_code == 400
    command = owner.post(commands, given, JSON).json()
    assert command["session"] == SESSION
    assert json.loads(workspace.asked[-1].content)["favorite"] == SESSION


def test_a_message_the_workspace_took_back_is_cancelled_at_once(owner, workspace):
    workspace.answer = (200, {"state": "done"})
    said = owner.post(
        "/api/workspace/commands", {"kind": "say", "session": SESSION, "text": "x"}, JSON
    ).json()
    cancel = {"kind": "cancel", "text": str(said["id"])}
    assert owner.post("/api/workspace/commands", cancel, JSON).json()["state"] == "done"
    assert (Command.objects.get(pk=said["id"]).state, Command.objects.get(pk=said["id"]).error) == (
        "failed",
        "cancelled",
    )


def test_a_message_already_read_stays_as_it_was(owner, workspace):
    workspace.answer = (200, {"state": "done"})
    said = owner.post(
        "/api/workspace/commands", {"kind": "say", "session": SESSION, "text": "x"}, JSON
    ).json()
    workspace.answer = (409, {"error": "already_read"})
    cancel = {"kind": "cancel", "text": str(said["id"])}
    assert owner.post("/api/workspace/commands", cancel, JSON).json()["error"] == "already_read"
    assert Command.objects.get(pk=said["id"]).state == "done"


def test_a_message_carries_the_images_the_owner_uploaded(owner, workspace):
    workspace.answer = (200, {"state": "sent"})
    png = uploaded(owner, PNG)["sha256"]
    given = {"kind": "say", "session": SESSION, "text": "Što je ovo?", "images": [png]}
    answer = owner.post("/api/workspace/commands", given, JSON).json()
    assert answer["images"] == 1
    [asked] = workspace.asked
    assert json.loads(asked.content)["images"] == [
        {"media_type": "image/png", "data": base64.b64encode(PNG).decode()}
    ]


def test_a_message_carries_no_file_but_an_image_of_its_own(owner, workspace):
    colleague = Client()
    colleague.force_login(User.objects.create_user("kolega@example.com", "Kamen-Most-Rijeka-72"))
    text = uploaded(owner, b"plain words")["sha256"]
    theirs = uploaded(colleague, PNG + b"theirs")["sha256"]
    for sha256 in (text, theirs):
        given = {"kind": "say", "session": SESSION, "text": "x", "images": [sha256]}
        response = owner.post("/api/workspace/commands", given, JSON)
        assert (response.status_code, response.json()) == (400, {"error": "invalid_images"})
    assert workspace.asked == []


@pytest.mark.parametrize(
    ("given", "error"),
    [
        ({"kind": "delete"}, "invalid_command"),
        ({"kind": "start", "round": "krug jedan"}, "invalid_round"),
        ({"kind": "push"}, "invalid_session"),
        ({"kind": "say", "session": "../projects", "text": "x"}, "invalid_session"),
        ({"kind": "say", "session": SESSION, "text": "  "}, "invalid_text"),
        ({"kind": "answer", "session": SESSION, "text": "maybe"}, "invalid_text"),
        ({"kind": "answer", "session": SESSION, "text": '{"Pushati?": " "}'}, "invalid_text"),
        ({"kind": "answer", "session": SESSION, "text": '["Pushaj"]'}, "invalid_text"),
        ({"kind": "rename", "session": SESSION, "text": "dva\nretka"}, "invalid_text"),
        ({"kind": "rename", "session": SESSION, "text": "x" * 101}, "invalid_text"),
        ({"kind": "auto", "round": ROUND, "text": "sometimes"}, "invalid_text"),
        ({"kind": "model", "session": SESSION, "text": "Opus 5.5"}, "invalid_model"),
        ({"kind": "effort", "session": SESSION, "text": "Very high"}, "invalid_effort"),
        ({"kind": "effort", "text": "high"}, "invalid_session"),
        (
            {"kind": "chat", "folder": "/work/alpha", "text": "x", "engine": "Codex"},
            "invalid_engine",
        ),
        ({"kind": "signin"}, "invalid_engine"),
        ({"kind": "signin", "text": "codex", "address": "dva dijela"}, "invalid_address"),
        ({"kind": "signin", "text": "codex", "address": 5}, "invalid_address"),
        ({"kind": "model", "text": "opus"}, "invalid_session"),
        ({"kind": "move", "session": SESSION}, "invalid_round"),
        ({"kind": "move", "round": ROUND}, "invalid_session"),
        ({"kind": "chat", "folder": "work", "text": "nastavi"}, "invalid_folder"),
        ({"kind": "chat", "from": "../projects"}, "invalid_session"),
        ({"kind": "chat", "from": SESSION, "engine": "Codex"}, "invalid_engine"),
        (
            {"kind": "chat", "from": SESSION, "when": {"on": "below", "percent": 40}},
            "invalid_when",
        ),
        (
            {"kind": "chat", "folder": "/work/alpha", "text": "x", "model": "Opus 5.5"},
            "invalid_model",
        ),
        ({"kind": "chat", "folder": "/work/alpha", "text": "x", "model": 5}, "invalid_model"),
        ({"kind": "say", "session": SESSION, "text": "x", "images": "a"}, "invalid_images"),
        ({"kind": "say", "session": SESSION, "text": "x", "images": ["0" * 64]}, "invalid_images"),
        ({"kind": "say", "session": SESSION, "text": "x", "images": ["x"]}, "invalid_images"),
        ({"kind": "start", "round": ROUND, "when": {"on": "rain"}}, "invalid_when"),
        ({"kind": "start", "round": ROUND, "when": {"on": "below", "percent": 0}}, "invalid_when"),
        ({"kind": "start", "round": ROUND, "when": {"on": "red", "pause": 101}}, "invalid_when"),
        (
            {"kind": "start", "round": ROUND, "when": {"on": "time", "at": "2026-11-16T03:30"}},
            "invalid_when",
        ),
        (
            {
                "kind": "start",
                "round": ROUND,
                "when": {"on": "time", "at": "2026-11-16T03:30:00Z", "every": "day"},
            },
            "invalid_when",
        ),
        ({"kind": "cancel", "text": "x"}, "invalid_text"),
        ({"kind": "restart", "text": "later"}, "invalid_text"),
    ],
)
def test_a_command_is_asked_only_what_it_knows(owner, workspace, given, error):
    response = owner.post("/api/workspace/commands", given, JSON)
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert workspace.asked == []
    assert not Command.objects.exists()


@pytest.mark.parametrize(
    ("answer", "error"),
    [
        ((409, {"error": "workspace_busy"}), "workspace_busy"),
        ((404, {"error": "no_round"}), "no_round"),
        ((500, {"error": "unread"}), "workspace_unreachable"),
        # Asked again, a command it knows is answered with what became of it.
        ((200, {"state": "failed", "error": "chat_busy"}), "chat_busy"),
    ],
)
def test_a_command_the_workspace_refuses_is_kept_as_failed(owner, workspace, answer, error):
    workspace.answer = answer
    response = owner.post("/api/workspace/commands", {"kind": "start", "round": ROUND}, JSON)
    assert (response.status_code, response.json()["state"]) == (200, "failed")
    assert Command.objects.get().error == error


@pytest.mark.parametrize(
    "given",
    [
        {"kind": "push", "round": ROUND},
        {"kind": "push", "session": SESSION},
        {"kind": "restart"},
    ],
)
def test_a_push_or_restart_waits_for_the_owner_to_confirm_within_a_working_day(
    owner, workspace, given
):
    workspace.answer = (200, {"state": "taken"})
    session = owner.session
    session[CONFIRMED] = (timezone.now() - CONFIRMED_FOR).isoformat()
    session.save()
    response = owner.post("/api/workspace/commands", given, JSON)
    assert (response.status_code, response.json()) == (403, {"error": "confirm_required"})
    assert workspace.asked == []
    session = owner.session
    session[CONFIRMED] = (timezone.now() - sessions.CONFIRMED_FOR * 6).isoformat()
    session.save()
    assert owner.post("/api/workspace/commands", given, JSON).json()["state"] == "taken"


@pytest.mark.parametrize("how", ["finish", "force"])
def test_a_restart_says_how_it_goes_while_chats_work_and_one_waiting_is_cancelled(
    owner, workspace, how
):
    session = owner.session
    session[CONFIRMED] = timezone.now().isoformat()
    session.save()
    workspace.answer = (200, {"state": "waiting"})
    restart = owner.post("/api/workspace/commands", {"kind": "restart", "text": how}, JSON).json()
    assert json.loads(workspace.asked[-1].content)["text"] == how
    assert restart["state"] == "waiting"
    workspace.answer = (200, {"state": "done"})
    cancel = {"kind": "cancel", "text": str(restart["id"])}
    assert owner.post("/api/workspace/commands", cancel, JSON).json()["state"] == "done"
    cancelled = Command.objects.get(pk=restart["id"])
    assert (cancelled.state, cancelled.error) == ("failed", "cancelled")


def test_nobody_but_the_owner_asks_the_workspace(api, settings, workspace):
    settings.WORKSPACE = "owner@example.com"
    given = {"kind": "start", "round": ROUND}
    assert api.post("/api/workspace/commands", given, JSON).status_code == 403
    assert api.get("/api/workspace/commands").status_code == 403
    assert api.get(f"/api/workspace/chats/{SESSION}").status_code == 403
    assert workspace.asked == []


def test_the_workspace_reports_how_its_commands_went_and_never_takes_one_back(client, settings):
    settings.WORKSPACE_TOKEN = "token"
    sent, taken, slow = (Command.objects.create(kind=Command.Kind.SAY) for _ in range(3))
    taken.state = Command.State.DONE
    taken.save()
    # One the workspace gave no answer to in time is whatever it says of it afterwards.
    slow.state, slow.error = Command.State.FAILED, "workspace_slow"
    slow.save()
    outcomes = [
        {"id": sent.pk, "state": "failed", "error": "chat_busy"},
        {"id": taken.pk, "state": "taken"},
        {"id": slow.pk, "state": "done"},
        {"id": "x", "state": "done"},
    ]
    response = client.post(
        "/api/workspace/changed",
        {"commands": outcomes},
        JSON,
        HTTP_AUTHORIZATION="Bearer token",
    )
    assert response.status_code == 204
    sent.refresh_from_db()
    taken.refresh_from_db()
    slow.refresh_from_db()
    assert (sent.state, sent.error, taken.state) == ("failed", "chat_busy", "done")
    assert (slow.state, slow.error) == ("done", "")


def test_a_chat_waiting_on_a_condition_names_each_session_it_starts(client, settings):
    settings.WORKSPACE_TOKEN = "token"
    waiting = Command.objects.create(kind=Command.Kind.CHAT, state=Command.State.WAITING)
    started = "0244db82-f45d-4599-bad9-2c61f5d5463c"
    for state in ("waiting", "done"):
        client.post(
            "/api/workspace/changed",
            {"commands": [{"id": waiting.pk, "state": state, "session": started}]},
            JSON,
            HTTP_AUTHORIZATION="Bearer token",
        )
    waiting.refresh_from_db()
    assert (waiting.state, waiting.session) == ("done", started)


def _plan(api, title):
    page = uploaded(api, f"<!doctype html><html><body>{title}</body></html>".encode())["sha256"]
    return create(api, "file", title, blob=page, extension="html")


def test_each_project_is_shown_the_board_of_its_plan(owner, workspace):
    alpha = _plan(owner, "Plan Alpha")
    opus = _plan(owner, "Plan OPUS")
    _plan(owner, "Planovi")
    names = ["alpha", "opus-library", "alphabet", None]
    workspace.answer = (
        200,
        {"projects": [{"name": name, "path": f"/work/{name}"} for name in names], "restart": None},
    )
    plans = [project["plan"] for project in owner.get("/api/workspace/projects").json()["projects"]]
    assert plans == [
        None,
        {"title": "Plan Alpha", "path": f"/p/{compact(UUID(alpha))}"},
        None,
        {"title": "Plan OPUS", "path": f"/p/{compact(UUID(opus))}"},
    ]


def test_a_plan_the_owner_cannot_read_is_not_shown(owner, workspace):
    other = Client()
    other.force_login(User.objects.create_user("ana@example.com", "Kamen-Most-Rijeka-71"))
    _plan(other, "Plan Alpha")
    workspace.answer = (200, {"projects": [{"name": "alpha", "path": "/work/alpha"}]})
    assert owner.get("/api/workspace/projects").json()["projects"][0]["plan"] is None


def test_the_projects_stand_by_name_as_croatian_orders_it_the_general_one_first(owner, workspace):
    names = ["žaba", "čelik", None, "Dida", "cvijet", "zeta"]
    workspace.answer = (
        200,
        {"projects": [{"name": name, "path": f"/work/{name}"} for name in names], "restart": None},
    )
    listed = owner.get("/api/workspace/projects").json()["projects"]
    assert [project["name"] for project in listed] == [
        None,
        "cvijet",
        "čelik",
        "Dida",
        "zeta",
        "žaba",
    ]


def _listed(owner, workspace, **alpha):
    workspace.answer = (
        200,
        {
            "projects": [
                {"name": "alpha", "path": "/work/alpha", "chats": [], "rounds": [], **alpha},
                {"name": "beta", "path": "/work/beta", "chats": [], "rounds": []},
            ]
        },
    )
    return {
        project["name"]: project["aside"]
        for project in owner.get("/api/workspace/projects").json()["projects"]
    }


def _ran(when):
    return [{"id": "a", "at": when.isoformat().replace("+00:00", "Z")}]


def test_a_project_put_under_others_stays_there_until_something_in_it_runs(owner, workspace):
    before = timezone.now()
    put = owner.post("/api/workspace/projects", {"name": "alpha", "aside": True}, JSON)
    assert put.status_code == 204
    assert _listed(owner, workspace, chats=_ran(before)) == {"alpha": True, "beta": False}
    ran = _ran(timezone.now())
    assert _listed(owner, workspace, chats=ran) == {"alpha": False, "beta": False}
    assert _listed(owner, workspace, chats=ran) == {"alpha": False, "beta": False}
    owner.post("/api/workspace/projects", {"name": "alpha", "aside": True}, JSON)
    assert _listed(owner, workspace, chats=ran) == {"alpha": True, "beta": False}


def test_a_round_begun_in_a_project_under_others_brings_it_back(owner, workspace):
    owner.post("/api/workspace/projects", {"name": "alpha", "aside": True}, JSON)
    begun = {"created": timezone.now().isoformat(), "coordinator": {"at": None}, "chats": []}
    assert _listed(owner, workspace, rounds=[begun]) == {"alpha": False, "beta": False}


def test_the_owner_brings_a_project_back_from_others(owner, workspace):
    owner.post("/api/workspace/projects", {"name": "alpha", "aside": True}, JSON)
    back = owner.post("/api/workspace/projects", {"name": "alpha", "aside": False}, JSON)
    assert back.status_code == 204
    assert not Aside.objects.exists()
    assert _listed(owner, workspace) == {"alpha": False, "beta": False}


@pytest.mark.parametrize(
    ("given", "error"),
    [
        ({"aside": True}, "invalid_name"),
        ({"name": "", "aside": True}, "invalid_name"),
        ({"name": "../alpha", "aside": True}, "invalid_name"),
        ({"name": "alpha"}, "invalid_aside"),
        ({"name": "alpha", "aside": "yes"}, "invalid_aside"),
    ],
)
def test_only_a_project_named_and_put_one_way_or_the_other_is_moved(owner, given, error):
    refused = owner.post("/api/workspace/projects", given, JSON)
    assert (refused.status_code, refused.json()) == (400, {"error": error})


def test_nobody_but_the_owner_moves_a_project(api, settings):
    settings.WORKSPACE = "owner@example.com"
    moved = api.post("/api/workspace/projects", {"name": "alpha", "aside": True}, JSON)
    assert moved.status_code == 403
    assert not Aside.objects.exists()


def test_the_owner_hides_an_engines_limits_and_shows_them_again(owner, workspace):
    hidden = owner.post("/api/workspace/engines", {"name": "codex", "limits": False}, JSON)
    assert hidden.status_code == 204
    owner.post("/api/workspace/engines", {"name": "codex", "limits": False}, JSON)
    owner.post("/api/workspace/engines", {"name": "antigravity", "limits": False}, JSON)
    assert owner.get("/api/workspace/projects").json()["hidden"] == ["antigravity", "codex"]
    shown = owner.post("/api/workspace/engines", {"name": "codex", "limits": True}, JSON)
    assert shown.status_code == 204
    assert owner.get("/api/workspace/projects").json()["hidden"] == ["antigravity"]


def test_the_owner_chooses_the_default_models_the_workspace_keeps(owner, workspace):
    workspace.answer = (200, {"chat": "opus", "coordinator": None})
    chosen = owner.post("/api/workspace/defaults", {"chat": "opus", "coordinator": None}, JSON)
    assert (chosen.status_code, chosen.json()) == (200, {"chat": "opus", "coordinator": None})
    [asked] = workspace.asked
    assert (asked.method, asked.url.path) == ("POST", "/ponistra/defaults")
    assert json.loads(asked.content) == {"chat": "opus", "coordinator": None}


def test_the_owner_chooses_each_models_default_effort(owner, workspace):
    efforts = {"codex/gpt-6.3-astra": "xhigh", "claude/opus": None}
    workspace.answer = (
        200,
        {"chat": None, "coordinator": None, "efforts": {"codex/gpt-6.3-astra": "xhigh"}},
    )
    chosen = owner.post("/api/workspace/defaults", {"efforts": efforts}, JSON)
    assert chosen.status_code == 200
    [asked] = workspace.asked
    assert json.loads(asked.content) == {"efforts": efforts}


@pytest.mark.parametrize(
    "efforts",
    [
        {},
        [],
        {"codex": "high"},
        {"codex/gpt": "Very high"},
        {"Codex/gpt": "high"},
        {"codex/gpt": 3},
    ],
)
def test_only_an_effort_or_none_is_a_models_default(owner, workspace, efforts):
    refused = owner.post("/api/workspace/defaults", {"efforts": efforts}, JSON)
    assert (refused.status_code, refused.json()) == (400, {"error": "invalid_effort"})
    assert workspace.asked == []


@pytest.mark.parametrize("given", [{}, {"chat": ""}, {"coordinator": 5}, {"chat": "a b"}])
def test_only_a_model_or_none_is_a_default(owner, workspace, given):
    refused = owner.post("/api/workspace/defaults", given, JSON)
    assert (refused.status_code, refused.json()) == (400, {"error": "invalid_model"})
    assert workspace.asked == []


def test_nobody_but_the_owner_chooses_the_default_models(api, settings, workspace):
    settings.WORKSPACE = "owner@example.com"
    refused = api.post("/api/workspace/defaults", {"chat": "opus"}, JSON)
    assert refused.status_code == 403
    assert workspace.asked == []


@pytest.mark.parametrize(
    ("given", "error"),
    [
        ({"limits": False}, "invalid_engine"),
        ({"name": "Codex", "limits": False}, "invalid_engine"),
        ({"name": "codex"}, "invalid_limits"),
        ({"name": "codex", "limits": "no"}, "invalid_limits"),
    ],
)
def test_only_an_engine_named_and_shown_or_hidden_is_changed(owner, given, error):
    refused = owner.post("/api/workspace/engines", given, JSON)
    assert (refused.status_code, refused.json()) == (400, {"error": error})


def test_nobody_but_the_owner_hides_an_engines_limits(api, settings):
    settings.WORKSPACE = "owner@example.com"
    hidden = api.post("/api/workspace/engines", {"name": "codex", "limits": False}, JSON)
    assert hidden.status_code == 403
    assert not Hidden.objects.exists()


@pytest.mark.parametrize("token", ["", "Bearer wrong", "token"])
def test_the_workspace_tells_of_a_change_only_with_its_token(client, settings, token):
    settings.WORKSPACE_TOKEN = "token"
    response = client.post("/api/workspace/changed", HTTP_AUTHORIZATION=token)
    assert response.status_code == 403


def test_without_a_token_no_change_is_heard(client, settings):
    settings.WORKSPACE_TOKEN = ""
    assert client.post("/api/workspace/changed", HTTP_AUTHORIZATION="Bearer ").status_code == 403


def _listened() -> bool:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND query = %s",
            [f"LISTEN {live.CHANGES}"],
        )
        return cursor.fetchone() is not None


async def _listening() -> None:
    """Until live's listener has begun to listen: a change told before then reaches no tab."""
    with fail_after(5):
        while not await database(_listened)():
            await sleep(0.05)


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_change_in_the_workspace_reaches_its_owners_tabs(settings):
    cookie, _, ana = await colleague_cookie()
    settings.WORKSPACE = ana.email
    settings.WORKSPACE_TOKEN = "token"
    async with create_task_group() as tg:
        tg.start_soon(live.listen)
        tab = Tab(cookie, tg)
        await tab.state()
        await _listening()

        def told():
            return Client().post("/api/workspace/changed", HTTP_AUTHORIZATION="Bearer token")

        assert (await database(told)()).status_code == 204
        heard = set()
        with move_on_after(5):
            while "workspace" not in heard:
                heard.update((await tab.state()).get("areas", []))
        assert "workspace" in heard
        tg.cancel_scope.cancel()


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_project_put_under_others_reaches_its_owners_tabs():
    cookie, _, ana = await colleague_cookie()
    async with create_task_group() as tg:
        tg.start_soon(live.listen)
        tab = Tab(cookie, tg)
        await tab.state()
        await _listening()
        await database(Aside.objects.create)(owner=ana, name="alpha")
        heard = set()
        with move_on_after(5):
            while "workspace" not in heard:
                heard.update((await tab.state()).get("areas", []))
        assert "workspace" in heard
        tg.cancel_scope.cancel()


FILE = {"folder": "/work/ponistra", "path": "backend/app.py"}
HASHED = "a" * 64


def test_the_owner_lists_a_folder_of_a_project_through_the_workspace(owner, workspace):
    listed = {"path": "backend", "entries": [{"name": "app.py", "kind": "file", "size": 4}]}
    workspace.answer = (200, listed)
    response = owner.get("/api/workspace/files", {"folder": "/work/ponistra", "path": "backend"})
    assert response.json() == listed
    [asked] = workspace.asked
    assert asked.url.path == "/ponistra/files"
    assert dict(asked.url.params) == {"folder": "/work/ponistra", "path": "backend"}
    assert asked.headers["Authorization"] == "Bearer token"


def test_the_owner_reads_a_file_and_writes_it_while_it_is_unchanged(owner, workspace):
    workspace.answer = (200, {"kind": "text", "text": "x = 1\n", "hash": HASHED})
    assert owner.get("/api/workspace/file", FILE).json()["text"] == "x = 1\n"
    workspace.answer = (200, {"hash": "b" * 64})
    given = {**FILE, "text": "x = 2\n", "hash": HASHED}
    assert owner.post("/api/workspace/file", given, JSON).json() == {"hash": "b" * 64}
    read, written = workspace.asked
    assert read.url.path == "/ponistra/files/read"
    assert (written.method, written.url.path) == ("POST", "/ponistra/files/write")
    assert json.loads(written.content) == given


@pytest.mark.parametrize(
    "answer",
    [(409, {"error": "changed"}), (403, {"error": "outside"}), (413, {"error": "too_large"})],
)
def test_the_workspace_refusing_a_file_says_why(owner, workspace, answer):
    workspace.answer = answer
    response = owner.post("/api/workspace/file", {**FILE, "text": "", "hash": HASHED}, JSON)
    assert (response.status_code, response.json()) == answer


def test_a_refused_token_is_a_fault_of_the_link_not_of_the_file(owner, workspace):
    workspace.answer = (403, {"error": "refused"})
    response = owner.get("/api/workspace/file", FILE)
    assert (response.status_code, response.json()) == (502, {"error": "workspace_unreachable"})


@pytest.mark.parametrize(
    "given, error",
    [
        ({"path": "a"}, "invalid_folder"),
        ({"folder": "work", "path": "a"}, "invalid_folder"),
        ({**FILE, "hash": HASHED}, "invalid_text"),
        ({**FILE, "text": "", "hash": "abc"}, "invalid_hash"),
        ({**FILE, "path": "a\0b", "text": "", "hash": HASHED}, "invalid_path"),
    ],
)
def test_a_file_is_asked_only_what_it_knows(owner, workspace, given, error):
    response = owner.post("/api/workspace/file", given, JSON)
    assert (response.status_code, response.json()) == (400, {"error": error})
    assert workspace.asked == []


def test_a_file_is_written_only_by_an_owner_who_confirmed_within_a_working_day(owner, workspace):
    session = owner.session
    session[CONFIRMED] = (timezone.now() - CONFIRMED_FOR).isoformat()
    session.save()
    response = owner.post("/api/workspace/file", {**FILE, "text": "", "hash": HASHED}, JSON)
    assert (response.status_code, response.json()) == (403, {"error": "confirm_required"})
    assert workspace.asked == []


def test_nobody_but_the_owner_reaches_the_files(api, settings, workspace):
    settings.WORKSPACE = "owner@example.com"
    assert api.get("/api/workspace/files", {"folder": "/work"}).status_code == 403
    assert api.get("/api/workspace/file", FILE).status_code == 403
    assert api.get("/api/workspace/file/raw", FILE).status_code == 403
    assert workspace.asked == []


async def collected(response) -> bytes:
    return b"".join([part async for part in response.streaming_content])


def test_the_owner_downloads_a_file_as_the_workspace_sends_it(owner, settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    sent = bytes(range(256)) * 10

    def answered(request):
        assert request.url.path == "/ponistra/files/raw"
        return httpx2.Response(200, content=sent, headers={"content-length": str(len(sent))})

    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )
    response = owner.get("/api/workspace/file/raw", FILE)
    assert response.status_code == 200
    assert async_to_sync(collected)(response) == sent
    assert response["Content-Disposition"] == 'attachment; filename="app.py"'
    assert response["Content-Length"] == str(len(sent))


@pytest.mark.parametrize(
    "path, given, sent",
    [
        (
            "folder",
            {"folder": "/work/ponistra", "path": "docs", "name": "nova"},
            {"folder": "/work/ponistra", "path": "docs", "name": "nova"},
        ),
        (
            "rename",
            {"folder": "/work/ponistra", "path": "a.txt", "to": "docs/a.txt"},
            {"folder": "/work/ponistra", "path": "a.txt", "to": "docs/a.txt"},
        ),
        (
            "remove",
            {"folder": "/work/ponistra", "paths": ["a.txt", "docs"]},
            {"folder": "/work/ponistra", "paths": ["a.txt", "docs"]},
        ),
    ],
)
def test_the_owner_changes_a_projects_files_through_the_workspace(
    owner, workspace, path, given, sent
):
    workspace.answer = (200, {"path": "x"})
    response = owner.post(f"/api/workspace/files/{path}", given, JSON)
    assert response.status_code in (200, 201, 204)
    [asked] = workspace.asked
    assert (asked.method, asked.url.path) == ("POST", f"/ponistra/files/{path}")
    assert json.loads(asked.content) == sent


@pytest.mark.parametrize(
    "path, given, error",
    [
        ("remove", {"folder": "/work/ponistra", "paths": []}, "invalid_paths"),
        ("remove", {"folder": "/work/ponistra", "paths": ["a\0b"]}, "invalid_path"),
        ("remove", {"paths": ["a"]}, "invalid_folder"),
        ("rename", {"folder": "/work/ponistra", "path": "a", "to": None}, "invalid_path"),
        ("put", {"folder": "/work/ponistra", "path": "", "name": "a", "blob": "b" * 64}, None),
    ],
)
def test_a_change_is_asked_only_what_it_knows(owner, workspace, path, given, error):
    response = owner.post(f"/api/workspace/files/{path}", given, JSON)
    assert (response.status_code, response.json()) == (400, {"error": error or "invalid_blob"})
    assert workspace.asked == []


def test_the_workspace_refusing_a_change_says_why(owner, workspace):
    workspace.answer = (409, {"error": "file_exists"})
    given = {"folder": "/work/ponistra", "path": "", "name": "docs"}
    response = owner.post("/api/workspace/files/folder", given, JSON)
    assert (response.status_code, response.json()) == (409, {"error": "file_exists"})


def test_an_uploaded_file_reaches_the_workspace_whole(owner, settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    data = bytes(range(256)) * 300
    blob = uploaded(owner, data)["sha256"]
    asked = []

    async def answered(request):
        asked.append((request, b"".join([part async for part in request.stream])))
        return httpx2.Response(200, json={"path": "docs/a.bin", "size": len(data)})

    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )
    given = {"folder": "/work/ponistra", "path": "docs", "name": "a.bin", "blob": blob}
    response = owner.post("/api/workspace/files/put", given, JSON)
    assert (response.status_code, response.json()["path"]) == (201, "docs/a.bin")
    [(request, sent)] = asked
    assert (request.method, request.url.path) == ("POST", "/ponistra/files/put")
    assert dict(request.url.params) == {"folder": "/work/ponistra", "path": "docs", "name": "a.bin"}
    assert sent == data


def test_a_picture_is_shown_in_place_and_a_player_gets_its_range(owner, settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    ranges = []

    def answered(request):
        ranges.append(request.headers.get("Range"))
        if request.headers.get("Range") == "bytes=4-7":
            headers = {"content-length": "4", "content-range": f"bytes 4-7/{len(PNG)}"}
            return httpx2.Response(206, content=PNG[4:8], headers=headers)
        return httpx2.Response(200, content=PNG, headers={"content-length": str(len(PNG))})

    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )
    response = owner.get("/api/workspace/file/raw", FILE, headers={"Range": "bytes=4-7"})
    assert (response.status_code, response["Content-Type"]) == (206, "image/png")
    assert response["Content-Disposition"] == 'inline; filename="app.py"'
    assert response["Content-Range"] == f"bytes 4-7/{len(PNG)}"
    assert async_to_sync(collected)(response) == PNG[4:8]
    assert ranges == ["bytes=0-1023", "bytes=4-7"]
    response = owner.get("/api/workspace/file/raw", {**FILE, "download": "1"})
    assert response["Content-Disposition"] == 'attachment; filename="app.py"'
    assert async_to_sync(collected)(response) == PNG


def test_a_picture_is_drawn_small_by_the_reader(owner, settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    drawn = []

    def answered(request):
        return httpx2.Response(200, content=PNG, headers={"content-length": str(len(PNG))})

    def ask(kind, path, **options):
        drawn.append((kind, path.read_bytes(), options))
        return b"webp"

    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )
    monkeypatch.setattr("apps.workspace.views.reading.ask", ask)
    response = owner.get("/api/workspace/file/picture", FILE)
    assert (response.status_code, response.content) == (200, b"webp")
    assert drawn == [("preview", PNG, {"pdf": False})]


@pytest.mark.parametrize("path", ["folder", "rename", "remove", "put"])
def test_files_change_only_for_an_owner_who_confirmed_within_a_working_day(owner, workspace, path):
    session = owner.session
    session[CONFIRMED] = (timezone.now() - CONFIRMED_FOR).isoformat()
    session.save()
    response = owner.post(f"/api/workspace/files/{path}", {**FILE, "paths": ["a"]}, JSON)
    assert (response.status_code, response.json()) == (403, {"error": "confirm_required"})
    assert workspace.asked == []


@pytest.mark.parametrize("path", ["folder", "rename", "remove", "put"])
def test_nobody_but_the_owner_changes_the_files(api, settings, workspace, path):
    settings.WORKSPACE = "owner@example.com"
    assert api.post(f"/api/workspace/files/{path}", FILE, JSON).status_code == 403
    assert api.get("/api/workspace/file/picture", FILE).status_code == 403
    assert workspace.asked == []


TREE = {
    "": [
        {"name": "docs", "kind": "folder", "size": None, "modified": "2026-11-20T08:00:00.000Z"},
        {"name": "app.py", "kind": "file", "size": 5, "modified": "2026-11-21T09:30:00.000Z"},
        {"name": "veza", "kind": "broken", "size": None, "modified": None},
    ],
    "docs": [{"name": "upute.md", "kind": "file", "size": 9, "modified": None}],
}
FILES = {"app.py": b"print", "docs/upute.md": b"# Upute\n\nx"}


@pytest.fixture
def project(settings, monkeypatch):
    """A project of the workspace whose folders are listed and whose files are sent."""
    settings.WORKSPACE_TOKEN = "token"

    def answered(request):
        assert request.url.params["folder"] == "/work/ponistra"
        path = request.url.params["path"]
        if request.url.path == "/ponistra/files":
            return httpx2.Response(200, json={"path": path, "entries": TREE[path]})
        assert request.url.path == "/ponistra/files/raw"
        data = FILES[path]
        return httpx2.Response(200, content=data, headers={"content-length": str(len(data))})

    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )


def segment(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


def test_a_projects_files_are_zipped_as_the_workspace_sends_them(owner, project):
    response = owner.get(
        "/api/workspace/files/zip", {"folder": "/work/ponistra", "path": ["docs", "app.py"]}
    )
    assert response.status_code == 200
    assert response["Content-Disposition"] == 'attachment; filename="ponistra.zip"'
    archive = zipfile.ZipFile(io.BytesIO(async_to_sync(collected)(response)))
    assert archive.namelist() == ["docs/", "docs/upute.md", "app.py"]
    assert archive.read("docs/upute.md") == FILES["docs/upute.md"]
    assert archive.getinfo("app.py").date_time == (2026, 11, 21, 10, 30, 0)

    whole = owner.get("/api/workspace/files/zip", {"folder": "/work/ponistra", "path": ""})
    names = zipfile.ZipFile(io.BytesIO(async_to_sync(collected)(whole))).namelist()
    assert names == ["ponistra/", "ponistra/docs/", "ponistra/docs/upute.md", "ponistra/app.py"]
    missing = {"folder": "/work/ponistra", "path": "nema.txt"}
    assert owner.get("/api/workspace/files/zip", missing).status_code == 404


def test_what_a_projects_file_holds_is_shown_as_in_documents(owner, project):
    held = f"/api/workspace/held/{segment('/work/ponistra')}/{segment('docs/upute.md')}"
    assert owner.get(f"{held}/text", {"most": 7}).json()["text"] == "# Upute"
    assert owner.get(f"{held}/shown").status_code == 404
    top = f"/api/workspace/held/{segment('/work/ponistra')}/{segment('/')}"
    assert owner.get(f"{top}/shown").status_code == 400
    assert owner.get(f"/api/workspace/held/{segment('/work/ponistra')}/x/shown").status_code == 400
