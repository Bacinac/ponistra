"""One file of Files written or read by an outside agent (S7-P): a mail attachment saved as a new
file into a place the user may change, and a file of a place taken into Ponistra's store for a
draft to carry. A save never replaces: a name the folder holds gets the first free number."""

import posixpath
import tempfile
from collections.abc import AsyncIterator
from typing import IO

from apps.access.models import Role
from apps.blobs import store
from apps.blobs.models import Blob
from apps.blobs.views import chunks
from apps.core.api import Refused
from apps.core.asyncdb import database
from apps.locations import reach
from apps.locations.models import Location
from apps.locations.remote import Remote, asked, joined, name_of
from apps.mail import pictures

from .sources import opened, source
from .transfer import Item, _both, _node_of, _RemoteReader, _RemoteWriter, _TreeReader, _TreeWriter


async def _into(writer: _RemoteWriter, folder: str) -> str:
    """The folder below the place, the missing ones of its path made."""
    made = ""
    for part in folder.split("/") if folder else []:
        names = await writer.names(made)
        kind = names.get(part, (None,))[0]
        if kind is None:
            made = await writer.folder(made, part)
        elif kind == "folder":
            made = joined(made, part)
        else:
            raise Refused(400, "invalid_folder")
    return made


async def saved(user, key: str, folder: str, name: str, blob: Blob) -> dict:
    """The blob written as a new file named `name` into the folder of the place: a path below a
    location, the guest, the workstation or the workspace's project, made where it is missing; in
    Ponistra's tree the chain of folder ids, which must exist."""
    name = name_of(name)
    found = await database(source)(user, key, Role.EDIT)

    def read() -> AsyncIterator[bytes]:
        return chunks(store.path_of(blob.sha256), 0, blob.size)

    item = Item(name, "file", blob.size, None, "")
    if found.kind == "ponistra":
        writer = _TreeWriter(user, found.of)
        into = await writer.root(folder)
        taken = await writer.names(into)
        settled = _both(name, set(taken), writer.key_of) if writer.key_of(name) in taken else name
        node = await writer.file(into, item, settled, read)
        path = f"{folder}/{node.pk}" if folder else str(node.pk)
        return {"place": found.key, "path": path, "name": settled}
    remote = await opened(found)
    try:
        writer = _RemoteWriter(remote)
        into = await _into(writer, asked(folder))
        taken = await writer.names(into)
        settled = _both(name, set(taken), writer.key_of) if name in taken else name
        await writer.file(into, item, settled, read)
        return {"place": found.key, "path": joined(into, settled), "name": settled}
    finally:
        await remote.close()


def _kept(parts: IO[bytes]) -> Blob:
    parts.seek(0)
    return store.put(parts)


async def _stored(parts: AsyncIterator[bytes]) -> Blob:
    with tempfile.TemporaryFile() as kept:
        async for part in parts:
            kept.write(part)
        return await database(_kept)(kept)


async def taken(user, key: str, path: str, site: str) -> tuple[str, Blob]:
    """The file at the path of the place, its name and its bytes in Ponistra's store; a document
    of Ponistra's tree in its Office format, as a download gives it."""
    found = await database(source)(user, key, Role.READ)
    if found.kind == "ponistra":
        if _node_of(path) is None:
            raise Refused(400, "invalid_path")
        reader = _TreeReader(user, site, move=False)
        items = await reader.planned([path])
        if not items or items[0].kind != "file":
            raise Refused(400, "not_a_file")
        return items[0].name, await _stored(reader.parts(items[0]))
    remote: Remote = await opened(found)
    try:
        path = asked(path, root=False)
        entry = await remote.stat(path)
        if entry.kind != "file":
            raise Refused(400, "not_a_file")
        reader = _RemoteReader(remote)
        item = Item(posixpath.basename(path), "file", entry.size, entry.modified, path)
        return item.name, await _stored(reader.parts(item))
    finally:
        await remote.close()


async def attachment_saved(user, attached, parameters: dict) -> dict:
    """The registry's `mail.attachment.save`: the file a message carries, saved into Files under
    its own name or the one given."""
    name = parameters.get("name") or pictures.name(attached)
    return await saved(user, parameters["place"], parameters.get("folder", ""), name, attached.blob)


def places(user) -> list[dict]:
    """The places of Files an agent names by key: the user's own documents and the company's
    folders in Ponistra, and the network locations they reach with their role on each."""
    found = [
        {"place": "ponistra:mine", "name": "mine", "role": Role.OWN.value},
        {"place": "ponistra:company", "name": "company", "role": None},
    ]
    roles = reach.roles(user)
    for location in Location.objects.filter(pk__in=roles).order_by("name", "pk"):
        role = roles[location.pk]
        found.append({"place": f"location:{location.pk}", "name": location.name, "role": role})
    return found
