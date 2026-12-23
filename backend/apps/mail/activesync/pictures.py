"""The images a message's HTML shows, which HCL Traveler sends in a message's MIME as `sdik_` and
a name of its own in place of their bytes, and gives only through ItemOperations under the
image's Content-ID; an image Traveler no longer holds comes back as the same stand-in."""

import base64
import binascii
import io
import time
from logging import getLogger
from urllib.parse import quote

from apps.blobs import store

from .. import mime
from ..imap import Failed
from ..models import Account, Attachment, Message
from .client import Session
from .wbxml import element as e

STAND_IN = b"sdik_"
# Longer than any stand-in: its name and the image's Content-ID.
LONGEST = 1024
# How long one turn of filling the mail kept before lasts, between the account's new mail.
TURN = 30
log = getLogger(__name__)


def picture(client: Session, cid: str) -> bytes | None:
    """The image's bytes, or none where Traveler gives none."""
    asked = e(
        "ItemOperations:ItemOperations",
        e(
            "ItemOperations:Fetch",
            e("ItemOperations:Store", "Mailbox"),
            e("AirSyncBase:FileReference", quote(cid, safe="")),
        ),
    )
    try:
        answer = client.command("ItemOperations", asked)
    except Failed as failed:
        log.warning("mail: Traveler did not give the image %s: %s", cid, failed.code)
        return None
    fetched = answer.find("Response/Fetch")
    data = answer.find("Response/Fetch/Properties/Data")
    if fetched is None or fetched.text("Status") != "1" or data is None or not data.value:
        return None
    try:
        found = base64.b64decode(data.value)
    except binascii.Error, ValueError:
        return None
    return None if found.startswith(STAND_IN) else found


def filled(client: Session, raw: bytes) -> bytes:
    """The MIME with each image Traveler left as a stand-in in its place."""
    message = mime.parsed(raw)
    for each in mime.described(message)["inline"]:
        carried = mime.raw(message, each["part"]) or b""
        if each["encoding"] != "base64" or len(carried) > LONGEST * 2:
            continue
        try:
            data = base64.b64decode(carried)
        except binascii.Error, ValueError:
            continue
        if not data.startswith(STAND_IN) or (found := picture(client, each["cid"])) is None:
            continue
        newline = b"\r\n" if b"\r\n" in carried else b"\n"
        line = len(carried.split(newline, 1)[0])
        given = mime.encoded(found, line, newline, carried.endswith(newline))
        raw = raw.replace(carried, given, 1)
    return raw


def refilled(client: Session, account: Account, tried: set[int]) -> None:
    """Puts the images Traveler left as stand-ins in the account's mail already kept in their
    place, the newest mail first, for a turn at most; `tried` holds those asked for already while
    the account is followed, each asked for once."""
    until = time.monotonic() + TURN
    mail = Message.objects.filter(arrivals__source__account=account)
    small = Attachment.objects.filter(inline=True, blob__size__lte=LONGEST, message__in=mail)
    for each in small.order_by("-message_id", "pk").iterator():
        if time.monotonic() > until:
            return
        if each.pk in tried:
            continue
        tried.add(each.pk)
        if not store.path_of(each.blob_id).read_bytes().startswith(STAND_IN):
            continue
        if (found := picture(client, each.cid)) is not None:
            each.blob = store.put(io.BytesIO(found))
            each.save(update_fields=["blob"])
