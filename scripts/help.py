"""The help's gate, run by scripts/help.sh in the backend's image with the tree at /tree.

  help.py check            what a push waits for: every article whole in both languages, each thing
                           the interface offers covered by one, none describing this tree's code
                           that has changed since it was last read
  help.py check <repo>     only the last, for the code of a repository beside this one (OUTSIDE),
                           which that repository's own gate runs; Ponistra's gate leaves it to that
                           one, as Ponistra's check runs on a host without the other tree
  help.py seen <article>…  after reading an article against the changed code: note the code as read
  help.py gaps [prefix…]   what no article covers yet, as `help/uncovered.txt` holds it
  help.py sync             takes what has since been covered out of help/uncovered.txt

What must be covered is read from the code, so nothing new can arrive without a place in the help:
the routes of App.tsx, of Computers and of a machine's page, the seat screen's pages, the settings
of settings.tsx, the actions of the registry, the agents' tools, and each interface string, which an
article names as {t:key} or lists under `quiet`.

An article may describe the code of Ponistra OS, whose agent serves the machine's page and the seat
screen with this help built in: `ponistra-os:agent/…#Name`, read from its tree mounted at /os."""

import fnmatch
import hashlib
import importlib.util
import json
import re
import sys
from pathlib import Path

TREE = Path("/tree")
HELP = TREE / "help"
I18N = TREE / "frontend/src/i18n"
IGNORED = HELP / "ignored.txt"
UNCOVERED = HELP / "uncovered.txt"
AUDIENCES = {"everyone", "admin"}
ROUTE = re.compile(r'<Route\s+path="([^"]+)"')
NESTED_ROUTE = re.compile(r'<Route\s+(?:index|path="([^"]+)")')
MACHINE_ROUTE = re.compile(r"^  \{\s+(?:index: true|path: '([^']+)')", re.M)
SEAT_PAGE = re.compile(r"\{ path: '([\w-]+)', label: 'seat\.page\.")
SEAT_ROUTE = re.compile(r"\{ path: '(settings/[\w/-]+)'")
OUTSIDE = {"ponistra-os": Path("/os")}
GO_UNIT = re.compile(
    r"(?:func\s+(?:\(\s*\w*\s*\*?(?P<receiver>\w+)(?:\[[^\]]*\])?\s*\)\s*)?|type\s+|var\s+|const\s+)"
    r"(?P<name>\w+)"
)
SETTING = re.compile(r"to: '(/settings/[^']+)'")
ACTION = re.compile(r'Action\(\s*"([\w.]+)"')
TOOL = re.compile(r"@server\.tool\(\)\s*\n(?:async )?def (\w+)")
SHOT_MADE = re.compile(r"""\bshot\(\s*'([\w-]+)'""")
STEP = re.compile(r"^\d+\. ", re.M)
BULLET = re.compile(r"^- ", re.M)
SUBHEADING = re.compile(r"^### ", re.M)


def loaded(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


source = loaded("help_source", TREE / "backend/apps/help/source.py")
selection = loaded("gate_select", TREE / "scripts/select.py")


def inventory() -> dict[str, str]:
    """All that must have a place in the help, each with what to show of it."""
    code = (TREE / "frontend/src/App.tsx").read_text()
    settings = (TREE / "frontend/src/settingsPages.ts").read_text()
    actions = (TREE / "backend/apps/actions/registry.py").read_text()
    tools = (TREE / "backend/apps/agents/tools.py").read_text()
    found = {f"route:{path}": "" for path in ROUTE.findall(code)}
    found |= {f"route:{path}": "" for path in computers_routes()}
    found |= {f"seat:{path}": "" for path in seat_routes()}
    found |= {f"setting:{path}": "" for path in SETTING.findall(settings)}
    found |= {f"action:{name}": "" for name in ACTION.findall(actions)}
    found |= {f"tool:{name}": "" for name in TOOL.findall(tools)}
    found |= {f"label:{key}": text for key, text in source.messages(I18N / "hr.ts").items()}
    return found


def computers_routes() -> list[str]:
    """Computers' own pages, and a machine's at /computers/:id, which its page on the machine
    shows at its root."""
    pages = NESTED_ROUTE.findall((TREE / "frontend/src/computers/page.tsx").read_text())
    routes = (TREE / "frontend/src/machines/routes.tsx").read_text()
    machine = MACHINE_ROUTE.findall(routes.partition("export const MACHINE_ROUTES")[2])
    return [
        *(f"/computers{f'/{path}' if path else ''}" for path in pages if path != ":id/*"),
        *(f"/computers/:id{f'/{path}' if path else ''}" for path in machine),
    ]


def seat_routes() -> list[str]:
    pages = (TREE / "frontend/src/seat/pages.ts").read_text()
    routes = (TREE / "frontend/src/seat/routes.tsx").read_text()
    return [
        *(f"/settings/{path}" for path in SEAT_PAGE.findall(pages)),
        *(f"/{path}" for path in SEAT_ROUTE.findall(routes)),
    ]


def ignored() -> list[str]:
    if not IGNORED.exists():
        return []
    lines = (line.split("#", 1)[0].strip() for line in IGNORED.read_text().splitlines())
    return [line for line in lines if line]


def listed(file: Path) -> set[str]:
    return set(file.read_text().split("\n")) - {""} if file.exists() else set()


def covered_by(articles) -> set[str]:
    found = set()
    for article in articles:
        found |= set(article.record.get("covers", []))
        found |= {f"label:{key}" for key in article.record.get("quiet", [])}
        for body in article.bodies.values():
            found |= {f"label:{key}" for key in source.LABEL.findall(body)}
    return found


def open_items(items: dict[str, str], articles) -> list[str]:
    covered = covered_by(articles)
    skipped = ignored()
    return sorted(
        item
        for item in items
        if item not in covered and not any(fnmatch.fnmatchcase(item, each) for each in skipped)
    )


def outside(described: str) -> str | None:
    """The repository beside this one whose code `described` is, by its prefix."""
    repository, colon, _ = described.partition(":")
    return repository if colon and repository in OUTSIDE else None


def go_units(lines: list[str]) -> list[tuple[int, int, str]]:
    """A Go file's top-level declarations, a method as Type.Method; the comment above one belongs
    to what precedes it, as in units() for TypeScript."""
    marks = []
    for number, line in enumerate(lines, 1):
        if not line or line[0] in " \t)]}/":
            continue
        found = GO_UNIT.match(line)
        name = ""
        if found:
            name = ".".join(filter(None, (found["receiver"], found["name"])))
        marks.append((number, name))
    ends = [number - 1 for number, _ in marks[1:]] + [len(lines)] * bool(marks)
    return [(first, last, name) for (first, name), last in zip(marks, ends, strict=True)]


def markdown_units(lines: list[str]) -> list[tuple[int, int, str]]:
    """A Markdown file's `## ` sections, each to the next, without the blank lines that part it
    from the next: a section added after the last one would else change the last one's print."""
    marks = [
        (number, line[3:].strip()) for number, line in enumerate(lines, 1) if line.startswith("## ")
    ]
    ends = [number - 1 for number, _ in marks[1:]] + [len(lines)] * bool(marks)
    found = []
    for (first, name), last in zip(marks, ends, strict=True):
        while last > first and not lines[last - 1].strip():
            last -= 1
        found.append((first, last, name))
    return found


def fingerprint(described: str) -> str | None:
    """The code an article describes as it stands: a file's top-level function, class or value (a
    Markdown file's section), or the whole of a file named alone. None when it is gone."""
    path, _, name = described.partition("#")
    repository = outside(path)
    root = OUTSIDE[repository] if repository else TREE
    path = path.removeprefix(f"{repository}:") if repository else path
    file = root / path
    if not file.exists():
        return None
    text = file.read_text()
    if name:
        lines = text.splitlines()
        if path.endswith(".go"):
            parts = go_units(lines)
        elif path.endswith(".md"):
            parts = markdown_units(lines)
        elif repository:
            return None
        else:
            parts = [(first, last, found) for first, last, _, found in selection.units(path)]
        for first, last, found in parts:
            if found == name:
                text = "\n".join(lines[first - 1 : last])
                break
        else:
            return None
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def unread(article, described: str, seen: str) -> str | None:
    """What an article must do about one piece of the code it describes, or None."""
    repository = outside(described)
    if repository and not OUTSIDE[repository].is_dir():
        return f"describes {described}, but {repository} is not beside this tree to read"
    now = fingerprint(described)
    if now is None:
        return f"describes {described}, which no longer exists: correct `describes`"
    if now != seen:
        return (
            f"{described} changed since this was read: read the article against it, "
            f"correct what no longer holds, then `scripts/help.sh seen {article.id}`"
        )
    return None


def outside_unread(repository: str) -> list[str]:
    """For the gate of a repository beside this one: the articles that describe its code and have
    not been read since it changed."""
    if repository not in OUTSIDE:
        sys.exit(f"no repository {repository}; known: {sorted(OUTSIDE)}")
    problems = []
    for article in source.written(HELP):
        for described, seen in article.record.get("describes", {}).items():
            if outside(described) == repository and (said := unread(article, described, seen)):
                problems.append(f"help/{article.id}: {said}")
    return problems


def body_problems(article, language: str, labels: dict[str, str], known) -> list[str]:
    body = article.bodies[language]
    if not body:
        return [f"{language}: file missing"]
    found = []
    if not source.title_of(body):
        found.append(f"{language}: must start with `# Title`")
    summary = source.summary_of(body)
    if not summary or summary[0] in "#-!|" or STEP.match(summary):
        found.append(
            f"{language}: the paragraph under the title must say what the article is about"
        )
    parts = source.parts_of(body)
    if tuple(heading for heading, _ in parts) != source.HEADINGS[language]:
        found.append(f"{language}: headings must be exactly {source.HEADINGS[language]}")
    for heading, text in parts:
        if not text:
            found.append(f"{language}: `## {heading}` is empty")
    if (
        parts
        and parts[-1][0] == source.HEADINGS[language][-1]
        and not source.LINK.search(parts[-1][1])
    ):
        found.append(f"{language}: `## {parts[-1][0]}` must link to at least one article")
    plain = source.LABEL.sub("", body)
    if "**" in plain:
        found.append(f"{language}: bold is for interface names only, written {{t:key}}")
    for key in source.LABEL.findall(body):
        if key not in labels:
            found.append(f"{language}: no interface string {key}")
        elif "{" in labels[key]:
            found.append(
                f"{language}: {key} takes values; list it under quiet, describe it in words"
            )
    for key, mark in re.findall(r"\{t:([^}]+)\}([.,:;!?])", body):
        if labels.get(key, "")[-1:] in {".", "!", "?", ":", "…"}:
            found.append(f"{language}: {key} ends in its own mark; {mark} after it doubles it")
    for target in source.LINK.findall(body):
        if target not in known["articles"]:
            found.append(f"{language}: no article {target}")
        elif article.record.get("audience") == "everyone" and target in known["admin"]:
            found.append(f"{language}: {target} is for administrators, this article for everyone")
    for page in source.PAGE.findall(body):
        if not known["pages"].fullmatch(page.split("?")[0]):
            found.append(f"{language}: no page at {page}")
    for _, shot in source.SHOT.findall(body):
        if shot not in known["shots"]:
            found.append(f"{language}: no shot `{shot}` is made in e2e/shots")
    return found


def shape(body: str) -> dict:
    return {
        "labels": set(source.LABEL.findall(body)),
        "shortcuts": set(source.KEYS.findall(body)),
        "links": set(source.LINK.findall(body)),
        "pages": set(source.PAGE.findall(body)),
        "shots": {shot for _, shot in source.SHOT.findall(body)},
        "subheadings": len(SUBHEADING.findall(body)),
        "steps": len(STEP.findall(body)),
        "bullets": len(BULLET.findall(body)),
    }


def known_things(articles, sections) -> dict:
    routes = ROUTE.findall((TREE / "frontend/src/App.tsx").read_text())
    patterns = []
    for route in routes:
        if route != "*":
            pattern = re.sub(r"/:[^/]+\?", "(/[^/]+)?", route)
            patterns.append(re.sub(r":[^/(]+", "[^/]+", pattern))
    shots = set()
    for file in (TREE / "e2e/shots").glob("*.ts") if (TREE / "e2e/shots").exists() else []:
        shots |= set(SHOT_MADE.findall(file.read_text()))
    return {
        "articles": {article.id for article in articles},
        "admin": {each.id for each in articles if each.record.get("audience") == "admin"},
        "pages": re.compile("|".join(patterns)),
        "shots": shots,
        "sections": {section["id"] for section in sections},
    }


def check() -> list[str]:
    articles = source.written(HELP)
    sections = source.sections(HELP)
    known = known_things(articles, sections)
    items = inventory()
    labels = {language: source.messages(I18N / f"{language}.ts") for language in source.LANGUAGES}
    problems = []
    screens: dict[str, str] = {}
    for article in articles:
        said = []
        record = article.record
        if article.id.split("/")[0] not in known["sections"]:
            said.append("its folder is not in sections.json")
        if record.get("audience") not in AUDIENCES:
            said.append(f"audience must be one of {sorted(AUDIENCES)}")
        if not isinstance(record.get("order"), int):
            said.append("order must be a number")
        if not record.get("describes"):
            said.append("describes names no code")
        for language in source.LANGUAGES:
            said += body_problems(article, language, labels[language], known)
        shapes = {language: shape(article.bodies[language]) for language in source.LANGUAGES}
        for part, hr in shapes["hr"].items():
            if hr != shapes["en"][part]:
                said.append(f"hr and en differ in {part}: {hr} / {shapes['en'][part]}")
        for item in record.get("covers", []):
            if item not in items:
                said.append(f"covers {item}, which the code no longer has")
            if item.startswith(("route:", "seat:")):
                if item in screens:
                    said.append(f"{item} is already the screen of {screens[item]}")
                screens[item] = article.id
        for key in record.get("quiet", []):
            if f"label:{key}" not in items:
                said.append(f"quiet names {key}, which the code no longer has")
        for described, seen in record.get("describes", {}).items():
            if not outside(described) and (said_of := unread(article, described, seen)):
                said.append(said_of)
        problems += [f"help/{article.id}: {each}" for each in said]
    waiting = listed(UNCOVERED)
    still = set(open_items(items, articles))
    problems += [
        f"{item} has no place in the help: name it in an article (help/README.md)"
        for item in sorted(still - waiting)
    ]
    problems += [
        f"{item} is covered or gone: `scripts/help.sh sync`" for item in sorted(waiting - still)
    ]
    return problems


def seen(wanted: list[str]) -> None:
    for identifier in wanted:
        path = HELP / f"{identifier}.json"
        record = json.loads(path.read_text())
        for described in record["describes"]:
            repository = outside(described)
            if repository and not OUTSIDE[repository].is_dir():
                sys.exit(f"{identifier}: {repository} is not beside this tree to read")
            now = fingerprint(described)
            if now is None:
                sys.exit(f"{identifier}: {described} does not exist")
            record["describes"][described] = now
        path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")


def gaps(prefixes: list[str]) -> None:
    items = inventory()
    for item in open_items(items, source.written(HELP)):
        if not prefixes or any(item.startswith(each) for each in prefixes):
            print(f"{item}\t{items[item]}" if items[item] else item)


def sync() -> None:
    still = set(open_items(inventory(), source.written(HELP)))
    left = sorted(listed(UNCOVERED) & still)
    if left:
        UNCOVERED.write_text("\n".join(left) + "\n")
    else:
        UNCOVERED.unlink(missing_ok=True)


def main() -> None:
    command, *rest = sys.argv[1:] or ["check"]
    if command == "check":
        problems = outside_unread(rest[0]) if rest else check()
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            sys.exit(f"help: {len(problems)} to put right")
    elif command == "seen" and rest:
        seen(rest)
    elif command == "gaps":
        gaps(rest)
    elif command == "sync":
        sync()
    else:
        sys.exit(__doc__)


main()
