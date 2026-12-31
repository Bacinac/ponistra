# Sastanci

Sastanak je video poziv unutar Ponistre: kolege ulaze poveznicom, a osobe izvan instalacije kao gosti.

## Kako se koristi

### Ulazak u sastanak

1. Sastanak otvarate gumbom {t:meeting.join} u događaju, na stranici Danas ili u razgovoru, a novi sastanak gumbom {t:meeting.now} u razgovorima.
2. Prije ulaska vidite sliku svoje kamere i tko je već unutra ({t:meeting.present}), ili {t:meeting.nobody}
3. Prekidačima {t:meeting.micOff} i {t:meeting.cameraOff} uđite s isključenim mikrofonom ili kamerom; {t:meeting.devices} bira {t:meeting.camera}, {t:meeting.microphone} i {t:meeting.speaker}, koje uređaj pamti za sljedeći sastanak, te pozadinu i obradu zvuka ([Slika kamere i zvuk u sastanku](help:meetings/camera)).
4. Pritisnite {t:meeting.join}, ili {t:tree.cancel} za odustajanje.

### U sastanku

- {t:meeting.micOff} i {t:meeting.micOn}, {t:meeting.cameraOff} i {t:meeting.cameraOn} isključuju i uključuju mikrofon i kameru.
- {t:meeting.share} otvara izbornik: {t:meeting.shareTab}, {t:meeting.shareWindow} ili {t:meeting.shareScreen}, što preglednik zatim nudi prvo; dok dijelite, na tom je mjestu {t:meeting.stopSharing}.
- {t:meeting.share} → {t:meeting.prepared} nudi ono što je za sastanak pripremljeno: ploča svima u sastanku, i gostima, ide na pozornicu, a {t:meeting.stopSharing} je skida; svaka druga adresa otvara se u novoj kartici koju zatim dijelite, a {t:meeting.openTabs} ih otvara sve odjednom. Kad ništa nije pripremljeno, izbornik kaže {t:meeting.nothingPrepared}
- {t:meeting.editTabs} otvara {t:meeting.tabsTitle}, zajedničko svima u sastanku: polje adrese nudi vaše ploče, kartice vaših prijašnjih sastanaka, omiljeno, poveznice i nedavne dokumente, a tipkanjem se popis sužava; odabir ili {t:meeting.addTab} dodaje stavku, a {t:meeting.removeTab} je briše s popisa. Stavke se vide po nazivu: dokument i ploča po naslovu, vaša poveznica po svom imenu, ostalo po adresi. Klik na ploču s popisa stavlja je na pozornicu, a ploča koja je na pozornici ima kvačicu i ovdje i u izborniku; klik na drugu adresu otvara je u novoj kartici. Preglednik ne daje Ponistri popis vaših otvorenih kartica; njih nudi tek njegov prozor za dijeljenje.
- {t:meeting.float} otvara malen prozor iznad svih ostalih s crvenim okvirom, slikom onoga što dijelite i gumbom {t:meeting.stopSharing}.
- {t:chat.messages} otvara razgovor sastanka uz sliku; broj na gumbu kaže koliko poruka niste pročitali.
- {t:meeting.nextScreen} seli prozor sastanka na drugi zaslon, kad ga računalo ima.
- {t:recording.start} snima sastanak, a iz izgovorenog nastaje zapisnik ([Snimanje sastanka](help:meetings/recording)).
- Broj uz naslov kaže koliko je osoba unutra ({t:meeting.people}).
- {t:meeting.leave} izlazi iz sastanka; nakon toga {t:meeting.rejoin} vraća vas unutra, a {t:meeting.back} vodi natrag.

## Kako radi

Na instalacijama s poslužiteljskom obradom videa vaš uređaj šalje jedan video kamere. Kad su uključene barem tri kamere, poslužitelj ih prikazuje zajedno u galeriji. Kad netko preuzme riječ, nakon kratkog vremena vidite ga i u većem kadru. Slika govornika i galerija mogu stići u različitim rezolucijama ovisno o vašoj vezi i zaslonu. Zvuk i dijeljeni zaslon prenose se zasebno.

Sastanak u Ponistri otvara se u zasebnom prozoru uz vaš rad. Ako preglednik ne dopusti zaseban prozor, sastanak se otvara na istoj kartici i iznad njega stoji upozorenje da dopustite skočne prozore za tu stranicu.

Novi sastanak nastaje tek kad u njega uđete ili nekoga pozovete; zatvorite li ga prije toga, ne ostaje ništa. Svaki sastanak ima svoj razgovor, koji ostaje i nakon poziva; dok je sastanak u tijeku, taj razgovor stoji na vrhu razgovora svakog člana, pa u sastanak ulazite i s drugog svog uređaja, svaki kao zaseban sudionik. Dok dijelite, kamere ostaju na cijeloj pozornici, a ispod njih je umanjena slika onoga što dijelite ({t:meeting.sharingTab}, {t:meeting.sharingWindow} ili {t:meeting.sharingScreen}) s gumbom {t:meeting.stopSharing}. Kad dijeli netko drugi, njegovo dijeljenje zauzima pozornicu, a kamere su uz njega. U sastanku napravljenom za pomoć na daljinu radnoj stanici podijeljeni zaslon ispunjava cijelu pozornicu. Kartica sastanka ne nudi se za dijeljenje. Dok dijelite karticu, preglednik na njoj nudi da umjesto nje dijelite karticu na kojoj ste, pa se kartice izmjenjuju jednim klikom, bez prekida dijeljenja. Ploču koju dijelite svatko u sastanku vidi u svom pregledniku, oštru i živu: kad se njezini podaci ili stranica promijene, mijenja se svima. Gledatelji je mogu samo čitati, i to samo dok ste vi i oni u pozivu; kad izađete iz poziva, ploča silazi s pozornice. Dok je ploča na pozornici, ne dijeli se ni zaslon ni druga ploča.

Gosti, i oni pozvani izvana, nose oznaku {t:meeting.guest}, a vi {t:meeting.you}. Isključen mikrofon označen je uz ime ({t:meeting.muted}). Ako se veza prekine, piše {t:meeting.reconnecting} i Ponistra se sama spaja ponovno; ako ne uspije, piše {t:meeting.dropped}

## Ograničenja

- Ako preglednik ne dopusti ni kameru ni mikrofon, ući se može tek kad ih dopustite u postavkama stranice.
- Bez mreže se u sastanak ne ulazi: {t:meeting.join} i {t:meeting.rejoin} tada su onemogućeni ({t:offline.needed}). Sastanak u kojem već jeste ne prekida se zbog toga.
- Ako preglednik ne pusti zvuk sam od sebe, pritisnite {t:meeting.playAudio}.
- Premještanje na drugi zaslon traži dopuštenje za upravljanje prozorima u postavkama stranice.

## Povezano

- [Slika kamere i zvuk u sastanku](help:meetings/camera)
- [Pozivanje u sastanak](help:meetings/inviting)
- [Gosti](help:meetings/guests)
- [Snimanje sastanka](help:meetings/recording)
- [Događaji](help:calendar/events)
- [Razgovori](help:chat/overview)
