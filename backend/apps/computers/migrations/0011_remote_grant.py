from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("computers", "0010_inventory_probe")]
    operations = [
        migrations.AddField(
            model_name="code",
            name="remote_grant",
            field=models.CharField(max_length=135, blank=True, default=""),
        ),
    ]
