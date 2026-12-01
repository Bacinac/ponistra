from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.computers.views import made


class Command(BaseCommand):
    help = (
        "Prints a fresh one-time code that enrols a machine, made as the installation's first "
        "administrator; the agent runs it in the guest that holds this Ponistra."
    )

    def handle(self, *args, **options):
        administrator = (
            get_user_model()
            .objects.filter(is_staff=True, is_active=True)
            .order_by("date_joined", "pk")
            .first()
        )
        if administrator is None:
            raise CommandError(
                "no administrator yet: open the address and enter the setup code first"
            )
        self.stdout.write(made(administrator)["code"])
