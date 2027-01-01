from datetime import timedelta

import pytest
from django.test import Client
from django.utils import timezone

from apps.access.tests.test_access import person
from apps.computers.models import Computer, Person, SeatApproval, SeatCode
from apps.computers.tests.test_computers import DESKTOP, administrator, enrolled
from apps.computers.tests.test_persons import PASSWORD, verified, with_authenticator
from apps.users.models import Policy
from apps.users.tests.test_passkeys import PRESENT, Device, add, post

pytestmark = pytest.mark.django_db


@pytest.fixture
def seat():
    Policy.objects.create(passkeys=Policy.Passkeys.NOBODY, second_factor=True)
    made = enrolled(administrator())
    Computer.objects.update(facts=DESKTOP)
    ana = person("ana@example.com")
    device = Device()
    assert add(ana, device).status_code == 201
    Person.objects.create(computer=Computer.objects.get(), user=ana.user)
    return device, dict(
        token=made["token"], account=ana.user.email, password=PASSWORD, sign_in=True
    )


def begin(given):
    answer = verified(**given).json()
    assert not answer["verified"] and answer["second_factor"] and not answer["otp"]
    pending = answer["passkey"]
    return "/api/computers/seat/approve/" + pending["reference"], pending["secret"]


def test_passkey_approves_only_this_attempt_once(seat):
    device, given = seat
    phone = Client()
    path, secret = begin(given)
    assert phone.get(path).json() == {"computer": Computer.objects.get().name}
    assert verified(**given, approval=secret).json()["approval_status"] == "pending"
    assert not SeatCode.objects.exists()
    options = post(phone, path + "/options").json()
    assert options["userVerification"] == "required"
    answer = {"credential": device.get(options)}
    assert post(Client(), path, answer).status_code == 400
    assert post(phone, path, answer).status_code == 204
    assert post(phone, path, answer).status_code == 400
    assert phone.get("/api/auth/session").json()["user"] is None
    assert verified(**given, approval=path.split("/")[-1]).json()["approval_status"] == "expired"
    assert verified(**(given | {"password": "no"}), approval=secret).json() == {"verified": False}
    accepted = verified(**given, approval=secret, code=True).json()
    assert accepted["verified"] and accepted["second_factor"] and accepted["code"]
    assert verified(**given, approval=secret).json()["approval_status"] == "expired"
    assert SeatCode.objects.count() == 1


def test_other_key_missing_user_verification_and_replaced_request_are_refused(seat):
    device, given = seat
    other = Device()
    assert add(person("other@example.com"), other).status_code == 201
    browser = Client()
    path, secret = begin(given)
    options = post(browser, path + "/options").json()
    assert post(browser, path, {"credential": other.get(options)}).status_code == 400
    options = post(browser, path + "/options").json()
    assert (
        post(browser, path, {"credential": device.get(options, flags=PRESENT)}).status_code == 400
    )
    options = post(browser, path + "/options").json()
    new_path, _ = begin(given)
    answer = {"credential": device.get(options)}
    assert post(browser, path, answer).status_code == 400
    assert post(browser, new_path, answer).status_code == 400
    assert verified(**given, approval=secret).json()["approval_status"] == "expired"
    assert not SeatApproval.objects.get().approved_by_id


def test_expiry_and_workstation_membership(seat):
    device, given = seat
    browser = Client()
    path, secret = begin(given)
    options = post(browser, path + "/options").json()
    SeatApproval.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert post(browser, path, {"credential": device.get(options)}).status_code == 400
    assert verified(**given, approval=secret).json()["approval_status"] == "expired"
    path, secret = begin(given)
    Person.objects.all().delete()
    assert browser.get(path).status_code == 400
    assert verified(**given, approval=secret).status_code == 404


def test_authenticator_remains_available_and_lock_never_starts_approval(seat):
    _, given = seat
    with_authenticator(Person.objects.get().user)
    assert verified(**(given | {"sign_in": False})).json()["verified"]
    assert not SeatApproval.objects.exists()
    asked = verified(**given).json()
    assert asked["otp"] and asked["passkey"]
