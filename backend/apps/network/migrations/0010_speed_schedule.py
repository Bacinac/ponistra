from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("network", "0009_printer")]
    operations = [
        migrations.AddField(
            model_name="site", name="daily_at", field=models.DateTimeField(null=True)
        ),
        migrations.AddField(
            model_name="speed", name="servers", field=models.JSONField(null=True)
        ),
    ]
