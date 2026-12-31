from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("watches", "0005_computer")]
    operations = [
        migrations.AddField(model_name="sample", name="gpus", field=models.JSONField(null=True)),
    ]
