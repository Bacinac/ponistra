"""The owner's code workspace (D34), here or at an address of its own. The workspace
lists its projects, chats and rounds of chats when asked, shows a chat's transcript, carries out
what the owner asks of it from the page of code (each a `Command` it reports on as it goes,
D52), shows and changes the files of its projects in the file browser Documents shows a network
location in (PJ6, ML6), and says when what it lists changed, which reaches the owner's tabs as
the area `workspace`. Each project it lists is matched here with the board of its plan, `Plan
<name>`."""

import asyncio
import base64
import hmac
import json
import logging
import re
import tempfile
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

import icu
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.db.models import Q
from django.http import HttpResponse, JsonResponse, StreamingHttpResponse
from django.utils import timezone
from django.utils.http import content_disposition_header
from django.views.decorators.csrf import csrf_exempt

from apps.agents import oauth
from apps.agents.models import Grant, Token
from apps.blobs import store
from apps.blobs.models import Blob, Upload
from apps.blobs.previews import DRAWN
from apps.core.api import Refused, api, body
from apps.core.asyncdb import database
from apps.core.sealed import seal
from apps.documents import address
from apps.exports import zipped
from apps.files import walk
from apps.imports.reading import TooLarge, Unreadable
from apps.locations import held
from apps.locations.views import SHOWN
from apps.reader import client as reading
from apps.users.sessions import CONFIRMED as CONFIRMED_AT
from apps.users.sessions import fresh

from . import accounts, audits, kept, plans, remote, sheets
from . import spend as spending
from . import worked as measured
from .models import Account, Aside, Command, Hidden, Limits, Removal, Sheet

logger = logging.getLogger(__name__)

AREA = "workspace"
REMOVED = 1000
ZIPPED = 1000
# A file drawn small is read whole first; a larger one is shown without its picture.
DRAWN_UP_TO = 64 * 1024 * 1024
SNIFFED = 1024
ROUND = re.compile(r"[A-Za-z0-9._-]{1,100}")
SESSION = re.compile(r"[0-9a-f-]{36}")
PLACE = re.compile(r"\d{1,15}")
# An engine's name of a model, which the workspace checks against those its engine offers.
MODEL = re.compile(r"[A-Za-z0-9._:/-]{1,60}")
EFFORT = re.compile(r"[a-z][a-z0-9_-]{0,19}")
ENGINE_MODEL = re.compile(r"[a-z][a-z0-9-]{0,19}/[A-Za-z0-9._:/-]{1,60}")
EFFORTS_SENT = 200
ENGINE = re.compile(r"[a-z]{1,20}")
# What the browser brought back from an engine's sign-in: the address it was sent to, or a code.
ADDRESS = re.compile(r"[\x21-\x7e]{1,4096}")
ACCOUNT_NAME = re.compile(r"[^\n\r\t]{1,40}")
HASH = re.compile(r"[0-9a-f]{64}")
BY_NAME = icu.Collator.createInstance(icu.Locale("hr"))
LISTED = 50
SAID = 20_000
TITLE = 100
NAMESPACE = re.compile(rf"-[A-Za-z0-9_-]{{0,254}}|{measured.CLOCKIFY}")
TRANSCRIPT = re.compile(r"[A-Za-z0-9-]{1,64}")
MONTH = re.compile(r"\d{4}-(0[1-9]|1[0-2])")
TRANSCRIPTS_SENT = 100
STRETCHES_SENT = 10_000
# Milliseconds since 1970 up to 2100, the bounds of a moment a transcript can hold.
LATEST = 4_102_444_800_000
Kind = Command.Kind
State = Command.State
# What only a recent confirmation of who the owner is lets through (D33), for a working day: the
# owner works on this page for hours, where the other sensitive actions are done now and then.
CONFIRMED = {Kind.PUSH, Kind.RESTART}
CONFIRMED_FOR = timedelta(hours=8)
BY_SESSION = {
    Kind.SAY,
    Kind.ANSWER,
    Kind.RENAME,
    Kind.MODEL,
    Kind.EFFORT,
    Kind.CLOSE,
    Kind.ARCHIVE,
    Kind.STOP,
    Kind.MOVE,
}
BY_ROUND = {Kind.START, Kind.CONSOLIDATE, Kind.PUSH, Kind.AUTO, Kind.MOVE, Kind.CANCEL}
# A start's conditions (PJ4), each with what it takes besides `pause`.
CONDITIONS = {"time", "reset", "below", "round", "red"}
REPEATS = {"day", "week"}
WAITING_ID = re.compile(r"\d{1,18}")
SPENT_SENT = 2_000
COMMITS_SENT = 1_000
COMMIT = re.compile(r"[0-9a-f]{40}")
# A session's name as Claude Code gives it or its owner renames it.
SESSION_NAME = re.compile(r"[^\x00-\x1f/]{1,100}")
MODEL_NAME = re.compile(r"[A-Za-z0-9._:@-]{1,100}")
WINDOW_KINDS = {"session", "week", "model"}
ANSWERS = {"yes", "no"}
# As many questions as Claude Code asks at once.
QUESTIONS = 4
SWITCHES = {"on", "off"}
# How a restart goes while chats work: once they finish, or at once.
RESTARTS = {"finish", "force"}
# What a chat's model reads as a picture, each small enough to reach it whole.
PICTURES = {"image/png", "image/jpeg", "image/gif", "image/webp"}
PICTURED = 4
PICTURE_SIZE = 3_750_000
# A command only moves on: what the workspace reports late never takes it back.
AFTER = {
    State.WAITING: [State.SENT],
    State.TAKEN: [State.SENT],
    State.DONE: [State.SENT, State.WAITING, State.TAKEN],
    State.FAILED: [State.SENT, State.WAITING, State.TAKEN],
}


def owns(user) -> bool:
    return bool(settings.WORKSPACE) and user.is_active and user.email.lower() == settings.WORKSPACE


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
def terminal(request):
    """Whether the owner may open a terminal now (terminal.py), which asks them first to confirm
    who they are."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    if not settings.WORKSPACE_TOKEN:
        return JsonResponse({"error": "workspace_not_linked"}, status=503)
    return JsonResponse({"ok": True})


def _plans(user, names: list[str]) -> dict[str, dict]:
    """The board of each project's plan the owner can read."""
    return {
        name: {"title": node.title, "path": address.path(node.kind, node.pk)}
        for name, node in plans.boards(user, names).items()
    }


def _ran(project: dict) -> datetime | None:
    """When anything in the project last ran: a chat, or a round begun or any of its chats."""
    times = [chat.get("at") for chat in project.get("chats", [])]
    for round in project.get("rounds", []):
        members = [round.get("coordinator") or {}, *round.get("chats", [])]
        times += [round.get("created"), round.get("started"), *(each.get("at") for each in members)]
    return max((datetime.fromisoformat(each) for each in times if each), default=None)


def _aside(user, projects: list[dict]) -> None:
    """Marks each project its owner put under Others and nothing has run in since; the projects
    stand by name as Croatian orders it, the general one first."""
    put = dict(Aside.objects.filter(owner=user).values_list("name", "at"))
    for project in projects:
        name, ran = project.get("name"), _ran(project)
        project["aside"] = name in put and (ran is None or ran <= put[name])
    projects.sort(
        key=lambda project: (
            project.get("name") is not None,
            BY_NAME.getSortKey(project.get("name") or ""),
        )
    )


@api("GET", "POST")
async def projects(request):
    """The workspace's projects with their plans, or a project put under Others or back."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    if request.method == "POST":
        given = body(request)
        name, aside = given.get("name"), given.get("aside")
        if not isinstance(name, str) or not name or len(name) > 255 or "/" in name:
            raise Refused(400, "invalid_name")
        if not isinstance(aside, bool):
            raise Refused(400, "invalid_aside")
        if aside:
            await database(Aside.objects.update_or_create)(owner=request.user, name=name)
        else:
            await database(Aside.objects.filter(owner=request.user, name=name).delete)()
        return HttpResponse(status=204)
    try:
        listed = await remote.asked(
            "GET", "projects", params={"measured": 1} if "measured" in request.GET else None
        )
    except Refused as refused:
        listed = await kept.projects(refused)
    await database(kept.lost_into)(listed)
    found = listed.get("projects", [])
    named = [project["name"] for project in found if project.get("name")]
    plans = await database(_plans)(request.user, named)
    for project in found:
        project["plan"] = plans.get(project.get("name"))
    await database(_aside)(request.user, found)
    listed["hidden"] = await database(_hidden)(request.user)
    if listed.get("accounts"):
        listed["accounts"] = await database(_accounts)(listed["accounts"])
    return JsonResponse(listed)


def _accounts(listed: list) -> list:
    """The workspace's accounts with what the owner chose of them: the standard, and those
    switched off."""
    chosen = {each.key: each for each in Account.objects.all()}
    standard = accounts.standard_of(list(Account.objects.order_by("pk")))
    return [
        {
            **each,
            "standard": standard is not None and each.get("id") == standard.key,
            "off": bool(chosen.get(each.get("id")) and chosen[each.get("id")].off),
        }
        for each in listed
        if isinstance(each, dict)
    ]


def _chose(given: dict) -> None:
    key = given.get("key")
    if not isinstance(key, str) or not Account.objects.filter(key=key).exists():
        raise Refused(404, "no_account")
    if "standard" in given:
        if given["standard"] is not True:
            raise Refused(400, "invalid_standard")
        with transaction.atomic():
            Account.objects.exclude(key=key).update(standard=False)
            Account.objects.filter(key=key).update(standard=True)
    elif "off" in given:
        if not isinstance(given["off"], bool):
            raise Refused(400, "invalid_off")
        with transaction.atomic():
            if given["off"] and not Account.objects.filter(off=False).exclude(key=key).exists():
                raise Refused(409, "last_account")
            Account.objects.filter(key=key).update(off=given["off"])
    else:
        raise Refused(400, "invalid_choice")
    accounts.steer(accounts.active_now())
    audits.considered()


@api("POST")
async def account(request):
    """The owner choosing of the workspace's Claude accounts the standard one, or switching one
    off or on again: the rule chooses among those left on (PJ17)."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    await database(_chose)(body(request))
    return HttpResponse(status=204)


def _hidden(user) -> list[str]:
    return sorted(Hidden.objects.filter(owner=user).values_list("engine", flat=True))


@api("POST")
async def engines(request):
    """Whether an engine's plan's limits stand in the side bar of Projects."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    given = body(request)
    name, limits = given.get("name"), given.get("limits")
    if not isinstance(name, str) or not ENGINE.fullmatch(name):
        raise Refused(400, "invalid_engine")
    if not isinstance(limits, bool):
        raise Refused(400, "invalid_limits")
    if limits:
        await database(Hidden.objects.filter(owner=request.user, engine=name).delete)()
    else:
        await database(Hidden.objects.get_or_create)(owner=request.user, engine=name)
    return HttpResponse(status=204)


def _favorite_id(value) -> str:
    if not isinstance(value, str) or not SESSION.fullmatch(value):
        raise Refused(400, "invalid_favorite")
    return value


def _role(choice) -> dict:
    if (
        not isinstance(choice, dict)
        or not {"engine", "model"} <= choice.keys()
        or choice.keys() - {"engine", "model", "effort"}
    ):
        raise Refused(400, "invalid_worker")
    role = {"engine": _engine(choice["engine"]), "model": _model(choice["model"])}
    if choice.get("effort") is not None:
        role["effort"] = _effort(choice["effort"])
    return role


def _favorite(change) -> dict:
    if not isinstance(change, dict):
        raise Refused(400, "invalid_favorite")
    action = change.get("action")
    if action == "save":
        name = change.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 64:
            raise Refused(400, "invalid_favorite")
        return {
            "action": action,
            "name": name.strip(),
            "coordinator": _role(change.get("coordinator")),
            "worker": _role(change.get("worker")),
        }
    if action == "pin" and "id" in change:
        return {
            "action": action,
            "folder": remote.placed(change)["folder"],
            "id": None if change["id"] is None else _favorite_id(change["id"]),
        }
    if action == "remove":
        return {"action": action, "id": _favorite_id(change.get("id"))}
    raise Refused(400, "invalid_favorite")


@api("POST")
async def defaults(request):
    """The models Claude's chats and rounds' coordinators start on when nobody chose one, each a
    model Claude offers or null for Claude Code's own (PJ30), and the effort each model of any
    engine thinks at unless a chat's owner chose one; the workspace keeps them."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    given = body(request)
    if "favorite" in given:
        change = _favorite(given["favorite"])
        await remote.require_favorites()
        result = await remote.asked("POST", "defaults", {"favorite": change}, passed={400, 409})
        return JsonResponse(result)
    chosen = {}
    for role in ("chat", "coordinator"):
        if role in given:
            chosen[role] = None if given[role] is None else _model(given[role])
    if "efforts" in given:
        chosen["efforts"] = _efforts(given["efforts"])
    if not chosen:
        raise Refused(400, "invalid_model")
    return JsonResponse(await remote.asked("POST", "defaults", chosen))


@api("GET")
async def chat(request, session):
    """What was said in a chat of the workspace, its owner's and the agent's words and the tools
    it used, latest last: its last turns, the page ending `before` a place in its transcript, or
    all `from` one."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    if not SESSION.fullmatch(session):
        raise Refused(400, "invalid_session")
    place = {}
    for name in ("before", "from"):
        value = request.GET.get(name)
        if value is None:
            continue
        if not PLACE.fullmatch(value):
            raise Refused(400, f"invalid_{name}")
        place[name] = value
    try:
        answer = await remote.asked("GET", f"chats/{session}", params=place or None)
    except Refused as refused:
        if "before" in place:
            raise
        return JsonResponse(await kept.chat(session, refused))
    return JsonResponse(answer if "before" in place else await kept.joined(session, answer))


@api("GET")
async def files(request):
    """A folder's entries within a project of the workspace, folders first."""
    _owner(request)
    return JsonResponse(
        await remote.asked(
            "GET", "files", params=remote.placed(request.GET), passed=remote.FILES_PASSED
        )
    )


@api("GET", "POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def file(request):
    """A file of a project with its text and its hash where it is text small enough to edit, or
    its text written anew while the file is still what that hash says (PJ6)."""
    _owner(request)
    if request.method == "GET":
        return JsonResponse(
            await remote.asked(
                "GET", "files/read", params=remote.placed(request.GET), passed=remote.FILES_PASSED
            )
        )
    given = body(request)
    placed = remote.placed(given)
    text, hash = given.get("text"), given.get("hash")
    if not isinstance(text, str):
        raise Refused(400, "invalid_text")
    if not isinstance(hash, str) or not HASH.fullmatch(hash):
        raise Refused(400, "invalid_hash")
    payload = {**placed, "text": text, "hash": hash}
    return JsonResponse(
        await remote.asked("POST", "files/write", payload, passed=remote.FILES_PASSED)
    )


async def _head(placed: dict) -> bytes:
    client, answer = await remote.streamed(placed, {"Range": f"bytes=0-{SNIFFED - 1}"})
    try:
        return await answer.aread()
    finally:
        await answer.aclose()
        await client.aclose()


@api("GET")
async def file_raw(request):
    """A file of a project as it is, or the one range a player asks for; shown in place only
    where it is a picture, sound, video or PDF, which runs nothing."""
    _owner(request)
    placed = remote.placed(request.GET)
    media = "application/octet-stream"
    if request.GET.get("download") != "1":
        try:
            media = _media(await _head(placed))
        except Refused as refused:
            if refused.status != 416:
                raise
    asked = {"Range": request.headers["Range"]} if "Range" in request.headers else None
    try:
        client, answer = await remote.streamed(placed, asked)
    except Refused as refused:
        if refused.status != 416:
            raise
        return HttpResponse(status=416)

    async def sent():
        try:
            async for part in answer.aiter_bytes():
                yield part
        finally:
            await answer.aclose()
            await client.aclose()

    name = placed["path"].rstrip("/").rsplit("/", 1)[-1] or "file"
    passed = {
        header.title(): answer.headers[header]
        for header in ("content-length", "content-range")
        if header in answer.headers
    }
    return StreamingHttpResponse(
        sent(),
        status=answer.status_code,
        content_type=media,
        headers={
            "Accept-Ranges": "bytes",
            "Content-Disposition": content_disposition_header(
                media == "application/octet-stream", name
            ),
            "Cache-Control": "private, no-store",
            **passed,
        },
    )


def _media(head: bytes) -> str:
    media = store.sniff(head)
    return media if media in SHOWN else "application/octet-stream"


@api("GET")
async def file_picture(request):
    """An image or a PDF's first page of a project drawn small by the reader (D51), which alone
    reads what someone else made."""
    _owner(request)
    placed = remote.placed(request.GET)
    client, answer = await remote.streamed(placed)
    try:
        if int(answer.headers.get("content-length", DRAWN_UP_TO + 1)) > DRAWN_UP_TO:
            raise Refused(404, "not_found")
        data = await answer.aread()
    finally:
        await answer.aclose()
        await client.aclose()
    media = data and store.sniff(data[:SNIFFED])
    if media not in DRAWN:
        raise Refused(404, "not_found")
    with tempfile.NamedTemporaryFile() as kept:
        kept.write(data)
        kept.flush()
        try:
            drawn = await asyncio.to_thread(
                reading.ask, "preview", Path(kept.name), pdf=media == store.PDF
            )
        except Unreadable, TooLarge:
            raise Refused(404, "not_found") from None
    return HttpResponse(drawn, content_type="image/webp", headers={"Cache-Control": "private"})


def _fetch(placed: dict):
    async def fetch(kept) -> None:
        client, answer = await remote.streamed(placed)
        try:
            held.too_large(int(answer.headers.get("content-length", 0)) or None)
            await held.written(kept, answer.aiter_bytes())
        finally:
            await answer.aclose()
            await client.aclose()

    return fetch


def _held(folder: str, token: str) -> dict:
    placed = remote.placed({"folder": held.path_of(folder), "path": held.path_of(token)})
    if not placed["path"].strip("/"):
        raise Refused(400, "not_a_file")
    return placed


@api("GET", "POST")
async def held_shown(request, folder, token):
    """What a file of a project shows of what it holds, as a file of Documents shows it."""
    _owner(request)
    placed = _held(folder, token)
    return await held.of(request, placed["path"].rsplit("/", 1)[-1], _fetch(placed))


@api("GET", "POST")
async def held_part(request, folder, token, part):
    _owner(request)
    placed = _held(folder, token)
    return await held.part(request, placed["path"].rsplit("/", 1)[-1], part, _fetch(placed))


@api("GET")
async def held_text(request, folder, token):
    _owner(request)
    return await held.text_of(request, _fetch(_held(folder, token)))


def _modified(given: object) -> datetime | None:
    try:
        return datetime.fromisoformat(given) if isinstance(given, str) else None
    except ValueError:
        return None


async def _listed(folder: str, path: str) -> list[dict]:
    found = await remote.asked(
        "GET", "files", params={"folder": folder, "path": path}, passed=remote.FILES_PASSED
    )
    return found["entries"]


async def _zipped(folder: str, chosen: list[tuple[str, dict]]):
    """The entries chosen, a folder with all it holds, each written as the workspace sends it;
    anything but a folder or a file is left out."""
    archive = zipped.Zipped()
    waiting = [(path, entry, "") for path, entry in reversed(chosen)]
    while waiting:
        path, entry, into = waiting.pop()
        modified = _modified(entry.get("modified"))
        if entry["kind"] == "folder":
            named = archive.named(into, entry["name"])
            archive.folder(named, modified)
            below = await _listed(folder, path)
            waiting.extend(
                (f"{path}/{each['name']}" if path else each["name"], each, named)
                for each in reversed(below)
            )
        elif entry["kind"] == "file":
            named = archive.named(into, entry["name"])
            client, answer = await remote.streamed({"folder": folder, "path": path})
            try:
                async for sent in zipped.written(
                    archive, named, modified, entry.get("size"), answer.aiter_bytes()
                ):
                    yield sent
            finally:
                await answer.aclose()
                await client.aclose()
    yield archive.closed()


@api("GET")
async def files_zip(request):
    """Files and folders of a project as one zip, sent as it is written, a folder with all it
    holds; the project itself where the path chosen is its top."""
    _owner(request)
    given = request.GET.getlist("path")
    if not 0 < len(given) <= ZIPPED:
        raise Refused(400, "invalid_paths")
    folder = remote.placed({"folder": request.GET.get("folder")})["folder"]
    paths = list(
        dict.fromkeys(
            remote.placed({"folder": folder, "path": path})["path"].strip("/") for path in given
        )
    )
    project = folder.rstrip("/").rsplit("/", 1)[-1] or "Ponistra"
    listings: dict[str, dict[str, dict]] = {}
    chosen = []
    for path in paths:
        if not path:
            chosen.append((path, {"name": project, "kind": "folder", "modified": None}))
            continue
        above, _, name = path.rpartition("/")
        if above not in listings:
            listings[above] = {each["name"]: each for each in await _listed(folder, above)}
        if name not in listings[above]:
            raise Refused(404, "not_found")
        chosen.append((path, listings[above][name]))
    folders = {path.rpartition("/")[0] for path in paths}
    if len(chosen) == 1:
        title = chosen[0][1]["name"]
    elif len(folders) == 1 and (above := folders.pop()):
        title = above.rsplit("/", 1)[-1]
    else:
        title = project
    return StreamingHttpResponse(
        _zipped(folder, chosen), content_type="application/zip", headers=zipped.zip_headers(title)
    )


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_folder(request):
    """A new folder in a folder of a project."""
    _owner(request)
    given = body(request)
    payload = {**remote.placed(given), "name": given.get("name")}
    return JsonResponse(
        await remote.asked("POST", "files/folder", payload, passed=remote.FILES_PASSED), status=201
    )


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_rename(request):
    """A file or folder of a project renamed, or moved to another folder of it."""
    _owner(request)
    given = body(request)
    placed = remote.placed(given)
    to = remote.placed({"folder": placed["folder"], "path": given.get("to")})["path"]
    payload = {**placed, "to": to}
    return JsonResponse(
        await remote.asked("POST", "files/rename", payload, passed=remote.FILES_PASSED)
    )


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_remove(request):
    """Files and folders of a project deleted, folders with all they hold; nothing keeps them."""
    _owner(request)
    given = body(request)
    paths = given.get("paths")
    if not isinstance(paths, list) or not 0 < len(paths) <= REMOVED:
        raise Refused(400, "invalid_paths")
    folder = given.get("folder")
    checked = [remote.placed({"folder": folder, "path": path})["path"] for path in paths]
    payload = {"folder": remote.placed({"folder": folder})["folder"], "paths": checked}
    await remote.asked("POST", "files/remove", payload, passed=remote.FILES_PASSED)
    return HttpResponse(status=204)


def _project(given) -> tuple[remote.Workspace, str]:
    placed = remote.placed(given)
    return remote.Workspace(placed["folder"]), placed["path"].strip("/")


@api("GET")
async def files_stat(request):
    """An entry of a project itself, a link and not what it points at, with its owner and mode."""
    _owner(request)
    project, path = _project(request.GET)
    return JsonResponse((await project.described(path)).described(path))


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_mode(request):
    _owner(request)
    given = body(request)
    project, path = _project(given)
    await project.chmod(path, walk.mode_of(given.get("mode")))
    return JsonResponse((await project.described(path)).described(path))


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_owner(request):
    _owner(request)
    given = body(request)
    project, path = _project(given)
    await project.chown(path, walk.id_of(given.get("uid")), walk.id_of(given.get("gid")))
    return JsonResponse((await project.described(path)).described(path))


@api("GET")
async def files_search(request):
    """The entries below a folder of a project whose names hold what was asked."""
    _owner(request)
    project, path = _project(request.GET)
    return JsonResponse(await walk.searched(project, path, walk.query_of(request.GET.get("q"))))


@api("GET")
async def files_size(request):
    """A folder of a project's size with all it holds."""
    _owner(request)
    project, path = _project(request.GET)
    return JsonResponse(await walk.sized(project, path))


def _uploaded(user, sha256: object) -> Path:
    if not isinstance(sha256, str) or not Upload.objects.filter(user=user, blob=sha256).exists():
        raise Refused(400, "invalid_blob")
    return store.path_of(sha256)


@api("POST", confirmed=("POST",), confirmed_for=CONFIRMED_FOR)
async def files_put(request):
    """A file the owner uploaded to PONISTRA written into a folder of a project; one by its name
    already there is refused."""
    _owner(request)
    given = body(request)
    placed = remote.placed(given)
    name = given.get("name")
    if not isinstance(name, str):
        raise Refused(400, "invalid_file_name")
    source = await database(_uploaded)(request.user, given.get("blob"))

    async def parts():
        with source.open("rb") as kept:
            while part := await asyncio.to_thread(kept.read, store.CHUNK):
                yield part

    return JsonResponse(await remote.put(placed, name, parts()), status=201)


def shown(command: Command) -> dict:
    return {
        "id": command.pk,
        "kind": command.kind,
        "folder": command.folder or None,
        "round": command.round or None,
        "session": command.session or None,
        "text": command.text or None,
        "images": command.images,
        "auto": command.auto,
        "when": command.when,
        "state": command.state,
        "error": command.error or None,
        "created_at": command.created_at.isoformat(),
        "changed_at": command.changed_at.isoformat(),
    }


def _text(given: dict, allowed: set[str] | None = None) -> str:
    text = given.get("text")
    if not isinstance(text, str) or not text.strip() or len(text) > SAID:
        raise Refused(400, "invalid_text")
    if allowed is not None and text not in allowed:
        raise Refused(400, "invalid_text")
    return text.strip()


def _answer(given: dict) -> str:
    """Yes or No to what a chat waits on, or an answer to each question it asks, as
    {question: answer}."""
    text = _text(given)
    if text in ANSWERS:
        return text
    try:
        answers = json.loads(text)
    except ValueError:
        raise Refused(400, "invalid_text") from None
    if (
        not isinstance(answers, dict)
        or not 0 < len(answers) <= QUESTIONS
        or not all(isinstance(each, str) and each.strip() for each in answers.values())
    ):
        raise Refused(400, "invalid_text")
    return text


def _pictures(user, given: dict) -> list[dict]:
    """The images the owner uploaded to go with a chat's message, as its model reads them."""
    listed = given.get("images", [])
    if not isinstance(listed, list) or len(listed) > PICTURED:
        raise Refused(400, "invalid_images")
    if not all(isinstance(sha256, str) and HASH.fullmatch(sha256) for sha256 in listed):
        raise Refused(400, "invalid_images")
    blobs = {
        blob.pk: blob
        for blob in Blob.objects.filter(
            pk__in=listed, media_type__in=PICTURES, size__lte=PICTURE_SIZE
        ).filter(pk__in=Upload.objects.filter(user=user).values("blob_id"))
    }
    if len(blobs) != len(set(listed)):
        raise Refused(400, "invalid_images")
    return [
        {
            "media_type": blobs[sha256].media_type,
            "data": base64.b64encode(store.path_of(sha256).read_bytes()).decode(),
        }
        for sha256 in listed
    ]


def _percent(value) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= 100:
        raise Refused(400, "invalid_when")
    return value


def _when(given, repeats: bool) -> dict:
    """A condition to start on (PJ4): a moment, once or, for a chat, every day or week; the weekly
    window beginning anew; the five-hour window below a percent; another round closed; or the
    night's run of the project's gate failing; and the weekly percent at which what it started
    stops working, if any."""
    if not isinstance(given, dict) or given.get("on") not in CONDITIONS:
        raise Refused(400, "invalid_when")
    on = given["on"]
    when: dict = {"on": on}
    if given.get("pause") is not None:
        when["pause"] = _percent(given["pause"])
    if on == "time":
        at, every = given.get("at"), given.get("every")
        try:
            moment = datetime.fromisoformat(at) if isinstance(at, str) else None
        except ValueError:
            moment = None
        if moment is None or moment.tzinfo is None:
            raise Refused(400, "invalid_when")
        if every is not None and (not repeats or every not in REPEATS):
            raise Refused(400, "invalid_when")
        when.update(at=moment.astimezone(UTC).isoformat(), every=every)
    elif on == "below":
        when["percent"] = _percent(given.get("percent"))
    elif on == "round":
        round = given.get("round")
        if not isinstance(round, str) or not ROUND.fullmatch(round):
            raise Refused(400, "invalid_when")
        when["round"] = round
    return when


def _asked_of(user, given: dict) -> tuple[dict, dict]:
    """The fields of a command of its kind, each checked before it reaches the workspace, and what
    only goes with it there: the images, the engine and model a new chat starts on, and what the
    browser brought back from an engine's sign-in, which Ponistra does not keep, and the chat a
    new one goes on from."""
    kind = given.get("kind")
    if kind not in Kind.values:
        raise Refused(400, "invalid_command")
    fields: dict = {"kind": kind}
    carried: dict = {}
    # A round consolidated and closed leaves its coordinator, told to push by its session.
    after = kind == Kind.PUSH and "round" not in given
    if kind in BY_ROUND and kind != Kind.CANCEL and not after:
        fields["round"] = _round_of(given)
    if kind in BY_SESSION or after:
        session = given.get("session")
        if not isinstance(session, str) or not SESSION.fullmatch(session):
            raise Refused(400, "invalid_session")
        fields["session"] = session
    if kind == Kind.CANCEL and "round" not in given:
        waiting = given.get("text")
        if not isinstance(waiting, str) or not WAITING_ID.fullmatch(waiting):
            raise Refused(400, "invalid_text")
        fields["text"] = waiting
    elif kind == Kind.CANCEL:
        fields["round"] = _round_of(given)
    if kind in (Kind.CHAT, Kind.START) and given.get("when") is not None:
        fields["when"] = _when(given["when"], kind == Kind.CHAT)
    if kind == Kind.CHAT and given.get("from") is not None:
        # A chat going on in a new one (SA10): the workspace knows its folder and has its handoff
        # written there.
        handed = given["from"]
        if not isinstance(handed, str) or not SESSION.fullmatch(handed):
            raise Refused(400, "invalid_session")
        if "when" in fields:
            raise Refused(400, "invalid_when")
        carried["from"] = handed
    elif kind == Kind.CHAT:
        folder = given.get("folder")
        if not isinstance(folder, str) or not folder.startswith("/") or len(folder) > 500:
            raise Refused(400, "invalid_folder")
        fields.update(folder=folder, text=_text(given))
    if kind == Kind.CHAT:
        if given.get("model") is not None:
            carried["model"] = _model(given["model"])
        if given.get("engine") is not None:
            carried["engine"] = _engine(given["engine"])
        if "favorite" in given:
            if "from" in carried or given.keys() & {"engine", "model", "worker", "effort"}:
                raise Refused(400, "invalid_favorite")
            carried["favorite"] = _favorite_id(given["favorite"])
        if "effort" in given:
            if "from" in carried or not carried.get("model"):
                raise Refused(400, "invalid_effort")
            carried["effort"] = _effort(given["effort"])
        if "worker" in given:
            if "from" in carried:
                raise Refused(400, "invalid_worker")
            carried["worker"] = _role(given["worker"])
    elif kind == Kind.SIGNIN:
        fields["text"] = _engine(given.get("text"))
        named = given.get("account")
        if named is not None:
            if not isinstance(named, str) or not ACCOUNT_NAME.fullmatch(named.strip()):
                raise Refused(400, "invalid_name")
            carried["account"] = named.strip()
        if given.get("cancel") is True:
            carried["cancel"] = True
        address = given.get("address")
        if address is not None:
            if not isinstance(address, str) or not ADDRESS.fullmatch(address.strip()):
                raise Refused(400, "invalid_address")
            carried["address"] = address.strip()
    elif kind == Kind.ACCOUNT:
        # The owner only forgets an account here; which one chats run on the rule tells.
        key = given.get("text")
        if not isinstance(key, str) or not Account.objects.filter(key=key).exists():
            raise Refused(404, "no_account")
        if given.get("remove") is not True:
            raise Refused(400, "invalid_command")
        fields["text"] = key
        carried["remove"] = True
    elif kind == Kind.SAY:
        fields["text"] = _text(given)
    elif kind == Kind.ANSWER:
        fields["text"] = _answer(given)
    elif kind == Kind.RENAME:
        title = _text(given)
        if len(title) > TITLE or "\n" in title:
            raise Refused(400, "invalid_text")
        fields["text"] = title
    elif kind == Kind.MODEL:
        fields["text"] = _model(_text(given))
    elif kind == Kind.EFFORT:
        fields["text"] = _effort(_text(given))
    elif kind == Kind.AUTO:
        fields["text"] = _text(given, SWITCHES)
    elif kind == Kind.RESTART and given.get("text") is not None:
        fields["text"] = _text(given, RESTARTS)
    if kind in (Kind.CHAT, Kind.SAY):
        pictures = _pictures(user, given)
        fields["images"] = len(pictures)
        if pictures:
            carried["images"] = pictures
    return fields, carried


def _model(model) -> str:
    if not isinstance(model, str) or not MODEL.fullmatch(model):
        raise Refused(400, "invalid_model")
    return model


def _effort(effort) -> str:
    if not isinstance(effort, str) or not EFFORT.fullmatch(effort):
        raise Refused(400, "invalid_effort")
    return effort


def _efforts(given) -> dict:
    """Each model's default effort by `<engine>/<model>`, null for the engine's own."""
    if not isinstance(given, dict) or not given or len(given) > EFFORTS_SENT:
        raise Refused(400, "invalid_effort")
    for key, level in given.items():
        if not ENGINE_MODEL.fullmatch(key):
            raise Refused(400, "invalid_effort")
        if level is not None:
            _effort(level)
    return given


def _engine(engine) -> str:
    if not isinstance(engine, str) or not ENGINE.fullmatch(engine):
        raise Refused(400, "invalid_engine")
    return engine


def _round_of(given: dict) -> str:
    round = given.get("round")
    if not isinstance(round, str) or not ROUND.fullmatch(round):
        raise Refused(400, "invalid_round")
    return round


def settled(pk: int, state: str, error: str = "", session=None) -> None:
    """What became of a command; a chat that waited on a condition names the session it started.
    One the workspace gave no answer to in time is whatever the workspace says of it later."""
    moved = {"state": state, "error": error[:60], "changed_at": timezone.now()}
    if isinstance(session, str) and SESSION.fullmatch(session):
        Command.objects.filter(pk=pk, kind=Kind.CHAT).exclude(session=session).update(
            session=session, changed_at=timezone.now()
        )
    Command.objects.filter(
        Q(state__in=AFTER[state]) | Q(state=State.FAILED, error=remote.SLOW), pk=pk
    ).update(**moved)


def _let_go(command: Command) -> bool:
    """Whether the command withdraws one that still waits here for the workspace to answer."""
    if command.kind != Kind.CANCEL or command.round or kept.taken(int(command.text)) is None:
        return False
    command.state = State.DONE
    command.save(update_fields=["state", "changed_at"])
    return True


def _withdrawn(command: Command) -> None:
    """A message, a start or a restart the workspace took back, which no later report moves on."""
    if command.kind == Kind.CANCEL and not command.round and command.state == State.DONE:
        withdrawn = Command.objects.filter(
            pk=int(command.text), kind__in=[Kind.SAY, Kind.CHAT, Kind.RESTART]
        )
        withdrawn.update(state=State.FAILED, error="cancelled", changed_at=timezone.now())


def _begun(pk: int, session) -> None:
    if isinstance(session, str) and SESSION.fullmatch(session):
        Command.objects.filter(pk=pk, kind=Kind.CHAT).update(session=session)


async def sent(command: Command, carried: dict | None = None) -> Command:
    """Hands the command to the workspace, which takes it at once or says why not."""
    payload = {"id": command.pk, "kind": command.kind, "auto": command.auto}
    for name in ("folder", "round", "session", "text", "when"):
        if value := getattr(command, name):
            payload[name] = value
    payload.update(carried or {})
    try:
        answer = await remote.commanded("commands", payload)
    except Refused as refused:
        # Asked again by its number, a command the workspace took is not carried out twice.
        if isinstance(refused, remote.Away | remote.Slow) and kept.holds(command):
            await database(kept.hold)(command, carried)
        else:
            await database(settled)(command.pk, State.FAILED, refused.error)
    else:
        await database(_begun)(command.pk, answer.get("session"))
        if answer.get("state") in AFTER:
            error = answer.get("error")
            await database(settled)(
                command.pk, answer["state"], error if isinstance(error, str) else ""
            )
    return await database(Command.objects.get)(pk=command.pk)


def _recent() -> list[dict]:
    latest = list(Command.objects.order_by("-created_at", "-pk")[:LISTED])
    seen = {each.pk for each in latest}
    waiting = Command.objects.filter(state=Command.State.WAITING).exclude(pk__in=seen)
    return [shown(each) for each in [*latest, *waiting.order_by("-created_at", "-pk")]]


@api("GET", "POST")
async def commands(request):
    """What the owner asked of the workspace lately, and asking it something more."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    if request.method == "GET":
        return JsonResponse({"commands": await database(_recent)()})
    fields, carried = await database(_asked_of)(request.user, body(request))
    if fields["kind"] in CONFIRMED and not fresh(
        await request.session.aget(CONFIRMED_AT), CONFIRMED_FOR
    ):
        return JsonResponse({"error": "confirm_required"}, status=403)
    command = await database(Command.objects.create)(**fields)
    if not await database(_let_go)(command):
        command = await sent(command, carried)
    await database(_withdrawn)(command)
    return JsonResponse(shown(command))


def reported(outcomes) -> None:
    """What the workspace says became of the commands it was sent."""
    if not isinstance(outcomes, list):
        return
    for outcome in outcomes:
        if not isinstance(outcome, dict):
            continue
        pk, state, error = outcome.get("id"), outcome.get("state"), outcome.get("error")
        if isinstance(pk, int) and state in AFTER:
            settled(pk, state, error if isinstance(error, str) else "", outcome.get("session"))


def _window(given) -> dict:
    if not isinstance(given, dict) or given.get("kind") not in WINDOW_KINDS:
        raise ValueError
    name, percent, resets = given.get("name"), given.get("percent"), given.get("resets")
    if name is not None and (not isinstance(name, str) or len(name) > 100):
        raise ValueError
    if not isinstance(percent, int | float) or isinstance(percent, bool):
        raise ValueError
    if not 0 <= percent <= 1000:
        raise ValueError
    datetime.fromisoformat(resets)
    return {"kind": given["kind"], "name": name, "percent": percent, "resets": resets}


def limits_kept(given) -> None:
    """The plan's limits as the workspace measured them anew (PJ3), kept as they were."""
    if not isinstance(given, dict):
        return
    try:
        at = datetime.fromisoformat(given.get("at"))
        listed = given.get("windows")
        if not isinstance(listed, list) or len(listed) > 20 or at.tzinfo is None:
            raise ValueError
        windows = [_window(each) for each in listed]
        credits = given.get("credits")
        if credits is not None and not (
            isinstance(credits, dict)
            and isinstance(credits.get("used"), int | float)
            and isinstance(credits.get("currency"), str)
            and len(credits["currency"]) <= 10
        ):
            raise ValueError
    except TypeError, ValueError:
        logger.warning("the workspace told limits of a shape not known: %r", given)
        return
    Limits.objects.get_or_create(
        account="", at=at, defaults={"windows": windows, "credits": credits and dict(credits)}
    )


def from_workspace(given: str) -> bool:
    """Whether an `Authorization` header carries the workspace's token."""
    return bool(settings.WORKSPACE_TOKEN) and hmac.compare_digest(
        given.encode(), f"Bearer {settings.WORKSPACE_TOKEN}".encode()
    )


def _from_workspace(request) -> bool:
    return from_workspace(request.headers.get("Authorization", ""))


def workspace_owner():
    """The person the workspace is, if they still have an account."""
    return get_user_model().objects.filter(email__iexact=settings.WORKSPACE, is_active=True).first()


@csrf_exempt
def agent(request):
    """The key the workspace's agent reaches PONISTRA's MCP server with: the one it holds while it
    stands, else a new one in place of any the owner's workspace held before. A sign-in in the
    browser would send the code back to the browser's own machine, never to the workspace."""
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    if not _from_workspace(request):
        return JsonResponse({"error": "refused"}, status=403)
    owner = workspace_owner()
    if owner is None:
        return JsonResponse({"error": "not_found"}, status=404)
    try:
        held = json.loads(request.body or b"{}").get("key")
    except ValueError, AttributeError:
        held = None
    grants = Grant.objects.filter(
        user=owner, revoked_at=None, client__registered__key=oauth.WORKSPACE_KEY
    )
    if (
        isinstance(held, str)
        and Token.objects.filter(
            kind=Token.Kind.KEY, digest=oauth.digest(held), grant__in=grants
        ).exists()
    ):
        return JsonResponse({"key": held})
    with transaction.atomic():
        Token.objects.filter(grant__in=grants).delete()
        grants.update(revoked_at=timezone.now())
        _, secret = oauth.issued_key(owner, "Claude Code", oauth.WORKSPACE_KEY)
    return JsonResponse({"key": secret})


@csrf_exempt
def context(request):
    """Task-specific context and required rules absent from local startup files."""
    from apps.memory.models import Scope
    from apps.memory.recall import prompted

    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    if not _from_workspace(request):
        return JsonResponse({"error": "refused"}, status=403)
    try:
        data = body(request)
        if not all(isinstance(data.get(key), str) for key in ("folder", "engine", "query")):
            raise Refused(400, "invalid_context")
        folder = data["folder"].rstrip("/")
        if not folder or not data["query"].strip():
            return JsonResponse({"supplement": ""})
        scopes = Scope.objects.select_related("owner").filter(
            owner__email__iexact=settings.WORKSPACE,
            owner__is_active=True,
            kind__in=(Scope.Kind.PROJECT, Scope.Kind.HOST),
            folder=folder,
            archived=False,
        )
        try:
            scope = scopes.get()
        except Scope.DoesNotExist:
            return JsonResponse({"supplement": ""})
        except Scope.MultipleObjectsReturned:
            raise Refused(409, "ambiguous_scope") from None
        grant = Grant.objects.filter(
            user=scope.owner, revoked_at=None, client__registered__key=oauth.WORKSPACE_KEY
        ).first()
        return JsonResponse(
            prompted(
                scope.owner,
                grant.client_id if grant else None,
                scope.key,
                data["engine"],
                None,
                data["query"],
                supplement_only=True,
            )
        )
    except Refused as refused:
        return JsonResponse({"error": refused.error}, status=refused.status)


@csrf_exempt
def changed(request):
    """The workspace saying that what it lists changed, with the token it is asked with."""
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    if not _from_workspace(request):
        return JsonResponse({"error": "refused"}, status=403)
    try:
        said = json.loads(request.body or b"{}")
    except ValueError:
        said = {}
    if isinstance(said, dict):
        reported(said.get("commands"))
        limits_kept(said.get("limits"))
        if "accounts" in said and (active := accounts.kept(said["accounts"])) is not None:
            accounts.steer(active or None)
            audits.considered()
    # live reaches this module through the users' session, which says where the workspace is.
    from apps.collab.live import CHANGES

    owners = get_user_model().objects.filter(email__iexact=settings.WORKSPACE, is_active=True)
    with connection.cursor() as cursor:
        for owner in owners.values_list("pk", flat=True):
            cursor.execute("SELECT pg_notify(%s, %s)", [CHANGES, f"{AREA} u{owner}"])
    from apps.workspace.notices import told

    told()
    kept.wake()
    return HttpResponse(status=204)


def _moment(given) -> datetime:
    if not isinstance(given, int) or isinstance(given, bool) or not 0 <= given < LATEST:
        raise Refused(400, "invalid_stretches")
    return datetime.fromtimestamp(given // 1000, UTC) + timedelta(milliseconds=given % 1000)


def _count(given, name: str) -> int:
    value = given.get(name, 0)
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise Refused(400, "invalid_spent")
    return value


def _hour(given, error: str = "invalid_spent") -> datetime:
    try:
        hour = _moment(given)
    except Refused:
        raise Refused(400, error) from None
    if hour.minute or hour.second or hour.microsecond:
        raise Refused(400, error)
    return hour


def _contexts(given, turns: int) -> dict[int, int]:
    """How many of an hour's answers read a context in each bucket, no more than it had."""
    if given is None:
        return {}
    if not isinstance(given, dict) or len(given) > measured.BUCKETS:
        raise Refused(400, "invalid_spent")
    contexts = {}
    for bucket, count in given.items():
        if not bucket.isdigit() or int(bucket) >= measured.BUCKETS:
            raise Refused(400, "invalid_spent")
        if not isinstance(count, int) or isinstance(count, bool) or count <= 0:
            raise Refused(400, "invalid_spent")
        contexts[int(bucket)] = count
    if sum(contexts.values()) > turns:
        raise Refused(400, "invalid_spent")
    return contexts


def _prompts(listed) -> list[tuple[datetime, int]]:
    if not isinstance(listed, list) or len(listed) > SPENT_SENT:
        raise Refused(400, "invalid_prompts")
    prompts = {}
    for each in listed:
        if not isinstance(each, list) or len(each) != 2:
            raise Refused(400, "invalid_prompts")
        count = each[1]
        if not isinstance(count, int) or isinstance(count, bool) or count <= 0:
            raise Refused(400, "invalid_prompts")
        hour = _hour(each[0], "invalid_prompts")
        if hour in prompts:
            raise Refused(400, "invalid_prompts")
        prompts[hour] = count
    return list(prompts.items())


def _spent(listed) -> list[measured.Spent]:
    if listed is None:
        return []
    if not isinstance(listed, list) or len(listed) > SPENT_SENT:
        raise Refused(400, "invalid_spent")
    spent = []
    for each in listed:
        if not isinstance(each, dict):
            raise Refused(400, "invalid_spent")
        model = each.get("model")
        if not isinstance(model, str) or not MODEL_NAME.fullmatch(model):
            raise Refused(400, "invalid_spent")
        hour = _hour(each.get("hour"))
        counts = [_count(each, name) for name in measured.TOKENS]
        spent.append(
            measured.Spent(hour, model, *counts, _contexts(each.get("contexts"), counts[0]))
        )
    if len({(each.hour, each.model) for each in spent}) != len(spent):
        raise Refused(400, "invalid_spent")
    return spent


def _found(given: dict) -> measured.Found:
    chat, round, origin = given.get("chat") or "", given.get("round") or "", given.get("from", 0)
    last, title = given.get("last") or "", given.get("title") or ""
    if not isinstance(chat, str) or (chat and not TRANSCRIPT.fullmatch(chat)):
        raise Refused(400, "invalid_chat")
    if not isinstance(round, str) or (round and not ROUND.fullmatch(round)):
        raise Refused(400, "invalid_round")
    if not isinstance(origin, int) or isinstance(origin, bool) or origin < 0:
        raise Refused(400, "invalid_read")
    if not isinstance(last, str) or len(last) > 100:
        raise Refused(400, "invalid_last")
    if not isinstance(title, str):
        raise Refused(400, "invalid_title")
    found = measured.Found(chat, round, origin, last, title[:200], _spent(given.get("spent")))
    if "prompts" not in given:
        return found
    opening, name = given.get("opening"), given.get("name") or ""
    if opening is not None and (
        not isinstance(opening, int) or isinstance(opening, bool) or opening < 0
    ):
        raise Refused(400, "invalid_opening")
    if not isinstance(name, str) or (name and not SESSION_NAME.fullmatch(name)):
        raise Refused(400, "invalid_name")
    return replace(
        found, shaped=True, prompts=_prompts(given["prompts"]), opening=opening, name=name
    )


def _commits(listed) -> list[tuple[str, str, datetime, str]]:
    if listed is None:
        return []
    if not isinstance(listed, list) or len(listed) > COMMITS_SENT:
        raise Refused(400, "invalid_commits")
    commits = []
    for each in listed:
        if not isinstance(each, dict):
            raise Refused(400, "invalid_commits")
        project, hash, subject = each.get("project"), each.get("hash"), each.get("subject") or ""
        if not isinstance(project, str) or not project or len(project) > 255 or "/" in project:
            raise Refused(400, "invalid_commits")
        if not isinstance(hash, str) or not COMMIT.fullmatch(hash):
            raise Refused(400, "invalid_commits")
        if not isinstance(subject, str):
            raise Refused(400, "invalid_commits")
        try:
            moment = _moment(each.get("at"))
        except Refused:
            raise Refused(400, "invalid_commits") from None
        commits.append((project, hash, moment, subject[:200]))
    return commits


def _matched(found: list) -> list:
    """Each chat of a round matched with the steps its row names on its project's plan, read
    with the owner's rights, once for each project."""
    asking = [each for each in found if each[5].name and each[5].round and each[2]]
    if not asking:
        return found
    owner = workspace_owner()
    if owner is None:
        return found
    boards = plans.boards(owner, {each[2] for each in asking})
    matched = []
    for each in found:
        given = each[5]
        board = boards.get(each[2]) if given.name and given.round else None
        if board is not None:
            given = replace(given, steps=plans.steps_of(board, given.name, given.round))
        matched.append((*each[:5], given))
    return matched


def _measured(
    given,
) -> tuple[str, str, str, int | None, list[tuple[datetime, datetime]], measured.Found]:
    if not isinstance(given, dict):
        raise Refused(400, "invalid_transcripts")
    namespace, session = given.get("namespace"), given.get("session")
    project, read, listed = given.get("project") or "", given.get("read"), given.get("stretches")
    if not isinstance(namespace, str) or not NAMESPACE.fullmatch(namespace):
        raise Refused(400, "invalid_namespace")
    if not isinstance(session, str) or not TRANSCRIPT.fullmatch(session):
        raise Refused(400, "invalid_session")
    if not isinstance(project, str) or len(project) > 255 or "/" in project:
        raise Refused(400, "invalid_project")
    if read is not None and (not isinstance(read, int) or isinstance(read, bool) or read < 0):
        raise Refused(400, "invalid_read")
    if not isinstance(listed, list) or len(listed) > STRETCHES_SENT:
        raise Refused(400, "invalid_stretches")
    spans = []
    for each in listed:
        if not isinstance(each, list) or len(each) != 2:
            raise Refused(400, "invalid_stretches")
        began, ended = _moment(each[0]), _moment(each[1])
        if ended < began:
            raise Refused(400, "invalid_stretches")
        spans.append((began, ended))
    return namespace, session, project, read, spans, _found(given)


@csrf_exempt
def worked(request):
    """The workspace asking how far it read each transcript, the answer it counted last in each,
    and how many days after archiving it removes a chat's transcript (VT3), or saying what
    stretches of work and tokens it found in some since (VT1, PJ3), with the token it is asked
    with."""
    if not _from_workspace(request):
        return JsonResponse({"error": "refused"}, status=403)
    if request.method == "GET":
        removal = Removal.objects.filter(pk=1).first()
        return JsonResponse({**measured.marks(), "removal": removal.after if removal else None})
    if request.method != "POST":
        return JsonResponse({"error": "method_not_allowed"}, status=405)
    try:
        said = json.loads(request.body or b"{}")
        listed = said.get("transcripts")
        if not isinstance(listed, list) or len(listed) > TRANSCRIPTS_SENT:
            raise Refused(400, "invalid_transcripts")
        found = [_measured(each) for each in listed]
        commits = _commits(said.get("commits"))
    except ValueError, AttributeError:
        return JsonResponse({"error": "invalid_transcripts"}, status=400)
    except Refused as refused:
        return JsonResponse({"error": refused.error}, status=refused.status)
    for each in _matched(found):
        measured.kept(*each)
    measured.committed(commits)
    return HttpResponse(status=204)


@api("GET")
def spend(request):
    """The tokens the workspace's chats took and what PONISTRA's own model runs cost, by month,
    and in one month by day, project, model, round and chat, with the plan's limits measured and
    the latest weeks; or one project's analysis (PJ14)."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    project = request.GET.get("project")
    if project is not None:
        if len(project) > 255 or "/" in project:
            raise Refused(400, "invalid_project")
        return JsonResponse(spending.analysed(request.user, project))
    month = request.GET.get("month")
    if month is not None and not MONTH.fullmatch(month):
        raise Refused(400, "invalid_month")
    return JsonResponse(spending.summed(month))


@api("GET")
def hours(request):
    """The time worked on the workspace's projects, by month and by day of one month."""
    if not owns(request.user):
        return JsonResponse({"error": "not_the_owner"}, status=403)
    month = request.GET.get("month")
    if month is not None and not MONTH.fullmatch(month):
        raise Refused(400, "invalid_month")
    return JsonResponse(measured.hours(month))


SHEET_KINDS = {kind.value for kind in Sheet.Kind}
SHEET_KEY = 200
SHEET_PROJECTS = 200


def _owner(request) -> None:
    if not owns(request.user):
        raise Refused(403, "not_the_owner")


def _sheet_shown(sheet: Sheet) -> dict:
    return {
        "kind": sheet.kind,
        "address": sheet.address,
        "person": sheet.person,
        "offered": sheet.offered,
        "projects": sheet.projects,
        "excluded": sheet.excluded,
        "label": sheet.label,
        "since": sheet.since.isoformat(),
        "nightly": sheet.nightly,
        "error": sheet.error or None,
        "written_at": sheet.written_at.isoformat() if sheet.written_at else None,
        "due": len(sheets.due(sheet)[1]),
    }


@api("GET", "PATCH")
def sheets_of(request):
    """What the time worked is written to and when archived chats' transcripts are removed."""
    _owner(request)
    removal = Removal.objects.filter(pk=1).first()
    if request.method == "PATCH":
        after = body(request).get("after")
        if after is not None and (
            not isinstance(after, int) or isinstance(after, bool) or not 0 <= after <= 365
        ):
            raise Refused(400, "invalid_removal")
        removal, _ = Removal.objects.update_or_create(pk=1, defaults={"after": after})
    projects = sorted({project for project, _ in measured.blocks().items()}, key=BY_NAME.getSortKey)
    return JsonResponse(
        {
            "projects": projects,
            "removal": removal.after if removal else None,
            "sheets": {sheet.kind: _sheet_shown(sheet) for sheet in Sheet.objects.all()},
        }
    )


def _sheet_text(given: dict, name: str, longest: int, required: bool = True) -> str:
    value = given.get(name, "")
    if (
        not isinstance(value, str)
        or len(value.strip()) > longest
        or (required and not value.strip())
    ):
        raise Refused(400, f"invalid_sheet_{name}")
    return value.strip()


def _sheet_changed(sheet: Sheet, given: dict) -> str | None:
    key = given.get("key")
    if key is not None:
        key = _sheet_text(given, "key", SHEET_KEY)
    elif not sheet.pk:
        raise Refused(400, "invalid_sheet_key")
    if sheet.kind == Sheet.Kind.TASKSTREAMER:
        sheet.address = _sheet_text(given, "address", 200)
        if not re.fullmatch(r"https?://[^\s/]+(/[^\s]*)?", sheet.address):
            raise Refused(400, "invalid_sheet_address")
        sheet.person = _sheet_text(given, "person", 254)
        if "@" not in sheet.person:
            raise Refused(400, "invalid_sheet_person")
    sheet.label = _sheet_text(given, "label", 100)
    since = given.get("since")
    try:
        sheet.since = datetime.strptime(since, "%Y-%m-%d").date()
    except TypeError, ValueError:
        raise Refused(400, "invalid_sheet_since") from None
    nightly = given.get("nightly")
    if not isinstance(nightly, bool):
        raise Refused(400, "invalid_sheet_nightly")
    sheet.nightly = nightly
    excluded = given.get("excluded", [])
    if (
        not isinstance(excluded, list)
        or len(excluded) > SHEET_PROJECTS
        or not all(isinstance(each, str) and len(each) <= 255 for each in excluded)
    ):
        raise Refused(400, "invalid_sheet_projects")
    sheet.excluded = sorted(set(excluded))
    projects = given.get("projects", {})
    if (
        not isinstance(projects, dict)
        or len(projects) > SHEET_PROJECTS
        or not all(
            isinstance(ours, str)
            and len(ours) <= 255
            and isinstance(theirs, str)
            and 0 < len(theirs.strip()) <= 255
            for ours, theirs in projects.items()
        )
    ):
        raise Refused(400, "invalid_sheet_projects")
    sheet.projects = {
        ours: theirs.strip() for ours, theirs in projects.items() if ours not in sheet.excluded
    }
    return key


@api("PUT", "DELETE", "POST")
def sheet_kept(request, kind):
    """One sheet: kept as given, removed, or written now."""
    _owner(request)
    if kind not in SHEET_KINDS:
        raise Refused(404, "no_sheet")
    found = Sheet.objects.filter(kind=kind).first()
    if request.method == "DELETE":
        if found:
            found.delete()
        return HttpResponse(status=204)
    if request.method == "POST":
        if not found:
            raise Refused(404, "no_sheet")
        return JsonResponse(sheets.write(found))
    given = body(request)
    changed = found or Sheet(kind=kind)
    key = _sheet_changed(changed, given)
    changed.error = ""
    try:
        if kind == Sheet.Kind.CLOCKIFY and (key is not None or given.get("refresh")):
            sheets.found(changed, key)
        elif key is not None:
            sheets.taskstreamer(
                changed,
                "GET",
                params={
                    "user": changed.person,
                    "date_from": changed.since.isoformat(),
                    "date_to": changed.since.isoformat(),
                },
                key=key,
            )
    except sheets.Unwritten as unwritten:
        # A TaskStreamer that does not yet take time sheets is kept, the sheet showing why it waits.
        if unwritten.code != "sheet_missing" or kind != Sheet.Kind.TASKSTREAMER:
            status = 400 if unwritten.code == "sheet_refused" else 502
            raise Refused(status, unwritten.code) from None
        changed.error = unwritten.code
    if kind == Sheet.Kind.CLOCKIFY:
        offered = {each["id"] for each in changed.offered}
        if any(theirs not in offered for theirs in changed.projects.values()):
            raise Refused(400, "invalid_sheet_projects")
    if key is not None:
        changed.key = seal(sheets.SEALED, key)
    changed.save()
    return JsonResponse(_sheet_shown(changed))


@api("GET")
def sheet_compared(request, kind):
    """A month as measured beside what the sheet holds."""
    _owner(request)
    found = Sheet.objects.filter(kind=kind).first() if kind in SHEET_KINDS else None
    if not found:
        raise Refused(404, "no_sheet")
    month = request.GET.get("month") or timezone.localdate().strftime("%Y-%m")
    if not MONTH.fullmatch(month):
        raise Refused(400, "invalid_month")
    try:
        return JsonResponse(sheets.compared(found, month))
    except sheets.Unwritten as unwritten:
        raise Refused(502, unwritten.code) from None
