from django.apps import AppConfig


class HealthConfig(AppConfig):
    name = "apps.health"

    def ready(self) -> None:
        from apps.core.asyncdb import database

        from . import faults, watch

        faults.source(
            "health", database(watch.read, own_thread=True), watch.WORDS, every=watch.EVERY
        )
