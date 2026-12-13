from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0006_takeover"),
    ]

    operations = [
        migrations.AddField(
            model_name="standby",
            name="home",
            field=models.CharField(blank=True, default="", max_length=255),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="standby",
            name="home_ready_at",
            field=models.DateTimeField(null=True),
        ),
        migrations.AddField(
            model_name="standby",
            name="home_tried_at",
            field=models.DateTimeField(null=True),
        ),
        migrations.AddField(
            model_name="standby",
            name="home_error",
            field=models.TextField(blank=True, default=""),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="standby",
            name="rejoin",
            field=models.JSONField(null=True),
        ),
    ]
