# Dnevnik računala

{t:machine.journal} čita što su zapisale usluge računala, ili gosta na poslužitelju, od najnovijeg, s filtrom po usluzi, razini i vremenu.

## Kako se koristi

### Čitanje dnevnika

1. Otvorite {t:machine.journal}. Na poslužitelju {t:machine.journal.source} bira sam poslužitelj ili jednog od njegovih gostiju; {t:machine.journal} na stranici gosta koji radi izravno otvara njegov dnevnik.
2. Svaki upis pokazuje {t:machine.journal.at} do sekunde, {t:machine.journal.level}, uslugu i proces koji ga je zapisao te {t:machine.journal.message}. Njegova {t:machine.journal.level} ikona je čiji je naziv u oblačiću: crvena za greške i ozbiljnije, žuta za upozorenja, siva za ostalo; poruka greške je crvena, ostale blijede.
3. Gdje je računalo ili gost između dva upisa ponovno pokrenut, između njih stoji {t:machine.journal.boot}.
4. {t:machine.journal.older} čita sljedeću stranicu unatrag, dok je ima. Kad ništa nije zapisano, piše {t:machine.journal.none}

### Filtriranje

1. {t:machine.journal.unit} čita samo jednu uslugu, ili {t:machine.journal.unit.all}.
2. {t:machine.journal.priority} zadržava {t:machine.journal.priority.all}, ili {t:machine.journal.priority.err}, {t:machine.journal.priority.warning}, {t:machine.journal.priority.notice} ili {t:machine.journal.priority.info}.
3. {t:machine.journal.since} i {t:machine.journal.until} omeđuju vrijeme; bilo koje smije ostati prazno.

## Kako radi

Dnevnik je systemdov dnevnik samog računala, čita se ondje gdje leži, stranicu po stranicu, pa se ništa od njega ne kopira u Ponistru. Dnevnik gosta čita se u gostu kroz Incus, kontejnera izravno, a virtualnog stroja kroz Incusov agent u njemu. Poruka dulja od 4096 bajtova završava odrezana, s trotočjem.

## Ograničenja

- Dnevnik gosta čita se samo dok gost radi: {t:machine.journal.stopped} Gost bez journalctla, ili virtualni stroj čiji se Incusov agent ne javlja, kaže to riječima poslužitelja.
- Stariji Ponistra OS ovdje nema dnevnik; stranica kaže: {t:machine.journal.outdated}
- Gost koji ima vlasnika odbija dnevnik svakome drugome.

## Povezano

- [Sustav računala](help:computers/machine-system)
- [Stranica gosta](help:computers/machine-guest)
