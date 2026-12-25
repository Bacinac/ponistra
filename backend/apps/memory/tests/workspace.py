import hashlib
from urllib.parse import parse_qs, urlsplit

import httpx2

from apps.memory import recall
from apps.memory.models import Imported, Record

FOLDER = "/mnt/docker/ponistra"
HOME_ROOTS = [
    {"root": ".claude/skills", "words": "claude"},
    {"root": ".agents/skills", "words": "codex"},
    {"root": ".gemini/config/skills", "words": "codex"},
]
IGNORED = (
    "node_modules\nCLAUDE.local.md\n/AGENTS.override.md\n.agents/rules/memory.md\n"
    ".claude/skills/memory-*/\n/.agents/skills/memory-*\n"
)


def hash_of(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def skills_of(files: dict[tuple[str, str], str], given: list[dict] = HOME_ROOTS) -> list[dict]:
    """The home's skills as the workspace lists them, in the order of the engines' roots."""
    roots = [each["root"] for each in given]
    found: dict[tuple[str, str], dict] = {}
    for (store, path), text in files.items():
        if store != "home":
            continue
        root = next((each for each in roots if path.startswith(each + "/")), None)
        if root is None:
            continue
        name, _, rest = path.removeprefix(root + "/").partition("/")
        each = found.setdefault(
            (root, name), {"root": root, "name": name, "ours": False, "files": {}, "binary": []}
        )
        if text is None:
            each["binary"].append(rest)
            continue
        each["files"][rest] = hash_of(text)
        if rest == "SKILL.md":
            each["ours"] = "<!-- Published from the memory in Ponistra" in text
    return sorted(found.values(), key=lambda each: roots.index(each["root"]))


class Files:
    """The workspace's files as the publisher reads and writes them."""

    def __init__(self):
        self.files: dict[tuple[str, str], str] = {(FOLDER, ".gitignore"): IGNORED}
        self.writes: list[str] = []
        self.folders: set[tuple[str, str]] = set()
        self.removed: list[str] = []
        self.roots: list[dict] | None = HOME_ROOTS
        self.projects = [
            {"name": None, "path": "/mnt/docker"},
            {"name": "ponistra", "path": FOLDER},
        ]

    def _folder(self, folder: str, path: str) -> bool:
        return not path or any(
            each == folder and (kept == path or kept.startswith(path + "/"))
            for each, kept in [*self.files, *self.folders]
        )

    def skills(self) -> list[dict]:
        return skills_of(self.files, self.roots or HOME_ROOTS)

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        path = urlsplit(str(request.url)).path.removeprefix("/ponistra/")
        asked = {key: values[0] for key, values in parse_qs(request.url.query.decode()).items()}
        if path == "projects":
            return httpx2.Response(200, json={"projects": self.projects})
        if path == "files/read":
            text = self.files.get((asked["folder"], asked["path"]))
            if text is None:
                return httpx2.Response(404, json={"error": "not_found"})
            return httpx2.Response(200, json={"kind": "text", "text": text, "hash": hash_of(text)})
        if path == "files/put":
            name = "/".join(part for part in (asked.get("path"), asked["name"]) if part)
            assert self._folder(asked["folder"], asked.get("path", ""))
            self.files[(asked["folder"], name)] = request.content.decode()
            self.writes.append(name)
            return httpx2.Response(200, json={})
        if path == "files/folder":
            sent = httpx2.Response(200, content=request.content).json()
            made = "/".join(part for part in (sent["path"], sent["name"]) if part)
            if self._folder(sent["folder"], made):
                return httpx2.Response(409, json={"error": "file_exists"})
            assert self._folder(sent["folder"], sent["path"])
            self.folders.add((sent["folder"], made))
            return httpx2.Response(200, json={})
        if path == "files":
            if not self._folder(asked["folder"], asked["path"]):
                return httpx2.Response(404, json={"error": "not_found"})
            names = {
                each.removeprefix(asked["path"] + "/").split("/")[0]
                for folder, each in [*self.files, *self.folders]
                if folder == asked["folder"] and each.startswith(asked["path"] + "/")
            }
            return httpx2.Response(200, json={"entries": [{"name": name} for name in names]})
        if path == "files/remove":
            sent = httpx2.Response(200, content=request.content).json()
            for gone in sent["paths"]:
                for kept in [*self.files, *self.folders]:
                    if kept[0] == sent["folder"] and (kept[1] + "/").startswith(gone + "/"):
                        self.files.pop(kept, None)
                        self.folders.discard(kept)
            self.removed += sent["paths"]
            return httpx2.Response(200, json={})
        if path == "files/write":
            sent = httpx2.Response(200, content=request.content).json()
            where = (sent["folder"], sent["path"])
            assert sent["hash"] == hash_of(self.files[where])
            self.files[where] = sent["text"]
            self.writes.append(sent["path"])
            return httpx2.Response(200, json={})
        if path == "memory/file":
            text = self.files.get((asked["store"], asked["file"]))
            return httpx2.Response(200, json={"text": text, "hash": hash_of(text) if text else ""})
        if path == "memory/write":
            sent = httpx2.Response(200, content=request.content).json()
            where = (sent["store"], sent["file"])
            assert sent["hash"] == (hash_of(self.files[where]) if where in self.files else "")
            self.files[where] = sent["text"]
            self.writes.append(f"{sent['store']}/{sent['file']}")
            return httpx2.Response(200, json={"hash": hash_of(sent["text"])})
        if path == "memory/skills":
            roots = {} if self.roots is None else {"roots": self.roots}
            return httpx2.Response(200, json=roots | {"skills": self.skills()})
        if path == "memory/skills/remove":
            sent = httpx2.Response(200, content=request.content).json()
            for gone in sent["paths"]:
                for kept in [key for key in self.files if key[0] == "home"]:
                    if (kept[1] + "/").startswith(gone + "/"):
                        del self.files[kept]
            self.removed += sent["paths"]
            return httpx2.Response(200, json={"removed": len(sent["paths"])})
        return httpx2.Response(404, json={"error": "not_found"})


def _rule(owner, scope, name, body, **fields) -> Record:
    return Record.objects.create(
        owner=owner, scope=scope, name=name, grade="rule", hook=body, body=body, **fields
    )


def _fact(owner, scope, name, hook, **fields) -> Record:
    return Record.objects.create(
        owner=owner, scope=scope, name=name, grade="fact", hook=hook, body=hook, **fields
    )


def _imported(record: Record) -> Record:
    Imported.objects.create(
        owner_id=record.owner_id, store="s", file=record.name, record=record, hash="h", bytes=1
    )
    return record


def _written(owner, scope, name, body, hook, grade="fact", reason="", **given):
    given |= {"body": body, "hook": hook, "grade": grade}
    if grade == "fact":
        given.setdefault("cause", "Fixture observation")
    replaces, new = given.pop("replaces", None), given.pop("new", False)
    if grade == "rule":
        given.setdefault("why", "Ponavlja se.")
    evidence = (
        {"confirmed": True, "session": "test", "citation": "Fixture observation"}
        if grade == "fact"
        else None
    )
    return recall.written(owner, "Claude", scope, name, given, replaces, new, reason, evidence)
