from django.apps import AppConfig


class NetworkConfig(AppConfig):
    name = "apps.network"

    def ready(self) -> None:
        from apps.health import faults

        from . import equipment

        faults.source(equipment.SOURCE, equipment.faults, equipment.WORDS)
