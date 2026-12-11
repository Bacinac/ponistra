from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('network', '0007_speed'),
    ]

    operations = [
        migrations.AddField(
            model_name='site',
            name='pair',
            field=models.BinaryField(default=bytes),
        ),
    ]
