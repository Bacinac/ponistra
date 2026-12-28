# Memorija u bazi

Zapisi memorije agenata čuvaju se u Ponistri, a iz njih nastaju datoteke uputa projekta i prompt koji agent dobiva na početku rada.

## Kako se koristi

### Upute na početku rada

1. Povežite agenta s Ponistrom (vidi [Povezivanje vanjskog agenta](help:agents/connecting)).
2. Agent koji čita datoteke, poput Claude Codea, Codexa ili Antigravityja, upute projekta nalazi u mapi projekta i ne traži ništa.
3. Agent koji ne čita mapu projekta traži upute alatom `memory_prompt`, s ključem projekta, alatom za koji su pisane (`claude`, `codex` ili `antigravity`) i brojem tokena koliko smije potrošiti. U polju `query` može navesti ključne riječi zadatka. Tada se u kazalu prikazuju samo povezane teme i činjenice, poredane prema podudarnosti. Obvezna pravila ostaju cijela. Pravila na temu tada dobiva kao popis sažetaka i čita ih alatom `memory_read`. Polje `selection` prikazuje razlog odabira ili izostavljanja svakog dostupnog zapisa. Priprema sadržaja ne potvrđuje da ga je pogon učitao.

### Vještine

1. Vještina je pravilo vrste `skill` koje se učitava na temu: način na koji se radi jedna vrsta zadatka, poput otvaranja kruga chatova ili pisanja plana projekta. Njezin sažetak je opis vještine, koji agentu kaže kad vrijedi, tekst su koraci, a uz njih može nositi datoteke teksta, poput stranice koju vještina piše na ploču.
2. Claude Code, Codex i Antigravity vještine za sve nalaze u svojoj mapi u domu i učitaju vještinu kad zadatak dođe na njezinu temu; u Claude Codeu je vlasnik pozove i imenom, npr. `/plan`.
3. Svaki drugi agent vještine navodi alatom `list_skills`, za sve ili, s ključem projekta, i one projekta i njegova domaćina. Cijelu vještinu čita alatom `memory_read`, a jednu njezinu datoteku alatom `memory_read` s `file`.
4. Izmjenu vještine agent predlaže alatom `memory_write`, s `kind` `skill`, `load` `topic` i datotekama koje mijenja u `files`, gdje `null` briše datoteku. Kao za svako pravilo, vlasnik prijedlog prihvaća ili odbija, a prijedlog pokazuje i datoteke.
5. Na kartici {t:workspace.view.memory} redak vještine umjesto razreda kaže {t:memory.records.skill}, a otvoreni redak navodi {t:memory.records.files} s veličinom. Obrazac vještine nema razreda ni načina učitavanja, jer se oni ne mijenjaju.

### Traženje i čitanje zapisa

1. Agent alatom `memory_search` traži zapise po riječima, u cijeloj memoriji ili u jednom projektu. Alatom `memory_health` provjerava nedostaju li sažeci, ponavljaju li se sažeci ili imena vještina i vode li poveznice do zapisa. Provjera obuhvaća dostupne aktivne zapise projekta, domaćina i opće upute. Ne mijenja zapise ni njihov poredak. Uz naziv i tekst pretražuju se povezani pojmovi na hrvatskom i engleskom. Polje `related` prima do pet prijevoda ili preformuliranih upita.
2. Svaki pogodak nosi projekt, ime, redak iz kazala i odlomak u kojem su riječi nađene.
3. Cijeli zapis agent čita alatom `memory_read`, po projektu i imenu. Poveznica može sadržavati ime zapisa, oznaku `projekt/ime` ili naziv objavljene vještine u istom projektu. Dvostruke uglate zagrade napisane kao kod nisu poveznica. Agent vidi cilj samo ako ga smije čitati.

### Zapisi na kartici Memorija

1. Na traci modula pritisnite {t:rail.projects}, pa {t:workspace.view.memory} na vrhu stranice.
2. Pod {t:memory.records} odaberite {t:memory.records.scope}: {t:workspace.general}, domaćina ili projekt. Uz svaki stoji broj zapisa.
3. Zapisi su složeni redom kojim stižu agentima. Redak pokazuje razred, ime, sažetak i koliko su ga agenti koristili u zadnjih 90 dana s danom zadnjeg korištenja, ili {t:memory.records.unused}; pritiskom se otvaraju tekst, razlog i porijeklo. Zapis koji još čuvaju datoteke memorije označen je s {t:memory.records.fromFiles} i ne može se mijenjati.
4. {t:memory.records.edit} otvara zapis u obrascu, a {t:memory.records.remove} ga briše nakon potvrde {t:memory.records.removeHeading} Revizija ostaje.
5. {t:memory.records.new} otvara isti obrazac za novi zapis u odabranom opsegu. Vaš zapis, i pravilo, upisuje se odmah, a datoteke uputa objavljenog opsega pišu se ponovno. Kad u opsegu nema ničega, piše {t:memory.records.none}
6. {t:memory.records.published} uz odabrani opseg uključuje izdavanje: njegove datoteke uputa od tada se pišu iz zapisa, a uvoz ih više ne čita. Uključuje se tek kad u opsegu ne stoji nijedna uputa uvezena u cjelini i kad pravila stanu u proračun; datoteke se pišu odmah. Za projekt se uz to gasi Claude Codeova vlastita memorija (`autoMemoryEnabled: false` u `.claude/settings.local.json`). Isključeno, datoteke ostaju kakve jesu i opet ih čuva onaj tko ih uređuje, a sljedeći uvoz ih čita.

Obrazac ima polja:

- {t:memory.records.name}: mala slova, brojke i crtice; ne mijenja se nakon upisa.
- {t:memory.records.grade}: {t:memory.grade.rule} ili {t:memory.grade.fact}.
- {t:memory.records.load}, samo za pravilo: {t:memory.load.always}, {t:memory.load.topic} ili {t:memory.load.demand}.
- {t:memory.records.sensitivity}: {t:memory.sensitivity.public} (ulazi u `CLAUDE.md` u gitu), {t:memory.sensitivity.internal} ili {t:memory.sensitivity.secret} (nikad u datotekama).
- {t:memory.records.hook}: jedan redak od najviše 300 znakova, a vještine od najviše 1.024.
- {t:memory.records.body}, {t:memory.records.why} i {t:memory.records.how}. Pravilo se piše u zapovjednom načinu i mora imati razlog; vještina ne mora.
- {t:memory.records.origin} ({t:memory.origin.owner}, {t:memory.origin.agent}, a za uvezeni zapis {t:memory.origin.import}), {t:memory.records.saidOn} i {t:memory.records.cause}: tko je zapis odlučio, kojeg dana i nakon čega (incident, sesija).
- {t:memory.records.priority} za pravila može biti {t:memory.level.mandatory}, {t:memory.level.standard} ili {t:memory.level.preference}.
- {t:memory.records.kind} može biti {t:memory.kind.reference}, {t:memory.kind.trap}, {t:memory.kind.decision} ili {t:memory.kind.measurement}.
- Zapis s oznakom {t:memory.state.verified} dostupan je svojim čitateljima. Zapisi s oznakama {t:memory.state.unverified} i {t:memory.state.obsolete} izostavljaju se iz pretraživanja i uputa.

### Upis zapisa

1. Agent piše zapis na engleskom alatom `memory_write`. Ponistra zasebno provjerava jezik naslova, sažetka, teksta, obrazloženja i uputa, uključujući pri predaji i primjeni prijedloga. Naredbe stavite između obrnutih jednostrukih navodnika, a doslovne primjere u navodnike. Za činjenicu navodi izvor u polju `cause` i točan izvadak iz datoteke zadnje predaje koda ili rezultata alata u polju `evidence`. Bez dokaza nova se činjenica sprema kao neprovjerena i ne prikazuje agentima.
2. Zapis istog imena se mijenja, a prethodno stanje ostaje kao revizija.
3. Za provjereni zapis Ponistra osvježava objavljene upute.
4. Za već donesenu odluku agent u `evidence` prenosi jednu cijelu poruku vlasnika među njegovih posljednjih deset. Radni prostor pronalazi poruku u razgovoru, a Claude Code zasebno provjerava njezino značenje zajedno s onim što je agent rekao neposredno prije nje i onim što je vlasnik rekao nakon nje. Izmjena postojećeg zapisa provjerava se po poljima i redcima koje mijenja, a ne po cijelom zapisu. Odbijeni upis navodi provjeru koja nije prošla, a kad se značenje ne podudara, i razlog provjere. Potvrđena radna pravila i preferencije bez sukoba upisuju se automatski. Obvezne granice, zamjene, izmjene priloženih datoteka i neriješene odluke prikazuju se na kartici [Memorija agenta](help:agents/memory).

### Uklanjanje zapisa

1. Agent alatom `memory_remove` uklanja zapis po projektu i imenu, s razlogom.
2. Činjenica se uklanja odmah, a revizija ostaje.
3. Pravilo se uklanja tek kad vlasnik prihvati prijedlog.

### Rastavljanje uputa

Upute uvezene u cjelini rastavljaju se u pojedinačne zapise naredbom `manage.py propose_records <datoteka>` (ili `-` za standardni ulaz) na poslužitelju. Datoteka u JSON-u navodi skupine, svaku s naslovom, razlogom i preporukom, a u njima zapise s opsegom, imenom i poljima zapisa. Svaki zapis postaje prijedlog i prolazi istu provjeru kao svaki drugi unos; odbije li se ijedan, ne predlaže se ništa i poruka imenuje opseg i zapis. Skupine se dodaju uz one koje već čekaju, a vlasnik dobiva jednu obavijest. Zapis koji nosi `replaces` stoji, kad se prihvati, umjesto imenovanih zapisa, najčešće uputa uvezenih u cjelini: samo ime je zapis istog opsega, `opseg/ime` zapis bilo kojeg opsega (`general/ime` za opće), a popis imenuje više njih, pa pravilo ponovljeno u više projekata postaje jedno opće pravilo. Povratom prijedloga svaki se zamijenjeni zapis vraća na svoje mjesto, a svaki dotaknuti opseg izdaje se ponovno.

### Pregled za vlasnika

Vlasnik radnog prostora vidi što bi zapisi dali projektu na adresi `/api/memory/published?scope=<ključ>`, s brojem bajtova i tokena svake datoteke, a prompt za vlastitog agenta nad API-jem na adresi `/api/memory/prompt?scope=<ključ>&tool=claude&budget=<tokeni>`.

## Kako radi

Zapis ima razred. Činjenica stoji kao jedan redak u kazalu. Tijek sesije ne upisuje se u memoriju: stanje ide u korak plana, ono što je napravljeno u poruku commita, odluka u prijedlog pravila, a u memoriju samo činjenica ili zamka koju kod ne pokazuje. Pravilo ima sažetak, puni tekst i način učitavanja:

- Uvijek: agent u svakoj sesiji dobiva sažetak, a uz njega u uglatim zagradama ime po kojem čita puni tekst.
- Na temu: pravilo se izdaje kao skill. Agent na početku vidi samo sažetak, koji kaže kad pravilo vrijedi, a puni tekst učitava kad zadatak dođe na tu temu.
- Na upit: pravilo stoji samo u kazalu.

Upute koje su se uvezle iz datoteke `CLAUDE.md` ostaju jedan zapis i izdaju se cijele dok se ne razlože u pojedinačna pravila. Redoslijed u svakom sloju određuju prioritet, razred, koliko su ga agenti koristili u zadnjih 90 dana i dan kad je zapis zadnji put potvrđen, pa je tekst isti dok se ništa ne promijeni. Korištenje je zapis među pogocima alata `memory_search` ili pročitan cijeli alatom `memory_read`; datoteke i upute koje čita svaka sesija ne broje se. Korištenje se broji po potencijama broja dva, pa ga jedno korištenje više rijetko pomakne, i nikad ne podigne zapis iznad većeg prioriteta ili razreda. Kad pravila sloja padaju u više razina prioriteta, svaka razina stoji pod svojim naslovom: Hard limits, Working rules i Further rules.

Svaki sloj ima proračun tokena: opće upute 4.000, domaćin 2.500, projekt 7.500, i kazalo 1.500. Pravila preko proračuna se ne režu, nego se izdavanje odbija dok se pravila ne skrate. Kazalo uzima onoliko redaka koliko stane i na kraju kaže koliko ih je još.

Opće upute izdaju se u dvije datoteke pokraj globalnog `CLAUDE.md` radnog prostora: `CLAUDE.md` za Claude i `AGENTS.md` za Codex i Antigravity, Googleov CLI, isti zapisi s riječima svakog alata. Radni prostor usmjeri `~/.codex/AGENTS.md` i `~/.gemini/AGENTS.md` na taj `AGENTS.md`, osim ako ondje već stoji vlasnikova datoteka.

Za projekt nastaju pet datoteka s napomenom da su izdane iz baze i da se ne uređuju ručno:

- `CLAUDE.md` i `AGENTS.md` u gitu nose samo javna pravila projekta.
- `CLAUDE.local.md` nosi interna pravila, kazalo činjenica i gdje stoji plan.
- `AGENTS.override.md` za Codex nosi pravila domaćina i projekta, poveznicu na plan i kazalo do ukupno 32 KiB. Opće upute dodaju se samo ako ih Ponistra ne izdaje u kućnoj mapi.
- `.agents/rules/memory.md` za Antigravity, uz `AGENTS.md` projekta, nosi pravila domaćina, interna pravila projekta, gdje stoji plan i kazalo činjenica u jednoj datoteci do 24.000 bajtova, jer Antigravity svaku datoteku pravila reže ondje i ne čita ništa iznad mape projekta.
- `.claude/skills/memory-<ime>/SKILL.md` i `.agents/skills/memory-<ime>/SKILL.md` nose svako pravilo na temu iz projekta i njegova domaćina, za Claude i za Codex isti tekst, a skillove Codexa čita i Antigravity. Skill pravila koje više nije na temu briše se.

Pravila na temu za sve, a među njima i vještine, izdaju se jednom u dom, u mape koje navodi radni prostor, gdje svaki pogon čita vještine za svaku mapu: `~/.claude/skills` za Claude Code, `~/.agents/skills` za Codex i `~/.gemini/config/skills` za Antigravityjev CLI. Svaka mapa dobiva riječi uputa koje čita njezin pogon: Claudeove za pogon koji čita `CLAUDE.md`, a riječi `AGENTS.md` za ostale. Pogon koji radni prostor doda dobiva vještine bez izmjene u Ponistri. Vještina zadržava svoje ime, a svako drugo pravilo dobiva prefiks `memory-`; datoteke vještine stoje pokraj njezina `SKILL.md`, a one u Markdownu također s riječima alata. Mapa ondje je Ponistrina dok njezin `SKILL.md` kaže da je izdan iz baze, i samo se takva mapa ili njezine datoteke ikad mijenjaju ili brišu. Vlasnikova mapa istog imena ostaje kakva jest i izdavanje je tada imenuje porukom `skills_kept`, osim ako ju je uvoz uzeo i otad se nije promijenila: tada se zamijeni.

Uvoz iz te tri mape uzima i vlasnikove vještine, i dok se opće upute izdaju iz baze, jer vlasnikova mapa nije datoteka koju piše Ponistra. Svako ime uzima jednom, najprije iz mape Claudea, pa Codexa, pa Antigravityja: jedan zapis po vještini, s njezinim `SKILL.md` i datotekama, uspoređen s njima do bajta. Mapa bez `SKILL.md` nije vještina. Vještina s datotekom koja nije tekst zaustavlja uvoz uz svoje ime, jer zapis čuva samo tekst.

Svaka mapa koju stranica {t:rail.projects} navodi ima svoj opseg: korijen radnog prostora je domaćin, a svaka mapa projekta projekt pod imenom mape, s pločom svog plana i domaćinom čija ga mapa drži. Projekt započet nakon toga dobiva opseg prvi put kad kartica {t:workspace.view.memory} navede opsege ili ga agent imenuje, neizdan dok se izdavanje ne uključi.

Projekt bez mape u radnom prostoru, arhivirani, ne dobiva datoteke: uključen, njegovi zapisi stoje samo u bazi.

Od plana datoteke nose samo naslov i adresu ploče plana projekta te da se stanje, koraci i otvorene odluke čitaju ondje. Ništa s ploče ne prepisuje se u njih, jer bi datoteka napisana kad se promijeni memorija i dalje govorila ono što ploča više ne govori.

Tajni zapisi nikad ne ulaze u datoteke. Zapis dodijeljen pojedinim agentima dobivaju samo ti agenti, i to samo kroz alate. Zamijenjeni zapis i zapis kojemu je istekla valjanost ne ulaze nigdje.

Svaki zapis ulazi istim putem, upisao ga agent, vlasnik u obrascu ili rastavljanje uvezenih uputa, i prolazi istu provjeru. Porijeklo, odnosno tko je zapis odlučio, kojeg dana i nakon čega, stoji samo u svojim poljima. Datum u sažetku ili u tekstu pravila odbija se, kao i rečenica o tome tko je što rekao ili tražio bilo gdje u tekstu (primjerice „Ivo je rekao”, „korisnik tražio”, „(Ivo 12.11.)”). Tekst unutar oznake koda se ne provjerava.

Upis kroz `memory_write` provjerava postoji li zapis sa sličnim retkom za kazalo. Ako postoji, upis se odbija s imenima sličnih zapisa, pa agent mijenja postojeći ili izričito kaže da je zapis nov. Zapis može nositi ključ koraka plana kojemu pripada i ime zapisa koji zamjenjuje, kao `opseg/ime` kad stoji u drugom opsegu, ili popis takvih imena kad zamjenjuje više njih.

## Ograničenja

Zahtjev koji treba odluku postaje prijedlog. Prijedlog pokazuje kako bi zapis izgledao, uz razred i način učitavanja te osjetljivost, prioritet i porijeklo kad nisu uobičajeni (interno, 0, vlasnik). Prihvaćeni prijedlog upisuje se samo ako se zapis u međuvremenu nije promijenio; inače zastarijeva. Povratom se vraća stanje prije prijedloga, opet samo dok je zapis onakav kakvim ga je prijedlog ostavio. Novi zapis može se upisati u svaki opseg, i u onaj čije se upute još ne izdaju iz baze; tada se nalazi pretragom i čeka da se izdavanje uključi. Zapis uvezen iz datoteke u takvom opsegu ne mijenja se i ne uklanja dok ga datoteke čuvaju, jer bi ga sljedeći uvoz prepisao. Upute uvezene u cjelini ne mijenjaju se kao zapis dok se ne rastave. Datoteke i skillovi koji ostaju na računalu pišu se samo ako ih `.gitignore` projekta navodi. Ime vještine ima najviše 64 znaka, a njezine datoteke su najviše 64 teksta od ukupno najviše 1 MB, svaki najviše četiri mape duboko u mapi vještine.

Poruke koje agent može dobiti:

- `memory_dated`: datum stoji u sažetku ili u tekstu pravila; ide u `said_on`.
- `memory_attributed`: tekst kaže tko je što rekao; to ide u `origin` i `cause`.
- `memory_why`: pravilo nema razlog (`why`).
- `invalid_record_name`, `invalid_record_hook`, `invalid_record_origin`, `invalid_said_on`, `invalid_cause`, `invalid_priority`: ime nije od malih slova, brojki i crtica, sažetak nije jedan redak do 300 znakova (vještine do 1.024), porijeklo nije `owner` ili `agent`, dan nije datum do danas, povod nije jedan redak ili razina pravila nije valjana.
- `invalid_skill`: vještina nije pravilo koje se učitava na temu ili joj je ime dulje od 64 znaka.
- `invalid_skill_files`: datoteke na zapisu koji nije vještina, ili put datoteke izlazi iz mape vještine, imenuje `SKILL.md` ili nije tekst.
- `skill_too_large`: datoteke vještine zajedno prelaze 1 MB.
- `no_file`: vještina nema datoteke tog puta.
- `skills_kept`: mapa vještine u domu je vlasnikova i uvoz je nije uzeo ovakvu kakva je sad; ostalo se izdaje, a ta mapa ostaje.
- `workspace_outdated`: radni prostor je izdanje iza i ne navodi mape vještina; vještine za sve izdaju se kad se ažurira.
- `kept_whole`: upute uvezene u cjelini ne mijenjaju se kao zapis.
- `invalid_reason`: prijedlog pravila nema razlog.
- `unchanged`: prijedlog ne mijenja ništa.
- `kept_in_files`: zapis je uvezen, a datoteke ga još čuvaju.
- `alike`: postoji sličan zapis; promijenite njega ili upišite zapis kao nov.
- `no_scope`, `no_record`: projekt ili zapis tog imena ne postoji ili ga agent ne smije vidjeti.
- `over_budget`: pravila ne stanu u proračun tokena; skratite ih ili povećajte proračun prompta.
- `not_decomposed`: u opsegu još stoje upute uvezene u cjelini; izdavanje se uključuje tek kad se rastave.
- `not_ignored`: `.gitignore` projekta ne navodi `CLAUDE.local.md`, `AGENTS.override.md`, `.agents/rules/memory.md`, `.claude/skills/memory-*` ili `.agents/skills/memory-*`.

## Povezano

- [Memorija agenta](help:agents/memory)
- [Povezivanje vanjskog agenta](help:agents/connecting)
