from django.db import migrations, models

from apps.collab.changes import followed


class Migration(migrations.Migration):

    dependencies = [
        ('containers', '0002_daemon'),
    ]

    operations = [
        migrations.CreateModel(
            name='Title',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('daemon', models.TextField()),
                ('kind', models.TextField(choices=[('stack', 'Stack'), ('container', 'Container')])),
                ('name', models.TextField()),
                ('title', models.TextField()),
            ],
            options={
                'constraints': [models.UniqueConstraint(fields=('daemon', 'kind', 'name'), name='containers_title_once')],
            },
        ),
        followed("containers_title", "containers", "*"),
    ]
