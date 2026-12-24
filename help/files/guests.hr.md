# Datoteke gostiju na računalima

Kontejneri i virtualni strojevi na računalima s Ponistra OS-om kojima upravljate otvaraju se u {t:rail.files} kao mape, pa se s njihovim datotekama radi ondje gdje jesu, bez kopiranja i bez prijave u gosta.

## Kako se koristi

1. Na traci modula pritisnite {t:rail.files}.
2. U lijevom stupcu svako računalo kojim upravljate stoji pod svojim imenom.
3. Otvorite granu računala; ispod su mrežne lokacije na njegovoj adresi, zatim njegovi gosti, kontejneri i virtualni strojevi. Ispod gosta stoje lokacije na njegovoj adresi i, vlasniku radnog prostora, projekti radnog prostora ako radni prostor radi u njemu, zatim njegove mape. Ista mjesta stoje na stranici {t:rail.files} dok nijedna mapa nije otvorena, pod imenom računala.
4. Pritisnite gosta. Otvara se na vrhu njegova datotečnog sustava, a mapa se otvara pritiskom na njezin redak.

Otvaranje, uređivanje, nove mape, učitavanje, preuzimanje, preimenovanje, premještanje, brisanje i kopiranje rade kao na [lokaciji na mreži](help:files/network). Svojstva stavke nude i vlasnika i prava (Unix).

### Docker u gostu

Gost s Dockerom sam je Docker domaćin, bez ključa i bez SSH-a u gostu.

1. Uđite u mapu s datotekom `compose.yaml`, `compose.yml`, `docker-compose.yaml` ili `docker-compose.yml`. Iznad datoteka stoji {t:docker.stack} s kontejnerima i njihovim stanjem.
2. Pritisnite {t:docker.verb.up} ili u izborniku do njega odaberite {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} ili {t:docker.verb.down}, od kojih zadnje dvije najprije traže potvrdu; prozor ispisuje što Docker Compose radi.
3. U izborniku retka kontejnera su {t:docker.logs}, {t:docker.shell}, {t:docker.start}, {t:docker.stop} i {t:docker.restart}.
4. U korijenu gosta gumb {t:docker.host} uz putanju vodi na stranicu s kontejnerima, slikama, volumenima i mrežama gosta, gdje se nekorišteno uklanja.
5. {t:docker.kind.containers} u modulu {t:rail.computers} ima redak za svakog gosta s Dockerom uz ostale domaćine.

Svaka izmjena može tražiti potvrdu da ste to vi, a računalo je bilježi u svojim zadacima. Promjena izvana na otvorenoj se stranici pokazuje sama.

## Kako radi

Ponistra ne otvara vezu prema gostu nego traži od računala da je otvori: računalo je stalno povezano s Ponistrom i kroz tu vezu šalje datoteke gosta. Zato gost ne treba ni SSH ni javnu adresu, a računalo može biti iza NAT-a.

Gost se otvara kao njegov administrator (root), pa se vidi i mijenja sve što je u njemu. Zato ga Ponistra nudi samo onima koji upravljaju računalom u Infri. Gost koji ima vlasnika, kao radni prostor jedne osobe, otvara se samo tom vlasniku; ni upravitelju računala ga računalo ne otvara.

Kontejner se otvara i kad ne radi. Virtualni stroj otvara se samo dok radi, kroz Incus agenta u njemu.

Svako otvaranje računalo bilježi kao zadatak s vašim računom. Veza se zadržava 2 minute nakon zadnjeg zahtjeva, pa sljedeća mapa ne čeka novu.

Popis gostiju računala čita se kad otvorite {t:rail.files} i ponovno nakon jedne minute. Gosti koji se još izrađuju ili čija izrada nije uspjela ne pokazuju se. Računalo koje nije na vezi pokazuje grešku ispod svoje grane, a ostala rade dalje.

Brisanje u gostu je trajno: Ponistrino smeće ga ne čuva. Prva promjena može tražiti [potvrdu da ste to vi](help:account/confirm).

## Ograničenja

- Računalo u {t:rail.files} vidi samo onaj tko njime upravlja.
- Veza stoji ispod računala samo kad se do nje ide bez tunela i kad njezinu adresu nema nijedno drugo računalo ili gost kojim upravljate. Kad jednom ondje stoji, ostaje i dok je gost zaustavljen ili adresu preuzme drugi, sve dok se poslužitelj veze ne promijeni.
- Windows virtualni stroj nema Incus agenta, pa mu se datoteke ne otvaraju.
- {t:error.guest_offline} Računalo je ugašeno ili nema mrežu; pokušajte kad se ponovno poveže.
- {t:error.guest_not_running} Pokrenite ga u Infri ili pričekajte da mu se agent podigne.
- {t:error.guest_owned} Otvara ih samo vlasnik gosta.
- {t:error.guest_missing} Gost je u međuvremenu obrisan ili preimenovan; osvježite popis.
- {t:error.guest_unavailable} Na računalu ne radi Incus; stanje računala vidi se u Infri.
- {t:error.guest_refused} Računalo je odbilo iz drugog razloga, koji bilježi u zadacima.
- {t:error.docker_missing} U gostu nema Dockera.
- {t:error.docker_guest_not_running} Pokrenite gosta u Infri.
- {t:error.docker_guest_owned} Docker gosta s vlasnikom otvara samo vlasnik.
- {t:error.location_unreachable} i {t:error.location_closed} znače da je veza s računalom prekinuta; pokušajte ponovno.

## Povezano

- [Datoteke na mreži](help:files/network)
- [Datoteke](help:files/manager)
