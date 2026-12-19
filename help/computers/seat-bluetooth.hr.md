# Bluetooth na radnoj stanici

{t:seat.page.bluetooth} u postavkama radne stanice uparuje slušalice, miševe, tipkovnice i druge uređaje s radnom stanicom.

## Kako se koristi

1. Otvorite {t:seat.page.bluetooth}. Pod {t:seat.bluetooth.adapter} pritisnite {t:seat.bluetooth.turnOn} ako stoji {t:seat.bluetooth.isOff}; {t:seat.bluetooth.turnOff} ga isključuje.
2. Stavite uređaj u način uparivanja, zatim pritisnite {t:seat.bluetooth.search}. Dok stoji {t:seat.bluetooth.searching} uređaji u dometu pojavljuju se pod {t:seat.bluetooth.devices}, svaki sa svojom jačinom signala ({t:seat.bluetooth.signal}). {t:seat.bluetooth.stop} završava traženje.
3. Odaberite tipkovnicu ili drugi uređaj pa pritisnite {t:seat.bluetooth.pair}. Ako se prikaže {t:seat.bluetooth.passkey}, na novoj tipkovnici upišite svih šest znamenki i pritisnite {t:seat.bluetooth.enter}. Uz uređaj se prikazuje {t:seat.bluetooth.paired}, a nakon povezivanja {t:seat.bluetooth.connected}.
4. {t:seat.bluetooth.disconnect} i {t:seat.bluetooth.connect} odspajaju i ponovno spajaju upareni uređaj; {t:seat.bluetooth.remove} čini da ga radna stanica zaboravi.

## Kako radi

Uparivanje uređaju vjeruje i odmah ga spaja, pa se on sam ponovno spaja kad se uključi blizu radne stanice. Upareni uređaji stoje prvi, ostali po jačini signala. Traženje samo završava nakon dvije minute.

Spojene slušalice pojavljuju se u [zvuku](help:computers/seat-sound) kao izlaz i ulaz.

## Ograničenja

- {t:seat.bluetooth.pairRefused}
- {t:seat.bluetooth.missing}: za uređaje dodajte USB Bluetooth adapter.
- {t:seat.bluetooth.down}: ponovno pokrenite radnu stanicu.
- {t:seat.bluetooth.none} stoji kad traženje nije ništa našlo; provjerite je li uređaj u načinu uparivanja.

## Povezano

- [Zvuk na radnoj stanici](help:computers/seat-sound)
- [Radna stanica](help:computers/workstation)
