# Memorija u bazi

Zapisi memorije agenata čuvaju se u Ponistri, a iz njih nastaju datoteke uputa projekta i prompt koji agent dobiva na početku rada.

## Kako se koristi

### Upute na početku rada

1. Povežite agenta s Ponistrom (vidi [Povezivanje vanjskog agenta](help:agents/connecting)).
2. Agent koji čita datoteke, poput Claude Codea ili Codexa, upute projekta nalazi u mapi projekta i ne traži ništa.
3. Agent koji ne čita mapu projekta traži upute alatom `memory_prompt`, s ključem projekta, alatom za koji su pisane (`claude` ili `codex`) i brojem tokena koliko smije potrošiti. Pravila na temu tada dobiva kao popis sažetaka i čita ih alatom `memory_read`.

### Traženje i čitanje zapisa

1. Agent alatom `memory_search` traži zapise po riječima, u cijeloj memoriji ili u jednom projektu.
2. Svaki pogodak nosi projekt, ime, redak iz kazala i odlomak u kojem su riječi nađene.
3. Cijeli zapis agent čita alatom `memory_read`, po projektu i imenu.

### Upis zapisa

1. Agent alatom `memory_write` upisuje činjenicu ili zapis povijesti u projekt, s imenom, retkom za kazalo i tekstom.
2. Zapis istog imena se mijenja, a prethodno stanje ostaje kao revizija.
3. Datoteke uputa tog projekta odmah se pišu ponovno.
4. Pravilo agent upisuje istim alatom, s razlogom i načinom učitavanja, ali ono se ne upisuje odmah: postaje prijedlog na kartici [Memorija agenta](help:agents/memory), a vlasnik dobiva obavijest s gumbima za prihvaćanje i odbijanje.

### Uklanjanje zapisa

1. Agent alatom `memory_remove` uklanja zapis po projektu i imenu, s razlogom.
2. Činjenica ili zapis povijesti uklanja se odmah, a revizija ostaje.
3. Pravilo se uklanja tek kad vlasnik prihvati prijedlog.

### Pregled za vlasnika

Vlasnik radnog prostora vidi što bi zapisi dali projektu na adresi `/api/memory/published?scope=<ključ>`, s brojem bajtova i tokena svake datoteke, a prompt za vlastitog agenta nad API-jem na adresi `/api/memory/prompt?scope=<ključ>&tool=claude&budget=<tokeni>`.

## Kako radi

Zapis ima razred. Činjenica stoji kao jedan redak u kazalu, a povijest se nalazi samo pretragom. Pravilo ima sažetak, puni tekst i način učitavanja:

- Uvijek: agent u svakoj sesiji dobiva sažetak, a uz njega u uglatim zagradama ime po kojem čita puni tekst.
- Na temu: pravilo se izdaje kao skill. Agent na početku vidi samo sažetak, koji kaže kad pravilo vrijedi, a puni tekst učitava kad zadatak dođe na tu temu.
- Na upit: pravilo stoji samo u kazalu.

Upute koje su se uvezle iz datoteke `CLAUDE.md` ostaju jedan zapis i izdaju se cijele dok se ne razlože u pojedinačna pravila. Redoslijed u svakom sloju određuju prioritet, razred i dan kad je zapis zadnji put potvrđen, pa je tekst isti dok se ništa ne promijeni.

Svaki sloj ima proračun tokena: opće upute 4.000, domaćin 2.500, projekt 7.500, kazalo 1.500 i izvod iz plana 800. Pravila preko proračuna se ne režu, nego se izdavanje odbija dok se pravila ne skrate. Kazalo uzima onoliko redaka koliko stane i na kraju kaže koliko ih je još.

Za projekt nastaju četiri datoteke s napomenom da su izdane iz baze i da se ne uređuju ručno:

- `CLAUDE.md` i `AGENTS.md` u gitu nose samo javna pravila projekta.
- `CLAUDE.local.md` nosi interna pravila, kazalo činjenica i izvod iz plana.
- `AGENTS.override.md` nosi sve slojeve u jednoj datoteci do 32 KiB, jer Codex čita jednu datoteku po mapi.
- `.claude/skills/memory-<ime>/SKILL.md` i `.agents/skills/memory-<ime>/SKILL.md` nose svako pravilo na temu, iz projekta, njegova domaćina i općih uputa, za Claude i za Codex isti tekst. Skill pravila koje više nije na temu briše se.

Izvod iz plana čita se s ploče plana projekta: što je u radu, sljedeći koraci i odluke koje čekaju vlasnika. Stanje ostaje na ploči i ne prepisuje se u memoriju.

Tajni zapisi nikad ne ulaze u datoteke. Zapis dodijeljen pojedinim agentima dobivaju samo ti agenti, i to samo kroz alate. Zamijenjeni zapis i zapis kojemu je istekla valjanost ne ulaze nigdje.

Upis kroz `memory_write` provjerava postoji li zapis sa sličnim retkom za kazalo. Ako postoji, upis se odbija s imenima sličnih zapisa, pa agent mijenja postojeći ili izričito kaže da je zapis nov. Zapis može nositi ključ koraka plana kojemu pripada i ime zapisa koji zamjenjuje.

## Ograničenja

Pravilo, i novo i izmijenjeno i uklonjeno, ulazi u bazu tek kad vlasnik prihvati prijedlog. Prijedlog pokazuje kako bi zapis izgledao, uz razred, način učitavanja i osjetljivost. Prihvaćeni prijedlog upisuje se samo ako se zapis u međuvremenu nije promijenio; inače zastarijeva. Povratom se vraća stanje prije prijedloga, opet samo dok je zapis onakav kakvim ga je prijedlog ostavio. Prijedlog pravila može se dati i za projekt čije se upute još ne izdaju iz baze, i tada pravilo čeka da se izdavanje uključi. Uvezene upute iz takvog projekta ne mogu se ukloniti dok ih datoteke čuvaju. Upis vrijedi samo za projekt čije se upute izdaju iz baze; dok memoriju projekta čuvaju datoteke, sljedeći uvoz bi upis prepisao, pa se odbija. Datoteke i skillovi koji ostaju na računalu pišu se samo ako ih `.gitignore` projekta navodi.

Poruke koje agent može dobiti:

- `invalid_reason`: prijedlog pravila nema razlog.
- `unchanged`: prijedlog ne mijenja ništa.
- `kept_in_files`: memoriju tog projekta još čuvaju datoteke.
- `alike`: postoji sličan zapis; promijenite njega ili upišite zapis kao nov.
- `no_scope`, `no_record`: projekt ili zapis tog imena ne postoji ili ga agent ne smije vidjeti.
- `over_budget`: pravila ne stanu u proračun tokena; skratite ih ili povećajte proračun prompta.
- `not_ignored`: `.gitignore` projekta ne navodi `CLAUDE.local.md`, `AGENTS.override.md`, `.claude/skills/memory-*` ili `.agents/skills/memory-*`.

## Povezano

- [Memorija agenta](help:agents/memory)
- [Povezivanje vanjskog agenta](help:agents/connecting)
