"""The page of projects while the workspace does not answer (PJ13)."""

import json
from functools import partial

import httpx2
import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.memory.entry import written_again
from apps.memory.models import General, Unwritten
from apps.workspace import kept
from apps.workspace.models import Command, Held, Kept
from config.settings import protected

pytestmark = pytest.mark.django_db

JSON = "application/json"
ONE = "b73e6843-731b-4bca-bcf1-154fcb205dba"
TWO = "c73e6843-731b-4bca-bcf1-154fcb205dba"
GONE = httpx2.ConnectError("no route")


def member(session, state, at="2026-12-08T12:00:00Z"):
    return {
        "id": session,
        "title": "Pult",
        "state": state,
        "at": at,
        "waitingFor": "input",
        "questions": [{"question": "Pushati?"}],
        "compacting": None,
    }


def listing(**chat):
    coordinator = {**member(TWO, "waiting"), "shown": "waiting"}
    round = {"id": "krug", "coordinator": coordinator, "chats": [], "finished": False}
    project = {"name": "alpha", "path": "/work/alpha", "gate": None, "rounds": [round]}
    return {
        "projects": [{**project, "chats": [{**member(ONE, "working"), **chat}]}],
        "restart": {"sessions": 2},
        "host": {"load": 1},
    }


@pytest.fixture
def owner(api, settings):
    settings.WORKSPACE = api.user.email
    settings.WORKSPACE_URL = ""
    settings.WORKSPACE_TOKEN = "token"
    return api


class Workspace:
    """The workspace as it answers, or does not while it is `down`, and what it was asked."""

    def __init__(self):
        self.down = None
        self.listed = listing()
        self.asked = []
        self.commands = []
        # What a chat says, by its session; a chat set to None is one the workspace has not.
        self.said = {}
        # The chats that wait on a question.
        self.asking = set()

    def answered(self, request):
        if isinstance(self.down, Exception):
            raise self.down
        if self.down:
            return httpx2.Response(self.down, text="Bad gateway")
        path = request.url.path.removeprefix("/ponistra/")
        self.asked.append(path)
        if path == "projects":
            return httpx2.Response(200, json=self.listed)
        if path == "commands":
            self.commands.append(json.loads(request.content))
            return httpx2.Response(200, json={"state": "done"})
        if path == "memory":
            return httpx2.Response(200, json={"root": "/work", "stores": [], "proposals": []})
        # Kept, the last turns of a chat; the page asks for its own.
        assert dict(request.url.params) in ({"turns": "30"}, {}, {"before": "700"})
        session = path.removeprefix("chats/")
        said = self.said.get(session, [{"role": "user", "text": "bok", "at": None}])
        if said is None:
            return httpx2.Response(404, json={"error": "no_chat"})
        answer = {**member(session, "working"), "said": said, "earlier": 700}
        answer["questions"] = [{"question": "Pushati?"}] if session in self.asking else None
        return httpx2.Response(200, json=answer)


@pytest.fixture
def workspace(monkeypatch):
    workspace = Workspace()
    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(workspace.answered)),
    )
    return workspace


step = async_to_sync(kept.step)


@pytest.mark.parametrize("down", [GONE, httpx2.ReadTimeout("slow"), 502])
def test_the_page_shows_what_the_workspace_last_said(owner, workspace, down):
    step()
    workspace.down = down
    listed = owner.get("/api/workspace/projects").json()
    assert listed["away"] == Kept.objects.get(key="projects").at.isoformat()
    assert (listed["restart"], listed["host"]) == (None, None)
    [project] = listed["projects"]
    [chat], lead = project["chats"], project["rounds"][0]["coordinator"]
    assert (chat["state"], chat["questions"], chat["waitingFor"]) == ("idle", None, None)
    assert (lead["state"], lead["shown"]) == ("idle", "idle")
    said = owner.get(f"/api/workspace/chats/{ONE}").json()
    assert (said["state"], said["earlier"], said["said"][0]["text"]) == ("idle", None, "bok")
    assert said["away"]
    assert owner.get(f"/api/workspace/chats/{ONE}?before=700").status_code == 502


def test_a_workspace_never_heard_of_is_still_reported(owner, workspace):
    workspace.down = GONE
    assert owner.get("/api/workspace/projects").status_code == 502
    assert owner.get(f"/api/workspace/chats/{ONE}").status_code == 502


def test_a_chat_is_read_again_once_it_moved_on_and_let_go_once_unlisted(owner, workspace):
    step()
    assert workspace.asked == ["projects", f"chats/{ONE}", f"chats/{TWO}", "memory"]
    workspace.asked.clear()
    step()
    assert workspace.asked == []
    # Still at work, its words are read no sooner than the next sweep; at rest, at once.
    kept.keep(kept.PROJECTS, listing(at="2026-12-08T12:00:30Z"))
    step()
    assert workspace.asked == []
    kept.keep(kept.PROJECTS, listing(at="2026-12-08T12:00:40Z", state="idle"))
    step()
    assert workspace.asked == [f"chats/{ONE}"]
    kept.keep(kept.PROJECTS, {"projects": []})
    step()
    assert {each.key for each in Kept.objects.all()} == {"projects", "memory"}


def turn(role, text, minute):
    return {"role": role, "text": text, "at": f"2026-12-13T12:{minute:02d}:00.000Z"}


def listed_anew():
    """The listing kept is too old to stand for the workspace's, which is asked again."""
    Kept.objects.filter(key=kept.PROJECTS).update(at=timezone.now() - kept.FRESH)


BEFORE = [turn("user", "napravi", 0), turn("assistant", "gotovo", 1)]
SINCE = [turn("user", "pushaj", 6), turn("assistant", "pushano", 7)]


def test_turns_a_copy_of_the_workspace_lacks_stay_among_the_chats_turns(owner, workspace):
    workspace.listed = listing(state="idle")
    workspace.said[ONE] = [*BEFORE, *SINCE]
    listed_anew()
    step()
    # The workspace answers from a copy taken before the last turns, and goes on from it.
    workspace.listed = listing(state="idle", at="2026-12-13T12:20:00Z")
    workspace.said[ONE] = [*BEFORE, turn("user", "nastavi", 20)]
    listed_anew()
    step()
    said = owner.get(f"/api/workspace/chats/{ONE}").json()
    shown = [(each["text"], each.get("lost", False)) for each in said["said"]]
    assert shown == [
        ("napravi", False),
        ("gotovo", False),
        ("pushaj", True),
        ("pushano", True),
        ("nastavi", False),
    ]
    assert said["lost"]
    # Read again and lost again, what was lost is kept once; an earlier page goes without it.
    workspace.listed = listing(state="idle", at="2026-12-13T12:21:00Z")
    listed_anew()
    step()
    assert len(owner.get(f"/api/workspace/chats/{ONE}").json()["said"]) == 5
    assert "lost" not in owner.get(f"/api/workspace/chats/{ONE}?before=700").json()
    # While the workspace does not answer, the kept chat still shows what was lost.
    workspace.down = GONE
    said = owner.get(f"/api/workspace/chats/{ONE}").json()
    assert said["away"] and [each["text"] for each in said["said"]][2:4] == ["pushaj", "pushano"]


def test_turns_lacking_in_a_chat_the_copy_no_longer_lists_are_kept_as_lost(owner, workspace):
    workspace.listed = listing(state="idle")
    workspace.said[ONE] = [*BEFORE, *SINCE]
    listed_anew()
    step()
    # The copy has the chat as it was, and archived it as one that stopped long ago.
    workspace.listed = {**listing(), "projects": [{**listing()["projects"][0], "chats": []}]}
    workspace.said[ONE] = BEFORE
    listed_anew()
    step()
    assert not Kept.objects.filter(key=ONE).exists()
    said = owner.get(f"/api/workspace/chats/{ONE}").json()
    assert [(each["text"], each.get("lost", False)) for each in said["said"]] == [
        ("napravi", False),
        ("gotovo", False),
        ("pushaj", True),
        ("pushano", True),
    ]


def test_a_chat_moving_on_or_waiting_on_a_question_loses_nothing(owner, workspace):
    workspace.listed = listing(state="idle")
    workspace.said[ONE] = [*BEFORE, turn("assistant", "Pushati?", 2)]
    listed_anew()
    step()
    workspace.listed = listing(state="waiting", at="2026-12-13T12:02:30Z", questions=[{}])
    workspace.said[ONE] = BEFORE
    workspace.asking.add(ONE)
    listed_anew()
    step()
    workspace.asking.clear()
    workspace.listed = listing(state="idle", at="2026-12-13T12:09:00Z")
    workspace.said[ONE] = [*BEFORE, *SINCE]
    listed_anew()
    step()
    assert not Kept.objects.filter(key__startswith=kept.LOST).exists()
    assert "lost" not in owner.get(f"/api/workspace/chats/{ONE}").json()


def test_a_chat_the_copy_has_not_stays_listed_and_readable_but_lost(owner, workspace):
    workspace.listed = listing(state="idle")
    workspace.said[ONE] = SINCE
    listed_anew()
    step()
    workspace.listed = {**listing(), "projects": [{**listing()["projects"][0], "chats": []}]}
    workspace.said[ONE] = None
    listed_anew()
    step()
    assert not Kept.objects.filter(key=ONE).exists()
    [project] = owner.get("/api/workspace/projects").json()["projects"]
    [chat] = project["chats"]
    assert (chat["id"], chat["state"], chat["title"]) == (ONE, "lost", "Pult")
    assert chat["lost"]
    said = owner.get(f"/api/workspace/chats/{ONE}").json()
    assert said["state"] == "lost"
    assert [(each["text"], each["lost"]) for each in said["said"]] == [
        ("pushaj", True),
        ("pushano", True),
    ]
    # A chat merely no longer listed is let go.
    workspace.said[TWO] = BEFORE
    workspace.listed = {"projects": [{**listing()["projects"][0], "chats": [], "rounds": []}]}
    kept.keep(kept.PROJECTS, workspace.listed)
    listed_anew()
    step()
    assert {each.key for each in Kept.objects.all()} == {"projects", "memory", kept.LOST + ONE}
    # What was lost is let go after a week.
    Kept.objects.filter(key=kept.LOST + ONE).update(at=timezone.now() - kept.LOST_KEPT)
    kept.keep(kept.PROJECTS, workspace.listed)
    listed_anew()
    step()
    assert not Kept.objects.filter(key__startswith=kept.LOST).exists()


def test_words_written_meanwhile_go_on_in_their_order_once_it_answers(owner, workspace):
    workspace.down = GONE
    say = {"kind": "say", "session": ONE, "text": "prvo"}
    chat = {"kind": "chat", "folder": "/work/alpha", "text": "drugo", "model": "fable"}
    for given in (say, chat):
        answer = owner.post("/api/workspace/commands", given, JSON).json()
        assert (answer["state"], answer["error"]) == ("waiting", None)
    step()
    assert Held.objects.count() == 2
    workspace.down = None
    step()
    assert [each["text"] for each in workspace.commands] == ["prvo", "drugo"]
    assert workspace.commands[1]["model"] == "fable"
    assert not Held.objects.exists()
    assert {each.state for each in Command.objects.all()} == {"done"}


def test_words_that_wait_are_withdrawn_without_the_workspace(owner, workspace):
    workspace.down = GONE
    say = {"kind": "say", "session": ONE, "text": "prvo"}
    said = owner.post("/api/workspace/commands", say, JSON).json()
    cancel = {"kind": "cancel", "text": str(said["id"])}
    assert owner.post("/api/workspace/commands", cancel, JSON).json()["state"] == "done"
    withdrawn = Command.objects.get(pk=said["id"])
    assert (withdrawn.state, withdrawn.error) == ("failed", "cancelled")
    workspace.down = None
    step()
    assert workspace.commands == []


@pytest.mark.parametrize(
    ("given", "down", "error"),
    [
        ({"kind": "stop", "session": ONE}, GONE, "workspace_unreachable"),
        ({"kind": "chat", "from": ONE}, GONE, "workspace_unreachable"),
        # It may have been done there, which is said apart from never having reached it.
        ({"kind": "stop", "session": ONE}, httpx2.ReadTimeout("slow"), "workspace_slow"),
    ],
)
def test_what_acts_on_the_moment_does_not_wait(owner, workspace, given, down, error):
    workspace.down = down
    answer = owner.post("/api/workspace/commands", given, JSON).json()
    assert (answer["state"], answer["error"]) == ("failed", error)
    assert not Held.objects.exists()


def test_words_the_workspace_gave_no_answer_to_are_asked_again_by_their_number(owner, workspace):
    workspace.down = httpx2.ReadTimeout("slow")
    say = {"kind": "say", "session": ONE, "text": "prvo"}
    answer = owner.post("/api/workspace/commands", say, JSON).json()
    assert (answer["state"], answer["error"]) == ("waiting", None)
    workspace.down = None
    step()
    # The workspace carries out a number it knows once, so asking again cannot double the words.
    assert [each["id"] for each in workspace.commands] == [answer["id"]]
    assert Command.objects.get(pk=answer["id"]).state == "done"
    assert not Held.objects.exists()


def test_the_memory_is_read_and_its_files_wait_for_the_workspace(owner, workspace, monkeypatch):
    assert owner.get("/api/memory").json()["root"] == "/work"
    General.objects.create(owner=owner.user, published=True)
    workspace.down = GONE
    assert owner.get("/api/memory").json()["root"] == "/work"
    record = {"scope": "general", "name": "zapis", "grade": "fact", "hook": "Kratko", "body": "x"}
    answer = owner.post("/api/memory/records", record, JSON)
    assert answer.status_code == 201, answer.content
    assert Unwritten.objects.get().scope is None
    workspace.down = None
    written = []
    monkeypatch.setattr("apps.memory.entry.published", lambda _, scope: written.append(scope))
    written_again()
    assert (written, Unwritten.objects.exists()) == ([None], False)


@pytest.mark.parametrize(
    ("url", "held"),
    [
        ("https://code.example.com", True),
        ("http://192.168.1.210:8081", True),
        ("http://8.8.8.8:8081", False),
        ("http://code.example.com", False),
        ("192.168.1.210", False),
    ],
)
def test_the_token_goes_only_over_tls_or_a_private_network(url, held):
    assert protected(url) is held


def test_a_read_further_on_loses_nothing_though_words_sent_meanwhile_bear_an_earlier_time():
    queued = turn("user", "sto radis", 2)
    tail = [turn("harness", "", 3), turn("tool", "Bash", 4), queued]
    # A later read begins after the harness's line, but the words the owner sent while the agent
    # worked stand where it took them in, with the time they were sent.
    assert kept._behind({"said": [*BEFORE, *tail]}, {"said": [*tail[1:], *SINCE]}) == []
    assert kept._behind({"said": [*BEFORE, *tail]}, {"said": BEFORE}) == tail
