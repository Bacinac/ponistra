"""A machine's alerts (ponistra-os `agent/API.md`, Alerts), which its link sends whenever the list
changes: kept on the computer, from where `faults` tells its managers."""

import uuid

from django.db import transaction

from .models import Computer

SEVERITIES = ("warning", "critical")


def _valid(alert) -> bool:
    return (
        isinstance(alert, dict)
        and isinstance(alert.get("id"), str)
        and alert.get("severity") in SEVERITIES
        and isinstance(alert.get("text"), str)
    )


def raised(alerts: list[dict]) -> list[dict]:
    return [each for each in alerts if not each.get("cleared_at")]


def heard(computer: Computer) -> list[dict]:
    """The raised alerts its managers are told of: not one ignored that still says what it said."""
    return [
        each for each in raised(computer.alerts) if computer.ignored.get(each["id"]) != each["text"]
    ]


def ignoring(computer: Computer, ids: list[str]) -> dict[str, str]:
    """What the computer ignores once `ids` are the alerts ignored: each as it reads now, and one
    ignored before as it read then, so that it is heard again when it reads otherwise."""
    now = {each["id"]: each["text"] for each in raised(computer.alerts)}
    return {each: computer.ignored.get(each, now[each]) for each in ids if each in now}


def received(pk: uuid.UUID, given: list) -> None:
    """An alert that cleared is ignored no longer, so the next of its kind is heard."""
    kept = [each for each in given if _valid(each)]
    lasting = {each["id"] for each in raised(kept)}
    with transaction.atomic():
        found = Computer.objects.select_for_update().filter(pk=pk).first()
        if found is None:
            return
        found.alerts = kept
        found.ignored = {key: text for key, text in found.ignored.items() if key in lasting}
        found.save(update_fields=["alerts", "ignored"])
