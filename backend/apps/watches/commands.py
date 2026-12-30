"""What an administrator asks of a server without Ponistra OS (IF11): start, stop or restart a
container, restart a service, or read the log of either. The server's `ponistra-server listen`
asks its secret address for a command and waits there while none is due, so only the server ever
opens a connection; it runs a command from its own fixed list and sends back how it ended with
what it printed. A server with the agent takes the same command as a request of its link
(`POST /v1/server/commands`). A name is checked here and there alike, and neither side runs it
through a shell."""

import json
import re
from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from apps.computers import link
from apps.core.api import Refused
from apps.core.asyncdb import database

from .models import Command, Watch

# The report's `version` from which the script listens for commands.
VERSION = 2
NAMES = {
    # Root's container by its name, a user's (rootless Docker) as `user/name`.
    Command.Of.CONTAINER: re.compile(
        r"(?:[a-z_][a-z0-9_-]{0,31}/)?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}"
    ),
    Command.Of.UNIT: re.compile(
        r"[a-zA-Z0-9][a-zA-Z0-9:_.@-]{0,180}\.(?:service|socket|timer|mount|path|target)"
    ),
}
ACTIONS = {
    Command.Of.CONTAINER: {
        Command.Action.START,
        Command.Action.STOP,
        Command.Action.RESTART,
        Command.Action.LOGS,
    },
    Command.Of.UNIT: {Command.Action.RESTART, Command.Action.LOGS},
}
# A listener asks again at once after each answer, and is gone once it has not for this long.
LISTENING = timedelta(seconds=90)
# A command not taken by then is not run any more; one taken is lost once the script's own
# limit (two minutes) has long passed.
UNHEARD = timedelta(minutes=2)
LOST = timedelta(minutes=4)
LARGEST = 256 * 1024
# The agent ends a command after two minutes; its answer is waited for a little longer.
ANSWER = 150
# How a command ended that the agent refused or never answered, where the script would say 2.
REFUSED = 2
KEPT = 50
SHOWN = 10


def listening(watch: Watch, now: datetime) -> bool:
    """Whether a command reaches the server: its agent's link is up, or its script asks."""
    if watch.computer_id is not None:
        return link.connected(watch.computer_id)
    return watch.listened_at is not None and now - watch.listened_at < LISTENING


def outdated(watch: Watch) -> bool:
    """Whether the server reports with a script that cannot take commands yet."""
    if watch.computer_id is not None:
        return False
    return bool(watch.report) and (watch.report.get("version") or 0) < VERSION


def state(command: Command, now: datetime) -> str:
    if command.ended_at is not None:
        return "done" if command.code == 0 else "failed"
    if command.taken_at is not None:
        return "lost" if now - command.taken_at > LOST else "running"
    return "unheard" if now - command.asked_at > UNHEARD else "waiting"


def described(command: Command, now: datetime, output: bool = False) -> dict:
    return {
        "id": command.pk,
        "of": command.of,
        "action": command.action,
        "name": command.name,
        "state": state(command, now),
        "asked_at": command.asked_at,
        "ended_at": command.ended_at,
        "code": command.code,
        **({"output": command.output} if output else {}),
    }


def recent(watch: Watch, now: datetime) -> list[dict]:
    return [described(each, now) for each in watch.commands.all()[:SHOWN]]


def _known(watch: Watch, of: str, name: str) -> bool:
    """A container must be one the last report told of; a service may be any, as one restarted
    in order is no longer among those that failed."""
    if of == Command.Of.UNIT:
        return True
    return any(each["name"] == name for each in watch.report.get("containers") or [])


def asked(watch: Watch, user, given: dict) -> Command:
    """The command an administrator gives, refused while the server cannot take it."""
    of, action, name = given.get("of"), given.get("action"), given.get("name")
    if of not in ACTIONS or action not in ACTIONS[of]:
        raise Refused(400, "invalid_action")
    if not isinstance(name, str) or not NAMES[of].fullmatch(name) or not _known(watch, of, name):
        raise Refused(400, "invalid_subject")
    now = timezone.now()
    if watch.kind != Watch.Kind.SERVER or watch.paused:
        raise Refused(409, "not_listening")
    if outdated(watch):
        raise Refused(409, "server_outdated")
    if not listening(watch, now):
        raise Refused(409, "not_listening")
    command = Command.objects.create(
        watch=watch, of=of, action=action, name=name, asked_by=user, asked_at=now
    )
    old = watch.commands.values_list("pk", flat=True)[KEPT:]
    Command.objects.filter(pk__in=list(old)).delete()
    return command


def line(command: Command) -> str:
    """The command as the script reads it: id, what of, action and name, one line."""
    return f"{command.pk} {command.of} {command.action} {command.name}\n"


def taken(pk: int, first: bool) -> Command | None:
    """The oldest command due on the watch, taken now; the first ask of a wait says the server
    listens."""
    now = timezone.now()
    with transaction.atomic():
        if first:
            Watch.objects.filter(pk=pk).update(listened_at=now)
        command = (
            Command.objects.select_for_update(skip_locked=True)
            .filter(watch_id=pk, taken_at=None, asked_at__gte=now - UNHEARD)
            .order_by("asked_at", "pk")
            .first()
        )
        if command is not None:
            command.taken_at = now
            command.save(update_fields=["taken_at"])
    return command


def ended(watch: Watch, pk: int, code: int, output: str) -> bool:
    """How a command the watch took ended; False for one it did not take or that ended before."""
    done = Command.objects.filter(pk=pk, watch=watch, taken_at__isnull=False, ended_at=None).update(
        ended_at=timezone.now(), code=code, output=output.replace("\0", "")[:LARGEST]
    )
    return done == 1


@database
def _took(pk: int) -> bool:
    return Command.objects.filter(pk=pk, taken_at=None).update(taken_at=timezone.now()) == 1


@database
def _ended(pk: int, code: int, output: str) -> None:
    Command.objects.filter(pk=pk, ended_at=None).update(
        ended_at=timezone.now(), code=code, output=output.replace("\0", "")[:LARGEST]
    )


async def _run(computer, command: Command, account: str) -> None:
    if not await _took(command.pk):
        return
    asked_of = {"of": command.of, "action": command.action, "name": command.name}
    status, _, answer = await link.requested(
        computer, "POST", "/v1/server/commands", account, asked_of, wait=ANSWER
    )
    said = answer.decode("utf-8", "replace")
    try:
        given = json.loads(said) if status == 200 else None
        code, output = given["code"], given["output"]
        if type(code) is not int or not -32768 <= code <= 32767 or not isinstance(output, str):
            raise ValueError(code)
    except TypeError, KeyError, ValueError:
        code, output = REFUSED, f"{status} {said}"
    await _ended(command.pk, code, output)


def sent(watch: Watch, command: Command, account: str) -> None:
    """Hands the command to the agent of a server that has one, beside the link's own loop, on
    which this is called. One whose link fell meanwhile stays as the script's would: unheard
    where it was not sent, lost where no answer came."""
    held = link.current(watch.computer_id)
    if held is not None:
        held.started(_run(watch.computer_id, command, account))
