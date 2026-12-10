from functools import partial

import httpx2
import pytest

LISTED = {
    "projects": [{"name": None, "path": "/work", "chats": [], "rounds": []}],
    "restart": None,
    "host": {
        "at": "2026-11-12T15:50:00.000Z",
        "load": 2.4,
        "cpus": 12,
        "memory": {"total": 64_000_000_000, "available": 16_000_000_000},
        "swap": None,
        "disk": {"total": 800_000_000_000, "free": 40_000_000_000},
        "error": None,
    },
}


@pytest.fixture
def owner(api, settings):
    settings.WORKSPACE = api.user.email
    return api


@pytest.fixture
def workspace(settings, monkeypatch):
    """The workspace's answers, and the requests it was sent."""
    settings.WORKSPACE_TOKEN = "token"
    asked = []

    def answered(request):
        asked.append(request)
        status, answer = workspace.answer
        if isinstance(answer, Exception):
            raise answer
        return httpx2.Response(status, json=answer)

    workspace.answer = (200, LISTED)
    workspace.asked = asked
    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(answered)),
    )
    return workspace
