# Serveri bez Ponistra OS-a

Linux server bez Ponistra OS-a svake minute sam javlja svoje stanje Ponistri i stoji u istom popisu kao računala.

## Kako se koristi

1. Otvorite [Infru](/computers) i pritisnite {t:computers.add}.
2. Pod {t:watches.machine} odaberite {t:watches.machine.other} umjesto {t:watches.machine.os} i pritisnite {t:watches.install}.
3. Kopirajte naredbu i pokrenite je na serveru kao root. Naredba sadrži jednokratni kod koji vrijedi sedam dana i upisuje jedan server.
4. Server se upiše pod svojim nazivom u mreži, odmah se javi, a zatim svake minute.

Server koji se još javlja skriptom `ponistra-server` na kartici {t:machine.page.system} nudi {t:watches.replace}: pokrenite tu naredbu na istom serveru i njegova stranica zadržava sve što je dosad prikazivala.

Izbornik na stranici servera nudi {t:watches.edit} za naziv, {t:docker.pause} i {t:watches.remove}. Prije uklanjanja pokrenite na serveru i {t:watches.uninstall}; ta naredba radi i nakon što je server uklonjen iz Ponistre.

Kad izvještaj sadrži podatke o grafici, naslovi grafova počinju nazivom modela kad je dostupan. Linijski graf prikazuje opterećenje i zauzetu memoriju kroz vrijeme, a stupčasti uspoređuje potrošače. Na lijevoj osi očitajte opterećenje u postocima, a na desnoj memoriju u GB. Ako kartica prijavljuje kapacitet, očitajte ga na vrhu desne osi. Proširite kontejner za prikaz procesa. {t:machine.gpu.gpu} prikazuje opterećenje cijele kartice, a {t:machine.gpu.sm} aktivnost NVIDIA multiprocesora. {t:machine.gpu.encode} i {t:machine.gpu.decode} prikazuju opterećenje pri obradi videa. Za prikaz vrijednosti prijeđite pokazivačem preko stupca, dodirnite ga ili ga odaberite tipkom Tab. Crtica označava da nema očitanja. Proces koji koristi dvije kartice prikazuje se na obje. Skripta za izvještavanje ne prikuplja podatke o grafici.

## Kako radi

Server dodan prije agenta javlja se skriptom, koju njegova stranica i dalje daje pod {t:watches.install}. Ta naredba postavlja skriptu `/usr/local/sbin/ponistra-server`, njezinu tajnu adresu u `/etc/ponistra-server.conf`, systemd timer i uslugu `ponistra-server-listen`. Skripta šalje stanje HTTPS-om prema Ponistri, a usluga na istoj adresi čeka naredbu, pa oboje radi i iza vatrozida: vezu otvara samo server. Server izvršava samo {t:docker.start}, {t:docker.stop}, {t:docker.restart} i {t:docker.logs} kontejnera te {t:docker.restart} i {t:docker.logs} usluge, svako ime provjeri prije izvršavanja i javi kako je završilo. Ponistra na server ne ulazi i skriptu ne mijenja sama; novu verziju postavlja ista naredba. Server sa skriptom starijom od naredbi to glasno kaže na svojoj stranici i ne nudi nijednu dok se na njemu ponovno ne pokrene naredba za instalaciju.
Naredba postavlja agenta Ponistre (`ponistra-agent` u načinu „server”) kao systemd uslugu. Skriptu za instalaciju poslužuje sama Ponistra i u njoj program agenta navodi digestom njegove objavljene slike za x86_64 i aarch64; skripta program preuzima iz registra i svaki dio prije pokretanja provjeri prema digestu. Ponistra skriptu poslužuje samo za agenta koji skriptu servera čuva dok mu izvještaj nije potvrđen (0.2.236 ili noviji); dok je objavljen stariji, naredba to kaže i ništa ne instalira. Server s agentom šalje isti izvještaj kroz vezu svojeg računala i kroz nju prima iste naredbe, pa ima istu stranicu. Server koji još ima skriptu agent prijavljuje njezinom tajnom adresom: Ponistra po njoj prepozna isti server, izvještaje agenta upisuje u njegov dosadašnji zapis s grafovima, prekidima i zanemarenim kvarovima te tek tada potvrdi agentu da skriptu smije ukloniti. Dok je server pauziran, Ponistra izvještaj ne čita, zapis ne preuzima i ništa ne potvrđuje, pa skripta ostaje. Od trenutka potvrde adresa skripte više ne prima izvještaje, pa se server ne javlja dvaput. Dok veza agenta nije uspostavljena, stranica to glasno kaže i ne nudi naredbe. {t:watches.uninstall} je tada naredba agenta.

Stranica servera ima kartice računala s Ponistra OS-om koje ima i on, pod istim zaglavljem:

- {t:machine.page.overview}: njegova upozorenja, zatim procesor, memorija, diskovi (čitanje i pisanje) i mreža zadnjih 90 minuta u ista četiri grafa.
- {t:docker.kind.containers}, samo gdje server ima Docker: njegovi kontejneri, također oni korisnika koji imaju vlastiti Docker (rootless), za svakog korisnika u svojoj tablici. U tablici su oni koji rade ili su u kvaru; zaustavljeni i oni koji su uredno završili čekaju odvojeno ispod nje pod {t:docker.stoppedOnes}. Redak završava s {t:docker.restart} za kontejner koji radi, a {t:docker.stop} i {t:docker.logs} su u {t:tree.actions} (⋯), te s {t:docker.start} za onaj koji ne radi, a {t:docker.logs} je u ⋯; server ih izvrši u nekoliko sekundi, a zapis se otvara u prozoru. Uz svaki su stanje, procesor (u postotku cijelog servera) i memorija, a zbroj svih je pod {t:watches.total}.
- {t:machine.page.storage}: njegovi ZFS bazeni i mdraid polja sa stanjem te datotečni sustavi, u GB s trakom punjenja.
- {t:machine.page.system}: sustav, {t:watches.uptime}, opterećenje, {t:watches.cores}, {t:watches.restart}, {t:watches.units}, naredbe za instalaciju i uklanjanje te prekidi.

Procesor, diskovi i mreža su prosjek između dva javljanja, pa ih nakon prvog još nema. Server sa skriptom starijom od one koju Ponistra postavlja ne crta diskove i na svojoj stranici glasno kaže da se na njemu ponovno pokrene naredba za instalaciju. Što server nema ili ne može pročitati, piše {t:computers.unsaid}. Memorija koju ZFS koristi kao predmemoriju računa se kao slobodna.

Administratorima se dojavljuje:

- {t:watches.wrong.silent}: nema javljanja 150 sekundi, kritično.
- {t:watches.wrong.disk}: upozorenje od 90 %, kritično od 95 %.
- {t:watches.wrong.memory}: upozorenje od 90 %, kritično od 95 %, kad traje 5 minuta.
- {t:watches.wrong.array}: kritično.
- {t:watches.wrong.unit}: upozorenje, kad traje 2 minute.
- {t:watches.wrong.container}: kritično, kad traje 2 minute. Kontejner koji je netko zaustavio ili koji je uredno završio nije kvar, kao ni onaj bez politike ponovnog pokretanja koji je pokrenut ručno ili s `docker compose run` i završio, s kojim god izlaznim kodom.
- {t:watches.wrong.unread}: naredba na serveru nije uspjela, upozorenje kad traje 5 minuta.

Disk i memorija opet su u redu tek 2 postotna boda ispod granice. Dok se server ne javlja, kvarovi koje je zadnje javio ostaju.

Kvarovi stoje pod {t:machine.alerts} na kartici {t:machine.page.overview} u istom obliku kao upozorenja računala s Ponistra OS-om. Kvar kontejnera vodi na njegov redak na kartici {t:docker.kind.containers} i nudi {t:docker.start} na kraju retka, a {t:docker.restart} i {t:docker.logs} u {t:tree.actions} (⋯); usluga koja je pala nudi {t:docker.restart}, a {t:docker.logs} u ⋯. U ⋯ svakog je {t:machine.alert.ignore}: zanemareni kvar se više ne dojavljuje, čeka sklopljen pod {t:machine.alerts.ignored} i opet se čuje kad kaže nešto drugo (drugo stanje, ili drugu razinu za disk i memoriju) ili kad prestane pa nastane iznova.

## Ograničenja

Servere dodaje i vidi samo administrator. Serveru trebaju systemd, curl, tar, gzip, sha256sum i root za instalaciju, a tijekom nje pristup adresi ghcr.io. Mrežni diskovi se ne prikazuju. Ponistra na server ne ulazi: na njegove kontejnere i usluge djeluje samo gornjim naredbama, a ni na što drugo ondje.

## Povezano

- [Nadzor adresa i poslova](help:computers/watches)
- [Infra](help:computers/computers)
