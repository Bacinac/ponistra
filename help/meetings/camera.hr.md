# Slika kamere i zvuk u sastanku

Pozadina iza vas, praćenje lica, popravak slabog osvjetljenja i obrada zvuka mikrofona biraju se uz uređaje, prije ulaska u sastanak i u njemu.

## Kako se koristi

### Pozadina

1. Prije ulaska ili u sastanku pritisnite {t:meeting.devices}, pa {t:meeting.background}.
2. Odaberite {t:meeting.background.none}, {t:meeting.background.soft}, {t:meeting.background.strong} ili jednu od ugrađenih slika: {t:meeting.background.petrol}, {t:meeting.background.sage}, {t:meeting.background.paper} i {t:meeting.background.evening}.
3. Za svoju sliku pritisnite {t:meeting.backdropUpload} i odaberite fotografiju. Ona odmah postaje pozadina, a na popisu se pojavljuje kao {t:meeting.background.own}.
4. {t:meeting.backdropRemove} briše vašu sliku, a pozadina se vraća na {t:meeting.background.none}.

### Lice i osvjetljenje

1. Pritisnite {t:meeting.devices}.
2. {t:meeting.framing} uključuje i isključuje kadriranje koje prati vaše lice.
3. {t:meeting.light} uključuje i isključuje posvjetljivanje slike kad je prostorija tamna.

### Zvuk

1. Pritisnite {t:meeting.devices}, pa {t:meeting.sound}.
2. {t:meeting.noise}, {t:meeting.echo} i {t:meeting.gain} uključuju se i isključuju svaki zasebno. Sva tri su zadano uključena.

## Kako radi

Prema zadanim postavkama sliku i zvuk obrađuje vaš preglednik, na vašem uređaju, prije nego što ih pošalje. Drugi sudionici i snimka sastanka dobivaju već obrađenu sliku. Model koji odvaja osobu od pozadine i model koji traži lice dolaze s vaše instalacije Ponistre, ne s vanjskih poslužitelja.

Izbor obrade pamti vaš račun, pa vrijedi na svakom uređaju na kojem se prijavite. Kameru, mikrofon i zvučnik koje ste odabrali pamti svaki uređaj za sebe, jer drugi uređaj ima druge. Gost nema račun, pa njegov izbor pamti preglednik u kojem je ušao.

Vlastitu sliku preglednik prije slanja smanji na najviše 1920 × 1080 točaka i spremi uz vaš račun. Vidite je samo vi, a drugi je vide samo iza vas u pozivu. Ulazi u izvoz vaših podataka.

{t:meeting.framing} nekoliko puta u sekundi traži lica na slici i polako pomiče izrez tako da lice stoji u gornjem dijelu slike. Kad je na slici više osoba, izrez obuhvaća sve. Kad lica nema dulje od 3 sekunde, slika se vraća na cijeli kadar. {t:meeting.light} dvaput u sekundi mjeri svjetlinu slike i tamnu sliku posvijetli najviše dvostruko. Svijetla slika ostaje kakva jest. Obradu birate i dok je kamera isključena; vrijedi čim je uključite.

Zvuk obrađuje sam preglednik. Promjena prekidača odmah vrijedi za mikrofon u sastanku. Isključen mikrofon ostaje isključen.

Ako obrada traje dulje, Ponistra javlja {t:meeting.strained} Pozadina ostaje uključena. Ako obrada ne uspije, kamera prestaje slati nove slike dok obrada ponovno ne proradi ili dok ne isključite efekt.

Ako instalacija nudi grafičku karticu, pod {t:meeting.devices} i {t:meeting.background} možete odabrati {t:meeting.serverCamera}. Prije ulaska preglednik za prikaz pozadine šalje poslužitelju nezamućene slike od 256 × 256 točaka i prima masku osobe. Tijekom poziva poslužitelj za odabrane efekte prima nezamućeni video kamere. Odvaja osobu od pozadine, primjenjuje odabrano zamućenje ili ugrađenu sliku, a prema vašem izboru prilagođava svjetlinu i kadar prema položaju osobe. Drugi sudionici i snimač primaju obrađenu sliku. Poslužitelj za obradu slike ne pohranjuje izvorni video ni maske. Odabir vrijedi za jedan poziv i možete ga isključiti u svakom trenutku. Ako koristite vlastitu fotografiju pozadine, preglednik primjenjuje efekte na vašem uređaju.

U izborniku {t:meeting.devices} vidite uređaj koji obrađuje sliku i prosječno vrijeme po slici u milisekundama. Vrijeme obrade na poslužitelju prikazuje se zasebno. Tijekom poziva vidite i kodek za slanje te podatke o kodiranju koje daje preglednik. Oznaka {t:meeting.efficient} znači da preglednik prijavljuje malu potrošnju pri kodiranju. Postotak uz naziv Ponistra pokazuje zauzeće najopterećenije računske ili grafičke jedinice koje stvara servis za pozadinu.

## Ograničenja

- Gost ne može učitati vlastitu sliku.
- Vlastita slika može biti PNG, JPEG, WebP, GIF ili AVIF. Datoteka koja nije slika se odbija ({t:error.not_a_photo}).
- Preglednik koji ne može obrađivati sliku kamere nudi pozadinu, lice i osvjetljenje onemogućene, s napomenom {t:meeting.unshapeable} Zvuk se i tada bira.
- Kad obrada ne uspije, ispod slike piše {t:meeting.shapingFailed} i razlog. {t:meeting.retry} pokušava ponovno.
- Obrada slike troši procesor i grafičku karticu. Na slabijem uređaju odaberite {t:meeting.background.soft} umjesto slike ili isključite {t:meeting.framing}.

## Povezano

- [Sastanci](help:meetings/overview)
- [Snimanje sastanka](help:meetings/recording)
- [Gosti](help:meetings/guests)
