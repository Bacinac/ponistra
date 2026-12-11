"""The names people read of stacks and containers (RC47)."""

import pytest
from asgiref.sync import async_to_sync

from apps.containers import reach, titles
from apps.containers.models import Title
from apps.core.api import Refused
from apps.users.models import User

JSON = "application/json"


def _give(*given) -> None:
    async_to_sync(titles.give)(*given)


def _given(daemon: str) -> dict:
    return async_to_sync(titles.given)(daemon)


@pytest.mark.django_db
def test_a_title_is_kept_by_daemon_kind_and_name_and_an_empty_one_takes_it_away():
    _give("d1", "container", "web-1", "  Shop  ")
    _give("d1", "stack", "web", "Web shop")
    _give("d2", "container", "web-1", "Other")
    assert _given("d1") == {("container", "web-1"): "Shop", ("stack", "web"): "Web shop"}
    _give("d1", "container", "web-1", "Store")
    assert _given("d1")[("container", "web-1")] == "Store"
    _give("d1", "container", "web-1", " ")
    assert _given("d1") == {("stack", "web"): "Web shop"}
    assert titles.of_containers() == {("d2", "web-1"): "Other"}


@pytest.mark.django_db
@pytest.mark.parametrize(
    "given",
    [
        ("image", "web", "Shop"),
        ("stack", "", "Shop"),
        ("stack", "web", "x" * (titles.LONGEST + 1)),
        ("stack", "web", "two\nlines"),
        ("stack", "web", None),
    ],
)
def test_a_title_of_another_kind_without_a_name_or_no_single_short_line_is_refused(given):
    with pytest.raises(Refused):
        _give("d1", *given)
    assert not Title.objects.exists()


def test_containers_are_listed_with_their_titles():
    found = titles.named([{"name": "web-1"}, {"name": "db-1"}], {("container", "web-1"): "Shop"})
    assert found == [{"name": "web-1", "title": "Shop"}, {"name": "db-1", "title": ""}]


class _Engine:
    async def get(self, path: str, **query) -> dict:
        assert path == "/info"
        return {"ID": "d1"}


@pytest.mark.django_db
def test_the_host_takes_a_title_for_the_daemon_it_is(client, monkeypatch):
    async def reached(user, where, needs=None):
        return reach.Docker(_Engine(), {}, str, None)

    monkeypatch.setattr(reach, "reached", reached)
    client.force_login(User.objects.create_user("ivo@example.com", "Kamen-Most-Rijeka-71"))
    path = "/api/containers/guests/7b0c6b0e-52a4-4c0c-9d3c-0f6f1f2f3a4b/web/titles"
    given = {"kind": "stack", "name": "web", "title": "Web shop"}
    assert client.put(path, given, content_type=JSON).status_code == 204
    assert _given("d1") == {("stack", "web"): "Web shop"}
    refused = client.put(path, given | {"title": 7}, content_type=JSON)
    assert (refused.status_code, refused.json()) == (400, {"error": "docker_title_invalid"})
