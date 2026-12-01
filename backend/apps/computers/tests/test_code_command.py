from datetime import timedelta
from io import StringIO

import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone

from apps.access.tests.test_access import person
from apps.computers import machine
from apps.computers.models import Code
from apps.computers.views import LIFETIME

pytestmark = pytest.mark.django_db


def printed() -> str:
    out = StringIO()
    call_command("computer_code", stdout=out)
    return out.getvalue()


def test_the_code_is_printed_alone_and_made_as_the_first_administrator():
    first = person("prvi@example.com", is_staff=True).user
    later = person("drugi@example.com", is_staff=True).user
    later.date_joined = first.date_joined - timedelta(days=1)
    later.is_active = False
    later.save()
    person("ana@example.com")
    code = printed().strip()
    found = Code.objects.get()
    assert found.digest == machine.code_digest(code) and found.made_by == first
    assert found.expires_at - timezone.now() == pytest.approx(LIFETIME, abs=timedelta(minutes=1))


def test_without_an_administrator_it_says_to_claim_the_installation_first():
    person("ana@example.com")
    with pytest.raises(CommandError, match="no administrator yet"):
        printed()
    assert not Code.objects.exists()
