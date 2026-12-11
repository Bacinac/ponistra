from django.db import migrations, models

SILENT = "ARRAY['checked_at', 'failures', 'took', 'times']"
BEFORE = "ARRAY['checked_at', 'failures']"
LIVE = """
CREATE OR REPLACE FUNCTION live_watches_watch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND to_jsonb(OLD) - {silent} = to_jsonb(NEW) - {silent} THEN
        RETURN NULL;
    END IF;
    PERFORM pg_notify('changed', 'watches *');
    RETURN NULL;
END $$;
"""


class Migration(migrations.Migration):
    dependencies = [
        ("watches", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="watch",
            name="kind",
            field=models.CharField(
                choices=[
                    ("address", "Address"),
                    ("tunnel", "Tunnel"),
                    ("job", "Job"),
                    ("server", "Server"),
                ],
                max_length=8,
            ),
        ),
        migrations.AddField(
            model_name="watch",
            name="slow",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="watch",
            name="provider",
            field=models.CharField(blank=True, max_length=16),
        ),
        migrations.AddField(
            model_name="watch",
            name="account",
            field=models.CharField(blank=True, max_length=64),
        ),
        migrations.AddField(
            model_name="watch",
            name="took",
            field=models.PositiveIntegerField(null=True),
        ),
        migrations.AddField(
            model_name="watch",
            name="times",
            field=models.JSONField(default=list),
        ),
        # The time of each answer is written at each ask, as when it was asked is.
        migrations.RunSQL(LIVE.format(silent=SILENT), LIVE.format(silent=BEFORE)),
    ]
