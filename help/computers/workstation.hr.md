# Radna stanica

Radna stanica s Ponistra OS-om prijavljuje vas u Ponistru i prikazuje radnu površinu s programskom trakom i postavkama računala.

## Kako se koristi

### Prijava

1. Na početnom zaslonu odaberite {t:auth.signIn}. Upišite svoj račun u Ponistri pod {t:auth.email} i lozinku za Ponistru pod {t:auth.password}, zatim pritisnite {t:auth.signIn}.
2. Ako se prikaže QR kod, skenirajte ga ili otvorite prikazanu adresu na uređaju na kojem imate pristupni ključ. Provjerite naziv računala i odaberite {t:auth.passkey}. Nakon poruke „{t:seat.approved}” vratite se na radnu stanicu i odaberite {t:auth.signIn}. Ako se nudi {t:authenticator.code}, umjesto potvrde pristupnim ključem možete upisati taj kod. Za povratak na lozinku odaberite {t:auth.back}.
3. Prijavljeni ste u Ponistru. Na programskoj traci odaberite Ponistru da biste prikazali njezin prozor ili ga ponovno otvorili nakon zatvaranja.

### Pregledavanje interneta kao gost

1. Ako je na zaslonu za prijavu dostupna mogućnost {t:seat.person.guest}, odaberite je za otvaranje preglednika bez lozinke. Gost nema pravo upravljanja radnom stanicom u Ponistri. Aplikacije na programskoj traci mogu tražiti zasebnu prijavu.
2. Kad završite, na programskoj traci odaberite {t:auth.signOut}. Pri svakoj odjavi, uključujući automatsku, radna stanica briše gostov profil preglednika i preuzete datoteke.

### Programska traka

1. Nakon prijave otvorite {t:seat.settings} pa {t:seat.page.taskbar}. U odjeljku {t:seat.pins.pinned} pomičite prečace strelicama. Na traci ima mjesta za 12 prečaca. Promjene se odmah spremaju za vaš račun na ovom računalu.
2. U odjeljku {t:seat.pins.available} odaberite {t:seat.pins.pin}. Prečac možete i desnom tipkom miša prikvačiti iz izbornika aplikacija ili na traci odabrati {t:seat.pins.unpin}. Ponistra i {t:rail.files} uvijek ostaju prikvačeni. Otvoreni prozori ostaju na traci do zatvaranja.
3. {t:seat.pins.reset} vraća početni raspored za ovo računalo. Početni raspored sadrži svaki modul Ponistre, svaki u zasebnom prozoru: Ponistru, {t:rail.files}, {t:rail.mail}, {t:rail.calendar}, {t:rail.chat} i {t:links.title}, {t:rail.projects} ako imate radni prostor i {t:rail.computers} ako upravljate računalom, a uz njih {t:seat.pins.browser}. U izborniku poveznice u {t:links.title} odaberite {t:seat.pins.pin} za njezinu HTTPS adresu.
4. Ako se prikaže poruka „{t:seat.pins.changed}”, provjerite novi redoslijed prije ponavljanja radnje.
5. Odaberite svoje inicijale na desnoj strani trake za {t:seat.page.person}.

### Zaključavanje i odjava

1. Na stranici {t:seat.page.person} pritisnite {t:seat.person.lock} da zaključate zaslon; zaključava ga i zatvaranje poklopca ili Super+L.
2. Zaključani zaslon otvara se vašom lozinkom za Ponistru. Netko drugi tko se već prijavljivao na ovoj radnoj stanici može ga otvoriti svojom lozinkom i preuzima zaslon; vaši se prozori zatvaraju.
3. {t:auth.signOut} zatvara vaše prozore i vraća zaslon za prijavu.

### Postavke radne stanice

1. Nakon prijave postavke radne stanice ({t:seat.pages}) navode stranice {t:seat.page.network}, {t:seat.page.bluetooth}, {t:seat.page.display}, {t:seat.page.appearance}, {t:seat.page.taskbar}, {t:seat.page.windows}, {t:seat.page.sound}, {t:seat.page.power}, {t:seat.page.keyboard}, {t:seat.page.mouse}, {t:seat.page.printers}, {t:seat.page.files} i {t:seat.page.updates}.
2. Na zaslonu za prijavu odaberite {t:seat.settings} za pristup stranicama {t:seat.page.bluetooth}, {t:seat.page.keyboard} i {t:seat.page.network}. Za povratak odaberite {t:auth.signIn}. Nakon prijave na programskoj traci odaberite {t:seat.settings} za sve postavke radne stanice.
3. {k:F1} ili {t:help.title} otvara pomoć za stranicu pred vama.

## Kako radi

Na radnoj stanici se prijavljuju samo osobe koje njezin upravitelj navede u Infri. Radna stanica provjerava lozinku s Ponistrom i čuva je u obliku sažetka, pa se zaključani zaslon otvara i bez mreže. Drugi se korak traži pri prijavi. Za otključavanje je dovoljna lozinka.

Svaka osoba ima na radnoj stanici svoj preglednik i svoju mapu, sa svojim preuzimanjima. Nakon pokretanja radne stanice nitko nije prijavljen, a programska traka nema aplikacija dok se netko ne prijavi.

Nakon 5 krivih lozinki svaki sljedeći pokušaj čeka, najprije 1 sekundu, a svaki put dvostruko dulje, najviše minutu. Ispravna lozinka briše brojanje.

Dok radna stanica nije spojena na Ponistru, ne traži prijavu, a zaključani zaslon otvara se lozinkom njezina lokalnog računa.

## Ograničenja

- {t:seat.pending} Potvrdite prijavu na uređaju s pristupnim ključem u roku od dvije minute. Ako se prikaže „{t:error.seat_expired}”, ponovno unesite lozinku za novi QR kod.
- {t:seat.person.unreachable}: tko se nikad nije prijavio na ovoj radnoj stanici ne može se prijaviti dok se Ponistra ne javi. Tko se prijavljivao, i dalje može otvoriti zaključani zaslon.
- {t:seat.unauthorised}: {t:seat.unauthorised.text}
- {t:seat.person.nobody} Stranica {t:seat.page.person} to pokazuje dok radna stanica nije spojena na Ponistru.
- Postavke javljaju neuspjeh u nekoliko riječi: {t:seat.error.refused}, {t:seat.error.unauthorised}, {t:seat.error.gone}, {t:seat.error.busy}, {t:seat.error.unavailable} ili {t:seat.error.unexpected}. Dok stranica čita radnu stanicu, stoji {t:seat.loading}
- Radna stanica pamti najviše 32 osobe.

## Povezano

- [Pozadine](help:computers/seat-appearance)
- [Miš i dodirna ploha](help:computers/seat-mouse)
- [Prozori na radnoj stanici](help:computers/seat-windows)
- [Pomoć na daljinu](help:computers/remote-help)
- [Mreža na radnoj stanici](help:computers/seat-network)
- [Ponistra OS](help:computers/ponistra-os)
