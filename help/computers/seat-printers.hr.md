# Pisači na radnoj stanici

{t:seat.page.printers} u postavkama radne stanice dodaje uredske mrežne pisače radnoj stanici i bira zadani.

## Kako se koristi

### Dodavanje pisača

1. Otvorite {t:seat.page.printers} i pritisnite {t:seat.printers.add}.
2. Pod {t:seat.printers.found} radna stanica navodi pisače koje nađe na mreži, a još ih nije dodala; dok traži, stoji {t:seat.printers.searching} Pritisnite {t:seat.printers.addThis} uz jedan od njih.
3. Pisač koji nije na popisu: upišite njegovu adresu ({t:seat.printers.byAddress}), ime ili IP adresu, i pritisnite {t:seat.printers.addThis}.

### Upotreba pisača

1. Pod {t:seat.printers.installed} svaki pisač pokazuje {t:seat.printers.model}, {t:seat.printers.location}, {t:seat.printers.address} i {t:seat.printers.reason}: {t:seat.printers.state.idle}, {t:seat.printers.state.printing} ili {t:seat.printers.state.stopped}.
2. {t:seat.printers.makeDefault} čini pisač onim koji dijalog ispisa nudi prvi; označen je s {t:seat.printers.default}.
3. {t:seat.printers.test} šalje probnu stranicu. {t:seat.printers.tested}
4. {t:seat.printers.remove} uklanja pisač s radne stanice.

## Kako radi

Radna stanica ispisuje bez upravljačkih programa, preko IPP Everywhere, koji govori većina mrežnih pisača novijih godina. Pisač dobiva ime po svom vlastitom imenu. Ispis iz Ponistre ili bilo kojeg drugog prozora ide kroz dijalog ispisa preglednika na ove pisače.

## Ograničenja

- {t:seat.printers.notEverywhere}
- {t:seat.printers.nameTaken}: prvo uklonite stari ili dodajte novi po njegovoj adresi.
- {t:seat.printers.noneFound}: pisač je isključen, na drugoj mreži ili je već dodan.
- {t:seat.printers.none} stoji dok se ne doda prvi pisač.
- Zaustavljeni pisač ne može ispisati probnu stranicu.

## Povezano

- [Radna stanica](help:computers/workstation)
