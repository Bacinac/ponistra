from functools import partial

import httpx2
import pytest

from apps.memory.models import Scope
from apps.memory.tests.workspace import FOLDER, Files


@pytest.fixture
def files(settings, monkeypatch):
    settings.WORKSPACE_TOKEN = "token"
    held = Files()
    monkeypatch.setattr(
        "apps.workspace.remote.httpx2.AsyncClient",
        partial(httpx2.AsyncClient, transport=httpx2.MockTransport(held)),
    )
    return held


@pytest.fixture
def owner(api, settings):
    settings.WORKSPACE = api.user.email
    return api.user


@pytest.fixture
def scopes(owner):
    host = Scope.objects.create(owner=owner, key="docker", kind="host", folder="/mnt/docker")
    project = Scope.objects.create(
        owner=owner, key="ponistra", kind="project", folder=FOLDER, host=host, published=True
    )
    return host, project
