import asyncio
import json
import uuid

import pytest
from asgiref.sync import async_to_sync

from apps.computers.models import Computer, Manager
from apps.containers import doors, stacks
from apps.locations import guests
from apps.network.models import Site
from apps.users.models import User

pytestmark = pytest.mark.django_db


def test_a_container_opens_each_port_once_and_never_one_only_its_host_reaches():
    found = {
        "Ports": [
            {"IP": "0.0.0.0", "PrivatePort": 80, "PublicPort": 8080, "Type": "tcp"},
            {"IP": "::", "PrivatePort": 80, "PublicPort": 8080, "Type": "tcp"},
            {"IP": "127.0.0.1", "PrivatePort": 5432, "PublicPort": 5432, "Type": "tcp"},
            {"IP": "10.0.0.5", "PrivatePort": 53, "PublicPort": 53, "Type": "udp"},
            {"PrivatePort": 9000, "Type": "tcp"},
        ]
    }
    assert stacks._container(found)["opened"] == [
        {"port": 53, "protocol": "udp", "bound": "10.0.0.5"},
        {"port": 8080, "protocol": "tcp", "bound": ""},
    ]


def test_a_containers_record_opens_the_ports_its_list_does():
    found = {
        "NetworkSettings": {
            "Ports": {
                "80/tcp": [{"HostIp": "0.0.0.0", "HostPort": "8080"}],
                "443/tcp": None,
                "5432/tcp": [{"HostIp": "127.0.0.1", "HostPort": "5432"}],
            }
        }
    }
    assert stacks.detailed("a", found)["opened"] == [{"port": 8080, "protocol": "tcp", "bound": ""}]


def test_a_guests_port_is_its_address_with_the_names_the_site_publishes_it_by(monkeypatch):
    user = User.objects.create_user("ivo@example.com", "Kamen-Most-Rijeka-71")
    machine = Computer.objects.create(name="ured", token=uuid.uuid4().hex * 2)
    Manager.objects.create(computer=machine, user=user)
    Site.objects.create(
        name="ured",
        model={
            "machines": [{"computer": str(machine.pk), "priority": 100}],
            "devices": [{"name": "web", "address": "192.168.1.30"}],
            "services": [
                {"name": "app.example.com", "target": "web", "port": 8080, "scheme": "https"},
                {"name": "old.example.com", "target": "192.168.1.30", "port": 8080},
                {"name": "else.example.com", "target": "192.168.1.31", "port": 9000},
            ],
        },
    )
    asked = []

    async def requested(computer, method, path, account, body=None):
        await asyncio.sleep(0)
        asked.append((method, path, account))
        guest = {
            "name": "web",
            "addresses": [
                {"interface": "docker0", "address": "172.17.0.1/16"},
                {"interface": "eth0", "address": "192.168.1.30/24"},
                {"interface": "eth0", "address": "fd00::30/64"},
            ],
        }
        return 200, "application/json", json.dumps(guest).encode()

    monkeypatch.setattr(guests.link, "requested", requested)
    opened = async_to_sync(doors.of_guest)(user, str(machine.pk), "web")
    container = {
        "name": "web-app-1",
        "opened": [
            {"port": 8080, "protocol": "tcp", "bound": ""},
            {"port": 9000, "protocol": "tcp", "bound": ""},
            {"port": 53, "protocol": "udp", "bound": "10.0.0.5"},
        ],
    }
    assert asked == [("GET", "/v1/guests/web", "ivo@example.com")]
    assert opened(container)["doors"] == [
        {
            "address": "192.168.1.30",
            "port": 8080,
            "protocol": "tcp",
            "published": ["app.example.com", "old.example.com"],
            "scheme": "https",
        },
        {
            "address": "192.168.1.30",
            "port": 9000,
            "protocol": "tcp",
            "published": [],
            "scheme": "",
        },
        {"address": "10.0.0.5", "port": 53, "protocol": "udp", "published": [], "scheme": ""},
    ]


def test_a_guest_whose_machine_is_away_and_has_no_site_keeps_its_ports_without_an_address(
    monkeypatch,
):
    user = User.objects.create_user("ivo@example.com", "Kamen-Most-Rijeka-71")
    machine = Computer.objects.create(name="ured", token=uuid.uuid4().hex * 2)
    Manager.objects.create(computer=machine, user=user)

    async def requested(computer, method, path, account, body=None):
        await asyncio.sleep(0)
        return 503, "application/json", b'{"error": "computer_offline"}'

    monkeypatch.setattr(guests.link, "requested", requested)
    opened = async_to_sync(doors.of_guest)(user, str(machine.pk), "web")
    assert opened({"opened": [{"port": 80, "protocol": "tcp", "bound": ""}]})["doors"] == [
        {"address": "", "port": 80, "protocol": "tcp", "published": [], "scheme": ""}
    ]
