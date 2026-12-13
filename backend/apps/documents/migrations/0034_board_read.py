import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):
    dependencies = [
        ("documents", "0033_opening"),
        ("versions", "0008_file_version"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="BoardRead",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("at", models.DateTimeField()),
                (
                    "node",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.DB_CASCADE,
                        related_name="reads",
                        to="documents.node",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.DB_CASCADE,
                        related_name="boards_read",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.UniqueConstraint(
                        fields=("user", "node"), name="one_board_read_per_user"
                    )
                ],
            },
        ),
        # What agents wrote before boards were counted is taken as read, or every board an agent
        # ever wrote would wait at once.
        migrations.RunSQL(
            """
            INSERT INTO documents_boardread (user_id, node_id, at)
            SELECT created_by_id, node_id, now() FROM versions_fileversion
            WHERE agent <> '' AND created_by_id IS NOT NULL
            GROUP BY created_by_id, node_id
            """,
            migrations.RunSQL.noop,
        ),
        followed("documents_boardread", "nodes", "u:user_id"),
    ]
