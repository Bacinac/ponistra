import asyncio
import json
from datetime import timedelta

import pytest
from django.utils import timezone

from apps.health import faults
from apps.health.models import Problem
from apps.users.models import User
from apps.watches import checks, cloudflare, follow, report, state, tunnels, wrong
from apps.watches.models import Command, Watch

pytestmark = pytest.mark.django_db

ADDRESS = {"kind": "address", "name": "Web", "target": "https://example.com", "retries": 2}


@pytest.fixture
def admin(client):
    user = User.objects.create_superuser("ivo@example.com", "x")
    client.force_login(user)
    return user


@pytest.fixture(autouse=True)
def long_running(monkeypatch):
    monkeypatch.setattr(state, "STARTED", timezone.now() - timedelta(days=30))


@pytest.fixture
def anyio_backend():
    return "asyncio"


def sent(client, method, path, **data):
    return getattr(client, method)(path, json.dumps(data), content_type="application/json")


def made(client, **data) -> dict:
    answer = sent(client, "post", "/api/watches", **data)
    assert answer.status_code == 201, answer.content
    return answer.json()


def path(watch: dict) -> str:
    return "/api/heard/" + watch["address"].rsplit("/", 1)[1]


def test_only_an_administrator_sets_up_watches(client, admin):
    pk = made(client, **ADDRESS)["id"]
    client.force_login(User.objects.create_user("ana@example.com", "x"))
    assert client.get("/api/watches").status_code == 403
    assert sent(client, "post", "/api/watches", **ADDRESS).status_code == 403
    assert client.get(f"/api/watches/{pk}").status_code == 403


@pytest.mark.parametrize(
    "wrongly",
    [
        {"target": "ftp://example.com"},
        {"target": "tcp://example.com"},
        {"target": "https://me:secret@example.com"},
        {"target": "https://exa mple.com"},
        {"target": ""},
        {"every": 5},
        {"every": 30, "timeout": 31},
        {"status": True},
        {"name": " "},
        {"silence": 600},
        {"slow": -1},
        {"slow": 1.5},
        {"kind": "other"},
    ],
)
def test_what_cannot_be_watched_is_refused(client, admin, wrongly):
    assert sent(client, "post", "/api/watches", **{**ADDRESS, **wrongly}).status_code == 400
    assert not Watch.objects.exists()


def test_an_address_is_down_after_its_retries_and_back_at_the_first_answer(client, admin):
    pk = made(client, **ADDRESS)["id"]
    for expected in ("waiting", "waiting", "down", "down"):
        follow.answered(Watch.objects.get(), ("status", "503"), timezone.now())
        assert Watch.objects.get().state == expected
    faults.settle(wrong.SOURCE, wrong.found())
    problem = Problem.objects.get(source=wrong.SOURCE)
    assert (problem.key, problem.kind, problem.severity) == (f"{pk}/down", "status", "critical")
    assert follow.answered(Watch.objects.get(), None, timezone.now())
    outage = client.get(f"/api/watches/{pk}").json()["outages"]
    assert [(each["error"], each["detail"], bool(each["ended_at"])) for each in outage] == [
        ("status", "503", True)
    ]
    faults.settle(wrong.SOURCE, wrong.found())
    assert not Problem.objects.filter(source=wrong.SOURCE).exists()


def test_an_address_is_asked_when_due_and_an_answer_to_an_older_question_is_dropped(client, admin):
    pk = made(client, **ADDRESS, every=60)["id"]
    asked = follow.due()[0]
    sent(client, "patch", f"/api/watches/{pk}", target="https://example.org")
    assert not follow.answered(asked, None, timezone.now())
    assert Watch.objects.get().checked_at is None
    follow.answered(follow.due()[0], None, timezone.now())
    assert follow.due() == []
    Watch.objects.update(checked_at=timezone.now() - timedelta(seconds=61))
    assert len(follow.due()) == 1
    sent(client, "patch", f"/api/watches/{pk}", paused=True)
    assert follow.due() == []


def test_a_job_reports_as_to_kuma_and_its_silence_is_an_outage(client, admin):
    job = made(client, kind="job", name="Kopija", silence=600)
    client.logout()
    follow.silences()
    assert Watch.objects.get().state == "waiting"
    assert client.get(path(job) + "?status=up&msg=OK&ping=").json() == {"ok": True}
    assert (Watch.objects.get().state, Watch.objects.get().detail) == ("up", "OK")
    client.get(path(job) + "?status=down&msg=disk%00%20full")
    found = Watch.objects.get()
    assert (found.state, found.error, found.detail) == ("down", "reported", "disk full")
    client.post(path(job))
    assert Watch.objects.get().state == "up"
    Watch.objects.update(heard_at=timezone.now() - timedelta(seconds=599))
    follow.silences()
    assert Watch.objects.get().state == "up"
    Watch.objects.update(heard_at=timezone.now() - timedelta(seconds=601))
    follow.silences()
    assert (Watch.objects.get().state, Watch.objects.get().error) == ("down", "silent")
    assert client.get("/api/heard/unknown").status_code == 404


def test_silence_while_ponistra_was_down_is_not_counted_at_once(client, admin, monkeypatch):
    made(client, kind="job", name="Kopija", silence=3600)
    Watch.objects.update(heard_at=timezone.now() - timedelta(hours=2), state="up")
    monkeypatch.setattr(state, "STARTED", timezone.now() - timedelta(minutes=14))
    follow.silences()
    assert Watch.objects.get().state == "up"
    monkeypatch.setattr(state, "STARTED", timezone.now() - timedelta(minutes=16))
    follow.silences()
    assert Watch.objects.get().state == "down"


def test_a_pause_ends_the_outage_without_a_word_and_resuming_counts_anew(client, admin):
    job = made(client, kind="job", name="Kopija", silence=600)
    client.get(path(job) + "?status=down")
    faults.settle(wrong.SOURCE, wrong.found())
    own = f"/api/watches/{job['id']}"
    paused = sent(client, "patch", own, paused=True).json()
    assert paused["state"] == "waiting" and paused["outages"][0]["ended_at"]
    assert not Problem.objects.filter(source=wrong.SOURCE).exists()
    client.get(path(job) + "?status=down")
    assert Watch.objects.get().state == "waiting"
    Watch.objects.update(heard_at=timezone.now() - timedelta(days=1))
    sent(client, "patch", own, paused=False)
    follow.silences()
    assert Watch.objects.get().state == "waiting"
    assert client.delete(own).status_code == 204
    assert client.get(path(job)).status_code == 404


def test_an_address_that_keeps_answering_slowly_is_an_outage(client, admin):
    pk = made(client, **ADDRESS, slow=1000)["id"]
    now = timezone.now()
    follow.answered(Watch.objects.get(), None, now, 200)
    follow.answered(Watch.objects.get(), None, now, 400)
    follow.answered(Watch.objects.get(), None, now, 1500)
    assert Watch.objects.get().state == "up"
    # One quick answer between slow ones, and the count begins anew.
    follow.answered(Watch.objects.get(), None, now, 300)
    for took, expected in ((1200, "up"), (1300, "up"), (4000, "down")):
        follow.answered(Watch.objects.get(), None, now, took)
        assert Watch.objects.get().state == expected
    told = client.get(f"/api/watches/{pk}").json()
    assert (told["error"], told["detail"], told["took"], told["usual"]) == (
        "slow",
        "4000 ms",
        4000,
        1200,
    )
    faults.settle(wrong.SOURCE, wrong.found())
    problem = Problem.objects.get(source=wrong.SOURCE)
    assert (problem.key, problem.kind, problem.severity) == (f"{pk}/down", "slow", "critical")
    assert follow.answered(Watch.objects.get(), None, now, 250)
    assert Watch.objects.get().state == "up"
    # With no time set nothing is slow, and another address asked has no times of this one.
    sent(client, "patch", f"/api/watches/{pk}", slow=0)
    follow.answered(Watch.objects.get(), None, now, 250_000)
    assert Watch.objects.get().state == "up"
    told = sent(client, "patch", f"/api/watches/{pk}", target="https://example.org").json()
    assert (told["took"], told["usual"]) == (None, None)


def test_only_the_last_times_are_kept(client, admin):
    made(client, **ADDRESS)
    for took in range(state.TIMES + 5):
        follow.answered(Watch.objects.get(), None, timezone.now(), took)
    assert Watch.objects.get().times == list(range(5, state.TIMES + 5))


TUNNEL = {"kind": "tunnel", "name": "Tunel", "target": "production"}


@pytest.fixture
def keeper(monkeypatch):
    """Cloudflare as the adapter reads it: one account with the tunnels given here."""
    kept = {"token": "t", "tunnels": [{"name": "production", "status": "healthy"}], "fails": False}

    async def read(token, path, **query):
        assert token == kept["token"]
        if kept["fails"]:
            raise OSError("Cloudflare 403: no")
        if path == "/accounts":
            return kept.get("accounts", [{"id": "a" * 32}])
        assert path == f"/accounts/{'a' * 32}/cfd_tunnel"
        return [each for each in kept["tunnels"] if query["name"] in each["name"]]

    monkeypatch.setattr(cloudflare, "token", lambda: kept["token"])
    monkeypatch.setattr(cloudflare, "_read", read)
    return kept


def test_a_tunnel_is_found_by_its_name_where_its_keeper_has_it(client, admin, keeper):
    told = made(client, **TUNNEL)
    assert (told["target"], told["every"], told["retries"]) == ("production", 30, 2)
    watch = Watch.objects.get()
    assert (watch.provider, watch.account) == ("cloudflare", "a" * 32)
    assert [each.pk for each in follow.due()] == [watch.pk]
    # A name that only begins as another's is not that tunnel.
    assert sent(client, "post", "/api/watches", **{**TUNNEL, "target": "prod"}).json() == {
        "error": "tunnel_not_found"
    }
    assert sent(client, "post", "/api/watches", **TUNNEL, timeout=5).status_code == 400
    for refusing in ({"fails": True}, {"fails": False, "accounts": []}):
        keeper.update(refusing)
        assert sent(client, "post", "/api/watches", **TUNNEL).json() == {"error": "tunnel_unread"}
    keeper["token"] = None
    assert sent(client, "post", "/api/watches", **TUNNEL).json() == {"error": "no_token"}
    # Its name here changes without its keeper.
    assert sent(client, "patch", f"/api/watches/{watch.pk}", name="Drugi").status_code == 200


@pytest.mark.anyio
@pytest.mark.django_db(transaction=True)
async def test_a_tunnel_is_asked_how_it_stands(keeper):
    watch = Watch(kind="tunnel", provider="cloudflare", account="a" * 32, target="production")
    tunnel = keeper["tunnels"][0]
    tunnel["connections"] = [{}, {}]
    assert await tunnels.asked(watch) is None
    tunnel["status"] = "degraded"
    assert await tunnels.asked(watch) == ("tunnel_degraded", "2")
    for status in ("down", "inactive"):
        tunnel["status"] = status
        assert await tunnels.asked(watch) == ("tunnel_down", "")
    tunnel["status"] = "other"
    assert await tunnels.asked(watch) == ("tunnel_unread", "Cloudflare: other")
    tunnel["name"] = "renamed"
    assert await tunnels.asked(watch) == ("tunnel_missing", "")
    keeper["fails"] = True
    assert await tunnels.asked(watch) == ("tunnel_unread", "Cloudflare 403: no")
    keeper["token"] = None
    assert await tunnels.asked(watch) == ("tunnel_token", "")


def test_a_tunnel_down_is_an_outage_at_once_and_a_weakened_one_after_its_retries(
    client, admin, keeper
):
    made(client, **TUNNEL)
    now = timezone.now()
    for expected in ("waiting", "waiting", "down"):
        follow.answered(Watch.objects.get(), ("tunnel_degraded", "2"), now)
        assert Watch.objects.get().state == expected
    assert follow.answered(Watch.objects.get(), None, now)
    assert follow.answered(Watch.objects.get(), ("tunnel_down", ""), now)
    watch = Watch.objects.get()
    assert (watch.state, watch.error, watch.took) == ("down", "tunnel_down", None)


def test_every_fault_has_its_words():
    for words in wrong.WORDS.values():
        assert words.keys() == wrong.WORDS["hr"].keys()
        for each in words.values():
            each.format(name="", detail="")


@pytest.mark.anyio
async def test_an_address_is_asked_for_its_status_and_word():
    async def serve(reader, writer):
        try:
            asked = (await reader.readuntil(b"\r\n\r\n")).split()[1]
        except asyncio.IncompleteReadError:
            # The TCP ask only connects.
            writer.close()
            return
        if asked == b"/slow":
            await asyncio.sleep(5)
        head = b"302 Found\r\nLocation: /" if asked == b"/moved" else b"200 OK"
        writer.write(b"HTTP/1.1 " + head + b"\r\nContent-Length: 5\r\n\r\nradi!")
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(serve, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    base = f"http://127.0.0.1:{port}"

    async def asked(target, **given):
        return await checks.asked(Watch(kind="address", target=target, **{"timeout": 3, **given}))

    async with server:
        assert await asked(base) is None
        assert await asked(base, word="radi") is None
        assert await asked(base, word="ne") == ("word", "ne")
        assert await asked(base, status=204) == ("status", "200")
        assert await asked(f"{base}/moved") is None
        assert await asked(f"{base}/moved", status=302) is None
        assert await asked(f"{base}/slow", timeout=1) == ("timeout", "")
        assert await asked(f"tcp://127.0.0.1:{port}") is None
    assert (await asked(f"tcp://127.0.0.1:{port}"))[0] == "refused"
    assert (await asked(base))[0] == "refused"
    assert (await asked("http://nowhere.invalid"))[0] == "name"


def told(**changed) -> str:
    """A report as the script sends it; a part given None failed there."""
    given = {
        "host": "web",
        "system": 'NAME="Ubuntu"\nPRETTY_NAME="Ubuntu 22.04.5 LTS"',
        "uptime": "1000.00 3000.00",
        "load": "0.10 0.20 0.30 1/200 999",
        "cpu": "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0 0 0 0 0 0\n"
        "cpu1 50 0 50 400 0 0 0 0 0 0",
        "memory": "MemTotal:       1000 kB\nMemFree:    10 kB\nMemAvailable:    600 kB",
        "network": "Inter-|   Receive\n face |bytes\n"
        "    lo: 9 0 0 0 0 0 0 0 9 0 0 0 0 0 0 0\n  eth0: 1000 0 0 0 0 0 0 0 500 0 0 0 0 0 0 0",
        "io": "   8 0 sda 10 0 100 0 10 0 200 0 0 0 0\n   8 1 sda1 10 0 100 0 10 0 200 0 0 0 0\n"
        " 259 0 nvme0n1 1 0 300 0 1 0 400 0 0 0 0\n 259 1 nvme0n1p1 1 0 300 0 1 0 400\n"
        "   7 0 loop0 1 0 999 0 0 0 0 0 0 0 0\n   9 0 md0 1 0 999 0 1 0 999 0 0 0 0",
        "disks": "Filesystem Type 1024-blocks Used Available Capacity Mounted on\n"
        "/dev/sda1 ext4 110 50 50 50% /\ntmpfs tmpfs 10 10 0 100% /run",
        "arrays": "Personalities : [raid1]\nmd0 : active raid1 sdb1[1] sda1[0]\n"
        "      976630464 blocks super 1.2 [2/2] [UU]\n\nunused devices: <none>",
        "units": "",
        "restart": "no",
        "containers": "ts/web|running|0|false|healthy\n"
        "/web|running|0|false|healthy\n/done|exited|0|false|\n"
        "/stopped|exited|137|false|",
        "usage": "ts/web|50.00%|1.5GiB / 61GiB\n/web|1.00%|512KiB / 61GiB\n/gone|--|-- / --",
        **changed,
    }
    return "".join(
        f"#ponistra {name}\n{said or ''}\n#ponistra = {1 if said is None else 0}\n"
        for name, said in given.items()
    )


def test_gpu_report():
    row = dict(
        guest="",
        container="abc",
        name="detector",
        pid=42,
        process="python",
        shared=False,
        values={"sm": 0},
    )
    cards = [
        {
            "pci": "0000:08:00.0",
            "at": "2026-12-30T10:20:00Z",
            "model": "Tesla P100",
            "consumers": [row],
            "total": {"gpu": 32},
        }
    ]
    assert report.read(told(gpus=json.dumps(cards)), {})["gpus"] == cards
    assert report.read(told(), {})["gpus"] is None
    for bad in (
        None,
        "{}",
        "[null]",
        json.dumps(cards * 2),
        json.dumps(cards).replace('"sm": 0', '"sm": NaN'),
    ):
        read = report.read(told(gpus=bad), {})
        assert read["gpus"] is None
        assert "gpus" in read["unread"]
        assert read["containers"]


def test_a_server_posts_its_state_and_the_next_report_measures_it(client, admin):
    server = made(client, kind="server", name="web")
    own = f"/api/watches/{server['id']}"
    assert client.get(path(server)).status_code == 405

    def post(sent):
        return client.post(path(server), sent, content_type="text/plain")

    assert post("hello").status_code == 400
    assert post(told()).json() == {"ok": True}
    shown = client.get(own).json()
    assert (shown["state"], shown["faults"], shown["report"]["cpu"]) == ("up", [], None)
    later = {
        "uptime": "1060.00 3000.00",
        "cpu": "cpu  130 0 100 870 0 0 0 0 0 0\ncpu0 1\ncpu1 1",
        "network": "  eth0: 4000 0 0 0 0 0 0 0 3500 0 0 0 0 0 0 0",
        "io": "8 0 sda 10 0 220 0 10 0 440 0 0 0 0\n259 0 nvme0n1 1 0 300 0 1 0 400 0 0 0 0",
    }
    post(told(**later, version="3"))
    whole = client.get(own).json()
    read = whole["report"]
    assert (read["receive"], read["send"]) == (50.0, 50.0)
    # 120 and 240 sectors of 512 bytes in a minute; the partition and the array are not counted.
    assert (read["read"], read["write"]) == (1024.0, 2048.0)
    assert whole["older"] is False
    assert [
        (each["cpu"], each["memory"], each["read"], each["send"]) for each in whole["points"]
    ] == [(None, 400 * 1024, None, None), (30.0, 400 * 1024, 1024.0, 50.0)]
    assert (read["system"], read["cores"], read["restart"]) == ("Ubuntu 22.04.5 LTS", 2, False)
    assert (read["cpu"], read["memory"], read["network"]) == (30.0, 40.0, 100.0)
    assert (read["memory_used"], read["memory_total"]) == (400 * 1024, 1000 * 1024)
    assert read["disk"] == {
        "name": "/",
        "used": 50 * 1024,
        "size": 100 * 1024,
        "share": 50.0,
        "full": False,
    }
    assert read["counts"] == {"total": 4, "running": 2, "failed": 0}
    root, ts = read["dockers"]
    assert [each["name"] for each in root["containers"]] == ["done", "stopped", "web"]
    assert (root["user"], root["running"], root["cpu"], root["memory"]) == ("", 1, 0.5, 512 << 10)
    assert (ts["user"], ts["total"], ts["cpu"], ts["memory"]) == ("ts", 1, 25.0, 3 << 29)
    assert [each["name"] for each in ts["containers"]] == ["web"]
    assert "history" not in read
    assert "counters" not in read


def test_what_is_wrong_on_a_server_is_judged_here():
    now = timezone.now()
    full = "Filesystem Type Size Used Available Capacity Mounted on\n/dev/sda1 ext4 100 {} {} x /"
    read = report.read(
        told(
            disks=full.format(91, 9),
            memory="MemTotal: 100 kB\nMemAvailable: 4 kB",
            arrays="md0 : active raid1 sdb1[1](F) sda1[0]\n      9 blocks [2/1] [U_]\n",
            pools="tank\t100\t50\tDEGRADED",
            units="nginx.service loaded failed failed A web server",
            containers="/a|running|0|false|unhealthy\n/b|exited|137|true|\n/c|exited|1|false|\n"
            "/shop-web-run-64ad00e89f29|running|0|false|unhealthy\n"
            "/shop-web-run-0123456789ab|exited|1|false|",
            restart=None,
        ),
        {},
    )
    found = report.judged(read, {}, now)
    assert {key: each["severity"] for key, each in found.items()} == {
        "disk:/": "warning",
        "memory:": "critical",
        "array:md0": "critical",
        "array:tank": "critical",
        "unit:nginx.service": "warning",
        "container:a": "critical",
        "container:b": "critical",
        "container:c": "critical",
        "unread:restart": "warning",
    }
    assert read["restart"] is None
    later = now + timedelta(minutes=1)
    eased = report.judged(report.read(told(disks=full.format(89, 11)), {}), found, later)
    assert eased.keys() == {"disk:/"} and eased["disk:/"]["since"] == now.isoformat()
    assert report.judged(report.read(told(disks=full.format(89, 11)), {}), {}, later) == {}
    unread = report.judged(report.read(told(containers=None), {}), found, later)
    assert {"container:a", "container:b", "container:c", "unread:containers"} <= unread.keys()
    assert report.raised(found, now).keys() == {"disk:/", "array:md0", "array:tank"}


def test_zfs_cache_is_free_memory_only_on_the_machine_itself():
    memory = "MemTotal: 1000 kB\nMemAvailable: 100 kB"
    arc = f"c_min 4 {100 * 1024}\nsize 4 {600 * 1024}"
    assert report.read(told(memory=memory, arc=arc, container="none"), {})["memory"] == 40.0
    assert report.read(told(memory=memory, arc=arc, container="lxc"), {})["memory"] == 90.0


def test_a_silent_server_keeps_what_was_wrong_on_it(client, admin):
    server = made(client, kind="server", name="web")
    broken = told(pools="tank\t100\t50\tDEGRADED")
    client.post(path(server), broken, content_type="text/plain")
    faults.settle(wrong.SOURCE, wrong.found())
    Watch.objects.update(heard_at=timezone.now() - timedelta(seconds=151))
    follow.silences()
    faults.settle(wrong.SOURCE, wrong.found())
    pk = server["id"]
    keys = set(Problem.objects.filter(source=wrong.SOURCE).values_list("key", flat=True))
    assert keys == {f"{pk}/down", f"{pk}/array:tank"}


def test_the_install_script_carries_the_servers_address(client, admin):
    server = made(client, kind="server", name="web")
    client.logout()
    script = client.get(path(server) + "/install").content.decode()
    assert f'url = "{server["address"]}"' in script and "@ADDRESS@" not in script
    job = Watch.objects.get()
    job.kind = "job"
    job.save()
    assert client.get(path(server) + "/install").status_code == 404


def test_a_container_run_once_without_a_policy_to_restart_it_is_no_fault():
    read = report.read(
        told(
            containers="/once|exited|1|false||no|\n/stack|exited|1|false||no|shop\n"
            "/run|exited|1|false||no|shop|True\n/service|exited|1|false||no|shop|\n"
            "/kept|exited|1|false||unless-stopped|\n/old|exited|1|false|"
        ),
        {},
    )
    failed = {each["name"]: each["failed"] for each in read["containers"]}
    assert failed == {
        "once": False,
        "stack": True,
        "run": False,
        "service": True,
        "kept": True,
        "old": True,
    }
    assert read["version"] is None
    assert report.read(told(version="2"), {})["version"] == 2


def raise_container(client, server):
    client.post(path(server), told(containers="/web|exited|1|false|", version="2"), "text/plain")
    Watch.objects.update(
        faults={
            key: {**each, "since": (timezone.now() - timedelta(minutes=5)).isoformat()}
            for key, each in Watch.objects.get().faults.items()
        }
    )


def test_a_fault_ignored_is_not_told_until_it_says_otherwise(client, admin):
    server = made(client, kind="server", name="web")
    own = f"/api/watches/{server['id']}"
    raise_container(client, server)
    assert [each["key"] for each in client.get(own).json()["faults"]] == ["container:web"]
    assert sent(client, "patch", own, ignore="container:nothing").status_code == 400
    shown = sent(client, "patch", own, ignore="container:web").json()
    assert (shown["faults"], [each["key"] for each in shown["ignored"]]) == ([], ["container:web"])
    assert [each.key for each in wrong.found() if isinstance(each, faults.Fault)] == []
    restarting = told(containers="/web|restarting|1|false|", version="2")
    client.post(path(server), restarting, "text/plain")
    assert [each["key"] for each in client.get(own).json()["faults"]] == ["container:web"]
    sent(client, "patch", own, ignore="container:web")
    assert sent(client, "patch", own, heed="container:web").json()["ignored"] == []
    sent(client, "patch", own, ignore="container:web")
    client.post(path(server), told(version="2"), "text/plain")
    assert Watch.objects.get().ignored == {}


@pytest.mark.django_db(transaction=True)
def test_a_server_takes_a_command_it_asks_for_and_tells_how_it_ended(client, admin, monkeypatch):
    from apps.watches import commands, heard

    monkeypatch.setattr(heard, "WAIT", 0)
    server = made(client, kind="server", name="web")
    asks = f"/api/watches/{server['id']}/commands"
    restart = {"of": "container", "action": "restart", "name": "web"}
    client.post(path(server), told(), "text/plain")
    assert client.get(f"/api/watches/{server['id']}").json()["outdated"] is True
    assert sent(client, "post", asks, **restart).json()["error"] == "server_outdated"
    client.post(path(server), told(version="2"), "text/plain")
    assert sent(client, "post", asks, **restart).json()["error"] == "not_listening"
    assert client.get(path(server) + "/commands").status_code == 204
    assert client.get(f"/api/watches/{server['id']}").json()["listening"] is True
    for wrongly in (
        {**restart, "name": "web;reboot"},
        {**restart, "name": "nowhere"},
        {**restart, "of": "unit"},
        {**restart, "action": "remove"},
        {"of": "unit", "action": "logs", "name": "../x.service"},
    ):
        assert sent(client, "post", asks, **wrongly).status_code == 400, wrongly
    asked = sent(client, "post", asks, **restart).json()
    assert asked["state"] == "waiting"
    given = client.get(path(server) + "/commands")
    assert given.content.decode() == f"{asked['id']} container restart web\n"
    assert client.get(path(server) + "/commands").status_code == 204
    one = f"{asks}/{asked['id']}"
    assert client.get(one).json()["state"] == "running"
    answer = f"{path(server)}/commands/{asked['id']}?code=0"
    assert client.post(answer, "web\n", "text/plain").json() == {"ok": True}
    assert client.post(answer, "again", "text/plain").status_code == 404
    shown = client.get(one).json()
    assert (shown["state"], shown["code"], shown["output"]) == ("done", 0, "web\n")
    assert client.get(asks).json()["commands"][0]["state"] == "done"
    unit = sent(client, "post", asks, of="unit", action="logs", name="nginx.service").json()
    client.get(path(server) + "/commands")
    client.post(f"{path(server)}/commands/{unit['id']}?code=1", "no", "text/plain")
    assert client.get(f"{asks}/{unit['id']}").json()["state"] == "failed"
    old = Command(asked_at=timezone.now() - timedelta(minutes=3))
    assert commands.state(old, timezone.now()) == "unheard"
    client.force_login(User.objects.create_user("ana@example.com", "x"))
    assert sent(client, "post", asks, **restart).status_code == 403
    assert client.get(one).status_code == 403
