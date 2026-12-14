"""The devices of the installation's site networks, one list for every module that looks for
something among them: Files for its places and connections, printing for its printers."""

from dataclasses import dataclass

from apps.core.asyncdb import database

from .models import Site


@dataclass(frozen=True)
class Device:
    site: int
    site_name: str
    revision: int
    mac: str
    name: str
    title: str
    address: str

    def shown(self) -> dict:
        return {
            "site": {"id": self.site, "name": self.site_name},
            "mac": self.mac,
            "name": self.name,
            "title": self.title,
        }


@database
def known() -> list[Device]:
    """Every device of every site's network, in the order the sites are named."""
    return [
        Device(
            site.pk,
            site.name,
            site.revision,
            str(each.get("mac", "")),
            str(each.get("name", "")),
            str(each.get("title", "")),
            str(each.get("address", "")),
        )
        for site in Site.objects.order_by("name")
        for each in site.model.get("devices") or []
        if isinstance(each, dict)
    ]
