import base64
import json
import re

import pytest
from django.test import Client

from apps.access.tests.test_access import JSON
from apps.computers import install, remote_boot, remote_install
from apps.computers.tests.test_computers import administrator
from apps.computers.tests.test_install import ANSWERS


@pytest.mark.django_db
def test_remote_install_requires_an_exact_trial_then_consumes_the_grant(settings, monkeypatch):
    settings.PUBLIC_URL = "https://ponistra.example.com"
    monkeypatch.setattr(install, "published_sticks", lambda: {"network": {"size": 1}})
    staff = administrator()
    network = "192.0.2.3/24 gateway 192.0.2.1 dns 192.0.2.1 mac 02:00:00:00:00:01"
    given = dict(
        ANSWERS,
        role="server",
        serial="SSD123",
        wifi="",
        wifi_password="",
        network=network,
        ssh_key=ANSWERS["ssh_key"][:1],
    )
    url = "/api/computers/install"
    conf = staff.post(url, given, content_type=JSON).json()["conf"]

    def prepare(text):
        return staff.post(url + "/remote", {"conf": text}, content_type=JSON)

    assert prepare(conf.replace("serial:SSD123", "auto")).status_code == 400
    result = prepare(conf)
    assert result.status_code == 200, result.json()
    script = result.json()["script"]
    compile(script, "remote-boot", "exec")
    encoded = re.search(r'b64decode\("([A-Za-z0-9+/=]+)"\)', script)[1]
    bundle = json.loads(base64.b64decode(encoded))
    assert bundle["conf"] == conf
    assert "Gateway=192.0.2.1" in remote_boot.network(network)
    guest = Client(enforce_csrf_checks=True)

    def confirm(step, image="0", checksum=None):
        return guest.post(
            url + "/ready",
            {
                "step": step,
                "grant": bundle["grant"],
                "checksum": checksum or remote_install.digest(conf),
                "image": "sha256:" + image * 64,
                "nonce": "1" * 64,
            },
            content_type=JSON,
        )

    assert confirm("check-trial").status_code == 200
    assert confirm("check-install").status_code == 409
    assert confirm("install").status_code == 409
    assert confirm("trial", checksum="modified").status_code == 409
    assert confirm("trial").json()["nonce"] == "1" * 64
    assert confirm("check-install").status_code == 200
    assert confirm("install", image="f").status_code == 409
    assert confirm("install").status_code == 200
    assert confirm("install").status_code == 409
