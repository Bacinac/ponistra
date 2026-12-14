"""The faults of a server its administrators ignore (IF11), as those of a computer are
(`computers.alerts`): one ignored is not told while it says what it said then, and is heard again
once it says otherwise or clears and arises anew."""

from apps.core.api import Refused

from .models import Watch

# Of these the detail is a share that moves with every report: only a change of severity is
# another thing said.
MEASURED = {"disk", "memory"}


def said(fault: dict) -> str:
    if fault["kind"] in MEASURED:
        return fault["severity"]
    return f"{fault['severity']} {fault['detail']}"


def ignored(watch: Watch, key: str, fault: dict) -> bool:
    return watch.ignored.get(key) == said(fault)


def ignoring(watch: Watch, given: dict) -> dict:
    """What the watch ignores once a fault is ignored (`ignore`, by its key) as it reads now, or
    heard again (`heed`)."""
    if watch.kind != Watch.Kind.SERVER:
        raise Refused(400, "invalid_field")
    ignore, heed = given.get("ignore"), given.get("heed")
    if ignore is not None:
        if ignore not in watch.faults:
            raise Refused(400, "invalid_ignore")
        return {**watch.ignored, ignore: said(watch.faults[ignore])}
    if not isinstance(heed, str):
        raise Refused(400, "invalid_heed")
    return {key: text for key, text in watch.ignored.items() if key != heed}


def kept(watch: Watch) -> dict:
    """A fault that cleared is ignored no longer, so the next of its kind is heard."""
    return {key: text for key, text in watch.ignored.items() if key in watch.faults}
