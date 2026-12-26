import re

from django.db import migrations

LINK = re.compile(r"\[\[([^\[\]\n|]+?)\]\]")
CODE = re.compile(r"```.*?```|`[^`\n]*`", re.S)


def unlinked(apps, schema_editor):
    """Drops the links a body only writes as code, which were read as links before."""
    links = apps.get_model("memory", "Link").objects.using(schema_editor.connection.alias)
    gone = [
        link.pk
        for link in links.select_related("source").only("name", "source__body").iterator()
        if link.name
        not in {found.strip() for found in LINK.findall(CODE.sub(" ", link.source.body))}
    ]
    links.filter(pk__in=gone).delete()


class Migration(migrations.Migration):
    dependencies = [("memory", "0013_structured_records")]

    operations = [migrations.RunPython(unlinked, migrations.RunPython.noop)]
