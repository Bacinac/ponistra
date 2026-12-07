"""A machine's alerts (ponistra-os `agent/API.md`, Alerts), which its link sends whenever the list
changes: kept on the computer, from where `faults` tells its managers."""

import uuid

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


def received(pk: uuid.UUID, given: list) -> None:
    Computer.objects.filter(pk=pk).update(alerts=[each for each in given if _valid(each)])
