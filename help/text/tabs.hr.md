# Kartice

Dokument se dijeli na kartice i podkartice, svaku sa svojim sadržajem, a ispod otvorene kartice popisani su njezini naslovi.

## Kako se koristi

### Nova kartica

1. U lijevom stupcu dokumenta pritisnite {t:tab.new}.
2. Za podkarticu desnom tipkom miša ili dugim pritiskom na karticu otvorite izbornik i odaberite {t:tab.newChild}.
3. Karticu preimenujete u istom izborniku pomoću {t:tree.rename}.

### Raspored kartica

1. Povucite karticu za ručku uz njezin naziv na novo mjesto u popisu.
2. U izborniku kartice odaberite {t:tab.up} ili {t:tab.down}.
3. {t:tab.indent} pretvara karticu u podkarticu one iznad nje, a {t:tab.outdent} je vraća razinu više.

### Naslovi

1. Ispod otvorene kartice popisani su njezini {t:tab.headings}, s brojevima kad su naslovi numerirani.
2. Pritisnite naslov da biste skočili na njegovo mjesto u tekstu.
3. Dug popis koji ne stane u stupac pokazuje glavne naslove, a grana u kojoj čitate otvara se sama dok se pomičete kroz tekst. Pritisak na naslov vodi na njega, a pritisak na naslov na kojem već jeste zatvara ili otvara njegovu granu, koja tako i ostaje.

### Brisanje

1. U izborniku kartice odaberite {t:tab.delete}.
2. Potvrdite u dijalogu {t:tab.deleteTitle}

## Kako radi

Svaka kartica ima svoj sadržaj, a tablice, prezentacije i tekst mogu stajati u različitim karticama istog dokumenta. Kartica bez naziva prikazuje se kao {t:tab.untitled}. Adresa u pregledniku vodi na otvorenu karticu, pa poveznica otvara upravo nju.

Kartica se briše zajedno sa svojim podkarticama. Dokument zadržava barem jednu karticu na vrhu, pa je {t:tab.delete} na zadnjoj zasivljeno. Dokument se prije brisanja sprema kao verzija, pa se obrisana kartica može vratiti [iz verzije](help:documents/versions).

## Ograničenja

- Dodavanje, premještanje, preimenovanje i brisanje kartica traže pravo uređivanja.
- Kartica se ne može uvući kad iznad nje nema kartice iste razine.

## Povezano

- [Uređivač dokumenta](help:text/overview)
- [Verzije](help:documents/versions)
- [Stilovi i tema](help:text/styles)
