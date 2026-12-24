# Okvir aplikacije

U pregledniku Ponistra prikazuje traku modula, zaglavlje s pretragom i izbornikom računa te lijevi stupac uz sadržaj.

## Kako se koristi

![Okvir aplikacije s trakom modula, zaglavljem i stupcem](shot:start-frame)

### Moduli

1. Na traci modula ({t:rail.label}) odaberite {t:rail.today}, {t:rail.calendar}, {t:rail.mail}, {t:rail.chat} ili {t:rail.files}. Na širokom zaslonu traka je uz lijevi rub, a na mobitelu uz donji, gdje nema {t:rail.calendar}: otvara se poveznicom {t:rail.calendar} uz dnevni raspored na stranici {t:rail.today}. Naslov stranice, ili cijela putanja dokumenta, stoji u zaglavlju uz gumbe dok ondje stane, a inače cijela u zasebnom retku ispod njih. Na mobitelu su naslov i radnje stranice zajedno u retku ispod tražilice. Na radnoj površini Ponistra OS Desktop svaki modul ima prečac na programskoj traci koji ga otvara u zasebnom prozoru, bez trake modula: {t:rail.files}, {t:rail.mail}, {t:rail.calendar}, {t:rail.chat}, {t:links.title} te {t:rail.projects} i {t:rail.computers} za onoga tko ih vidi na traci; prozor Ponistre te module izostavlja sa svoje trake, a prozor {t:links.title} nema lijevi stupac. Raspored uređujete u {t:seat.settings} → {t:computers.taskbar}.
2. Logo Ponistre na vrhu trake vodi na {t:rail.today}.
3. Stranica koja pripada modulu, kao {t:rail.contacts} u modulu {t:rail.chat}, u zaglavlju ispred naslova ima naziv modula kojim se vraćate u njega.
4. Ako ste vlasnik radnog prostora za kod, na traci je i {t:rail.projects}, [stranica s projektima i razgovorima](help:agents/projects).
5. Ako upravljate barem jednim računalom s Ponistra OS-om ili ste administrator, na traci je i {t:rail.computers}, [stranica poslužitelja, radnih stanica i kontejnera](help:computers/computers).

### Lijevi stupac

1. U lijevom stupcu je ono što pripada stranici: mape dokumenata, kalendari, popis razgovora ili sadržaj pomoći.
2. Uz dokumente stupac na vrhu nudi {t:favourites.title}, zatim mjesta {t:tree.root}, {t:tree.company} (kad tvrtka ima zajedničke mape), {t:tree.shared}. Ispod crte su zbirke {t:notes.title}, {t:links.title}, {t:boards.title} i {t:vault.title}, a ispod sljedeće crte {t:trash.title}.
3. Pritisak na mjesto, mapu ili {t:boards.title} pokazuje sadržaj desno, a ispod otvara podmape ili grupe. Ponovni pritisak ih skriva.
4. Širinu stupca mijenjate povlačenjem njegova desnog ruba ({t:frame.width}). Dvostruki klik na rub vraća zadanu širinu.
5. Kad je rub odabran tipkom {k:Tab}, širinu mijenjate tipkama {k:ArrowLeft} i {k:ArrowRight}, a {k:Home} i {k:End} daju najmanju i najveću.
6. Na mobitelu, i na stranicama koje u stupcu imaju nešto svoje, mape dokumenata otvara gumb {t:frame.folders} u zaglavlju.

### Izbornik računa

1. Pritisnite krug s vašim inicijalima u desnom kutu zaglavlja ({t:frame.account}).
2. Pod {t:frame.language} i {t:frame.theme} birate jezik i izgled sučelja.
3. {t:settings.title} otvara postavke vašeg računa, {t:admin.title} (samo administratoru) stranice cijele instalacije, a {t:auth.signOut} vas odjavljuje.
4. {t:about.title} otvara podatke o aplikaciji.

### Pomoć

Upitnik u zaglavlju ({t:help.title}), kao i {k:F1}, otvara članak o stranici na kojoj ste.

### Prečaci

- {k:Alt-/} ili {k:Mod-k} stavlja pokazivač u kutiju za pretragu.
- {k:Alt-m} uključuje mikrofon za glasovne naredbe.
- {k:Alt-n} otvara novu bilješku.
- {k:F1} otvara pomoć o stranici na kojoj ste.

## Kako radi

Okvir ostaje na mjestu dok se stranice mijenjaju, pa ono što ste upisali u kutiju za pretragu ostaje i dok se nova stranica učitava. Stranica se osvježava sama čim se njezini podaci promijene, bilo da ste ih promijenili na drugom uređaju ili na mobitelu ili ih je donijela sinkronizacija, pa je ne treba ponovno učitavati.

Broj uz {t:rail.mail} pokazuje nepročitane poruke u pristiglim mapama vaših računa, a broj uz {t:rail.chat} poruke drugih koje u razgovorima još niste pročitali; u kanalima se broje samo spominjanja i odgovori u nitima koje pratite.

Na dnu trake modula prikazuje se sljedeći današnji događaj: {t:today.next}, vrijeme početka i koliko je još do njega, odnosno {t:today.now} kad je već počeo. Pritisak na njega otvara taj dan u kalendaru, a ako događaj ima sastanak na mreži, ispod je gumb {t:meeting.join}.

Za otvaranje prozora {t:about.title} odaberite inačicu na dnu bočne trake.

Širina stupca pamti se u pregledniku u kojem ste je namjestili.

## Ograničenja

- Dok se Ponistra nadograđuje ili joj je veza prekinuta, umjesto aplikacije piše {t:status.away} Aplikacija se sama nastavi čim poslužitelj odgovori.
- Ako poslužitelj javi grešku, umjesto aplikacije piše {t:status.down} i razlog.
- Sljedeći događaj na dnu trake ne prikazuje se na mobitelu.
- {t:rail.projects} vidi samo korisnik kojem je dodijeljen radni prostor za kod.
- {t:rail.computers} vide samo upravitelj barem jednog računala i administrator.

## Povezano

- [Danas](help:start/today)
- [Kutija za pretragu](help:start/search)
- [Tema i jezik](help:start/appearance)
