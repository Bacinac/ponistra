import django.contrib.postgres.indexes
import django.contrib.postgres.search
import django.db.models.deletion
from django.db import migrations, models

import apps.search.text

WORDS = """
CREATE FUNCTION memory_words(name text, hook text, body text)
RETURNS tsvector
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN setweight(to_tsvector('hr'::regconfig, name || ' ' || hook), 'A')
    || setweight(to_tsvector('hr'::regconfig, body), 'B')
"""


def placed(apps, schema_editor):
    """Each project under a host's folder belongs to that host, each scope to its plan where a
    board of its owner's is titled for it, and the instructions a folder keeps in git are public."""
    from apps.memory.importing import plan_for

    Scope = apps.get_model("memory", "Scope")
    Record = apps.get_model("memory", "Record")
    Node = apps.get_model("documents", "Node")
    scopes = list(Scope.objects.all())
    for scope in scopes:
        hosts = [
            host
            for host in scopes
            if host.owner_id == scope.owner_id
            and host.kind == "host"
            and host.folder
            and scope.folder.startswith(host.folder.rstrip("/") + "/")
        ]
        scope.host = max(hosts, key=lambda host: len(host.folder), default=None)
        scope.plan_id = plan_for(Node.objects, scope.owner_id, scope.key)
        scope.save(update_fields=["host", "plan"])
    Record.objects.filter(imported__file="CLAUDE.md", imported__store__startswith="/").update(
        sensitivity="public"
    )


class Migration(migrations.Migration):

    dependencies = [
        ("documents", "0033_opening"),
        ("memory", "0003_records"),
        ("search", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="scope",
            name="host",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.DB_SET_NULL,
                related_name="projects",
                to="memory.scope",
            ),
        ),
        migrations.AddField(
            model_name="scope",
            name="plan",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.DB_SET_NULL,
                related_name="+",
                to="documents.node",
            ),
        ),
        migrations.AddField(
            model_name="scope",
            name="published",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="record",
            name="step",
            field=models.CharField(blank=True, max_length=100),
        ),
        migrations.RunSQL(WORDS, "DROP FUNCTION memory_words(text, text, text)"),
        migrations.AddField(
            model_name="record",
            name="words",
            field=models.GeneratedField(
                db_persist=True,
                expression=apps.search.text.MemoryWords("name", "hook", "body"),
                output_field=django.contrib.postgres.search.SearchVectorField(),
            ),
        ),
        migrations.AddIndex(
            model_name="record",
            index=django.contrib.postgres.indexes.GinIndex(
                fields=["words"], name="memory_record_words"
            ),
        ),
        migrations.RunPython(placed, migrations.RunPython.noop),
    ]
