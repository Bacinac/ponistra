import json

import pytest

from apps.computers import views


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("method", "path", "reached"),
    [
        ("GET", "/v1/guests/web/journal", True),
        ("GET", "/v1/guests/web/journal?unit=ssh.service&before=c1", True),
        ("GET", "/v1/guests/web/journal/units", True),
        ("GET", "/v1/journal", False),
        ("GET", "/v1/journal/units", False),
        ("POST", "/v1/guests/web/journal", False),
    ],
)
async def test_a_guests_owner_reads_its_journal_and_not_the_machines(
    monkeypatch, method, path, reached
):
    async def requested(found, asked_method, asked_path, account):
        assert (asked_method, asked_path) == ("GET", "/v1/guests/web")
        return 200, "application/json", json.dumps({"owner": "ana@example.com"}).encode()

    monkeypatch.setattr(views.link, "requested", requested)
    assert await views._owns(None, "ana@example.com", path, method) is reached
    assert await views._owns(None, "ivo@example.com", path, method) is False
