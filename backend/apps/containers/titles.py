"""The names people read of a daemon's stacks and containers instead of compose's own (RC47).
Docker keeps none, so they are Ponistra's, held by the daemon and not by the way to it: a host
reached both as a location and as a machine's guest shows one name."""

from apps.core.api import Refused
from apps.core.asyncdb import database

from . import course
from .engine import Engine
from .models import Title

LONGEST = 100

Given = dict[tuple[str, str], str]


async def daemon(engine: Engine, host: str) -> str:
    """The daemon's id, from its sampling where that has read it."""
    held = course.course(host)
    return (held.daemon[0] if held else "") or (await engine.get("/info")).get("ID", "")


@database
def given(daemon: str) -> Given:
    """The daemon's titles by kind and name."""
    held = Title.objects.filter(daemon=daemon)
    return {(each.kind, each.name): each.title for each in held}


def of_containers() -> dict[tuple[str, str], str]:
    """Every container's title by its daemon and name."""
    held = Title.objects.filter(kind=Title.Kind.CONTAINER)
    return {(each.daemon, each.name): each.title for each in held}


def named(containers: list[dict], titles: Given) -> list[dict]:
    return [
        each | {"title": titles.get((Title.Kind.CONTAINER, each["name"]), "")}
        for each in containers
    ]


@database
def give(daemon: str, kind: object, name: object, title: object) -> None:
    """One line of at most `LONGEST` characters; an empty one takes the title away."""
    if kind not in Title.Kind.values or not isinstance(name, str) or not name:
        raise Refused(400, "docker_title_invalid")
    if not isinstance(title, str) or len(title) > LONGEST or "\n" in title or "\r" in title:
        raise Refused(400, "docker_title_invalid")
    title = title.strip()
    if not title:
        Title.objects.filter(daemon=daemon, kind=kind, name=name).delete()
        return
    Title.objects.update_or_create(daemon=daemon, kind=kind, name=name, defaults={"title": title})
