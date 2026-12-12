from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0005_handover"),
    ]

    operations = [
        migrations.AddField(
            model_name="standby",
            name="witnesses",
            field=models.JSONField(default=list),
        ),
        migrations.AddField(
            model_name="standby",
            name="takeover",
            field=models.CharField(blank=True, default="", max_length=32),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="standby",
            name="takeover_at",
            field=models.DateTimeField(null=True),
        ),
    ]
