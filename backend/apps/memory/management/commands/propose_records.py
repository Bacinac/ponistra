import json
import sys

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.core.api import Refused
from apps.memory.proposing import proposed_together


class Command(BaseCommand):
    help = (
        "Proposes many records of the agent's memory at once, from JSON {by, groups: [{title, "
        "reason, action, records: [...]}]}, each record entered as memory_write enters one; the "
        "owner accepts or rejects them on the Memory tab, a group at a time."
    )

    def add_arguments(self, parser):
        parser.add_argument("source", help="the JSON file, or - for standard input")
        parser.add_argument("--owner", metavar="EMAIL", default=settings.WORKSPACE)

    def handle(self, *args, source, owner, **options):
        user = get_user_model().objects.filter(email__iexact=owner, is_active=True).first()
        if user is None:
            raise CommandError(f"no active account {owner!r}")
        try:
            if source == "-":
                sent = json.load(sys.stdin)
            else:
                with open(source, encoding="utf-8") as file:
                    sent = json.load(file)
        except (OSError, ValueError) as failed:
            raise CommandError(f"unreadable {source}: {failed}") from None
        try:
            made = proposed_together(user, sent.get("groups"), str(sent.get("by") or "import"))
        except Refused as refused:
            raise CommandError(f"{refused.error}; nothing was proposed") from None
        self.stdout.write(f"proposed {len(made)} in {len(sent['groups'])} groups")
