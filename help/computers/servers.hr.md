# Serveri bez Ponistra OS-a

Linux server bez Ponistra OS-a svake minute sam javlja svoje stanje Ponistri i stoji u istom popisu kao računala.

## Kako se koristi

1. Otvorite [Infrastrukturu](/computers) i pritisnite {t:computers.add}.
2. Pod {t:watches.machine} odaberite {t:watches.machine.other} umjesto {t:watches.machine.os}, upišite {t:tree.name} i potvrdite.
3. Na stranici servera kopirajte {t:watches.install} i pokrenite je na serveru.
4. Server se odmah javi, a zatim svake minute.

Izbornik na stranici servera nudi {t:watches.edit} za naziv, {t:docker.pause} i {t:watches.remove}. Prije uklanjanja pokrenite na serveru i {t:watches.uninstall}; ta naredba radi i nakon što je server uklonjen iz Ponistre.

## Kako radi

Naredba postavlja skriptu `/usr/local/sbin/ponistra-server`, njezinu tajnu adresu u `/etc/ponistra-server.conf` i systemd timer. Skripta šalje stanje HTTPS-om prema Ponistri, pa radi i iza vatrozida. Ponistra na server ne ulazi, ondje nema nikakvih prava i skriptu ne mijenja sama; novu verziju postavlja ista naredba.

Stranica pokazuje procesor, memoriju, diskove i mrežu, sustav, {t:watches.uptime}, opterećenje, {t:watches.cores}, {t:watches.restart}, {t:watches.units}, {t:watches.arrays} (mdraid i ZFS) i Docker kontejnere, također one korisnika koji imaju vlastiti Docker (rootless), za svakog korisnika u svojoj tablici. Uz svaki su stanje, procesor (u postotku cijelog servera) i memorija, a zbroj svih je pod {t:watches.total}. Procesor i mreža su prosjek između dva javljanja, pa ih nakon prvog još nema. Što server nema ili ne može pročitati, piše {t:computers.unsaid}. Memorija koju ZFS koristi kao predmemoriju računa se kao slobodna.

Administratorima se dojavljuje:

- {t:watches.wrong.silent}: nema javljanja 150 sekundi, kritično.
- {t:watches.wrong.disk}: upozorenje od 90 %, kritično od 95 %.
- {t:watches.wrong.memory}: upozorenje od 90 %, kritično od 95 %, kad traje 5 minuta.
- {t:watches.wrong.array}: kritično.
- {t:watches.wrong.unit}: upozorenje, kad traje 2 minute.
- {t:watches.wrong.container}: kritično, kad traje 2 minute. Kontejner koji je netko zaustavio ili koji je uredno završio nije kvar.
- {t:watches.wrong.unread}: naredba na serveru nije uspjela, upozorenje kad traje 5 minuta.

Disk i memorija opet su u redu tek 2 postotna boda ispod granice. Dok se server ne javlja, kvarovi koje je zadnje javio ostaju.

## Ograničenja

Servere dodaje i vidi samo administrator. Serveru trebaju systemd, curl i root za instalaciju. Mrežni diskovi se ne prikazuju. Na server se odavde ne ulazi i njime se ne upravlja; kontejnerima možete upravljati ako ga postavite i kao Docker domaćina.

## Povezano

- [Nadzor adresa i poslova](help:computers/watches)
- [Infrastruktura](help:computers/computers)
