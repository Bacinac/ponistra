"""An item's address as the interface writes it, `/<page>/<compact id>`, as
frontend/src/address.ts reads it."""

import uuid

from django.conf import settings

DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
PAGES = {"folder": "f", "document": "d", "file": "p"}


def compact(id: uuid.UUID) -> str:
    """The id as an address writes it: 22 base62 digits."""
    value, digits = id.int, ""
    for _ in range(22):
        value, digit = divmod(value, 62)
        digits = DIGITS[digit] + digits
    return digits


def expanded(digits: str) -> uuid.UUID | None:
    value = 0
    for digit in digits:
        value = value * 62 + DIGITS.index(digit)
    return uuid.UUID(int=value) if value >> 128 == 0 else None


def path(kind: str, id: uuid.UUID) -> str:
    """Where this installation's interface opens a folder, document or file."""
    return f"/{PAGES[kind]}/{compact(id)}"


def url_of(kind: str, id: uuid.UUID, href: str | None = None) -> str | None:
    """Where the user opens the item: a link at its own address."""
    return href if kind == "link" else f"{settings.PUBLIC_URL}{path(kind, id)}"
