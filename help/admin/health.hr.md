# Stanje sustava

Administrator na jednom mjestu vidi inačicu instalacije, odgovaraju li njezine usluge, sigurnosne kopije, zauzeti prostor i ono što čeka u redovima.

## Kako se koristi

1. Otvorite {t:admin.title} i odaberite {t:health.title}.
2. Pod {t:health.services} pogledajte piše li uz svaku uslugu {t:health.answers} ili {t:health.silent}.
3. Pod {t:health.snapshots} provjerite {t:health.snapshots.newest} i {t:health.snapshots.due}.
4. Pod {t:health.storage} i {t:health.queues} pogledajte koliko je prostora zauzeto i što čeka.

## Kako radi

Na vrhu stranice piše {t:status.version} instalacije. Stranica se sama ponovno učitava svakih 30 sekundi.

### Problemi

Dok radi, Ponistra svakih 5 minuta sama provjerava isto što prikazuje ova stranica. Problem se prijavljuje tek kada potraje: usluga koja ne odgovara nakon 10 minuta, red čekanja nakon sat vremena u kojem stavke čekaju, a nijedna nije gotova, a zakašnjele sigurnosne kopije ({t:health.problem.snapshots}) i arhiviranje izmjena baze ({t:health.problem.archive}) nakon sat vremena, jer toliko može trajati prva kopija nakon ažuriranja. [Izvor korisnika](help:admin/sources) koji se ne može pročitati ({t:health.problem.source}) prijavljuje se nakon 2 sata, uz njegov naziv. [Pričuvna instalacija](help:admin/standby) koja ne prati ({t:health.problem.standby}) ili stara glavna koja čeka ({t:health.problem.replaced}) prijavljuje se nakon 10 minuta, a adresa para koju glavna ne drži ({t:health.problem.address}) nakon 2 minute. Pričuva koja zbog nečega ne bi preuzela sama kad glavna padne ({t:health.problem.takeover}) prijavljuje se nakon 10 minuta, osim kad par nema svjedoka, jer se takva pričuva promiče ručno. Zakašnjela {t:health.offsite} ({t:health.problem.offsite}), disk s manje od 10 % slobodnog prostora, noćna sigurnosna kopija koja nije uspjela ({t:health.problem.snapshot}) i spremište sigurnosnih kopija u kojem je noćna provjera našla oštećenje ({t:health.problem.repository}) prijavljuju se odmah, uz razlog. Neuspjela kopija prestaje biti problem čim se napravi iduća, a oštećeno spremište kad ga noćna provjera nađe ispravnim.

Prijavljeni problem stoji među [alarmima](help:computers/alarms) uz vrijeme kada je prvi put uočen, upisuje se u [dnevnik](help:admin/journal) i stiže kao obavijest u preglednike svih administratora koji su uključili obavijesti. U dnevniku je red koji stoji opisan riječima {t:health.problem.queue}, a disk riječima {t:health.problem.disk}. Dok traje, obavijest se ponavlja svakih 12 sati. Kada problem prestane, stiže obavijest, problem nestaje iz alarma, a u dnevnik se upisuje da je riješen.

### Usluge

{t:health.service.database}, {t:health.service.converter}, {t:health.service.printer}, {t:health.service.ocr} i {t:health.service.meetings} provjeravaju se pri svakom učitavanju. {t:health.service.relay} prikazuje se samo na instalaciji koja ga ima. {t:health.service.outside} provjerava dolazi li se do poslužitelja sastanaka na javnoj adresi instalacije, a {t:health.service.dns} prikazuje se samo uz token za DNS zapise i pokazuje je li ih zadnje praćenje adrese uspjelo; oboje opisuje [Mreža](help:admin/network).

### Sigurnosne kopije

Sigurnosne kopije rade se svake noći i prije svakog ažuriranja. Uz {t:health.snapshots.newest} i {t:health.snapshots.due} piše kada je napravljena posljednja i kada se radi iduća, a uz {t:health.snapshots.count} koliko ih se čuva. Ako noćna kopija izostane, ovdje se pojavljuje upozorenje s naredbom koja prikazuje razlog, a dok kopije još nema, piše: {t:health.snapshots.none}

Svake noći, nakon kopije ili njezina neuspjeha, Ponistra provjerava spremište sigurnosnih kopija: jesu li u njemu svi dijelovi koje kopije trebaju, a usput čita sedminu spremljenih podataka, tako da se svaki pročita jednom tjedno. Uz {t:health.snapshots.checked} piše kada je spremište posljednji put provjereno, a nađe li provjera oštećenje, piše {t:health.snapshots.checkError} s prvim nalazom. Oštećeno spremište popravlja se na poslužitelju, prema uputama koje `restic check` ispiše.

Između dviju kopija Ponistra svakih 15 minuta sprema promjene baze i nove datoteke, a uz {t:health.snapshots.archived} piše kada su posljednji put spremljene. Ne može li ih spremiti uopće, piše {t:health.snapshots.archiveError} s razlogom, a ne stigne li ih spremiti na vrijeme: {t:health.snapshots.archiveLate} Tako se instalacija na poslužitelju može vratiti na bilo koji trenutak posljednjih 7 dana: `ponistra restore "2026-11-10 14:35"`. Bez trenutka `ponistra restore` vraća najnovije stanje koje kopije imaju, a s oznakom kopije onakvo kakvo je bilo kad je kopija napravljena. Datoteka koju više ništa ne koristi ostaje na disku još 7 dana, jer je može zatrebati baza vraćena na raniji trenutak.

### Prostor i redovi

Pod {t:health.storage} piše koliko zauzimaju {t:health.stored.database} i {t:health.stored.files}, uz {t:health.stored.dead} koliko zauzimaju izbrisane datoteke koje još čekaju, a za svaki disk koliko je na njemu slobodno. Disk se naziva po onome što drži: {t:health.disk.files}, {t:health.disk.snapshots} ili {t:health.disk.both}.

Pod {t:health.queues} piše koliko stavki čeka u svakom redu: {t:health.queue.jobs} (koje čekaju ili traju), {t:health.queue.ocr}, {t:health.queue.text} i {t:health.queue.batches}. Red {t:health.queue.unread} broji datoteke koje su pregledane, ali se u njima ne može pretraživati, jer su oštećene ili prevelike.

## Ograničenja

- Stranicu otvara samo administrator.
- Dok kopija izvan poslužitelja nije postavljena, propadne li poslužitelj, propadaju i sigurnosne kopije.
- Na trenutak se vraća najviše 7 dana unatrag; starije kopije vraćaju se samo onakve kakve su bile kad su napravljene.
- Vraćanje na trenutak zaustavlja Ponistru dok traje.
- Obavijest o problemu stiže samo administratoru koji je u nekom pregledniku uključio obavijesti, i samo dok instalacija šalje obavijesti.

## Povezano

- [Alarmi](help:computers/alarms)
- [Kopija izvan poslužitelja](help:admin/offsite)
- [Pričuvna instalacija](help:admin/standby)
- [Dnevnik](help:admin/journal)
- [Obavijesti](help:account/notifications)
