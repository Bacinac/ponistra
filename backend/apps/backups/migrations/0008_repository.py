from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0007_home"),
    ]

    operations = [
        migrations.CreateModel(
            name="Repository",
            fields=[
                (
                    "id",
                    models.PositiveSmallIntegerField(
                        default=1, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("snapshot_failed_at", models.DateTimeField(null=True)),
                ("snapshot_error", models.TextField(blank=True)),
                ("between_failed_at", models.DateTimeField(null=True)),
                ("between_error", models.TextField(blank=True)),
                ("checked_at", models.DateTimeField(null=True)),
                ("check_error", models.TextField(blank=True)),
            ],
            options={
                "constraints": [
                    models.CheckConstraint(condition=models.Q(("id", 1)), name="one_repository")
                ],
            },
        ),
        followed("backups_repository", "health", "*"),
    ]
