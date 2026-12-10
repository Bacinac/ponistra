import io

import pytest
from asgiref.sync import async_to_sync

from apps.blobs import store
from apps.core.api import Refused
from apps.files import single
from apps.locations.tests.test_locations import added, names, on_server, post, put

pytestmark = pytest.mark.django_db


def test_an_attachment_lands_as_a_new_file_in_folders_made_for_it_and_never_replaces(api, spot):
    location = added(api, spot)
    key = f"location:{location['id']}"
    post(api, f"/api/locations/{location['id']}/folder", {"path": "", "name": "_inbox"})
    put(api, location, "_inbox", "ponuda.xlsx", b"stara")
    blob = store.put(io.BytesIO(b"nova"))

    first = async_to_sync(single.saved)(api.user, key, "_inbox", "ponuda.xlsx", blob)
    assert first == {"place": key, "path": "_inbox/ponuda (2).xlsx", "name": "ponuda (2).xlsx"}
    made = async_to_sync(single.saved)(api.user, key, "_inbox/Kupac/2026", "ponuda.xlsx", blob)
    assert made["path"] == "_inbox/Kupac/2026/ponuda.xlsx"
    assert names(api, location, "_inbox") == ["Kupac", "ponuda (2).xlsx", "ponuda.xlsx"]
    assert on_server(lambda server: server.whole("_inbox/ponuda.xlsx", 64), spot) == b"stara"

    with pytest.raises(Refused, match="invalid_folder"):
        async_to_sync(single.saved)(api.user, key, "_inbox/ponuda.xlsx", "x.txt", blob)

    name, read = async_to_sync(single.taken)(api.user, key, made["path"], "http://testserver/")
    assert (name, read.pk) == ("ponuda.xlsx", blob.pk)
    with pytest.raises(Refused, match="not_a_file"):
        async_to_sync(single.taken)(api.user, key, "_inbox", "http://testserver/")
