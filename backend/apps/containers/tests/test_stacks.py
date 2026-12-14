"""What containers take over time and how they are grouped into stacks (RC44)."""

from array import array

import pytest

from apps.containers import course, stacks, views
from apps.containers.course import Counted, Course, Sample, Taken

FOLDER = "/srv/web"


def _container(name: str, project: str = "web", files: str = f"{FOLDER}/compose.yaml", **more):
    labels = {stacks.PROJECT: project, stacks.FOLDER: FOLDER, stacks.FILES: files}
    return {
        "Id": name,
        "Names": [f"/{name}"],
        "State": "running",
        "Status": "Up 2 hours",
        "Labels": {key: value for key, value in labels.items() if value},
    } | more


@pytest.fixture
def courses(monkeypatch):
    held: dict[str, Course] = {}
    monkeypatch.setattr(course, "_courses", held)
    monkeypatch.setattr(course, "_clock", lambda: 10_000.0)
    return held


def _course(daemon: str, *samples: tuple[float, dict[str, Taken]]) -> Course:
    found = Course(4, 1000, (daemon, daemon))
    for at, taken in samples:
        places = {name: place for place, name in enumerate(taken)}
        values = array("f", [value for each in taken.values() for value in each])
        found.samples.append(Sample(at, places, values))
    return found


def test_a_container_is_counted_by_its_growth_and_one_started_since_from_zero():
    before = Counted(100, 10 * 10**9, 50, (1000, 0, 0, 0))
    after = Counted(110, 15 * 10**9, 60, (3000, 100, 0, 0))
    assert course.taken(before, after, 100) == Taken(50, 60, 200, 10, 0, 0)
    assert course.taken(None, Counted(110, 10**9, 60, (500, 0, 0, 0)), 100) == Taken(
        10, 60, 50, 0, 0, 0
    )
    restarted = Counted(110, 10**9, 60, (500, 0, 0, 0))
    assert course.taken(before, restarted, 100) == Taken(10, 60, 50, 0, 0, 0)


def test_a_host_shows_the_shares_its_containers_take_and_nothing_once_the_sample_is_old(courses):
    courses["a"] = _course("a", (9_900, {"x": Taken(100, 250), "y": Taken(100, 250, 7, 3)}))
    shown = stacks.glance(course.course("a"))
    assert (shown["cpu"], shown["memory"], shown["network"]) == (
        50,
        {"used": 500, "total": 1000},
        10,
    )
    assert shown["history"]["cpu"] == [50]
    courses["a"] = _course("a", (9_000, {"x": Taken(100, 250)}))
    assert stacks.glance(course.course("a"))["cpu"] is None


def test_a_course_is_drawn_as_means_of_at_most_so_many_points(courses):
    samples = [(10_000 - 60 * ago, {"x": Taken(ago)}) for ago in reversed(range(10))]
    found = _course("a", *samples)
    assert [(at, each.cpu) for at, each in found.over(60, 5, ["x"])] == [
        (10_000 - 60 * ago, ago + 0.5) for ago in (8, 6, 4, 2, 0)
    ]
    assert len(found.over(3, 5)) == 4


def test_a_daemon_reached_as_a_location_and_as_a_guest_is_one_host(courses):
    courses["location"] = _course("one")
    courses["machine/web"] = _course("one", (9_990, {"x": Taken(40)}))
    assert course.course("location") is courses["machine/web"]
    counted = {"counts": {"failed": 0}}
    guest = {"host": "machine/web", "guest": "web", "daemon": ("one", "one")} | counted
    other = {"host": "other", "daemon": ("two", "two")} | counted

    known = {"location": ("one", "one"), "machine/web": ("one", "one")}

    def hosts(*found: dict) -> list[str]:
        return [each["host"] for each in views._once([{**each} for each in found], [], known)]

    down = {"host": "location", "error": "docker_down"}
    assert hosts(down, guest, other) == ["machine/web", "other"]
    silent = {"host": "machine/web", "guest": "web", "error": "guest_offline"}
    up = {"host": "location", "daemon": ("one", "one")} | counted
    assert hosts(up, silent) == ["location", "machine/web"]


def test_compose_runs_a_stack_from_its_folder_and_names_those_it_would_remove(courses):
    found = [
        _container("web-1"),
        _container("web-2", files=f"{FOLDER}/compose.yaml,{FOLDER}/compose.override.yaml"),
        _container("stray", files=""),
        _container("odd", project="odd", files="/elsewhere/odd.yaml"),
        _container("alone", project="", Labels={}),
    ]
    assert stacks.composed(found[:3]) == (FOLDER, ["stray"])
    containers = [stacks._container(each) for each in found]
    shown = {each["name"]: each for each in stacks.grouped("a", found, containers)}
    assert list(shown) == ["odd", "web", ""]
    assert shown["web"]["verbs"] == stacks.COMPOSED
    assert (shown["odd"]["folder"], shown["odd"]["verbs"]) == (None, ["start", "restart", "stop"])
    assert shown[""]["verbs"] == []


def test_a_container_of_compose_run_is_no_part_of_its_stacks_count(courses):
    run = _container("web-run", State="exited", Status="Exited (1) 2 minutes ago")
    run["Labels"]["com.docker.compose.oneoff"] = "True"
    found = [_container("web-1"), run]
    [web] = stacks.grouped("a", found, [stacks._container(each) for each in found])
    assert web["counts"] == {"total": 1, "running": 1, "failed": 0}
    assert len(web["containers"]) == 2


def test_a_containers_record_names_its_environment_without_the_values(courses):
    found = {"Name": "/web", "Config": {"Env": ["KEY=a=b", "EMPTY="]}, "State": {}}
    assert stacks.detailed("a", found)["environment"] == ["EMPTY", "KEY"]
    assert stacks.environment(found) == {"KEY": "a=b", "EMPTY": ""}
