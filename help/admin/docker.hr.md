# Docker domaćini

Docker na poslužitelju do kojega instalacija dolazi SSH-om: stogovi iz mapa s compose datotekom upravljaju se u Datotekama, a kontejneri, slike, volumeni i mreže domaćina u Infri.

## Kako se koristi

### Novi domaćin

1. U [Datotekama](/files) dodajte poslužitelj kao [SFTP lokaciju](help:documents/locations), ako već nije.
2. Otvorite {t:rail.computers}, u lijevom stupcu odaberite {t:docker.kind.containers} i pod {t:docker.hosts} pritisnite {t:docker.hostNew}.
3. Odaberite lokaciju i pritisnite {t:docker.hostAdd}.
4. Otvorite {t:docker.hostKeys} i u retku domaćina pritisnite {t:docker.copyAuthorized} i dodajte kopirani redak u `~/.ssh/authorized_keys` računa te lokacije na poslužitelju. Račun mora biti u grupi `docker`.
5. U izborniku retka odaberite {t:docker.hostOpen}; kad stranica pokaže inačicu Dockera, domaćin radi.

Poruka {t:docker.noCandidates} znači da nema SFTP lokacije koju posjedujete, a koja već nije domaćin.

### Stog u Datotekama

1. U [Datotekama](/files) otvorite lokaciju domaćina pod uređajem, tunelom ili poslužiteljem na kojem leži i uđite u mapu stoga, mapu s datotekom `compose.yaml`, `compose.yml`, `docker-compose.yaml` ili `docker-compose.yml`.
2. Iznad datoteka stoji {t:docker.stack} s kontejnerima i njihovim stanjem, a uz njih {t:docker.stackDown} dok stog ne radi.
3. Pritisnite {t:docker.verb.up} za pokretanje stoga ili u izborniku do njega odaberite {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} ili {t:docker.verb.down}. Posljednje dvije najprije traže potvrdu. Prozor ispisuje što Docker Compose radi i kako je završio. Gumb je zasivljen dok ne bi ništa promijenio: {t:docker.verb.up} dok svi kontejneri rade kako kažu compose datoteka i njezin `.env`, {t:docker.verb.restart} i {t:docker.verb.stop} dok nijedan ne radi, {t:docker.verb.down} dok ništa nije ostalo. Kad domaćin ne može reći bi li {t:docker.verb.up} išta promijenio, gost kaže {t:docker.changeUnknownGuest} a server {t:docker.changeUnknownKey} Gumb tada ostaje dostupan.
4. Compose datoteku uređujete kao svaku drugu tekstnu datoteku: otvorite je dvoklikom, a izmjenu primijenite s {t:docker.verb.up}.
5. U korijenu lokacije gumb {t:docker.host} vodi na stranicu domaćina.

### Svi domaćini

{t:docker.kind.containers} u lijevom stupcu [Infre](/computers) ima redak za svaki Docker domaćin do kojega dopirete: lokacije koje je administrator učinio domaćinima i pokrenute goste s Dockerom na računalima kojima upravljate. Redak pokazuje CPU, memoriju, disk, mrežu i kontejnere domaćina (rade / svi) i vodi na stranicu gosta, a za lokaciju na stranicu domaćina. Domaćini s kvarom stoje prvi, a uz onaj koji ne odgovara piše razlog. Gost kojega je netko ugasio ima žutu oznaku i {t:docker.hostStopped}; to nije kvar i ne diže alarm. Gost koji se srušio sam jest kvar.

U kvaru su kontejneri koji se stalno ponovno pokreću, koji su neispravni ili u stanju {t:docker.state.unhealthy} i oni koji su završili s greškom. Kontejner koji je odradio svoje i završio, ili ga je netko zaustavio, nije kvar.

### Stranica domaćina

1. Otvorite je retkom domaćina ili gumbom {t:docker.host} u Datotekama. Na vrhu su grafovi CPU-a, memorije, diska i mreže za zadnji dan.
2. {t:docker.kind.containers} ima redak za svaki stog, a kontejneri izvan stogova su pod {t:docker.noStack}, s onim što njegovi kontejneri sada zauzimaju: {t:machine.resource.cpu} u %, {t:machine.resource.memory} u GB i {t:machine.chart.network} u MB/s, s jedinicama u zaglavljima stupaca. Svaki kontejner ima kvadratić koji vodi na njegovu stranicu. Ispod stoga vide se samo kontejneri u kvaru; za sve pritisnite naziv stoga. Desni klik ili dugi pritisak na redak stoga ili kontejnera nudi {t:computers.rename}: naziv po želji čuva Ponistra, a Dockerov ostaje isti i stoji u retku stoga ispod naziva.
3. Gumbi u retku stoga su {t:docker.verb.up}, {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} i {t:docker.verb.down}. Prije zaustavljanja prozor kaže: {t:docker.warning.stop} Prije spuštanja: {t:docker.warning.down} {t:docker.verb.up} traži potvrdu samo kad bi uz to uklonio kontejnere, i navodi ih. Gumbi su zasivljeni kao u Datotekama.
4. Gumbi u retku kontejnera su {t:docker.logs}, {t:docker.shell}, {t:docker.restart} i {t:docker.stop} ili {t:docker.start}; {t:docker.restart} je zasivljen dok je kontejner zaustavljen.
5. {t:docker.kind.images}, {t:docker.kind.volumes} i {t:docker.kind.networks} složeni su pod {t:docker.notInUse} i {t:docker.inUse}, s brojem i, za slike, veličinom. Pojedinačnu stavku koja se ne koristi uklanjate s {t:docker.remove}.
6. Gumbi ispod popisa uklanjaju sve nekorišteno odjednom: {t:docker.prune.containers}, {t:docker.prune.images}, {t:docker.prune.builder}, {t:docker.prune.volumes} i {t:docker.prune.networks}. Svaki je zasivljen dok nema što ukloniti. Nakon potvrde na vrhu stoji koliko je uklonjeno i koliko je mjesta oslobođeno.

### Stranica kontejnera

1. Pritisnite naziv kontejnera. Uz naziv je njegovo stanje, a gumbi su {t:docker.shell}, {t:docker.start}, {t:docker.restart} i {t:docker.stop}, kao na stranici gosta; izbornik do njih ima {t:docker.pause} ili {t:docker.unpause}, {t:docker.kill} i {t:docker.remove}. {t:docker.kill} ga prekida odmah, bez čekanja da dovrši posao, i najprije traži potvrdu. Ukloniti se može samo zaustavljeni kontejner. {t:computers.rename} je i ovdje, u tom izborniku i na desnom kliku ili dugom pritisku na naziv; Dockerov naziv stoji pod {t:machine.guest.details} kao {t:machine.name.technical}.
2. Grafovi pokazuju koliko je trošio zadnji dan.
3. {t:docker.logs} pokazuje zadnjih 500 redaka zapisa i dopisuje nove dok je otvoren.
4. {t:machine.guest.details} navodi {t:docker.image}, {t:docker.restarts}, {t:docker.restartPolicy}, {t:docker.health} i, za kontejner koji je završio, {t:docker.exitCode}.
5. {t:docker.kind.networks} ima njegove adrese i {t:docker.ports}, za kontejner gosta najprije adresu i port gosta kao niže, {t:docker.kind.volumes} ono što je u njega montirano, a {t:docker.labels} njegove oznake.
6. {t:docker.environment} navodi nazive varijabli. {t:docker.showValues} pokazuje njihove vrijednosti, među njima i lozinke, nakon [ponovne potvrde](help:account/confirm).

### Na stranicama računala

Popis gostiju ima stupac {t:docker.kind.containers}, stranica gosta otvara se s njegovim stogovima, a prva stranica računala pokazuje {t:docker.failed} dok ih ima. Kontejneru se pristupa kroz njegovog gosta: uz svaki kontejner gosta stoje adresa gosta i svaki port koji Docker ondje otvara, kao poveznica koja ga otvara, i ime pod kojim ga [Site networks](help:computers/sites) objavljuje, ili {t:docker.notPublished} za port koji je otvoren bez objave. Ispod stogova {t:docker.held} vodi na Docker stranicu gosta. Na stranici kontejnera i domaćina `?tab=` u adresi otvara karticu po nazivu, na primjer `?tab=logs`.

### Docker gosta na računalu

Pokrenuti gost s Dockerom na računalu s Ponistra OS-om Docker je domaćin bez ikakva upisa, bez obzira na to kako je izrađen ili odakle je uvezen: ne dodaje se ovdje i ne traži ključ. Njegove mape u Datotekama pokazuju stog jednako kao lokacija domaćina, a gumb {t:docker.host} u njegovu korijenu vodi na stranicu domaćina. Vidi ga onaj tko upravlja računalom, ne samo administrator; više u [Datotekama gostiju na računalima](help:files/guests).

### Uklanjanje domaćina

1. Pod {t:docker.hosts} u izborniku retka domaćina odaberite {t:docker.hostRemove} i potvrdite.
2. Na poslužitelju izbrišite redak iz `authorized_keys`.

## Kako radi

Instalacija za svaki domaćin stvara vlastiti ključ ed25519 i čuva ga zapečaćenog tajnim ključem instalacije; ključ lokacije za datoteke ostaje zaseban. Redak za `authorized_keys` nosi prisilnu naredbu: tim ključem poslužitelj izvodi samo `docker system dial-stdio`, kojim instalacija razgovara s Dockerovim API-jem, i `docker compose` s jednom od pet radnji stoga u zadanoj mapi. Na svaku drugu naredbu stranica javlja {t:error.docker_command_refused} uz ono što je poslužitelj rekao. Docker na domaćinu vrijedi koliko i root na njemu, pa ga vide i mijenjaju samo administratori.

Veza ide istim putem kao datoteke lokacije: isti poslužitelj, ključ poslužitelja koji je lokacija upamtila, posredni poslužitelj i [VPN tunel](help:admin/tunnels) ako ga lokacija koristi. Domaćina dodaje vlasnik lokacije; administrator s kojim je lokacija podijeljena za uređivanje upravlja njime, a onaj koji je smije samo čitati vidi stanje i zapise.

{t:docker.verb.up} izvodi `docker compose up -d --remove-orphans`, pa se kontejneri koje je compose datoteka izgubila uklanjaju. Stog izrađen iz compose datoteka koje Docker Compose ne bi sam našao u njegovoj mapi ima samo {t:docker.verb.start}, {t:docker.verb.restart} i {t:docker.verb.stop}, a izvode se kontejner po kontejner. Svaka izmjena na domaćinu traži [ponovnu potvrdu](help:account/confirm) ako zadnja nije svježa.

Instalacija prati događaje Dockera na svakom domaćinu, pa se stog, popisi i stanja na otvorenim stranicama osvježavaju sami kad se kontejner pokrene ili zaustavi, i kad to učini netko izvan Ponistre. Kad domaćin nije dostupan, pokušava ponovno, najprije nakon pet sekundi, zatim sve rjeđe, do pet minuta. Gosta u kojem više od pet minuta nakon pokretanja nije našla Docker pita ponovno tek kad se iznova pokrene ili kad otvorite njegovu stranicu Dockera ili njegov stog u Datotekama. Potrošnja kontejnera čita se svake minute, bila stranica otvorena ili ne. Tijek zadnjeg dana čuva se samo u memoriji instalacije, pa počinje iznova kad se Ponistra ponovno pokrene ili ažurira. CPU je svugdje udio cijelog domaćina. Domaćin do kojega se dolazi i SSH-om i kao do gosta računala prikazuje se jednom, kao gost. Instalacija pamti koji Docker pripada kojem gostu, pa domaćin preko SSH-a ne diže vlastiti alarm dok je njegov gost ugašen ni nakon što je gost uklonjen.

Dockeru gosta instalacija ne dolazi SSH-om nego kroz vezu računala: računalo u gostu izvodi `docker system dial-stdio` i `docker compose` s istih pet radnji, kao vaš račun, i svaku izmjenu bilježi u svojim zadacima. Događaje prati i ondje, kroz račun koji upravlja računalom, a u gostu s vlasnikom samo kroz vlasnikov. Gosta koji se tek pokrenuo počinje pratiti unutar pola minute.

Uklanjanje domaćina briše samo njegov ključ u instalaciji; lokacija, njezine datoteke i sve na poslužitelju ostaju.

## Ograničenja

- Docker domaćin može biti samo SFTP lokacija ({t:error.docker_needs_sftp}), i to po jedna ({t:error.docker_host_exists}).
- Prisilna naredba ne dopušta `build` ni ostale naredbe Docker Composea; slike se grade drugdje i preuzimaju s {t:docker.verb.pull}.
- Kontejner koji je završio s kodom 137 ili 143 vrijedi kao zaustavljen, a ne u kvaru, jer ga tako zaustavlja Docker; onaj koji je završio s 137 jer mu je ponestalo memorije u kvaru je.
- Ljuska radi samo u kontejneru koji radi; koristi `bash` ako ga kontejner ima, inače `sh`.
- {t:docker.prune.volumes} briše i imenovane volumene koje nijedan kontejner ne koristi, s podacima; stog koji je spušten s {t:docker.verb.down} ostaje bez njih.
- {t:error.docker_denied} znači da račun nije u grupi: dodajte račun u grupu `docker` na poslužitelju i ponovno se prijavite tim računom.
- {t:error.docker_missing} i {t:error.docker_compose_missing} znače da na poslužitelju treba instalirati Docker Engine s dodatkom Compose.
- {t:error.docker_down} znači da Dockerov servis na poslužitelju ne radi; ispod svake poruke stoji što je Docker sam rekao.
- {t:error.docker_stack_missing} znači da je mapa u međuvremenu uklonjena ili preimenovana.
- {t:error.docker_conflict} znači da stavku još koristi kontejner; najprije ga zaustavite ili uklonite.
- {t:error.docker_guest_not_running} znači da gost ne radi ili njegov agent ne odgovara; pokrenite ga u Infri.
- {t:error.docker_guest_owned} znači da gost ima vlasnika, kojemu jedinom računalo otvara njegov Docker.
- {t:error.docker_secret_lost} znači da je tajni ključ instalacije promijenjen; uklonite domaćina, dodajte ga ponovno i zamijenite redak u `authorized_keys`.

## Povezano

- [Lokacije](help:documents/locations)
- [Mreža u Datotekama](help:files/network)
- [VPN tuneli](help:admin/tunnels)
- [Mreža](help:admin/network)
- [Datoteke gostiju na računalima](help:files/guests)
