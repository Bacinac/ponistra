from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("meetings", "0011_live")]

    operations = [
        migrations.AddField(
            model_name="meeting", name="help", field=models.JSONField(blank=True, null=True)
        ),
    ]
