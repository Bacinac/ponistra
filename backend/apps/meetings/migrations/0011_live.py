from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("meetings", "0010_stage")]

    operations = [
        migrations.AddField(
            model_name="meeting", name="live", field=models.BooleanField(default=False)
        ),
    ]
