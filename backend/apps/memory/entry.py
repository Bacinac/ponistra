"""The one way a record enters the memory (MB-U), whoever writes it: an agent, its owner on the
page or a decomposition. A record is structured: a one-line hook, a rule in the imperative with
why it holds, and where it came from in its fields alone, so a date or who said it standing in
its text is refused, mechanically and without a model."""

import logging
import re
from datetime import date
from difflib import SequenceMatcher
from functools import cache

from django.db.models import FloatField, Func, Value
from django.utils import timezone
from lingua import Language, LanguageDetectorBuilder

from apps.ai.detection import confident_language
from apps.core.api import Refused
from apps.search.text import Folded

from .models import SKILL, Imported, Record, Scope, Unwritten
from .published import OverBudget, published, publishes
from .records import SKILL_NAME, fields_of, linked, removed, revised

logger = logging.getLogger(__name__)

NAME = re.compile(r"[a-z0-9][a-z0-9-]{0,99}")
HOOK = 300
CAUSE = 300
BODY = 256 * 1024
# Agent Skills hold a skill's name to 64 characters and its description to 1,024.
SKILL_HOOK = 1024
SKILL_FILES = 64
SKILL_BYTES = 1024 * 1024
SKILL_PATH = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*){0,3}")
WHOLE = "instructions"
CODE = re.compile(r"```.*?```|`[^`\n]*`", re.DOTALL)

_MONTHS_HR = (
    r"siječnja|veljače|ožujka|travnja|svibnja|lipnja|srpnja|kolovoza|rujna|listopada|"
    r"studenoga?|prosinca|siječanj|veljača|ožujak|travanj|svibanj|lipanj|srpanj|kolovoz|rujan|"
    r"listopad|studeni|prosinac"
)
_MONTHS_EN = (
    r"January|February|March|April|May|June|July|August|September|October|November|December|"
    r"Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec"
)
_YEAR = r"(?:19|20)\d{2}"
DATED = re.compile(
    rf"\b{_YEAR}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b"
    rf"|\b(?:0?[1-9]|[12]\d|3[01])\.\s?(?:0?[1-9]|1[0-2])\.\s?{_YEAR}\b"
    rf"|\b\d{{1,2}}\.?\s+(?:{_MONTHS_HR}|{_MONTHS_EN})\b"
    rf"|\b(?:{_MONTHS_HR}|{_MONTHS_EN})\s+{_YEAR}\b"
)
_SAID_HR = (
    r"rekao|rekla|kazao|kazala|tražio|tražila|zatražio|zatražila|odlučio|odlučila|potvrdio|"
    r"potvrdila|odobrio|odobrila|htio|htjela|naglasio|naglasila|napisao|napisala"
)
_SAID_EN = r"said|asked|decided|confirmed|approved|wanted|insisted|requested"
_WHO = r"[A-ZČĆŽŠĐ][a-zčćžšđ]+|korisnik|korisnica|vlasnik|vlasnica|the user|the owner|user|owner"
ATTRIBUTED = re.compile(
    rf"\b(?:{_WHO})\s+(?:je\s+)?(?:{_SAID_HR}|{_SAID_EN})\b"
    r"|\(\s*[A-ZČĆŽŠĐ][a-zčćžšđ]+,?\s+\d{1,2}\.\s?\d{1,2}\."
)
# Trigram likeness of two hooks above which a new record is taken for one already there.
ALIKE = 0.5
TEXTS = ("hook", "body", "why", "how")
CHOSEN = {
    "grade": Record.Grade.values,
    "load": Record.Load.values,
    "sensitivity": Record.Sensitivity.values,
}
SHORT = {"kind": 20, "title": 300, "step": 100}
ENTERED = (
    "grade",
    "load",
    "kind",
    "title",
    "hook",
    "body",
    "why",
    "how",
    "files",
    "priority",
    "sensitivity",
    "step",
    "valid_until",
    "origin",
    "said_on",
    "cause",
)


def _prose(text: str) -> str:
    return CODE.sub(" ", text)


def dated(text: str) -> bool:
    return DATED.search(_prose(text)) is not None


def attributed(text: str) -> bool:
    return ATTRIBUTED.search(_prose(text)) is not None


def _day(value, code: str) -> date | None:
    if value in (None, ""):
        return None
    if isinstance(value, date):
        return value
    if not isinstance(value, str):
        raise Refused(400, code)
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise Refused(400, code) from None


def _text(value, code: str) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise Refused(400, code)
    return value


def _files(value, skill: bool) -> dict:
    """A skill's files, each a text by its path within the skill's folder; no other record has
    any."""
    if value in (None, {}):
        return {}
    if not skill or not isinstance(value, dict) or len(value) > SKILL_FILES:
        raise Refused(400, "invalid_skill_files")
    for path, text in value.items():
        if (
            not isinstance(path, str)
            or not SKILL_PATH.fullmatch(path)
            or ".." in path
            or path == "SKILL.md"
            or not isinstance(text, str)
        ):
            raise Refused(400, "invalid_skill_files")
    if sum(len(text.encode()) for text in value.values()) > SKILL_BYTES:
        raise Refused(413, "skill_too_large")
    return dict(sorted(value.items()))


# The fields a reviewer of a change sees as they were and become; the texts it sees by lines.
REVIEWED = ("grade", "load", "kind", "title", "hook", "priority", "sensitivity", "step")


def _lines(before: str, after: str) -> dict | None:
    old, new = before.splitlines(), after.splitlines()
    removed, added = [], []
    for tag, i1, i2, j1, j2 in SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if tag != "equal":
            removed += [line for line in old[i1:i2] if line.strip()]
            added += [line for line in new[j1:j2] if line.strip()]
    return {"removed": removed, "added": added} if removed or added else None


def altered(record: Record | None, values: dict) -> dict | None:
    """What `values`, as `checked` gives them, change of the record: each field of `REVIEWED`
    as it was and becomes, each text and file by the lines it removes and adds; none for a new
    record."""
    if record is None:
        return None
    change: dict = {
        field: {"before": getattr(record, field), "after": values[field]}
        for field in REVIEWED
        if getattr(record, field) != values[field]
    }
    if record.valid_until != values["valid_until"]:
        change["valid_until"] = {
            "before": record.valid_until and record.valid_until.isoformat(),
            "after": values["valid_until"] and values["valid_until"].isoformat(),
        }
    texts = {field: (getattr(record, field), values[field]) for field in ("body", "why", "how")}
    for path in sorted(set(record.files) | set(values["files"])):
        texts[f"files/{path}"] = (record.files.get(path, ""), values["files"].get(path, ""))
    for field, (before, after) in texts.items():
        if lines := _lines(before, after):
            change[field] = lines
    return change


def checked(given: dict, record: Record | None = None, name: str | None = None) -> dict:
    """The fields of a record as `given` over the `record` there (none for a new one, then named
    `name`), each checked the one way every entry checks them; refused as the first that fails."""
    if record is not None and record.kind == WHOLE:
        raise Refused(409, "kept_whole")
    if record is None and (not isinstance(name, str) or not NAME.fullmatch(name)):
        raise Refused(400, "invalid_record_name")
    if "level" in given:
        given = dict(given)
        level = given.pop("level")
        if not isinstance(level, str) or level not in Record.LEVELS or "priority" in given:
            raise Refused(400, "invalid_level")
        given["priority"] = Record.LEVELS[level]
    unknown = set(given) - set(ENTERED)
    if unknown:
        raise Refused(400, f"invalid_{sorted(unknown)[0]}")
    current = {field: getattr(record, field) for field in ENTERED} if record else {}
    values = {**current, **given}
    out: dict = {}
    for field, allowed in CHOSEN.items():
        value = values.get(field, Record._meta.get_field(field).default)
        if value not in allowed:
            raise Refused(400, f"invalid_{field}")
        out[field] = value
    origin = values.get("origin", Record.Origin.OWNER)
    kept = record.origin if record else None
    if origin not in (Record.Origin.OWNER, Record.Origin.AGENT, kept):
        raise Refused(400, "invalid_record_origin")
    out["origin"] = origin
    for field, most in SHORT.items():
        value = _text(values.get(field), f"invalid_{field}").strip()
        if len(value) > most or "\n" in value:
            raise Refused(400, f"invalid_{field}")
        out[field] = value
    skill = out["kind"] == SKILL
    hook = _text(values.get("hook"), "invalid_record_hook").strip()
    if not hook or len(hook) > (SKILL_HOOK if skill else HOOK) or "\n" in hook:
        raise Refused(400, "invalid_record_hook")
    out["hook"] = hook
    out["files"] = _files(values.get("files"), skill)
    if skill and (
        out["grade"] != Record.Grade.RULE
        or out["load"] != Record.Load.TOPIC
        or len(record.name if record else name) > SKILL_NAME
    ):
        raise Refused(400, "invalid_skill")
    for field in ("body", "why", "how"):
        out[field] = _text(values.get(field), f"invalid_{field}").strip("\n")
    if len(out["body"].encode()) > BODY:
        raise Refused(413, "record_too_large")
    cause = _text(values.get("cause"), "invalid_cause").strip()
    if len(cause) > CAUSE or "\n" in cause:
        raise Refused(400, "invalid_cause")
    out["cause"] = cause
    priority = values.get("priority", 0)
    if type(priority) is not int or priority not in Record.LEVELS.values():
        raise Refused(400, "invalid_priority")
    out["priority"] = priority
    today = timezone.localdate()
    said_on = _day(values.get("said_on"), "invalid_said_on")
    if said_on is None and record is None and "said_on" not in given:
        said_on = today
    if said_on is not None and said_on > today:
        raise Refused(400, "invalid_said_on")
    out["said_on"] = said_on
    out["valid_until"] = _day(values.get("valid_until"), "invalid_valid_until")
    rule = out["grade"] == Record.Grade.RULE
    if rule and not skill and not out["why"].strip():
        raise Refused(400, "memory_why")
    if not rule:
        out["load"] = Record.Load.ALWAYS
    if any(attributed(out[field]) for field in TEXTS):
        raise Refused(400, "memory_attributed")
    if dated(hook) or (rule and any(dated(out[field]) for field in TEXTS)):
        raise Refused(400, "memory_dated")
    if record and record.grade != out["grade"] and "kind" not in given:
        out["kind"] = ""
    out["kind"] = out["kind"] or ("rule" if rule else "reference")
    if out["kind"] not in Record.Kind.values or rule != (out["kind"] in {"rule", "skill"}):
        raise Refused(400, "invalid_kind")
    if not rule:
        out["priority"] = 0
    if out["kind"] in {"trap", "decision", "measurement"} and not out["body"].strip():
        raise Refused(400, "missing_detail")
    if out["kind"] == "measurement" and (not cause or not said_on):
        raise Refused(400, "missing_measurement_source")
    return out


@cache
def _bilingual():
    return LanguageDetectorBuilder.from_languages(Language.ENGLISH, Language.CROATIAN).build()


def english(values: dict) -> None:
    for key in ("title", *TEXTS):
        prose = _prose(values.get(key, ""))
        prose = re.sub(r'https?://\S+|\[\[.*?\]\]|„[^”\n]+”|“[^”\n]+”|"[^"\n]+"', " ", prose)
        for start in range(0, len(prose), 1000):
            part = prose[start : start + 1000]
            words = re.findall(r"\b[^\W\d_]+\b", part)
            if not words:
                continue
            text = " ".join(words)
            if len(text) >= 30 and confident_language(text, 0.98) not in (None, "en"):
                raise Refused(400, "memory_english")
            marked = re.search("[čćđšž]", text, re.I)
            if not marked and len(words) < 2:
                continue
            # Short names and identifiers often look Croatian in a two-language comparison.
            threshold = 0.79 if marked or len(words) >= 3 else 0.94
            if _bilingual().compute_language_confidence(text, Language.CROATIAN) >= threshold:
                raise Refused(400, "memory_english")


def held_by_files(record: Record | None, scope: Scope | None) -> bool:
    """A record imported where the files still keep the memory, which the next import would
    overwrite; one written here alone the import leaves be."""
    if record is None or publishes(record.owner_id, scope):
        return False
    return Imported.objects.filter(record=record).exists()


def _alike(owner, scope: Scope | None, name: str, hook: str) -> list[str]:
    likeness = Func(
        Folded("hook"), Folded(Value(hook)), function="similarity", output_field=FloatField()
    )
    near = (
        Record.objects.filter(owner=owner, scope=scope, replaced_by__isnull=True)
        .annotate(likeness=likeness)
        .filter(likeness__gte=ALIKE)
        .order_by("-likeness")[:5]
    )
    return [record.name for record in near if record.name != name]


def republished(owner, scope: Scope | None) -> dict:
    """The scope's files written again where it publishes, and what came of it."""
    if not publishes(owner.pk, scope):
        return {}
    try:
        return {"published": published(owner, scope)}
    except (Refused, OverBudget) as failed:
        where = scope.key if scope else "general"
        logger.warning("memory of %s was not published: %s", where, failed)
        if isinstance(failed, Refused) and failed.error == "workspace_unreachable":
            Unwritten.objects.get_or_create(owner=owner, scope=scope)
        return {"not_published": str(failed)}


def written_again() -> None:
    """The files of each scope the workspace could not be given before."""
    for each in Unwritten.objects.select_related("owner", "scope"):
        each.delete()
        republished(each.owner, each.scope)


def replaced_ones(owner_id: int, scope: Scope | None, replaces, name: str) -> list[Record]:
    """The records `replaces` names, each by its name in the scope or as `scope/name` anywhere,
    one or a list of them; a name that finds nothing, or the record itself, is refused."""
    names = [replaces] if isinstance(replaces, str) else replaces
    if not isinstance(names, list) or not names or not all(isinstance(n, str) for n in names):
        raise Refused(400, "invalid_replaces")
    found = []
    for each in dict.fromkeys(names):
        where, _, named = each.rpartition("/")
        if not where:
            place = scope
        elif where == "general":
            place = None
        else:
            place = Scope.objects.filter(owner_id=owner_id, key=where).first()
            if place is None:
                raise Refused(404, f"no_replaced: {each}")
        old = Record.objects.filter(owner_id=owner_id, scope=place, name=named).first()
        if old is None or (old.scope_id == (scope.pk if scope else None) and named == name):
            raise Refused(404, f"no_replaced: {each}")
        found.append(old)
    return found


def entered(
    owner,
    scope: Scope | None,
    name: str,
    given: dict,
    by: str,
    reason: str = "",
    replaces: str | list[str] | None = None,
    new: bool = False,
    state: str = Record.State.VERIFIED,
    session: str = "",
) -> Record:
    """The record of that name written as `given`, a new one or a change of the one there, with
    its revision, within the caller's transaction; a new one like one there refused unless `new`."""
    record = Record.objects.select_for_update().filter(owner=owner, scope=scope, name=name).first()
    if held_by_files(record, scope):
        raise Refused(409, "kept_in_files")
    values = checked(given, record, name)
    english(values)
    values["state"] = state
    if session:
        values["session"] = session
    if state == Record.State.VERIFIED:
        values["verified_on"] = timezone.localdate()
    if state == Record.State.UNVERIFIED and (replaces or (record and record.state != state)):
        raise Refused(409, "unverified_source: evidence_required")
    if record is None:
        alike = [] if new else _alike(owner, scope, name, values["hook"])
        if alike:
            raise Refused(409, f"alike: {', '.join(alike)}")
        record = Record.objects.create(owner=owner, scope=scope, name=name, **values)
        revised(record, None, by, reason)
    else:
        before = fields_of(record)
        for field, value in values.items():
            setattr(record, field, value)
        record.save()
        if fields_of(record) != before:
            revised(record, before, by, reason)
    for old in replaced_ones(owner.pk, scope, replaces, name) if replaces else []:
        before = fields_of(old)
        old.replaced_by = record
        old.save(update_fields=["replaced_by", "changed_at"])
        revised(old, before, by, f"replaced by {name}")
    linked(owner.pk, [record])
    return record


def taken(owner, scope: Scope | None, record: Record, by: str, reason: str = "") -> None:
    if held_by_files(record, scope):
        raise Refused(409, "kept_in_files")
    removed(record, by, reason)
