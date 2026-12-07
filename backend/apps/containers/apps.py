from django.apps import AppConfig


class ContainersConfig(AppConfig):
    name = "apps.containers"

    def ready(self) -> None:
        from apps.health.faults import source

        from . import faults

        source(faults.SOURCE, faults.read, faults.WORDS)
