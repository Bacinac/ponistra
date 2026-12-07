import io
import json
import urllib.error
from urllib.parse import parse_qs, urlsplit

import pytest

from apps.computers import cloud, link
from apps.computers.models import Computer, Manager
from apps.core import sealed
from apps.mail import signin
from apps.mail.models import Client
from apps.mail.tests.test_signin import id_token
from apps.users.models import User

# The code is traded on a worker thread, which sees only what is committed.
pytestmark = pytest.mark.django_db(transaction=True)

RULE = {"repository": "rclone:onedrive:Backups/prd", "at": "05:30"}


@pytest.fixture
def machine(client):
    for provider in ("google", "microsoft"):
        Client.objects.create(
            provider=provider,
            client_id=f"{provider}-id",
            secret=sealed.seal("oauth client", f"{provider}-secret"),
            hint="cret",
        )
    user = User.objects.create_user("ana@office.example", "Kamen-Most-Rijeka-71")
    client.force_login(user)
    found = Computer.objects.create(name="prd", token="t")
    Manager.objects.create(computer=found, user=user)
    return found


@pytest.fixture
def provider(monkeypatch):
    """The provider's answers by address, an error by its status."""
    answers = {}

    def urlopen(request, timeout):
        answer = answers[urlsplit(request.full_url).netloc]
        if isinstance(answer, int):
            raise urllib.error.HTTPError(request.full_url, answer, "", None, io.BytesIO(b"{}"))
        return io.BytesIO(json.dumps(answer).encode())

    monkeypatch.setattr(signin.urllib.request, "urlopen", urlopen)
    return answers


@pytest.fixture
def agent(monkeypatch):
    """What the machine was asked, which takes any rule."""
    asked = []

    async def requested(computer, method, path, account, body=None):
        asked.append((computer.name, method, path, account, body))
        return 200, "application/json", b'{"rule": {}}'

    monkeypatch.setattr(link, "requested", requested)
    return asked


def tokens(provider: str, **more) -> dict:
    claims = id_token(aud=f"{provider}-id", email="ana@office.example")
    return {"access_token": "now", "refresh_token": "later", "id_token": claims, **more}


def came_back(client, machine, drive: str, provider: str) -> str:
    url = client.post(f"/api/computers/{machine.pk}/cloud/{drive}").json()["url"]
    asked = {key: value for key, (value,) in parse_qs(urlsplit(url).query).items()}
    assert asked["scope"] == cloud.SCOPES[provider]
    return client.get(f"/api/oauth/{provider}?code=given&state={asked['state']}")["Location"]


def saved(client, machine):
    return client.put(
        f"/api/computers/{machine.pk}/cloud", json.dumps(RULE), content_type="application/json"
    )


def test_a_manager_signs_in_to_onedrive_and_the_machine_alone_gets_the_sign_in(
    client, machine, provider, agent
):
    provider["login.microsoftonline.com"] = tokens("microsoft")
    provider["graph.microsoft.com"] = {"id": "b!1", "driveType": "business"}
    back = came_back(client, machine, "onedrive", "microsoft")
    assert back == f"/computers/{machine.pk}/backups?backup=onedrive"
    said = client.get(f"/api/computers/{machine.pk}/cloud")
    assert said.json() == {
        "ready": ["gdrive", "onedrive"],
        "signed": {"drive": "onedrive", "account": "ana@office.example"},
    }
    assert "later" not in json.dumps(dict(client.session))

    assert saved(client, machine).status_code == 200
    [(name, method, path, account, body)] = agent
    assert (name, method, path, account) == ("prd", "PUT", "/v1/backup", "ana@office.example")
    config = body.pop("rclone_config")
    assert body == RULE
    lines = dict(line.split(" = ", 1) for line in config.splitlines()[1:])
    assert config.startswith("[onedrive]\ntype = onedrive\n")
    assert (lines["client_id"], lines["client_secret"]) == ("microsoft-id", "microsoft-secret")
    assert (lines["drive_id"], lines["drive_type"]) == ("b!1", "business")
    assert json.loads(lines["token"])["refresh_token"] == "later"
    # Used up: the next change of the rule keeps what the machine has.
    assert saved(client, machine).json() == {"error": "cloud_signed_out"}


def test_google_gives_only_the_files_rclone_makes(client, machine, provider, agent):
    provider["oauth2.googleapis.com"] = tokens("google", scope="openid email")
    assert came_back(client, machine, "gdrive", "google").endswith("&refused=oauth_denied")
    provider["oauth2.googleapis.com"] = tokens("google", scope=cloud.SCOPES["google"])
    assert came_back(client, machine, "gdrive", "google").endswith("?backup=gdrive")
    saved(client, machine)
    assert "\nscope = drive.file\n" in agent[0][4]["rclone_config"]


def test_an_account_without_onedrive_is_told_so(client, machine, provider):
    provider["login.microsoftonline.com"] = tokens("microsoft")
    provider["graph.microsoft.com"] = 404
    back = came_back(client, machine, "onedrive", "microsoft")
    assert back.endswith("&refused=cloud_no_drive")


def test_a_sign_in_serves_only_its_machine_and_its_managers(client, machine, provider, agent):
    provider["login.microsoftonline.com"] = tokens("microsoft")
    provider["graph.microsoft.com"] = {"id": "b!1", "driveType": "personal"}
    came_back(client, machine, "onedrive", "microsoft")
    other = Computer.objects.create(name="desk", token="u")
    assert client.get(f"/api/computers/{other.pk}/cloud").status_code == 404
    Manager.objects.create(computer=other, user=User.objects.get())
    assert client.get(f"/api/computers/{other.pk}/cloud").json()["signed"] is None
    assert saved(client, other).status_code == 409
    assert agent == []
