"""One ask of a watched address: None when it answered as expected, else the error and its
detail."""

import asyncio
import re
import socket
import ssl
from urllib.parse import SplitResult, urlsplit

import httpx2

from .models import Watch

# How much of an answer is searched for the word.
READ = 1024 * 1024

type Failure = tuple[str, str]


def parsed(target: str) -> SplitResult | None:
    """The target in its parts, None where it is no address that can be asked."""
    try:
        parts = urlsplit(target)
        port = parts.port
    except ValueError:
        return None
    if not parts.hostname or re.search(r"\s", target) or "@" in parts.netloc:
        return None
    if parts.scheme == "tcp":
        return parts if port and not (parts.path or parts.query or parts.fragment) else None
    return parts if parts.scheme in ("http", "https") else None


def _causes(error: BaseException | None):
    while error is not None:
        yield error
        error = error.__cause__ or error.__context__


def _named(error: Exception) -> Failure:
    for each in _causes(error):
        if isinstance(each, ssl.SSLCertVerificationError):
            return "certificate", each.verify_message
        if isinstance(each, socket.gaierror):
            return "name", ""
        if isinstance(each, ConnectionRefusedError):
            return "refused", ""
        if isinstance(each, (TimeoutError, httpx2.TimeoutException)):
            return "timeout", ""
    # The client's own error is often empty; what it came of says more.
    deepest = [*_causes(error)][-1]
    return "connection", str(deepest) or type(deepest).__name__


async def _tcp(host: str, port: int) -> None:
    _, writer = await asyncio.open_connection(host, port)
    writer.close()


async def _http(watch: Watch) -> Failure | None:
    async with (
        httpx2.AsyncClient(
            timeout=None,
            verify=watch.verified,
            trust_env=False,
            # A redirect is followed to its end unless it is itself what is expected.
            follow_redirects=not 300 <= watch.status < 400,
            headers={"User-Agent": "Ponistra"},
        ) as client,
        client.stream("GET", watch.target) as answer,
    ):
        if answer.status_code != watch.status:
            return "status", str(answer.status_code)
        if not watch.word:
            return None
        held = bytearray()
        async for chunk in answer.aiter_bytes():
            held += chunk
            if len(held) >= READ:
                break
        encoding = answer.charset_encoding or "utf-8"
        try:
            page = held.decode(encoding, "replace")
        except LookupError:
            page = held.decode("utf-8", "replace")
        return None if watch.word in page else ("word", watch.word)


async def asked(watch: Watch) -> Failure | None:
    parts = parsed(watch.target)
    if parts is None:
        return "connection", watch.target
    try:
        async with asyncio.timeout(watch.timeout):
            if parts.scheme == "tcp":
                await _tcp(parts.hostname, parts.port)
                return None
            return await _http(watch)
    except (httpx2.HTTPError, httpx2.InvalidURL, OSError, UnicodeError) as error:
        return _named(error)
