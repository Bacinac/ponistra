from django.db import migrations, models


def others_off(apps, schema_editor):
    """An account chosen by hand becomes the only one left on."""
    Account = apps.get_model("workspace", "Account")
    if Account.objects.filter(pinned=True).exists():
        Account.objects.filter(pinned=False).update(off=True)


class Migration(migrations.Migration):
    dependencies = [("workspace", "0018_audit")]

    operations = [
        migrations.AddField(
            model_name="account", name="off", field=models.BooleanField(default=False)
        ),
        migrations.RunPython(others_off, migrations.RunPython.noop),
        migrations.RemoveField(model_name="account", name="pinned"),
    ]
