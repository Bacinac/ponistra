# Ispis

Dokument se ispisuje kroz dijalog za ispis preglednika ili izravno na pisaču mreže lokacije, stranicu po stranicu kako ih slažu postavke stranice.

## Kako se koristi

1. Pritisnite naslov dokumenta u putanji i u izborniku odaberite {t:print.open}
2. Dok se stranice slažu, iznad dokumenta piše {t:print.preparing}
3. Kad su stranice spremne, otvara se dijalog za ispis preglednika. U njemu birate pisač ili spremanje u PDF.

Kad mreža lokacije ima pisač, u izborniku umjesto toga stoji {t:print.menu}, s {t:print.here} i svakim pisačem lokacija.

1. Odaberite pisač pod {t:print.menu}
2. Postavite {t:print.copies}, pod {t:print.pages} {t:print.pagesAll} ili {t:print.pagesSome} s {t:print.from} i {t:print.to}, te {t:print.twoSided} kad pisač ispisuje obje strane.
3. Pritisnite {t:print.print}. Dok pisač ne ispiše stranice, iznad dokumenta piše {t:print.printing}

## Kako radi

Ispisuju se sve kartice dokumenta, jedna za drugom. Svaki odjeljak kartice ispisuje se na papiru iz svojih postavki stranice, sa zaglavljem i podnožjem. Brojevi stranica teku kroz sve kartice, osim od odjeljka koji počinje vlastitim brojevima. Završne bilješke ispisuju se nakon posljednjeg odjeljka kartice.

Stranice se slažu na zasebnoj stranici za ispis, bez okvira aplikacije. Istu stranicu koristi poslužitelj kad izrađuje PDF i PowerPoint datoteku.

Pisači lokacije su uređaji njezine mreže, pod Site networks, sa stalnom adresom koji se javljaju kao pisač bez upravljačkog programa (IPP Everywhere ili AirPrint); poslužitelj ih ponovno pita najviše svakih deset minuta. Poslužitelj od dokumenta izradi PDF i sam ga šalje pisaču, pa ispis jednako radi i s mobitela. Pisač koji ne prima PDF dobiva stranice iscrtane u 300 točaka po inču na papiru koji ima umetnut, a stranica položena na drugu stranu se okreće. Posao čeka dok pisač ne javi da je ispisao; kad mu nestane papira ili tonera, zapne papir ili je otvoren poklopac, greška to i kaže.

## Ograničenja

- {t:print.open} i {t:print.menu} nisu dostupni u mapi {t:confined.label} onima koji nisu njezini vlasnici.
- Poslužitelj mora dosegnuti adresu pisača: pisač se pronalazi samo na mreži do koje instalacija dopire.
- Obostrani ispis nudi se samo kad pisač ispisuje obje strane onoga što mu se šalje; pisač koji prima samo AirPrintov raster dobiva jednu stranu.

## Povezano

- [Postavke stranice](help:text/page)
- [Spremanje u datoteku](help:text/export)
