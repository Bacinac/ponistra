import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

from apps.collab.changes import followed

# The problems known before are the installation's own, told once when they were raised.
KNOWN = """
UPDATE health_problem SET
    told_at = raised_at,
    kind = CASE WHEN key LIKE 'service:%' OR key LIKE 'queue:%' THEN key
                ELSE split_part(key, ':', 1) END,
    detail = CASE WHEN key LIKE 'source:%' THEN detail || jsonb_build_object('name', substr(key, 8))
                  ELSE detail END,
    users = COALESCE(
        (SELECT jsonb_agg(id) FROM users_user WHERE is_staff AND is_active), '[]'::jsonb)
"""


class Migration(migrations.Migration):
    dependencies = [
        ("health", "0001_problems"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            "problem", "source", models.CharField(default="health", max_length=32)
        ),
        migrations.AddField(
            "problem", "kind", models.CharField(default="", max_length=32), preserve_default=False
        ),
        migrations.AddField("problem", "name", models.TextField(blank=True)),
        migrations.AddField(
            "problem",
            "severity",
            models.CharField(
                choices=[("warning", "Warning"), ("critical", "Critical")],
                default="warning",
                max_length=8,
            ),
        ),
        migrations.AddField("problem", "url", models.TextField(default="/health")),
        migrations.AddField("problem", "users", models.JSONField(default=list)),
        migrations.AddField("problem", "told_at", models.DateTimeField(null=True)),
        migrations.AlterField("problem", "key", models.TextField()),
        migrations.AddConstraint(
            "problem",
            models.UniqueConstraint(fields=("source", "key"), name="one_problem_per_key"),
        ),
        migrations.RunSQL(KNOWN, migrations.RunSQL.noop),
        migrations.CreateModel(
            name="Beacon",
            fields=[
                (
                    "id",
                    models.PositiveSmallIntegerField(
                        default=1, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("url", models.TextField(blank=True)),
                ("changed_at", models.DateTimeField(null=True)),
                (
                    "changed_by",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.DB_SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "constraints": [
                    models.CheckConstraint(condition=models.Q(("id", 1)), name="one_beacon")
                ],
            },
        ),
        followed("health_beacon", "health", "*"),
    ]
