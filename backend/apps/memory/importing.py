"""The memory's files taken into records (MB2), one file one record, without a model: what the
workspace keeps in each store, its global instructions and each folder's `CLAUDE.md`. The
frontmatter fills the record's fields and stays as written beside it, so that the record gives
back the file to the byte. Taken again while the files still keep the memory, an import passes
over every file whose hash it holds, writes the changed ones and removes those gone."""

import asyncio
import hashlib
import re
from datetime import date, datetime

from asgiref.sync import async_to_sync
from django.db import transaction
from django.utils import timezone

from apps.core.api import Refused
from apps.workspace.remote import FILES_PASSED, asked

from . import ledger
from .models import Imported, Link, Record, Scope
from .records import fields_of, removed, revised

BY = "import"
INDEX = "MEMORY.md"
INSTRUCTIONS = "CLAUDE.md"
GLOBAL = "global"
FRONT = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*\n", re.S)
FIELD = re.compile(r"^([ \t]*)([A-Za-z_][\w-]*):(.*)$")
LINK = re.compile(r"\[\[([^\[\]\n|]+?)\]\]")
KIND = re.compile(r"^(user|feedback|project|reference)[_-]")
# Stores of a group folder (`_proxmox-dev`) hold for a host or a tool, never a retired project.
GROUPS = {"_proxmox": Scope.Kind.HOST, "_tools": Scope.Kind.PROJECT, "_infra": Scope.Kind.PROJECT}
AT_ONCE = 8


class ImportFailed(Exception):
    pass


class Differs(ImportFailed):
    """The records would not give back the files they came from; nothing of the import stays."""

    def __init__(self, stores: list[dict]):
        super().__init__(f"{sum(not same(row) for row in stores)} stores differ from their files")
        self.stores = stores


def hash_of(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def parsed(text: str) -> tuple[str, dict, str]:
    """The frontmatter as written, what it says, and the body after it. Each line is one field,
    as the tools that write it read it: hand-written values break YAML's quoting freely."""
    found = FRONT.match(text)
    if not found:
        return "", {}, text
    said = {}
    for line in found.group(1).split("\n"):
        if not line.strip():
            continue
        field = FIELD.match(line)
        if not field:
            raise ImportFailed(f"frontmatter line is not a field: {line[:80]!r}")
        indent, key, value = field.groups()
        if key == "metadata" and not indent and not value.strip():
            continue
        said[key] = _unquoted(value.strip())
    return found.group(0), said, text[found.end() :]


def _unquoted(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    return value


def _day(value: str | None) -> date | None:
    try:
        moment = datetime.fromisoformat(value or "")
    except ValueError:
        return None
    return timezone.localtime(moment if moment.tzinfo else timezone.make_aware(moment)).date()


def values_of(file: str, said: dict, body: str) -> dict:
    stem = file.removesuffix(".md")
    kind = KIND.match(file)
    return {
        "grade": Record.Grade.FACT,
        "kind": str(said.get("type") or (kind.group(1) if kind else "")),
        "name": str(said.get("name") or stem),
        "hook": str(said.get("description") or ""),
        "body": body,
        "session": str(said.get("originSessionId") or ""),
        "verified_on": _day(said.get("modified")),
    }


def scope_of(owner_id: int, store: str, root: str, folder: str | None) -> Scope:
    """The host or project a store holds for, its key the store's name without the root's."""
    rest = store.removeprefix(root.replace("/", "-")).lstrip("-")
    if not rest:
        key, kind, archived = root.rstrip("/").rsplit("/", 1)[-1], Scope.Kind.HOST, False
    else:
        group, _, named = rest.partition("-")
        if group in GROUPS and named:
            key, kind, archived = named, GROUPS[group], False
        else:
            key, kind, archived = rest, Scope.Kind.PROJECT, folder is None
    scope, _ = Scope.objects.get_or_create(
        owner_id=owner_id,
        key=key,
        defaults={"kind": kind, "folder": folder or "", "archived": archived},
    )
    return scope


async def _fetched(wanted: list[tuple[str, str]]) -> dict:
    gate = asyncio.Semaphore(AT_ONCE)

    async def one(store: str, file: str):
        async with gate:
            answer = await asked("GET", "memory/file", params={"store": store, "file": file})
        if answer.get("text") is None:
            raise ImportFailed(f"{store}/{file} is gone since it was listed; import again")
        return (store, file), answer["text"]

    return dict(await asyncio.gather(*(one(store, file) for store, file in wanted)))


async def _instructions(folders: list[str]) -> dict:
    async def one(folder: str):
        try:
            answer = await asked(
                "GET",
                "files/read",
                params={"folder": folder, "path": INSTRUCTIONS},
                passed=FILES_PASSED,
            )
        except Refused as refused:
            if refused.status == 404:
                return folder, None
            raise
        if answer.get("kind") != "text":
            raise ImportFailed(f"{folder}/{INSTRUCTIONS} is not text that can be read")
        return folder, answer["text"]

    return dict(await asyncio.gather(*(one(folder) for folder in folders)))


class Run:
    """One import of an owner's memory, what it wrote and how it compares with the files."""

    def __init__(self, owner_id: int):
        self.owner_id = owner_id
        self.added = self.changed = self.unchanged = self.gone = 0
        self.touched: list[Record] = []

    def place(self, scope: Scope | None, store: str, file: str, text: str, **fixed) -> None:
        front, said, body = parsed(text)
        values = {**values_of(file, said, body), **fixed}
        held = (
            Imported.objects.select_related("record")
            .filter(owner_id=self.owner_id, store=store, file=file)
            .first()
        )
        digest = hash_of(text)
        if held and held.hash == digest:
            self.unchanged += 1
            return
        if held:
            record = held.record
            before = fields_of(record)
            for name, value in values.items():
                setattr(record, name, value)
            record.save()
            held.hash, held.bytes, held.front = digest, len(text.encode()), front
            held.save(update_fields=["hash", "bytes", "front"])
            revised(record, before, BY)
            self.changed += 1
        else:
            record = Record.objects.create(owner_id=self.owner_id, scope=scope, **values)
            Imported.objects.create(
                owner_id=self.owner_id,
                store=store,
                file=file,
                record=record,
                hash=digest,
                bytes=len(text.encode()),
                front=front,
            )
            revised(record, None, BY)
            self.added += 1
        self.touched.append(record)

    def drop_missing(self, store: str, present: set[str]) -> None:
        for held in Imported.objects.select_related("record", "record__scope").filter(
            owner_id=self.owner_id, store=store
        ):
            if held.file not in present:
                removed(held.record, BY, f"{store}/{held.file} is gone")
                self.gone += 1

    def link(self) -> None:
        """Each changed record's links as its body names them, then every link without a target
        found where it can be: in the record's own scope, among those for everything, by a name
        no other record has, or by the stem of the file a record of that scope came from."""
        Link.objects.filter(source__in=[record.pk for record in self.touched]).delete()
        Link.objects.bulk_create(
            Link(source=record, name=name)
            for record in self.touched
            for name in dict.fromkeys(found.strip() for found in LINK.findall(record.body))
        )
        records = list(Record.objects.filter(owner_id=self.owner_id).values("pk", "scope", "name"))
        by_place = {(each["scope"], each["name"]): each["pk"] for each in records}
        by_name: dict[str, list[int]] = {}
        for each in records:
            by_name.setdefault(each["name"], []).append(each["pk"])
        by_stem = {
            (scope, file.removesuffix(".md")): pk
            for pk, scope, file in Imported.objects.filter(owner_id=self.owner_id).values_list(
                "record", "record__scope", "file"
            )
        }
        unresolved = Link.objects.filter(source__owner_id=self.owner_id, target__isnull=True)
        found = []
        for link in unresolved.select_related("source"):
            scope = link.source.scope_id
            named = by_name.get(link.name, [])
            target = (
                by_place.get((scope, link.name))
                or by_place.get((None, link.name))
                or (named[0] if len(named) == 1 else None)
                or by_stem.get((scope, link.name))
            )
            if target and target != link.source_id:
                link.target_id = target
                found.append(link)
        Link.objects.bulk_update(found, ["target"])


def imported(owner_id: int) -> dict:
    """The owner's memory as the workspace keeps it now, taken into records, and the comparison
    of each store with what the records give back."""
    listed = ledger.read()
    root = listed["root"]
    stores = [store for store in listed["stores"] if store["files"] or store["hashes"].get(INDEX)]
    wanted = [(GLOBAL, INSTRUCTIONS)] + [
        (store["store"], file)
        for store in stores
        for file, digest in store["hashes"].items()
        if digest
    ]
    texts = async_to_sync(_fetched)(wanted)
    folders = sorted({store["folder"] for store in stores if store.get("folder")})
    instructions = async_to_sync(_instructions)(folders)
    run = Run(owner_id)
    with transaction.atomic():
        run.drop_missing(GLOBAL, {INSTRUCTIONS})
        run.place(None, GLOBAL, INSTRUCTIONS, texts[(GLOBAL, INSTRUCTIONS)], **_layer())
        for store in stores:
            scope = scope_of(owner_id, store["store"], root, store.get("folder"))
            present = {file for file, digest in store["hashes"].items() if digest}
            run.drop_missing(store["store"], present)
            for file in sorted(present):
                fixed = {"kind": "index", "name": "memory-index"} if file == INDEX else {}
                run.place(scope, store["store"], file, texts[(store["store"], file)], **fixed)
            folder = store.get("folder")
            if folder:
                run.drop_missing(folder, {INSTRUCTIONS} if instructions[folder] else set())
                if instructions[folder] is not None:
                    run.place(scope, folder, INSTRUCTIONS, instructions[folder], **_layer())
        kept = {store for store, _file in texts} | set(folders)
        for store in (
            Imported.objects.filter(owner_id=owner_id)
            .exclude(store__in=kept)
            .values_list("store", flat=True)
            .distinct()
        ):
            run.drop_missing(store, set())
        run.link()
        sources = dict(texts)
        sources.update(
            {(folder, INSTRUCTIONS): text for folder, text in instructions.items() if text}
        )
        stores = compared(owner_id, sources)
        if any(not same(row) for row in stores):
            raise Differs(stores)
    return {
        "added": run.added,
        "changed": run.changed,
        "unchanged": run.unchanged,
        "gone": run.gone,
        "stores": stores,
    }


def same(row: dict) -> bool:
    return row["files"] == row["records"] and row["bytes"] == row["kept"] and not row["differ"]


def _layer() -> dict:
    return {"grade": Record.Grade.RULE, "kind": "instructions", "name": "instructions"}


def compared(owner_id: int, sources: dict) -> list[dict]:
    """For each store, its files and bytes against the records and the bytes they give back,
    and the files whose record does not give back their text exactly."""
    by_store: dict[str, dict] = {}
    for (store, _file), text in sources.items():
        row = by_store.setdefault(
            store, {"store": store, "files": 0, "bytes": 0, "records": 0, "kept": 0, "differ": []}
        )
        row["files"] += 1
        row["bytes"] += len(text.encode())
    for held in Imported.objects.select_related("record").filter(owner_id=owner_id):
        row = by_store.setdefault(
            held.store,
            {"store": held.store, "files": 0, "bytes": 0, "records": 0, "kept": 0, "differ": []},
        )
        given = held.front + held.record.body
        row["records"] += 1
        row["kept"] += len(given.encode())
        source = sources.get((held.store, held.file))
        if source is None or given != source:
            row["differ"].append(held.file)
    return sorted(by_store.values(), key=lambda row: row["store"])
