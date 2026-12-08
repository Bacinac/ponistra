# Nadzor adresa i poslova

Ponistra redovito provjerava odgovaraju li web adrese i mrežne usluge te javljaju li se poslovi koji to moraju, i administratorima dojavljuje ispad.

## Kako se koristi

1. Otvorite [Infrastrukturu](/computers) i u lijevom stupcu pritisnite {t:computers.alarms}.
2. Pod {t:watches.title} pritisnite {t:watches.new} i pod {t:watches.kind} odaberite {t:watches.kind.address} ili {t:watches.kind.job}.
3. Upišite {t:tree.name}, ispunite ostala polja i potvrdite.

### Adresa

U polje {t:watches.target} upišite `https://…` ili `http://…` za web, a `tcp://ime:port` za bilo koju drugu uslugu. Za web se zadaju {t:watches.status} i po želji {t:watches.word}. Adresi `https://` s vlastitim certifikatom isključite {t:watches.verified}. {t:watches.every} je vrijeme između provjera, {t:watches.timeout} najdulje čekanje, a {t:watches.retries} broj dodatnih neuspjelih provjera prije ispada.

### Posao

{t:watches.silence} je najdulje vrijeme između dva javljanja. Na stranici posla kopirajte {t:watches.address} i neka je posao na kraju pozove, na primjer naredbom `curl`. Uz `status=down` posao javlja grešku, a `msg` nosi njegovu poruku.

### Stavka na popisu

Pritisak otvara stavku s popisom {t:watches.outages}: {t:watches.outage.began}, {t:watches.outage.lasted} ({t:watches.outage.lasts} za ispad koji još nije prošao) i {t:watches.outage.error}. Izbornik na njezinoj stranici nudi {t:watches.edit}, {t:docker.pause} ili {t:docker.unpause} te {t:watches.remove}. Desni klik ili dugi pritisak na popisu nudi pauzu i uklanjanje, i za više odabranih stavki.

## Kako radi

Stavke su u skupinama {t:watches.addresses} i {t:watches.jobs}, a one u ispadu stoje prve. Stanje je {t:watches.state.waiting} dok nema prvog odgovora ili javljanja, zatim {t:watches.state.up} ili razlog ispada. Pauzirana stavka piše {t:watches.paused}.

Adresu provjerava poslužitelj Ponistre, pa ona mora biti dostupna njemu, a ne vašem pregledniku. Preusmjeravanje se prati do kraja, osim kad je očekivani status i sam preusmjeravanje. Tekst se traži u prvom megabajtu odgovora. Jedan uspješan odgovor završava ispad.

Posao koji se još nikad nije javio ne izaziva dojavu. {t:watches.heard} pokazuje kad se zadnji put čuo. Nakon pokretanja Ponistre tišina se računa tek kad prođe 15 minuta, ili dopuštena tišina ako je kraća, jer se javljanja poslana dok nije radila nisu čula.

Svaki ispad je kritičan kvar i dojavljuje se svim administratorima. Pauza i uklanjanje prekidaju ispad bez poruke da je prošao. Povijest čuva ispade 90 dana, a stranica pokazuje zadnjih 50.

## Ograničenja

Nadzor postavlja i vidi samo administrator. Razmak je najmanje 20 sekundi, rok odgovora najviše 300 sekundi i nikad dulji od razmaka, a dopuštena tišina od 1 minute do 31 dana. Adresa s korisničkim imenom i lozinkom se odbija.

- {t:watches.error.invalid_target}
- {t:watches.error.invalid_name}
- {t:watches.error.not_found} Netko ga je u međuvremenu uklonio.

Razlozi ispada:

- {t:watches.wrong.timeout}: nema odgovora u zadanom roku.
- {t:watches.wrong.refused}: na tom portu ništa ne sluša.
- {t:watches.wrong.name}: DNS ne poznaje ime.
- {t:watches.wrong.certificate}: certifikat je istekao, glasi na drugo ime ili nije od poznatog izdavača.
- {t:watches.wrong.connection}: veza nije uspjela iz drugog razloga, koji piše uz njega.
- {t:watches.wrong.status}: uz njega piše status koji je stigao.
- {t:watches.wrong.word}: odgovor je stigao, ali bez zadanog teksta.
- {t:watches.wrong.silent}: javljanje je izostalo dulje od dopuštenog.
- {t:watches.wrong.reported}: posao je sam javio grešku.

Tko zna adresu za javljanje, može javiti stanje tog posla i ništa drugo. Ako je dospjela u krive ruke, uklonite posao i dodajte novi.

## Povezano

- [Alarmi](help:computers/alarms)
- [Serveri bez Ponistra OS-a](help:computers/servers)
- [Infrastruktura](help:computers/computers)
