import pytest
from asgiref.sync import async_to_sync, sync_to_async
from django.contrib.auth.models import AnonymousUser
from django.contrib.sessions.backends.db import SessionStore
from django.db import connection, transaction
from django.http import JsonResponse

from apps.core.api import api
from apps.core.asyncdb import released


@pytest.mark.django_db(transaction=True)
def test_a_thread_gives_its_connection_back_before_it_waits():
    connection.ensure_connection()
    released()
    assert connection.connection is None


@pytest.mark.django_db(transaction=True)
def test_a_transaction_keeps_its_connection():
    with transaction.atomic():
        connection.ensure_connection()
        held = connection.connection
        released()
        assert connection.connection is held


@pytest.mark.django_db(transaction=True)
def test_a_view_that_waits_on_another_server_starts_without_a_connection(rf):
    @api("GET", signed_in=False)
    async def waiting(request):
        return JsonResponse({"held": await sync_to_async(lambda: bool(connection.connection))()})

    async def user():
        return AnonymousUser()

    request = rf.get("/")
    request.session = SessionStore()
    request.auser = user
    connection.ensure_connection()
    assert async_to_sync(waiting)(request).content == b'{"held": false}'
