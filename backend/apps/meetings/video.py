"""The optional, installation-local background segmenter. Never store pictures or masks."""

from io import BytesIO
from logging import getLogger

import httpx2
from django.conf import settings
from django.http import HttpResponse, JsonResponse
from PIL import Image

from apps.core.api import Refused, api, body
from apps.core.views import admitted

from . import livekit

log = getLogger(__name__)
SIDE = 256
MAX_JPEG = 128 * 1024
SERVICE = "http://camera:8080/"
BRIDGE = "http://bridge:8081/rooms/"


def admission(room: str, identity: str, name: str, *, guest: bool = False) -> dict:
    answer = {"token": livekit.joining(room, identity, name, guest)}
    if not settings.CAMERA_GPU:
        return answer
    cameras = f"cameras-{room}"
    try:
        with httpx2.Client(timeout=12, trust_env=False) as client:
            response = client.post(
                BRIDGE + room,
                json={
                    "url": livekit.address(),
                    "input": livekit.video_key(cameras, "gallery", "", publish=False),
                    "output": livekit.video_key(room, "gallery", "", publish=True),
                },
            )
            response.raise_for_status()
    except httpx2.HTTPError as error:
        log.warning("Video bridge unavailable: %s", type(error).__name__)
        raise Refused(503, "camera_unavailable") from error
    answer["camera"] = livekit.video_key(cameras, identity, name, publish=True)
    return answer


def _rgb(request):
    if request.content_type != "image/jpeg" or len(request.body) > MAX_JPEG:
        raise Refused(400, "bad_frame")
    try:
        with Image.open(BytesIO(request.body), formats=["JPEG"]) as image:
            if image.size != (SIDE, SIDE):
                raise Refused(400, "bad_frame")
            return image.convert("RGB").tobytes()
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise Refused(400, "bad_frame") from error


async def _processed(frame):
    async with httpx2.AsyncClient(timeout=2, trust_env=False) as client:
        response = await (
            client.get(SERVICE) if frame is None else client.post(SERVICE, content=frame)
        )
        response.raise_for_status()
        return response


@api("GET", "POST")
async def camera(request):
    status = request.method == "GET"
    if not settings.CAMERA_GPU:
        if status:
            return JsonResponse({"gpu": None})
        raise Refused(503, "camera_unavailable")
    if not admitted(f"camera:{request.user.pk}", 36, 1):
        raise Refused(429, "too_many_frames")
    try:
        response = await _processed(None if status else _rgb(request))
    except httpx2.HTTPError as error:
        log.warning("Camera GPU unavailable: %s", type(error).__name__)
        raise Refused(503, "camera_unavailable") from error
    if status:
        return JsonResponse({"gpu": response.text[:128]})
    if len(response.content) != SIDE * SIDE:
        raise Refused(502, "bad_mask")
    answer = HttpResponse(
        response.content,
        content_type="application/octet-stream",
        headers={"Cache-Control": "no-store", "X-Compute-Ms": response.headers["X-Compute-Ms"]},
    )
    if load := response.headers.get("X-Compute-Percent"):
        answer["X-Compute-Percent"] = load
    return answer


@api("POST")
def report(request):
    if not admitted(f"camera-report:{request.user.pk}", 12, 60):
        raise Refused(429, "too_many_reports")
    data = body(request)
    if data.get("event") not in ("failed", "slow", "recovered"):
        raise Refused(400, "bad_event")
    log.warning(
        "Camera %s for %s: %s",
        data["event"],
        request.user.pk,
        {key: str(data.get(key, ""))[:100] for key in ("engine", "ms", "reason")},
    )
    return JsonResponse({})
