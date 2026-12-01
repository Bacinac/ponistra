# Zadaci

Zadatak je redak koji trebate obaviti, s rokom ako ga ima; nastaje iz poruke, događaja ili retka dokumenta i vodi natrag do njega.

## Kako se koristi

### Novi zadatak

1. Na stranici [zadataka](/tasks) pritisnite {t:tasks.new}.
2. U polje {t:tasks.text} upišite što treba napraviti, a u polje {t:tasks.due} po želji rok.
3. Pritisnite {t:tree.create}.

### Zadatak iz poruke, događaja ili dokumenta

- U otvorenoj poruci pritisnite {t:tasks.fromMail}. Zadatak dobiva naslov poruke.
- U otvorenom događaju pritisnite {t:tasks.fromEvent}. Zadatak dobiva naziv događaja i rok na dan događaja.
- U dokumentu radnja za zadatak uzima označene riječi ili cijeli redak u kojem ste.

### Dovršavanje i promjena

1. Kvačica uz zadatak označava ga kao {t:tasks.done}.
2. Klik na zadatak otvara {t:tasks.edit}: promijenite tekst, rok ili kvačicu {t:tasks.done} pa pritisnite {t:tree.save}.
3. {t:tasks.delete} u istom okviru briše zadatak.

### Više zadataka odjednom

1. Dugo pritisnite zadatak ili ga pritisnite uz {k:Mod}. Dodir ili klik zatim dodaje druge zadatke u odabir, a uz {k:Shift} cijeli raspon.
2. Na traci odabira odaberite {t:tasks.markDone}, {t:tasks.markUndone} ili {t:tasks.delete}. Iste radnje nudi desni klik na zadatak.
3. {k:Delete} briše odabrane zadatke, a {k:Escape} poništava odabir.

## Kako radi

Zadaci su složeni u skupine {t:tasks.group.overdue}, {t:tasks.group.today}, {t:tasks.group.later}, {t:tasks.group.undated} i {t:tasks.group.done}, a unutar skupine po roku. Rok koji je prošao ispisan je crveno. Dovršeni zadaci ostaju na popisu još 30 dana.

Zadatak nastao iz nečega pokazuje odakle je došao, na primjer {t:tasks.from.mail}, {t:tasks.from.event} ili {t:tasks.from.document}, s poveznicom koja vodi natrag na poruku, dan u kalendaru ili redak dokumenta. Zadaci s rokom stoje i u kalendaru na danu roka, a današnji i zakašnjeli na stranici Danas.

Zadaci su samo vaši. Nema podzadataka, projekata ni dodjeljivanja drugima: jedan popis, dan u kalendaru i stranica Danas.

## Ograničenja

- Tekst zadatka ima najviše 1.000 znakova.
- Brisanje se ne traži potvrdom.
- Dok nema nijednog zadatka, piše: {t:tasks.none}

## Povezano

- [Kalendar](help:calendar/overview)
- [Danas](help:start/today)
- [Događaji](help:calendar/events)
