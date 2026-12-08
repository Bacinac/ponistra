"""A workstation's own files as a source of Files (DT8): the home, the downloads and the USB
volumes of the machine the person is signed in at (ponistra-os `agent/API.md`, Seat → Machine
files). Ponistra asks only the workstations the person may sign in at; the agent opens the files
only for the person on its screen and only while they allow it, so a refusal is shown, never
worked around. One SFTP session per machine and account carries every place; each place is a
source of its own, rooted at its path."""

import json
import logging
import posixpath
import re
import uuid

from apps.computers import link, streams
from apps.computers.models import Computer, Person, by_title
from apps.computers.seat import workstation
from apps.core.api import Refused
from apps.core.asyncdb import database

from . import guests, sftp
from .remote import Failed

log = logging.getLogger(__name__)

PLACES = "/v1/seat/files"
HOME, DOWNLOADS, USB = "home", "downloads", "usb-"
# udisks2's object names, the agent's volume ids.
VOLUME = re.compile(r"[A-Za-z0-9_]{1,64}")
# The agent's refusals of the files, by their sentences (seat.Files.RemoteFor, files.eject).
REFUSALS = [
    ("nobody is signed in on the machine's screen", Failed("seat_nobody", 403)),
    ("the person's signed in on its screen", Failed("seat_not_person", 403)),
    ("does not let Ponistra reach", Failed("seat_files_off", 403)),
]
# A machine someone else or nobody is signed in at, or one that cannot say who is: not this
# person's computer now.
ELSEWHERE = ("seat_nobody", "seat_not_person", "seat_offline")


def _used(user):
    return Computer.objects.filter(
        pk__in=Person.objects.filter(user=user).values("computer"), left_at__isnull=True
    )


def used(user, pk: object) -> Computer:
    """The workstation the request names, one the user may sign in at."""
    try:
        key = uuid.UUID(str(pk))
    except ValueError:
        raise Refused(404, "not_found") from None
    found = _used(user).filter(pk=key).first()
    if found is None or not workstation(found):
        raise Refused(404, "not_found")
    return found


def place_of(given: object) -> str:
    if given in (HOME, DOWNLOADS) or (
        isinstance(given, str) and given.startswith(USB) and VOLUME.fullmatch(given[len(USB) :])
    ):
        return given
    raise Refused(404, "not_found")


def _error(answer: bytes) -> str:
    try:
        return json.loads(answer).get("error") or ""
    except ValueError, AttributeError:
        return ""


def failure(status: int, error: str) -> Failed:
    """The agent's or the link's refusal as the source's error."""
    if status == 503:
        return Failed("seat_offline" if error == "computer_offline" else "seat_unavailable", 503)
    if status == 504:
        return Failed("location_unreachable")
    for sentence, failed in REFUSALS:
        if sentence in error:
            return failed
    log.warning("a workstation refused its files: %s %s", status, error)
    return Failed("seat_refused")


async def places(computer: Computer, account: str) -> dict:
    """The machine's `seat.Places` as it answers now, or why it refused."""
    status, _, body = await link.requested(computer, "GET", PLACES, account)
    if status != 200:
        raise failure(status, _error(body))
    return json.loads(body)


def shown(found: dict) -> list[dict]:
    """The places as the column of Files lists them: the home, the downloads, then each volume."""
    rows = [{"place": HOME, "kind": HOME}]
    if found.get("downloads") and found["downloads"] != found.get("home"):
        rows.append({"place": DOWNLOADS, "kind": DOWNLOADS})
    for volume in found.get("volumes") or []:
        if not VOLUME.fullmatch(volume.get("id") or ""):
            continue
        rows.append(
            {
                "place": USB + volume["id"],
                "kind": "usb",
                "label": volume.get("label") or volume.get("drive") or volume["id"],
                "size": volume.get("size"),
                "mounted": bool(volume.get("path")),
            }
        )
    return rows


async def listed(user) -> list[dict]:
    """Every workstation the user is signed in at now, with its places, as each answers; one the
    user may sign in at but someone else or nobody is, or one not linked, is left out, and one
    that refuses for another reason says why."""
    account = link.account(user)
    computers = await database(
        lambda: [each for each in by_title(_used(user)) if workstation(each)]
    )()
    found = []
    for computer in computers:
        row = {"id": str(computer.pk), "name": computer.title, "places": []}
        try:
            row["places"] = shown(await places(computer, account))
        except Failed as refused:
            if refused.error in ELSEWHERE:
                continue
            row["error"] = refused.error
        found.append(row)
    return found


def _volume(found: dict, place: str) -> dict:
    wanted = place[len(USB) :]
    for volume in found.get("volumes") or []:
        if volume.get("id") == wanted:
            return volume
    raise Failed("seat_volume_missing", 404)


async def _volume_sent(computer: Computer, action: str, volume: str, account: str) -> None:
    status, _, body = await link.requested(
        computer, "POST", f"{PLACES}/{action}", account, {"volume": volume}
    )
    if status == 204:
        return
    if status == 404:
        raise Failed("seat_volume_missing", 404)
    if status == 409:
        log.info("%s could not eject %s: %s", computer.name, volume, _error(body))
        raise Failed("seat_volume_busy")
    raise failure(status, _error(body))


async def based(computer: Computer, place: str, account: str) -> str:
    """The place's path on the machine; a volume not mounted is mounted first."""
    found = await places(computer, account)
    if place == HOME:
        return found["home"]
    if place == DOWNLOADS:
        return found.get("downloads") or found["home"]
    volume = _volume(found, place)
    if not volume.get("path"):
        await _volume_sent(computer, "mount", volume["id"], account)
        volume = _volume(await places(computer, account), place)
        if not volume.get("path"):
            raise Failed("seat_volume_missing", 404)
    return volume["path"]


async def ejected(computer: Computer, place: str, user) -> None:
    """The volume unmounted and powered off, so it can be pulled out."""
    if not place.startswith(USB):
        raise Refused(400, "not_a_volume")
    await _volume_sent(computer, "eject", place[len(USB) :], link.account(user))


class Placed(sftp.Sftp):
    """The machine's session seen from one place: its paths below the place's folder."""

    def __init__(self, connection: sftp.Connection, base: str):
        super().__init__(connection)
        self.base = base

    def _real(self, path: str) -> str:
        return posixpath.join(self.base, path) if path else self.base


def carrier(computer: Computer, account: str) -> sftp.Streamed:
    async def opening() -> streams.Stream:
        try:
            return await streams.opened(computer, "GET", f"{PLACES}/sftp", account)
        except streams.Refused as error:
            raise failure(error.status, error.error) from None

    return sftp.Streamed(computer.name, opening, guests.why)


async def reached(computer: Computer, place: str, user) -> sftp.Sftp:
    """The place's files over the user's session of the machine, kept open for their next
    request as a location's connection is."""
    account = link.account(user)
    key = f"seat:{computer.pk}:{account}"
    try:
        base = await based(computer, place, account)
    except Failed as refused:
        # The agent keeps a session it opened after the consent is withdrawn; ours ends with it.
        if refused.status == 403:
            sftp.ended(key)
        raise
    carried = carrier(computer, account)
    connection = await sftp.connection(key, lambda: sftp.Connection(carried, "/"))
    return Placed(connection, base)
