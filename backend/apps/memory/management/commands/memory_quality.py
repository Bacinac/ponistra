import json

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.memory.maintenance import inspect_records


class Command(BaseCommand):
    help = "Count incomplete, expired and duplicate records. Apply safe changes on request."

    def add_arguments(self, parser):
        parser.add_argument("--owner", default=settings.WORKSPACE)
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, owner, apply, **options):
        user = get_user_model().objects.filter(email__iexact=owner, is_active=True).first()
        if not user:
            raise CommandError("No active owner")
        return json.dumps(inspect_records(user.pk, apply=apply), sort_keys=True)
