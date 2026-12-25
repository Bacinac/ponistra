"""Fuse literal, lexical and concept matches within the caller's visible records.

Automatic concepts cover a small bilingual vocabulary. For arbitrary languages and topics
the calling agent can supply paraphrases. No records are sent to a model.
"""

import re
from collections import defaultdict
from functools import reduce
from math import log1p
from operator import and_, or_

from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db import connection
from django.db.models import F, Q

from apps.search.text import CONFIG, OPERATORS

from .models import Link

CONCEPTS = (
    "backup backups sigurnosna kopija",
    "standby failover pričuva pričuvni",
    "replica replication replicating replikacija",
    "switchover takeover handover preuzimanje prepušta prebacivanje",
    "shutdown poweroff gašenje gasi ugasiti",
    "parallel concurrent concurrency paralelni istodobni istovremeno",
    "workspace workspaces radnog prostora radni prostor",
    "build building compile compilation izgraditi izgradnja izrada sastaviti",
    "image images slika slike",
    "engine engines pogon pogoni",
    "session sessions sesija razgovor razgovori chat chats",
    "gate check checks checking provjera provjeru provjeriti provjerava",
    "push pushes send sending slanje slanja poslati",
    "job jobs background pozadinski",
    "worker workers radnik radnici radnika",
    "thread threads dretva dretve",
    "task tasks zadatak zadaci zadatke",
    "process processes proces procesi procesa",
    "machine machines computer računalo stroj strojevi",
    "fault faults alert alerts upozorenje kvar kvarovi",
    "install installation installing instalacija instalirati",
    "limit limits restriction restrictions ograničenja ograničava",
    "run running start pokrenuti pokreće pokretati",
    "migration migrations migracija",
    "connection connectivity connect veza povezivanje spajanje",
    "call calls poziv pozivi",
    "interruption interrupt disconnect prekid prekinuti prekida",
    "update updates updating ažuriranje nadogradnja",
    "restore restoring recovery recover vraćanje vratiti vrati obnova obnoviti oporavak",
    "database databases baza db",
    "storage pohrana spremište",
    "server servers poslužitelj poslužitelji",
    "container containers spremnik spremnici kontejner",
    "restart reboot ponovo ponovno pokreni pokretanje",
    "deploy deployment release rollout izdanje izdanja izdaje izdati objava isporuka",
    "production produkcija",
    "test tests testing testiranje testovi",
    "browser browsers preglednik",
    "error errors failure failures bug bugs greška pogreška",
    "password passwords passphrase lozinka zaporka",
    "login signin prijava prijaviti",
    "permission permissions access pristup dopuštenje ovlasti dozvola",
    "security sigurnost zaštita",
    "memory memorija pamćenje",
    "search searching find traži pronađi pretraga pretraživanje",
    "rule rules pravilo pravila",
    "document documents dokument",
    "folder folders directory directories mapa direktorij",
    "file files datoteka",
    "email mail pošta",
    "message messages poruka poruke",
    "calendar kalendar",
    "meeting meetings sastanak sastanci sastanku",
    "invoice invoices račun računi",
    "customer customers client clients kupac kupci klijent",
    "user users korisnik korisnici",
    "delete deletion remove removal brisanje obrisati izbrisati ukloniti",
    "save store spremi spremanje spremiti",
)
FILLER = "how do i the a an to of for in on can is are kako gdje da se je su mogu u za na iz"


def _concepts(query, *, partial=False):
    """Match query inflections with the same dictionary as the stored index."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT tsvector_to_array(to_tsvector(%s::regconfig, phrase)) "
            "FROM unnest(%s::text[]) AS phrase",
            [CONFIG, [query, FILLER, *CONCEPTS]],
        )
        tokens, filler, *groups = (set(row[0]) for row in cursor)
    terms = tokens - filler
    if not terms or (len(terms) > 16 and not partial):
        return None
    clauses = []
    for group, words in zip(groups, CONCEPTS, strict=True):
        if group & terms:
            clauses.append(
                SearchQuery(" OR ".join(words.split()), config=CONFIG, search_type="websearch")
            )
            terms -= group
    if partial:
        clauses.extend(SearchQuery(term, config=CONFIG) for term in sorted(terms) if len(term) > 3)
        return clauses[:12]
    if not clauses:
        return None
    if terms:
        clauses.append(SearchQuery(" ".join(sorted(terms)), config=CONFIG))
    return reduce(and_, clauses)


def _ranked(given, asked):
    return (
        given.filter(words=asked)
        .annotate(relevance=SearchRank(F("words"), asked))
        .order_by("-relevance", "name", "pk")
        .values_list("pk", flat=True)
    )


def _partial(given, clauses, minimum):
    """Reward independent matches and rare terms, counting synonyms only once."""
    heading = SearchVector("name", "hook", config=CONFIG)
    identifier = SearchVector("name", config=CONFIG)
    columns = {
        f"score_{i}": SearchRank(F("words"), clause)
        + 10 * SearchRank(heading, clause)
        + 50 * SearchRank(identifier, clause)
        for i, clause in enumerate(clauses)
    }
    rows = list(
        given.filter(words=reduce(or_, clauses))
        .annotate(**columns)
        .order_by("name", "pk")
        .values_list("pk", *columns)
    )
    if not rows:
        return []
    weights = [
        log1p(len(rows) / (1 + sum(row[i] > 0 for row in rows))) for i in range(1, len(clauses) + 1)
    ]

    def score(row):
        return sum(
            weight * (1 + min(value, 6))
            for weight, value in zip(weights, row[1:], strict=True)
            if value > 0
        )

    return [
        row[0]
        for row in sorted(rows, key=score, reverse=True)
        if sum(value > 0 for value in row[1:]) >= minimum
    ]


def _aliases(given, query):
    """A record's full title and canonical name can name the same topic in two languages.
    Follow only explicit references from these anchors, and only one hop.
    """
    anchors = list(
        given.filter(Q(title__iexact=query) | Q(name__iexact=query.replace(" ", "-")))
        .order_by("name", "pk")
        .values_list("pk", "name", "title")[:5]
    )
    phrases = []
    for _, name, title in anchors:
        alias = name.replace("-", " ") if title.casefold() == query.casefold() else title
        if alias and alias.casefold() != query.casefold():
            phrases.append(SearchQuery(alias, config=CONFIG))
    targets = Link.objects.filter(source_id__in=[pk for pk, _, _ in anchors]).values("target")
    return phrases, given.filter(pk__in=targets).order_by("name", "pk").values_list("pk", flat=True)


def matching(given, query: str, related: list[str] | None = None):
    query = query[:500].strip().rstrip("?!").strip()
    asked = SearchQuery(query, search_type="websearch", config=CONFIG)
    if not query:
        return {}, asked
    scores = defaultdict(float)

    def fuse(pks, weight):
        for rank, pk in enumerate(pks, 1):
            scores[pk] += weight / (60 + rank)

    fuse(_ranked(given, asked), 1)
    if not OPERATORS.search(query):
        name = Q(name__iexact=query)
        if query.count("/") == 1:
            scope, key = query.split("/")
            layer = Q(scope=None) if scope == "general" else Q(scope__key__iexact=scope)
            name |= layer & Q(name__iexact=key)
        plain = re.fullmatch(r"[\w\s]+", query) and "_" not in query
        literal = Q(hook__icontains=query) | Q(body__icontains=query)
        if plain:
            literal &= Q(words=asked)
        exact = (
            given.filter(name | Q(title__iexact=query) | literal)
            .annotate(named=name)
            .order_by("-named", "name", "pk")
            .values_list("pk", "named")
        )
        for rank, (pk, named) in enumerate(exact, 1):
            scores[pk] += 1 if named else 1 / (60 + rank)
        alternatives = [
            SearchQuery(text[:500], config=CONFIG)
            for text in (related or [])[:5]
            if text.strip() and text.strip() != query
        ]
        if plain:
            concepts = _concepts(query)
            if concepts is not None:
                alternatives.append(concepts)
            aliases, linked = _aliases(given, query)
            alternatives.extend(aliases)
            fuse(linked, 0.6)
        if alternatives:
            expanded = reduce(or_, alternatives)
            fuse(_ranked(given, expanded), 0.8)
            asked |= expanded
    if (
        (not scores or len(query.split()) >= 4)
        and not OPERATORS.search(query)
        and len(query.split()) > 1
    ):
        partial = _concepts(query, partial=True)
        if partial:
            candidates = _partial(given, partial, 2 if scores else 1)
            if scores:
                candidates = candidates[:5]
            fuse(candidates, 0.4)
            asked |= reduce(or_, partial)
    return dict(sorted(scores.items(), key=lambda hit: -hit[1])), asked


def matching_weights(given, query: str) -> dict[int, float]:
    weights, _ = matching(given, query)
    return weights
