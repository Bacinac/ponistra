from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.core.api import Refused
from apps.memory.scopes import bind


class Command(BaseCommand):
    help = "Bind a project's installation to a managed computer or one of its guests."

    def add_arguments(self, parser):
        from uuid import UUID

        parser.add_argument("project")
        parser.add_argument("computer", type=UUID)
        parser.add_argument("purpose", choices=["development", "production", "standby", "test"])
        parser.add_argument("--guest", default="")
        parser.add_argument("--owner", default=settings.WORKSPACE)

    def handle(self, *args, project, computer, purpose, guest, owner, **options):
        user = get_user_model().objects.filter(email__iexact=owner, is_active=True).first()
        if not user:
            raise CommandError("No active owner")
        try:
            binding = bind(user, project, computer, purpose, guest)
        except Refused as exc:
            raise CommandError(exc.error) from exc
        return f"{binding.key} -> {binding.host.key}"
