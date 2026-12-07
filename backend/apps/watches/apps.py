from django.apps import AppConfig


class WatchesConfig(AppConfig):
    name = "apps.watches"

    def ready(self) -> None:
        from apps.health import faults

        from . import wrong

        faults.source(wrong.SOURCE, wrong.read, wrong.WORDS)
