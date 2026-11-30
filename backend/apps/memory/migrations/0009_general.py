import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):
    dependencies = [
        ("memory", "0008_no_history"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="General",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("published", models.BooleanField(default=False)),
                (
                    "owner",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.DB_CASCADE,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
        ),
        followed("memory_general", "memory", "u:owner_id"),
        followed("memory_scope", "memory", "u:owner_id"),
    ]
