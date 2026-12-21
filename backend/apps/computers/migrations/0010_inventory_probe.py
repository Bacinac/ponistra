import uuid

from django.conf import settings
from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):
    dependencies = [
        ("computers", "0009_ignored"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="InventoryProbe",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("digest", models.CharField(max_length=64)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("inventory", models.JSONField(null=True)),
                (
                    "owner",
                    models.ForeignKey(
                        on_delete=models.DB_CASCADE, related_name="+", to=settings.AUTH_USER_MODEL
                    ),
                ),
            ],
        ),
        followed("computers_inventoryprobe", "computers", "u:owner_id"),
    ]
