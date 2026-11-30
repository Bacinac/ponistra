from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from apps.core.api import Refused
from apps.memory.importing import ImportFailed, imported


class Command(BaseCommand):
    help = (
        "Takes the memory the code workspace keeps in files into records, one file one record, "
        "and compares each store's files and bytes with what the records give back; fails when "
        "any store differs. Repeated, it writes only what changed since."
    )

    def add_arguments(self, parser):
        parser.add_argument("--owner", metavar="EMAIL", default=settings.WORKSPACE)

    def handle(self, *args, owner, **options):
        user = get_user_model().objects.filter(email__iexact=owner, is_active=True).first()
        if user is None:
            raise CommandError(f"no active account {owner!r}")
        try:
            done = imported(user.pk)
        except (ImportFailed, Refused) as failed:
            raise CommandError(str(failed)) from None
        self.stdout.write(
            f"added {done['added']}, changed {done['changed']}, "
            f"unchanged {done['unchanged']}, removed {done['gone']}"
        )
        wrong = []
        total = {"files": 0, "bytes": 0, "records": 0, "kept": 0}
        for row in done["stores"]:
            for key in total:
                total[key] += row[key]
            same = (
                row["files"] == row["records"] and row["bytes"] == row["kept"] and not row["differ"]
            )
            if not same:
                wrong.append(row)
            self.stdout.write(
                f"{'ok ' if same else 'ERR'} {row['store']:<40} {row['files']:>5} files "
                f"{row['bytes']:>9} B  {row['records']:>5} records {row['kept']:>9} B"
            )
        self.stdout.write(
            f"    {'total':<40} {total['files']:>5} files {total['bytes']:>9} B  "
            f"{total['records']:>5} records {total['kept']:>9} B"
        )
        if wrong:
            for row in wrong:
                self.stderr.write(f"{row['store']}: differ {', '.join(row['differ'][:20])}")
            raise CommandError(f"{len(wrong)} stores differ from their files")
