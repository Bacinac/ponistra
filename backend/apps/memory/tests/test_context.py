import pytest
from django.utils import timezone

from apps.agents import oauth
from apps.core.api import Refused
from apps.memory import published, recall
from apps.memory.models import Reader, Scope, Unwritten
from apps.memory.tests.workspace import FOLDER, _fact, _rule

pytestmark = pytest.mark.django_db


def test_all_engines_explain_the_same_choice_without_exposing_other_readers(owner, scopes):
    host, project = scopes
    _rule(owner, None, "always", "Use English.")
    _rule(owner, host, "required", "Ask before deployment.", priority=100, load="demand")
    _rule(owner, host, "disks", "Storage limits", load="topic")
    _rule(owner, project, "disks", "Storage devices", load="topic")
    _fact(owner, project, "large", "Storage " + "ž" * 1500)
    _fact(owner, project, "small", "Storage volumes")
    _fact(owner, project, "network", "Networks")
    _fact(owner, project, "secret", "Storage passwords", sensitivity="secret")

    choices = []
    for engine in published.PROMPT_LIMITS:
        result = recall.prompted(owner, None, "ponistra", engine, 400, "storage")
        assert result["engine"] == engine and result["budget"] == 400
        assert result["bytes"] == len(result["prompt"].encode()) <= 1600
        assert result["delivery"] == "prepared" and result["load_confirmed"] is None
        assert "Ask before deployment." in result["prompt"]
        assert "Storage volumes" in result["prompt"]
        assert "secret" not in str(result)
        choices.append(result["selection"])
    assert choices[0] == choices[1] == choices[2]
    assert {
        (item["scope"], item["name"]): (item["selected"], item["reason"]) for item in choices[0]
    } == {
        ("general", "always"): (True, "always"),
        ("docker", "required"): (True, "mandatory"),
        ("docker", "disks"): (False, "nearer_skill"),
        ("ponistra", "disks"): (True, "match"),
        ("ponistra", "small"): (True, "match"),
        ("ponistra", "large"): (False, "budget"),
        ("ponistra", "network"): (False, "off_topic"),
    }


def test_engine_ceiling_holds_even_for_explicitly_larger_budgets(owner, scopes):
    _, project = scopes
    _rule(owner, project, "required", "ž" * 12000, priority=100)
    for engine in ("claude", "codex"):
        ready = recall.prompted(owner, None, "ponistra", engine, 20000)
        assert ready["budget"] == 8192 and 24000 < ready["bytes"] <= 32768
    with pytest.raises(Refused, match="over_budget"):
        recall.prompted(owner, None, "ponistra", "antigravity", 20000)


def test_workspace_only_receives_the_current_task_for_its_grant(client, owner, scopes, files):
    _, project = scopes
    grant, _ = oauth.issued_key(owner, "Projects", oauth.WORKSPACE_KEY)
    _rule(owner, project, "always", "Startup rule.")
    _fact(owner, project, "disks", "Storage volumes")
    _fact(owner, project, "network", "Network topology")
    private = _fact(owner, project, "restricted", "Storage quota", sensitivity="secret")
    Reader.objects.create(record=private, agent=grant.client)
    personal = _rule(owner, project, "personal", "Workspace rule.", sensitivity="secret")
    Reader.objects.create(record=personal, agent=grant.client)
    guest = Scope.objects.create(owner=owner, kind="guest", key="db")
    binding = Scope.objects.create(
        owner=owner, kind="binding", key="db-link", project=project, host=guest
    )
    _rule(owner, guest, "guest", "Guest rule.")
    _rule(owner, binding, "binding", "Binding rule.")

    def context(query, token="token", folder=FOLDER):
        return client.post(
            "/api/workspace/context",
            {"folder": folder, "engine": "antigravity", "query": query},
            content_type="application/json",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )

    assert context("storage", token="wrong").status_code == 403
    assert context("storage", folder=FOLDER + "x").json() == {"supplement": ""}
    first = context("storage").json()["supplement"]
    assert "Storage quota" in first and "Storage volumes" in first
    assert "Startup rule" not in first and "Network" not in first
    assert all(rule in first for rule in ("Guest rule.", "Binding rule.", "Workspace rule."))
    assert all("Workspace rule." not in file.text for file in published.targets(owner, project))
    second = context("network").json()["supplement"]
    assert "Network topology" in second and "Storage" not in second
    grant.revoked_at = timezone.now()
    grant.save()
    Unwritten.objects.create(owner=owner, scope=project)
    binding.archived = True
    binding.save()
    last = context("storage").json()["supplement"]
    assert "Storage volumes" in last and "Storage quota" not in last
    assert "Startup rule." in last
    assert all(rule not in last for rule in ("Guest rule.", "Binding rule.", "Workspace rule."))
