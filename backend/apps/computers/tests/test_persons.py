import base64
import io
import time
from datetime import timedelta

import pytest
from django.test import Client
from django.utils import timezone

from apps.access.tests.test_access import JSON, person
from apps.blobs import store
from apps.computers.models import Computer, Manager, Person, SeatCode
from apps.computers.tests.test_computers import DESKTOP, administrator, enrolled, signed
from apps.core.sealed import opened, seal
from apps.documents.models import Node
from apps.documents.tests.test_links import png
from apps.journal.models import Entry
from apps.users import factors
from apps.users.models import Authenticator, Policy

pytestmark = pytest.mark.django_db

PASSWORD = "Kamen-Most-Rijeka-71"
VERIFY = "/api/computers/self/seat/verify"


@pytest.fixture(autouse=True)
def passwords():
    Policy.objects.create(passkeys=Policy.Passkeys.NOBODY)


@pytest.fixture
def desk():
    staff = administrator()
    made = enrolled(staff)
    Computer.objects.update(facts=DESKTOP)
    return staff, made


def verified(token: str, **given):
    return Client().post(VERIFY, given, content_type=JSON, **signed(token))


def otp(user, ahead: int = 0) -> str:
    found = Authenticator.objects.get(user=user)
    secret = base64.b32decode(opened(factors.SEALED, found.secret))
    return factors.code_at(secret, int(time.time()) // factors.STEP + ahead)


def with_authenticator(user) -> None:
    secret = base64.b32encode(b"0123456789abcdef0123").decode()
    Authenticator.objects.create(
        user=user, secret=seal(factors.SEALED, secret), confirmed_at=timezone.now()
    )


def test_managers_name_the_people_who_sit_at_a_workstation(desk):
    staff, made = desk
    ana = person("ana@example.com", first_name="Ana")
    address = f"/api/computers/{made['id']}/persons"
    assert staff.post(address, {"user": ana.user.pk}, content_type=JSON).status_code == 204
    assert staff.post(address, {"user": ana.user.pk}, content_type=JSON).status_code == 204
    assert staff.get(f"/api/computers/{made['id']}").json()["persons"] == [
        {"id": ana.user.pk, "name": "Ana", "email": "ana@example.com"}
    ]
    assert ana.post(address, {"user": ana.user.pk}, content_type=JSON).status_code == 404
    assert staff.post(address, {"user": "ana"}, content_type=JSON).status_code == 400
    assert staff.delete(f"{address}/{ana.user.pk}").status_code == 204
    assert staff.delete(f"{address}/{ana.user.pk}").status_code == 404
    Computer.objects.update(facts={})
    answer = staff.post(address, {"user": ana.user.pk}, content_type=JSON)
    assert answer.json() == {"error": "not_workstation"}


def test_a_workstation_checks_the_password_of_its_people_alone(desk):
    staff, made = desk
    ana = person("ana@example.com", first_name="Ana", last_name="Anić")
    token = made["token"]
    assert verified(token, account="ana@example.com", password=PASSWORD).status_code == 404
    Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    assert verified("wrong", account="ana@example.com", password=PASSWORD).status_code == 401
    assert verified(token, account="ana@example.com").status_code == 400
    wrong = verified(token, account="ana@example.com", password="wrong")
    assert wrong.json() == {"verified": False}
    assert Entry.objects.filter(kind="sign_in_failed").count() == 1
    right = verified(token, account="Ana@Example.com ", password=PASSWORD, sign_in=True)
    assert right.json() == {
        "verified": True,
        "account": "ana@example.com",
        "name": "Ana Anić",
        "second_factor": False,
        "workspace": False,
        "computers": False,
    }
    Manager.objects.create(computer=Computer.objects.get(), user=ana.user)
    assert verified(token, account="ana@example.com", password=PASSWORD).json()["computers"] is True
    Computer.objects.update(facts={})
    assert verified(token, account="ana@example.com", password=PASSWORD).status_code == 404


def test_a_second_factor_is_asked_at_a_sign_in_and_never_at_the_lock(desk):
    _, made = desk
    ana = person("ana@example.com")
    Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    with_authenticator(ana.user)
    token = made["token"]
    asked = verified(token, account="ana@example.com", password=PASSWORD, sign_in=True)
    assert asked.json() == {"verified": False, "second_factor": True}
    assert not Entry.objects.filter(kind="sign_in_failed").exists()
    wrong = verified(token, account="ana@example.com", password=PASSWORD, sign_in=True, otp="1")
    assert wrong.json() == {"verified": False, "second_factor": True}
    assert Entry.objects.filter(kind="sign_in_failed").count() == 1
    given = verified(
        token, account="ana@example.com", password=PASSWORD, sign_in=True, otp=otp(ana.user)
    )
    assert given.json()["verified"] is True and given.json()["second_factor"] is True
    lock = verified(token, account="ana@example.com", password=PASSWORD, sign_in=False)
    assert lock.json()["verified"] is True
    wrong = verified(token, account="ana@example.com", password="wrong", sign_in=True)
    assert wrong.json() == {"verified": False}


def test_a_code_signs_the_persons_browser_in_once(desk):
    _, made = desk
    ana = person("ana@example.com")
    Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    answer = verified(made["token"], account="ana@example.com", password=PASSWORD, code=True)
    code = answer.json()["code"]
    assert SeatCode.objects.get().digest != code

    browser = Client()
    landed = browser.get("/api/computers/seat/session", {"code": code, "next": "/mail"})
    assert (landed.status_code, landed["Location"]) == (303, "/mail")
    assert browser.get("/api/auth/session").json()["user"]["email"] == "ana@example.com"
    assert Entry.objects.filter(kind="signed_in", detail__way="workstation").exists()

    again = Client()
    landed = again.get("/api/computers/seat/session", {"code": code, "next": "//elsewhere"})
    assert (landed.status_code, landed["Location"]) == (303, "/")
    assert again.get("/api/auth/session").json()["user"] is None


def test_an_expired_code_or_one_of_someone_who_left_opens_nothing(desk):
    _, made = desk
    ana = person("ana@example.com")
    Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    first = verified(made["token"], account="ana@example.com", password=PASSWORD, code=True)
    SeatCode.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    second = verified(made["token"], account="ana@example.com", password=PASSWORD, code=True)
    assert SeatCode.objects.count() == 1
    Person.objects.all().delete()
    for code in (first.json()["code"], second.json()["code"]):
        browser = Client()
        browser.get("/api/computers/seat/session", {"code": code})
        assert browser.get("/api/auth/session").json()["user"] is None


def test_a_link_is_pinned_only_on_the_signed_in_workstation(desk, monkeypatch, settings):
    from apps.documents.launcher import added

    _, made = desk
    ana = person("ana@example.com")
    settings.WORKSPACE = ana.user.email
    member = Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    entry, _ = added(ana.user, "https://example.org", "Example", None)
    answer = verified(made["token"], account=ana.user.email, password=PASSWORD, code=True)
    assert answer.json()["workspace"] is True
    browser = Client()
    browser.get("/api/computers/seat/session", {"code": answer.json()["code"]})
    calls = []

    async def sent(computer, method, path, account, body):
        calls.append((computer.pk, method, path, account, body))
        return 204, "", b""

    monkeypatch.setattr("apps.computers.link.requested", sent)
    url = "/api/computers/seat/pin"
    assert browser.post(url, {"id": str(entry.pk)}, content_type=JSON).status_code == 200
    assert calls == [
        (
            member.computer_id,
            "POST",
            "/v1/seat/taskbar/link",
            ana.user.email,
            {"name": "Example", "target": "https://example.org"},
        )
    ]
    drawn = png(64)
    Node.objects.filter(pk=entry.pk).update(icon=store.put(io.BytesIO(drawn)))
    assert browser.post(url, {"id": str(entry.pk)}, content_type=JSON).status_code == 200
    assert calls[1][4]["icon"] == "data:image/png;base64," + base64.b64encode(drawn).decode()
    calls.pop()
    member.delete()
    assert browser.post(url, {"id": str(entry.pk)}, content_type=JSON).status_code == 403
    assert len(calls) == 1
