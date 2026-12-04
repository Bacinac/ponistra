from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0002_migrated"),
    ]

    operations = [
        migrations.CreateModel(
            name="Standby",
            fields=[
                (
                    "id",
                    models.PositiveSmallIntegerField(
                        default=1, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("files_at", models.DateTimeField(null=True)),
                ("files_missing", models.PositiveIntegerField(default=0)),
                ("files_behind", models.DateTimeField(null=True)),
                ("files_error", models.TextField(blank=True)),
                ("replaced_at", models.DateTimeField(null=True)),
            ],
            options={
                "constraints": [
                    models.CheckConstraint(condition=models.Q(("id", 1)), name="one_standby")
                ],
            },
        ),
        followed("backups_standby", "health", "*"),
    ]
