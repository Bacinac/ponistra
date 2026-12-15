from django.apps import AppConfig


class NetworkConfig(AppConfig):
    name = "apps.network"

    def ready(self) -> None:
        from apps.health import faults

        from . import equipment, expiry, printers

        faults.source(equipment.SOURCE, equipment.faults, equipment.WORDS)
        faults.source(printers.SOURCE, printers.faults, printers.WORDS)
        faults.source(expiry.SOURCE, expiry.faults, expiry.WORDS, every=expiry.EVERY)
