"""The Telegram chat critical faults go to, off until an administrator names a bot and a chat: the
one way out of the installation besides the encrypted push (D15). A message holds what is faulty
and how, nothing a user wrote, and is tried until Telegram takes it."""

import re
from datetime import timedelta
from logging import getLogger

import httpx2
from django.db import transaction
from django.utils import timezone

from apps.core import sealed
from apps.core.asyncdb import database, drain, notify
from apps.users.views import describe as describe_user

from . import notices
from .models import Telegram, TelegramMessage

log = getLogger(__name__)

API = "https://api.telegram.org"
CHANNEL = "telegram"
SEALED = "telegram token"
TOKEN = re.compile(r"\d+:[A-Za-z0-9_-]{20,}")
# A chat's number, negative for a group, or a channel's public name.
CHAT = re.compile(r"-?\d{1,20}|@[A-Za-z0-9_]{4,32}")
WAIT = httpx2.Timeout(20, connect=10)
RETRY = timedelta(minutes=1)
# A fault that still lasts is reminded of, so an older message has nothing to add.
KEPT = timedelta(days=1)
TRIAL = {
    "hr": "Ponistra: probna poruka. Ovamo stižu kritični kvarovi.",
    "en": "Ponistra: a test message. Critical faults come here.",
}


class Unsent(Exception):
    """Why Telegram did not take the message: its own description, or what failed on the way."""


def setting() -> Telegram:
    return Telegram.objects.filter(pk=1).first() or Telegram()


def opened(found: Telegram) -> str | None:
    return sealed.opened(SEALED, found.token) if found.token else None


def describe(found: Telegram) -> dict:
    return {
        "on": found.on,
        "hint": found.hint,
        "chat": found.chat,
        "lost": bool(found.token) and opened(found) is None,
        "error": found.error,
        "changed_by": found.changed_by and describe_user(found.changed_by),
        "changed_at": found.changed_at,
    }


def change(user, on: bool, token: str | None, chat: str, language: str) -> Telegram:
    """The setting as given, the token kept where none is; turned off, what waits goes."""
    with transaction.atomic():
        found = Telegram.objects.select_for_update().get_or_create(pk=1)[0]
        if token is not None:
            found.token, found.hint = sealed.seal(SEALED, token), token[-4:]
        found.on, found.chat, found.language, found.error = on, chat, language, ""
        found.changed_by, found.changed_at = user, timezone.now()
        found.save()
        if not on:
            TelegramMessage.objects.all().delete()
    return found


def tell(fault: dict) -> None:
    """Hands the chat a fault, sent once the current transaction commits."""
    found = setting()
    if not found.on:
        return
    TelegramMessage.objects.create(text="\n".join(notices.faulty(fault, found.language)))
    notify(CHANNEL)


async def sent(
    token: str, chat: str, text: str, transport: httpx2.AsyncBaseTransport | None = None
) -> None:
    # The token is in the address, so no error that names the address is passed on.
    try:
        async with httpx2.AsyncClient(timeout=WAIT, trust_env=False, transport=transport) as client:
            answer = await client.post(
                f"{API}/bot{token}/sendMessage", json={"chat_id": chat, "text": text[:4096]}
            )
    except httpx2.HTTPError as error:
        raise Unsent(type(error).__name__) from None
    if answer.status_code == 200:
        return
    try:
        why = str(answer.json()["description"])
    except ValueError, KeyError, TypeError:
        why = ""
    raise Unsent(why or f"HTTP {answer.status_code}")


@database
def _taken() -> tuple[TelegramMessage, Telegram, str | None] | None:
    """The oldest message where it is due: the chat reads them in order."""
    now = timezone.now()
    TelegramMessage.objects.filter(created_at__lt=now - KEPT).delete()
    message = TelegramMessage.objects.first()
    if message is None or message.due_at > now:
        return None
    found = setting()
    return message, found, opened(found)


@database
def _settled(message: TelegramMessage, error: str) -> None:
    if error:
        TelegramMessage.objects.filter(pk=message.pk).update(due_at=timezone.now() + RETRY)
    else:
        TelegramMessage.objects.filter(pk=message.pk).delete()
    Telegram.objects.exclude(error=error).update(error=error)


async def _step(transport: httpx2.AsyncBaseTransport | None = None) -> bool:
    taken = await _taken()
    if taken is None:
        return False
    message, found, token = taken
    error = ""
    try:
        if token is None:
            raise Unsent("the bot's token cannot be read")
        await sent(token, found.chat, message.text, transport)
    except Unsent as unsent:
        error = str(unsent)
        log.warning("telegram: not sent: %s", error)
    await _settled(message, error)
    return True


async def deliver() -> None:
    await drain(CHANNEL, _step, RETRY, log)
