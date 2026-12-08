from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("backups", "0004_address"),
    ]

    operations = [
        migrations.AddField(
            model_name="standby",
            name="files_through",
            field=models.CharField(blank=True, default="", max_length=17),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="standby",
            name="release",
            field=models.CharField(blank=True, default="", max_length=32),
            preserve_default=False,
        ),
    ]
