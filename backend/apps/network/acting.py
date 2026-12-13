"""The registry's actions on a site's network (D14): each changes the site's document as the
page does, and `sites.kept` saves it the one way every change takes."""

from .sites import Invalid, followed


def _at(items: list[dict], key: str, value: str) -> int | None:
    def plain(given) -> str:
        found = str(given).strip().lower()
        return found.replace("-", ":") if key == "mac" else found

    wanted = plain(value)
    return next((at for at, each in enumerate(items) if plain(each.get(key, "")) == wanted), None)


def _put(doc: dict, collection: str, key: str, item: dict, was: str | None, problem: str) -> None:
    """Puts the item in place of the one `was` names, or of the one keyed as it is, or adds it."""
    items = doc.setdefault(collection, [])
    old = item[key] if was is None else was
    at = _at(items, key, old)
    if at is None:
        if was is not None:
            raise Invalid(problem, was)
        items.append(item)
        return
    items[at] = item


def _removed(doc: dict, collection: str, key: str, value: str, problem: str) -> None:
    items = doc.get(collection) or []
    at = _at(items, key, value)
    if at is None:
        raise Invalid(problem, value)
    del items[at]


def publication(doc: dict, parameters: dict) -> None:
    given = parameters["publication"]
    item = {
        "name": given["name"],
        "kind": given.get("kind", "web"),
        "target": given["target"],
        "port": given["port"],
        "scheme": given.get("scheme", ""),
        "reach": given.get("reach", "both"),
        "no_chunk": given.get("no_chunk", False),
        "standby": given.get("standby", ""),
        "health": given.get("health", ""),
    }
    _put(doc, "services", "name", item, parameters.get("was"), "service_missing")


def publication_removed(doc: dict, parameters: dict) -> None:
    _removed(doc, "services", "name", parameters["name"], "service_missing")


def name(doc: dict, parameters: dict) -> None:
    given = parameters["record"]
    item = {"name": given["name"], "address": given["address"]}
    _put(doc, "names", "name", item, parameters.get("was"), "record_missing")


def name_removed(doc: dict, parameters: dict) -> None:
    _removed(doc, "names", "name", parameters["name"], "record_missing")


def device(doc: dict, parameters: dict) -> None:
    """A device, by its MAC or the one `was` gives; renamed, what pointed at it by its name
    follows. A guest's device keeps the guest's name, whatever is given."""
    given = parameters["device"]
    item = {
        "name": given["name"],
        "title": given.get("title", ""),
        "mac": given["mac"],
        "segment": given["segment"],
        "address": given.get("address", ""),
        "everywhere": given.get("everywhere", False),
    }
    devices = doc.setdefault("devices", [])
    at = _at(devices, "mac", parameters.get("was") or item["mac"])
    old = devices[at] if at is not None else None
    if old is not None and old.get("guest"):
        item["guest"] = True
    _put(doc, "devices", "mac", item, parameters.get("was"), "device_missing")
    if old is not None and str(old.get("name", "")).lower() != item["name"].lower():
        followed(doc, str(old.get("name", "")).lower(), item["name"].lower())


def device_removed(doc: dict, parameters: dict) -> None:
    _removed(doc, "devices", "mac", parameters["mac"], "device_missing")
