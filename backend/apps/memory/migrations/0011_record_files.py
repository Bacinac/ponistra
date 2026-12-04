from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("memory", "0010_use")]

    operations = [
        migrations.AddField(
            model_name="record",
            name="files",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
