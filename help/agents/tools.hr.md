# Što agent može

Povezani agent čita, traži i upisuje kroz alate Ponistre, uvijek s pravima osobe koja ga je povezala.

## Kako se koristi

1. Povežite agenta pod {t:settings.title}, {t:agents.title}.
2. Zamolite agenta u njegovu prozoru da nešto pronađe, pročita ili pripremi u Ponistri.
3. Što agent upiše u dokument, pregledajte i prihvatite ili odbijte kao prijedloge.
4. Odgovor koji agent sastavi otvorite nad porukom, a novu poruku među onima koje niste poslali, te ih pošaljite ili odbacite.

## Kako radi

Agent može čitati:

- tko je i u čije ime radi;
- rezultate pretrage dokumenata, datoteka, pošte, događaja, zadataka i osoba, kao u kutiji za pretragu;
- sadržaj mape, vaše dokumente, ono što je podijeljeno s vama i mape tvrtke;
- kartice dokumenta, tekst datoteke stranicu po stranicu i stranicu ploče;
- najnovije poruke mape, vaše ili zajedničkog sandučića koji čitate, samo nepročitane ako to zatraži;
- poruku s privicima, slikama u njezinu tekstu osim logotipa i slika iz potpisa, i tekst privitka; samu datoteku samo tako da je spremi u Datoteke;
- mjesta u Datotekama koja smije koristiti: vaše dokumente, mape tvrtke i mrežne lokacije do kojih dopirete;
- vaše kalendare, događaje, zadatke i kontakte;
- vaše [zbirke](help:mail/collections) pošte;
- članke ove pomoći, na vašem jeziku;
- kako je prošla radnja koju je pokrenuo;
- za administratora, mreže lokacija kako ih pokazuje njihova stranica, s revizijom koju drži svako računalo.

Uz svaki dokument, datoteku i mapu agent dobiva i adresu na kojoj ih otvarate, pa vam ih može dati kao poveznicu.

Agent može upisivati:

- novi prazan dokument, u odabranu mapu ili na vrh vaših dokumenata;
- tekst u karticu, kao prijedloge koje vi prihvaćate ili odbijate, u radnji {t:action.agentEdit} koja se poništava odjednom;
- radnje iz izbornika dokumenta, osim prihvaćanja i odbijanja prijedloga i radnji nad više dokumenata;
- privitak poruke spremljen u Datoteke kao novu datoteku, radnjom {t:action.mailAttachmentSave}: u vaše dokumente, na mrežnu lokaciju ili, vlasniku, u projekt radnog prostora za kod, u mapu koja se stvori ako je nema; ime koje mapa već ima dobiva sljedeći broj, pa se ništa ne zamjenjuje;
- skicu odgovora, prosljeđivanja ili nove poruke, koju šaljete vi, s datotekama iz Datoteka koje vidite među privicima prije slanja;
- radnje nad porukama, odmah i samo u Ponistri: pročitano i nepročitano, zastavicu, premještanje u mapu, odgodu, čekanje odgovora, blokiranje pošiljatelja i pravilo kamo ide njihova pošta, dodavanje u vašu zbirku samo iz vašeg sandučića, u zajedničkom sandučiću samo ako u njemu smijete mijenjati;
- događaj u kalendaru, bez pozvanih osoba, i zadatak;
- poveznicu na vašu stranicu poveznica, u grupu koju imenuje;
- ploču, stranicu HTML-a koju otvarate u Ponistri, s podacima koje ploča čuva;
- za administratora, objave, DNS imena i uređaje lokacije, dodane, promijenjene ili uklonjene i spremljene kao kad spremite njezinu stranicu, odmah poslane njezinim računalima.

Chat koji [Projekti](help:agents/projects) vode u vašem radnom prostoru za kod može još, koji god ga agent vodio:

- čitati i dopunjavati vlastito radno stanje koje Ponistra prenosi kada nastavite razgovor na drugom pogonu,
- vidjeti ostale chatove svog projekta, što koji radi i otvorene krugove projekta;
- poslati drugom chatu poruku, koju taj chat pročita čim ne čeka na vas;
- otvoriti krug razgovora, odabrati pogon i model za krug ili pojedini zadatak kad ste mu prepustili izbor, pokrenuti krug, zatvoriti ga i javiti da je gotov. Krug bilježi pogon, zatraženi model i potvrdu pogona za svaku ulogu.
- javiti koordinatoru svog kruga je li mu zadatak gotov, još u radu ili čeka vašu odluku.

Radni prostor koji radi na starijem izdanju od Ponistre nema alat uveden nakon njega: chat tada čuje da je radni prostor stariji, a alat dobiva kad se radni prostor ponovno pokrene na izdanju instalacije: gumbom {t:workspace.restart} na stranici {t:rail.projects} ili, ako radi drugdje, ondje gdje radi.

## Ograničenja

- Agent ništa ne briše, osim podataka koje čuva ploča te objava, DNS imena i uređaja lokacije.
- Agent mijenja lokaciju ili sprema privitak na mrežnu lokaciju a da vas ne traži ponovnu potvrdu: privola kojom ste ga pustili bila je potvrđena, svaka promjena lokacije je u dnevniku, a spremljeni privitak samo dodaje datoteku.
- Agent ne šalje poštu i ne dodaje pozvane osobe na događaj.
- Agent ne briše poruke trajno i ne razvrstava ih modelom instalacije; može ih premjestiti u {t:mail.role.trash}.
- Kad agent prepiše ploču, njezina prijašnja stranica ostaje kao verzija.
- Poveznica s adresom koja je već u grupi ostaje kakvu ste je ostavili.

## Povezano

- [Povezivanje vanjskog agenta](help:agents/connecting)
- [Prijedlozi](help:ai/proposals)
- [Radnje i Claude](help:ai/actions)
