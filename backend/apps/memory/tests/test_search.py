import pytest

from apps.memory.recall import found
from apps.memory.tests.workspace import _fact

pytestmark = pytest.mark.django_db


def test_cross_language_concepts_highlight_the_passage(owner, scopes):
    host, project = scopes
    _fact(owner, project, "instructions", "How to restore database backups")
    _fact(owner, project, "other", "Create a database")
    _fact(owner, host, "remote", "How to restore database backups")
    _fact(owner, project, "secret", "How to restore database backups", sensitivity="secret")
    hits = found(owner, None, "Kako vratiti sigurnosnu kopiju baze", "ponistra", 5)
    assert [hit["name"] for hit in hits] == ["instructions"]
    assert "<b>restore</b>" in hits[0]["passage"]


def test_exact_name_beats_literal_and_lexical_hits(owner, scopes):
    _, project = scopes
    other = _fact(owner, project, "other", "change settings_file in settings_file")
    exact = _fact(owner, project, "settings_file", "Configuration")
    assert found(owner, None, "settings_file", None, 1)[0]["name"] == exact.name
    assert not other.uses.exists()
    assert found(owner, None, "ponistra/settings_file", None, 1)[0]["name"] == exact.name


def test_translations_stay_inside_the_readers_scope_and_respect_operators(owner, scopes):
    _, project = scopes
    _fact(owner, project, "window", "otvoreni prozor")
    _fact(owner, project, "private", "otvoreni prozor", sensitivity="secret")
    translations = ["otvoreni prozor"]
    hits = found(owner, None, "fenêtre ouverte", None, 10, translations)
    assert [hit["name"] for hit in hits] == ["window"]
    for query in ("", '"open window"', "window -prozor", "door OR table"):
        assert not found(owner, None, query, None, 10, translations)


def test_aliases_and_links_only_use_visible_anchors_and_targets(owner, scopes):
    from apps.memory.records import linked

    host, project = scopes
    _fact(owner, project, "instructions", "Replace the signing key with key rotation")
    _fact(owner, project, "expiry", "Certificates nearing their expiration date")
    _fact(owner, host, "remote", "Production certificates")
    _fact(owner, project, "secret", "Private certificates", sensitivity="secret")
    public = _fact(
        owner, project, "key-rotation", "[[expiry]] [[secret]] [[remote]]", title="Zamjena ključa"
    )
    private = _fact(
        owner, project, "signing-key", "[[expiry]]", title="Tajni naziv", sensitivity="secret"
    )
    linked(owner.pk, [public, private])
    hits = found(owner, None, "Zamjena ključa", "ponistra", 10)
    assert {hit["name"] for hit in hits} == {"key-rotation", "instructions", "expiry"}
    assert not found(owner, None, "Tajni naziv", "ponistra", 10)


def test_bilingual_top_five_and_exact_names(owner, scopes):
    _, project = scopes
    examples = [
        ("Restore database backups after an incident", "obnova baze"),
        ("Storing backups offsite", "sigurnosna kopija"),
        ("Prijava novog korisnika", "user login"),
        ("Errors during login", "greška prijava"),
        ("Password recovery by email", "oporavak lozinke"),
        ("Browser tests in CI", "testovi preglednika"),
        ("Production release procedure", "objava produkcija"),
        ("Restart production servers", "ponovno pokretanje poslužitelja"),
        ("Server access for operators", "pristup poslužitelju"),
        ("Container storage limits", "pohrana spremnika"),
        ("Brisanje datoteka iz arhive", "remove file"),
        ("Document security checklist", "zaštita dokumenta"),
        ("Pravila pretraživanja", "search rules"),
        ("Traži dokument prema naslovu", "find document"),
        ("Calendar permissions", "pristup kalendaru"),
        ("Pristup mapi nakon promjene vlasnika", "folder permissions"),
        ("Sastanci u kalendaru", "calendar meetings"),
        ("Customer invoices with VAT", "računi kupaca"),
        ("Email messages in spam", "poruke pošta"),
        ("Delete a user permanently", "brisanje korisnika"),
    ]
    for index, (text, _) in enumerate(examples):
        _fact(owner, project, f"case-{index}", text)
    missed = []
    for index, (_, query) in enumerate(examples):
        expected = f"case-{index}"
        if expected not in {hit["name"] for hit in found(owner, None, query, None, 5)}:
            missed.append(query)
        assert found(owner, None, expected, None, 1)[0]["name"] == expected
    assert not missed, missed


def test_natural_language_task_can_match_just_the_topic(owner, scopes):
    from apps.memory.search import matching_weights

    _, project = scopes
    release = _fact(owner, project, "instructions", "Production release procedure")
    _fact(owner, project, "other", "An unrelated subject")
    assert list(matching_weights(project.records.all(), "Kako se izdaje Ponistra?")) == [release.pk]


def test_concept_ranking_rewards_independent_terms_and_identifiers(owner, scopes):
    _, project = scopes
    _fact(owner, project, "worker-pool", "Browser workers run in parallel.")
    for i in range(8):
        _fact(owner, project, f"browser-{i}", "Browser configuration " * 20)
    hits = found(
        owner, None, "Koliko radnika podržava preglednik tijekom provjere?", project.key, 5
    )
    assert hits[0]["name"] == "worker-pool"
