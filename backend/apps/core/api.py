import inspect
import json
import uuid
from datetime import timedelta
from functools import wraps

from asgiref.sync import sync_to_async
from django.http import JsonResponse
from django.middleware.csrf import CsrfViewMiddleware
from django.utils.log import log_response

from apps.users.sessions import CONFIRMED, CONFIRMED_FOR, DUE, fresh

from .asyncdb import released

_csrf = CsrfViewMiddleware(lambda request: None)


class Refused(Exception):
    def __init__(self, status: int, error: str):
        super().__init__(error)
        self.status = status
        self.error = error


def _refused(request, refused: Refused) -> JsonResponse:
    """The refusal as JSON, logged with its reason, which Django's own line for a 4xx leaves out."""
    response = JsonResponse({"error": refused.error}, status=refused.status)
    log_response(
        "%s: %s (%s)",
        response.reason_phrase,
        request.path,
        refused.error,
        response=response,
        request=request,
    )
    return response


def _bearer(request) -> str:
    scheme, _, secret = request.headers.get("Authorization", "").partition(" ")
    return secret.strip() if scheme.lower() == "bearer" else ""


def _held(secret: str):
    # app_passwords' own views are made with this decorator.
    from apps.users.app_passwords import holder

    return holder(secret) if secret else None


def api(
    *methods: str,
    signed_in: bool = True,
    due: bool = False,
    device: bool = False,
    confirmed: tuple[str, ...] = (),
    confirmed_for: timedelta = CONFIRMED_FOR,
    visitors: bool = False,
):
    """A JSON view, for a signed-in user unless told otherwise, and one who still has to add the
    passkey or second factor the policy holds them to only where `due` says so: wrong method, no
    session and Refused all answer as JSON instead of Django's HTML error pages. Where `device`
    says so, the phone's own app signs in too, with an app password as its bearer token (D26), and
    the view finds it in `request.device`, None for a browser's session. The methods `confirmed`
    names wait until the user has shown who they are within `confirmed_for` (D33). Someone
    visiting from outside (D39) reaches only the views `visitors` opens to them."""

    def signed(request, secret: str, held) -> JsonResponse | None:
        """The device's user in place of the session's, or the session's own CSRF check, which a
        bearer token has no need of: no browser sends one by itself."""
        request.device = held
        if held is not None:
            request.user = held.user
            return None
        if secret:
            return JsonResponse({"error": "not_signed_in"}, status=401)
        return _csrf.process_view(request, None, (), {})

    def refusal(request, user, owed: str | None, since: str | None) -> JsonResponse | None:
        if request.method not in methods:
            return JsonResponse({"error": "method_not_allowed"}, status=405)
        if signed_in and not user.is_authenticated:
            return JsonResponse({"error": "not_signed_in"}, status=401)
        if signed_in and user.visitor and not visitors:
            return JsonResponse({"error": "visitors_not_allowed"}, status=403)
        if signed_in and owed and not due:
            return JsonResponse({"error": f"{owed}_required"}, status=403)
        if request.method in confirmed and not fresh(since, confirmed_for):
            return JsonResponse({"error": "confirm_required"}, status=403)
        return None

    def decorate(view):
        # A view that waits on another server is a coroutine: Django runs each request's
        # synchronous view on a thread of its own, which such a wait would hold, with the
        # thread's database connection, for as long as the other server takes.
        if inspect.iscoroutinefunction(view):

            @wraps(view)
            async def waiting(request, *args, **kwargs):
                request.user = await request.auser()
                owed = await request.session.aget(DUE)
                since = await request.session.aget(CONFIRMED)
                if device:
                    secret = _bearer(request)
                    held = await sync_to_async(_held)(secret) if secret else None
                    if refused := signed(request, secret, held):
                        return refused
                if refused := refusal(request, request.user, owed, since):
                    return refused
                # Held while the view waits on another server, a few connections are all the pool.
                await sync_to_async(released)()
                try:
                    return await view(request, *args, **kwargs)
                except Refused as refused:
                    return _refused(request, refused)

            if device:
                waiting.csrf_exempt = True
            return waiting

        @wraps(view)
        def wrapper(request, *args, **kwargs):
            owed = request.session.get(DUE)
            since = request.session.get(CONFIRMED)
            if device:
                secret = _bearer(request)
                if refused := signed(request, secret, _held(secret)):
                    return refused
            if refused := refusal(request, request.user, owed, since):
                return refused
            try:
                return view(request, *args, **kwargs)
            except Refused as refused:
                return _refused(request, refused)

        if device:
            wrapper.csrf_exempt = True
        return wrapper

    return decorate


def body(request) -> dict:
    try:
        data = json.loads(request.body or b"{}")
    except ValueError:
        raise Refused(400, "invalid_json") from None
    if not isinstance(data, dict):
        raise Refused(400, "invalid_json")
    return data


def optional_id(value) -> uuid.UUID | None:
    if value in (None, ""):
        return None
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise Refused(400, "invalid_id") from None
