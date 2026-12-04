from django.db import migrations, models


def users_sit(apps, schema_editor):
    Computer = apps.get_model("computers", "Computer")
    Person = apps.get_model("computers", "Person")
    Person.objects.bulk_create(
        (
            Person(computer_id=each.pk, user_id=each.user_id)
            for each in Computer.objects.filter(user__isnull=False)
        ),
        ignore_conflicts=True,
    )


class Migration(migrations.Migration):
    dependencies = [
        ("computers", "0004_persons"),
    ]

    operations = [
        migrations.RunPython(users_sit, migrations.RunPython.noop),
        migrations.RemoveField(model_name="computer", name="user"),
        migrations.AddField(
            model_name="computer",
            name="recovery_key_disk",
            field=models.CharField(blank=True, max_length=36),
        ),
    ]
