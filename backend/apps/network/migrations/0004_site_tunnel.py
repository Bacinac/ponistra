from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('network', '0003_site'),
    ]

    operations = [
        migrations.AddField(
            model_name='site',
            name='tunnel',
            field=models.BinaryField(default=bytes),
        ),
    ]
