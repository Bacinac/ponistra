from django.db import migrations


class Migration(migrations.Migration):
    """The list of computers says whether the administrator has Docker hosts, so a host added or
    removed changes it too; `containers_host`'s own trigger, `live`, tells only `containers`."""

    dependencies = [
        ("computers", "0005_one_list_of_persons"),
        ("containers", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            """
CREATE FUNCTION live_containers_host_computers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('changed', 'computers *');
    RETURN NULL;
END $$;
CREATE TRIGGER live_computers AFTER INSERT OR DELETE ON containers_host
    FOR EACH ROW EXECUTE FUNCTION live_containers_host_computers();
""",
            """
DROP TRIGGER live_computers ON containers_host;
DROP FUNCTION live_containers_host_computers();
""",
        )
    ]
