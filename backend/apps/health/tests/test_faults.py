import asyncio
from datetime import timedelta

import httpx2
import pytest
from asgiref.sync import async_to_sync
from django.utils import timezone

from apps.health import beacon, faults
from apps.health.faults import CRITICAL, WARNING, Fault, Held
from apps.health.models import Beacon, Problem
from apps.journal.models import Entry
from apps.push import notices, telegram
from apps.push.models import Notice, Subscription, Telegram, TelegramMessage
from apps.users.models import User

pytestmark = pytest.mark.django_db

WORDS = {"hr": {"down": "Ne radi: {what}"}, "en": {"down": "Down: {what}"}}
TOKEN = "123456:" + "a" * 35


@pytest.fixture
def ana(monkeypatch):
    """Someone with a browser notifications reach, and a source of faults named `test`."""
    monkeypatch.setitem(notices.FAULTS, "test", WORDS)
    user = User.objects.create_user("ana@example.com", "x")
    Subscription.objects.create(user=user, endpoint="https://push.test/1", p256dh=b"", auth=b"")
    return user


@pytest.fixture
def chat():
    telegram.change(None, True, TOKEN, "-100", "hr")


def down(user, key="7/a", **given) -> Fault:
    return Fault(key, "down", [user.pk], name="srv", detail={"what": "web"}, **given)


def told() -> list[str]:
    """What the browsers were told since the last look."""
    found = [notices.worded(each, "hr", 0)["title"] for each in Notice.objects.all()]
    Notice.objects.all().delete()
    return found


def outside() -> list[str]:
    found = list(TelegramMessage.objects.values_list("text", flat=True))
    TelegramMessage.objects.all().delete()
    return found


def test_a_fault_is_told_as_it_begins_changes_severity_lasts_and_ends(ana, chat):
    faults.settle("test", [down(ana)])
    faults.settle("test", [down(ana)])
    assert told() == ["srv: upozorenje"] and outside() == []
    faults.settle("test", [down(ana, severity=CRITICAL)])
    assert told() == ["srv: kritičan kvar"]
    assert outside() == ["srv: kritičan kvar\nNe radi: web"]
    Problem.objects.update(told_at=timezone.now() - faults.REMIND)
    faults.settle("test", [down(ana, severity=CRITICAL)])
    faults.settle("test", [down(ana, severity=CRITICAL)])
    assert told() == ["srv: kritičan kvar i dalje traje"]
    assert outside() == ["srv: kritičan kvar i dalje traje\nNe radi: web"]
    faults.settle("test", [])
    assert told() == ["srv: kvar je prošao"]
    assert outside() == ["srv: kvar je prošao\nNe radi: web"]
    assert not Problem.objects.exists() and not Entry.objects.exists()


def test_a_critical_fault_that_eases_is_told_outside_and_a_warning_over_is_not(ana, chat):
    faults.settle("test", [down(ana, severity=CRITICAL)])
    outside()
    faults.settle("test", [down(ana, severity=WARNING)])
    assert outside() == ["srv: upozorenje\nNe radi: web"]
    faults.settle("test", [])
    assert outside() == []


def test_grace_counts_from_when_the_source_says_it_began(ana):
    now = timezone.now()
    grace = timedelta(minutes=2)
    faults.settle("test", [down(ana, since=now - timedelta(minutes=1), grace=grace)])
    assert told() == []
    faults.settle("test", [down(ana, since=now - timedelta(minutes=3), grace=grace)])
    assert told() == ["srv: upozorenje"]
    # A fault already told stays told, whatever its grace is by now.
    faults.settle("test", [down(ana, since=now, grace=timedelta(hours=1))])
    assert told() == [] and Problem.objects.get().raised_at


def test_held_faults_stay_as_they_are_and_dropped_ones_go_without_a_word(ana):
    faults.settle("test", [down(ana, "7/a"), down(ana, "70/a")])
    told()
    Problem.objects.update(told_at=timezone.now() - faults.REMIND)
    faults.settle("test", [Held("7/")])
    assert told() == ["srv: upozorenje je prošlo"]
    assert Problem.objects.get().key == "7/a"
    faults.dropped("test", "7/")
    faults.settle("test", [])
    assert told() == [] and not Problem.objects.exists()


def test_one_source_leaves_the_faults_of_another(ana):
    faults.settle("test", [down(ana)])
    faults.settle("health", [])
    assert Problem.objects.get().source == "test"


def answering(status: int, body: dict, asked: list) -> httpx2.MockTransport:
    def answer(request):
        asked.append(request)
        return httpx2.Response(status, json=body)

    return httpx2.MockTransport(answer)


@pytest.mark.django_db(transaction=True)
def test_a_message_telegram_refuses_is_kept_with_its_reason_until_it_is_taken(ana, chat):
    asked = []
    faults.settle("test", [down(ana, severity=CRITICAL)])
    refused = answering(403, {"ok": False, "description": "Forbidden: bot was blocked"}, asked)
    assert async_to_sync(telegram._step)(refused)
    assert Telegram.objects.get().error == "Forbidden: bot was blocked"
    assert not async_to_sync(telegram._step)(refused)
    TelegramMessage.objects.update(due_at=timezone.now())
    assert async_to_sync(telegram._step)(answering(200, {"ok": True}, asked))
    assert Telegram.objects.get().error == "" and not TelegramMessage.objects.exists()
    assert [str(each.url) for each in asked] == [
        f"https://api.telegram.org/bot{TOKEN}/sendMessage"
    ] * 2


def test_telegram_is_off_at_first_and_never_gives_its_token_back(client, ana, monkeypatch):
    faults.settle("test", [down(ana, severity=CRITICAL)])
    assert outside() == []
    client.force_login(ana)
    assert client.get("/api/push/telegram").status_code == 403
    client.force_login(User.objects.create_superuser("ivo@example.com", "x"))
    assert client.get("/api/push/telegram").json()["on"] is False
    assert client.post("/api/push/telegram/test").status_code == 409

    def put(**given):
        return client.put("/api/push/telegram", given, content_type="application/json")

    assert put(on=True, chat="-100").json() == {"error": "telegram_token"}
    assert put(on=True, chat="a b", token=TOKEN).json() == {"error": "telegram_chat"}
    answer = put(on=True, chat="-100", token=TOKEN)
    assert answer.json()["hint"] == TOKEN[-4:] and TOKEN not in answer.content.decode()
    assert put(on=True, chat="-200").status_code == 200
    assert telegram.opened(telegram.setting()) == TOKEN
    sent = []

    async def taken(*given):
        sent.append(given)

    monkeypatch.setattr(telegram, "sent", taken)
    assert client.post("/api/push/telegram/test").json() == {"error": ""}
    assert sent == [(TOKEN, "-200", telegram.TRIAL["hr"])]


def test_the_outside_monitor_takes_only_an_https_address(client):
    client.force_login(User.objects.create_superuser("ivo@example.com", "x"))

    def put(url):
        return client.put("/api/health/monitor", {"url": url}, content_type="application/json")

    assert put("http://hc.test/1").status_code == 400
    assert put("https://hc.test/1").json()["url"] == "https://hc.test/1"
    assert put("").json()["url"] == ""


@pytest.mark.django_db(transaction=True)
def test_the_outside_monitor_is_called_only_while_every_source_is_read(monkeypatch):
    Beacon.objects.create(url="https://hc.test/1")
    asked = []
    transport = answering(200, {}, asked)

    async def nothing():
        return []

    async def called() -> list[int]:
        quick = faults.Source("quick", nothing, faults.MINUTE)
        slow = faults.Source("slow", nothing, 5 * faults.MINUTE)
        monkeypatch.setattr(faults, "SOURCES", {"quick": quick, "slow": slow})
        now = asyncio.get_running_loop().time()
        counts = []
        for quick.passed, slow.passed in [(now, None), (now, now - 600), (now - 200, now)]:
            await beacon.step(transport)
            counts.append(len(asked))
        return counts

    assert async_to_sync(called)() == [0, 1, 1]
