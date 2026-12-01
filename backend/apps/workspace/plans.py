"""Each project's plan: the board titled `Plan <name>` its owner can read, the name the project's
folder or the first part of it (`Plan OPUS` for `opus-library`). A chat of a round says on it
which steps it works on, in its row `sessions/<name>` {steps, round}, by which the tokens it took
read as what each step cost (PJ14)."""

from django.db.models.expressions import RawSQL

PLAN = "Plan "
SESSIONS = "sessions"
STEPS = "steps"


def boards(user, names) -> dict:
    """The board of each project's plan, by the project's name, for those that have one."""
    # The boards reach this module through the board's owner check.
    from apps.access import rights
    from apps.documents import boards as kept
    from apps.documents.models import Node

    readable, params = rights.readable(user)
    found = {}
    for node in kept.among(
        Node.objects.filter(pk__in=RawSQL(readable, params), title__istartswith=PLAN)
    ).order_by("updated_at"):
        found[node.title[len(PLAN) :].strip().lower()] = node
    planned = {}
    for name in names:
        folder = name.lower()
        keys = [key for key in found if folder == key or folder.startswith(f"{key}-")]
        if keys:
            planned[name] = found[max(keys, key=len)]
    return planned


def steps_of(board, name: str, round: str) -> list[str] | None:
    """The steps the row of a chat's session names on a plan, while its round is the chat's."""
    from apps.documents.models import BoardEntry

    data = (
        BoardEntry.objects.filter(node=board, collection=SESSIONS, key=name)
        .values_list("data", flat=True)
        .first()
    )
    if not isinstance(data, dict) or data.get("round") != round:
        return None
    steps = data.get(STEPS)
    if not isinstance(steps, list):
        return None
    return [each for each in steps if isinstance(each, str) and 0 < len(each) <= 40][:20]


def titles(board) -> dict[str, str]:
    """The title of each step of a plan, by the step's reference."""
    from apps.documents.models import BoardEntry

    found = {}
    for data in BoardEntry.objects.filter(node=board, collection=STEPS).values_list(
        "data", flat=True
    ):
        if isinstance(data, dict) and isinstance(data.get("ref"), str):
            found[data["ref"]] = str(data.get("title") or "")[:200]
    return found
