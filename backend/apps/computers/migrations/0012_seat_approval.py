import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('computers', '0011_remote_grant'),
        ('users', '0016_policy_opening'),
    ]

    operations = [
        migrations.CreateModel(
            name='SeatApproval',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('reference', models.CharField(max_length=16, unique=True)),
                ('digest', models.CharField(max_length=64)),
                ('expires_at', models.DateTimeField(db_index=True)),
                ('approved_by', models.ForeignKey(null=True, on_delete=django.db.models.deletion.DB_CASCADE, related_name='+', to='users.passkey')),
                ('person', models.OneToOneField(on_delete=django.db.models.deletion.DB_CASCADE, related_name='+', to='computers.person')),
            ],
        ),
    ]
