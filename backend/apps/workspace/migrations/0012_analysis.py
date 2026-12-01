import django.db.models.deletion
from django.db import migrations, models

from apps.collab.changes import followed


def read_again(apps, schema_editor):
    # Each transcript is read once more from its start for the shape of its answers, its tokens
    # counted afresh in place of those counted before; one no longer on the disk keeps them.
    apps.get_model("workspace", "Transcript").objects.exclude(namespace="clockify").update(
        again=True
    )


class Migration(migrations.Migration):
    dependencies = [
        ("workspace", "0011_spend"),
    ]

    operations = [
        migrations.AddField(
            model_name="spend",
            name="contexts",
            field=models.JSONField(default=dict),
        ),
        migrations.AddField(
            model_name="transcript",
            name="again",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="transcript",
            name="named",
            field=models.CharField(blank=True, max_length=100),
        ),
        migrations.AddField(
            model_name="transcript",
            name="opening",
            field=models.PositiveBigIntegerField(null=True),
        ),
        migrations.AddField(
            model_name="transcript",
            name="steps",
            field=models.JSONField(default=list),
        ),
        migrations.CreateModel(
            name="Commit",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("project", models.CharField(max_length=255)),
                ("hash", models.CharField(max_length=40)),
                ("at", models.DateTimeField()),
                ("subject", models.CharField(blank=True, max_length=200)),
            ],
            options={
                "indexes": [models.Index(fields=["project", "at"], name="workspace_commit_at")],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("project", "hash"), name="workspace_commit_once"
                    )
                ],
            },
        ),
        migrations.CreateModel(
            name="Prompts",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("hour", models.DateTimeField()),
                ("round", models.CharField(blank=True, max_length=100)),
                ("count", models.PositiveIntegerField(default=0)),
                (
                    "transcript",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="prompts",
                        to="workspace.transcript",
                    ),
                ),
            ],
            options={
                "indexes": [models.Index(fields=["hour"], name="workspace_prompts_hour")],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("transcript", "hour", "round"), name="workspace_prompts_once"
                    )
                ],
            },
        ),
        migrations.RunPython(read_again, migrations.RunPython.noop),
        followed("workspace_prompts", "worked", "*"),
        followed("workspace_commit", "worked", "*"),
    ]
