"""The hosts and projects records hold for, known from the workspace's folders: its root is the
host, each project folder the Projects page lists a project of its own, made the first time it is
seen with the plan its board names and the host whose folder holds it."""

from asgiref.sync import async_to_sync
from django.conf import settings
from django.db.models.functions import Lower

from apps.blobs.store import HTML
from apps.documents.boards import NAMES
from apps.documents.models import Node
from apps.workspace.remote import asked

from .models import Scope


def plan_for(nodes, owner_id: int, key: str):
    """The board of the owner's titled as the plan of the project the key names, or of the
    family whose name begins it (`opus-player` → „Plan OPUS”)."""
    titles = [f"plan {key.replace('-', ' ')}", f"plan {key.split('-')[0]}"]
    for title in titles:
        found = (
            nodes.annotate(named=Lower("extension"))
            .filter(
                kind="file",
                created_by_id=owner_id,
                trashed_at__isnull=True,
                title__iexact=title,
                blob__media_type=HTML,
                named__in=NAMES,
            )
            .values_list("pk", flat=True)
            .first()
        )
        if found:
            return found
    return None


def made(owner_id: int, key: str, kind: str, folder: str, archived: bool = False) -> Scope:
    scope, new = Scope.objects.get_or_create(
        owner_id=owner_id,
        key=key,
        defaults={"kind": kind, "folder": folder, "archived": archived},
    )
    if new:
        scope.plan_id = plan_for(Node.objects, owner_id, key)
        scope.save(update_fields=["plan"])
    return scope


def hosted(owner_id: int) -> None:
    """Each project without a host belongs to the host whose folder holds its own."""
    scopes = list(Scope.objects.filter(owner_id=owner_id))
    hosts = [scope for scope in scopes if scope.kind == Scope.Kind.HOST and scope.folder]
    for scope in scopes:
        if scope.host_id or scope.kind != Scope.Kind.PROJECT:
            continue
        holding = [host for host in hosts if scope.folder.startswith(host.folder.rstrip("/") + "/")]
        if holding:
            scope.host = max(holding, key=lambda host: len(host.folder))
            scope.save(update_fields=["host"])


def found(owner) -> None:
    """A scope for each of the workspace's folders that has none, its key the folder's name; a
    key already taken keeps the scope it names."""
    if not settings.WORKSPACE or owner.email.lower() != settings.WORKSPACE:
        return
    listed = async_to_sync(asked)("GET", "projects")["projects"]
    for project in listed:
        path = project["path"].rstrip("/")
        kind = Scope.Kind.PROJECT if project["name"] else Scope.Kind.HOST
        made(owner.pk, path.rsplit("/", 1)[-1], kind, path)
    hosted(owner.pk)


def named(owner, key: str) -> Scope | None:
    """The owner's scope of the key, looked for among the workspace's folders when it is not yet
    known: a project begun since has no records anywhere else to make it."""
    scope = Scope.objects.filter(owner=owner, key=key).first()
    if scope is None:
        found(owner)
        scope = Scope.objects.filter(owner=owner, key=key).first()
    return scope
