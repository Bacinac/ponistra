from django.db import migrations, models


def facts(apps, schema_editor):
    apps.get_model("memory", "Record").objects.filter(grade="history").update(grade="fact")


class Migration(migrations.Migration):
    dependencies = [("memory", "0007_origin")]

    operations = [
        migrations.RunPython(facts, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="record",
            name="grade",
            field=models.CharField(choices=[("rule", "Rule"), ("fact", "Fact")], max_length=7),
        ),
    ]
