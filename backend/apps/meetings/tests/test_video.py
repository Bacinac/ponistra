from io import BytesIO

import httpx2
import pytest
from PIL import Image

from apps.meetings import video

pytestmark = pytest.mark.django_db
PATH = "/api/meetings/camera"


def picture(size=256):
    stream = BytesIO()
    Image.new("RGB", (size, size), "red").save(stream, "JPEG")
    return stream.getvalue()


def test_only_members_of_an_enabled_installation_can_send_images(client, owner, settings):
    settings.CAMERA_GPU = False
    assert client.get(PATH).status_code == 401
    client.force_login(owner)
    assert client.get(PATH).json() == {"gpu": None}
    assert client.post(PATH, picture(), content_type="image/jpeg").status_code == 503


def test_a_camera_sends_only_one_small_image_and_gets_a_private_mask(
    client, owner, settings, monkeypatch
):
    settings.CAMERA_GPU = True
    client.force_login(owner)
    sent = []

    async def process(rgb):
        if rgb is None:
            return httpx2.Response(200, text="Arc")
        sent.append(rgb)
        return httpx2.Response(200, content=bytes(256 * 256), headers={"X-Compute-Ms": "3.2"})

    monkeypatch.setattr(video, "_processed", process)
    assert client.get(PATH).json() == {"gpu": "Arc"}
    for invalid in [b"raw", picture(512), picture() + bytes(video.MAX_JPEG)]:
        assert client.post(PATH, invalid, content_type="image/jpeg").status_code == 400
    reply = client.post(PATH, picture(), content_type="image/jpeg")
    assert [len(frame) for frame in sent] == [256 * 256 * 3]
    assert reply.content == bytes(256 * 256)
    assert reply["Cache-Control"] == "no-store"
    assert reply["X-Compute-Ms"] == "3.2"


def test_gpu_errors_do_not_return_a_substitute_mask(client, owner, settings, monkeypatch):
    settings.CAMERA_GPU = True
    client.force_login(owner)

    async def down(rgb):
        raise httpx2.ConnectError("offline")

    monkeypatch.setattr(video, "_processed", down)
    assert client.post(PATH, picture(), content_type="image/jpeg").status_code == 503
    assert client.get(PATH).status_code == 503


@pytest.mark.parametrize("guest", [False, True])
def test_camera_grants_are_send_only_and_never_let_another_browser_watch(
    settings, monkeypatch, guest
):
    import jwt

    settings.CAMERA_GPU = True
    posted = {}

    def record(self, url, *, json):
        posted.update(json)
        return httpx2.Response(204, request=httpx2.Request("POST", url))

    def decoded(token):
        return jwt.decode(token, settings.LIVEKIT_SECRET, algorithms=["HS256"])

    monkeypatch.setattr(httpx2.Client, "post", record)
    identity = "guest1.test" if guest else "1.test"
    result = video.admission("meeting", identity, "Ana", guest=guest)
    normal = decoded(result["token"])
    sender = decoded(result["camera"])
    listener = decoded(posted["input"])
    publisher = decoded(posted["output"])
    assert sender["sub"] == normal["sub"] == identity
    assert publisher["sub"] == listener["sub"] == "gallery"
    assert normal["video"]["room"] == publisher["video"]["room"] == "meeting"
    assert sender["video"]["room"] == listener["video"]["room"] == "cameras-meeting"
    assert sender["video"]["canPublishSources"] == ["camera"]
    assert sender["video"]["canSubscribe"] is False
    assert sender["video"]["canPublishData"] is False
    assert listener["video"]["canPublish"] is False
    assert listener["video"]["canSubscribe"] is True
    assert publisher["video"]["canUpdateOwnMetadata"] is True
    assert set(result) == {"token", "camera"}


def test_missing_bridge_does_not_issue_a_camera_key(settings, monkeypatch):
    settings.CAMERA_GPU = True

    def missing(self, *args, **kwargs):
        raise httpx2.ConnectError("unavailable")

    monkeypatch.setattr(httpx2.Client, "post", missing)
    with pytest.raises(video.Refused):
        video.admission("meeting", "1.test", "Ana")
