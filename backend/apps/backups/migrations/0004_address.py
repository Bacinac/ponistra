from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0003_standby"),
    ]

    operations = [
        migrations.AddField(
            model_name="standby",
            name="address_at",
            field=models.DateTimeField(null=True),
        ),
        migrations.AddField(
            model_name="standby",
            name="address_elsewhere",
            field=models.CharField(blank=True, max_length=17),
        ),
        migrations.AddField(
            model_name="standby",
            name="address_error",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="standby",
            name="address_held",
            field=models.BooleanField(default=False),
        ),
    ]
