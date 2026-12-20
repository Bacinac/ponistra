# Ažuriranja na radnoj stanici

{t:seat.page.updates} u postavkama radne stanice pokazuje koji sustav radna stanica vozi, ponovno je pokreće u pripremljeno ažuriranje i ažurira firmware računala i njegovih uređaja.

## Kako se koristi

1. Otvorite {t:seat.page.updates}. Pod {t:seat.updates.image} stoje {t:machine.image.booted}, {t:machine.image.staged} i {t:machine.image.available} te kanal ({t:machine.channel}) koji radna stanica prati.
2. {t:machine.image.check} traži noviji sustav; kad ga nađe, {t:machine.image.update} ga preuzima i priprema. Posljednji takav zadatak stoji sa svojim stanjem: {t:machine.job.running}, {t:machine.job.ok} ili {t:machine.job.error}.
3. Pod {t:seat.firmware}, {t:machine.image.check} dohvaća popis firmwarea s Linux Vendor Firmware Servicea; posljednja provjera ili ažuriranje stoji kao {t:seat.firmware.job.check} ili {t:seat.firmware.job.update}. Svaki uređaj koji radna stanica može ažurirati stoji sa svojom verzijom, a {t:seat.firmware.available} označava onaj s novijim firmwareom. Otvorite ga da vidite {t:seat.firmware.vendor}, {t:seat.firmware.installed} i noviju verziju, pa pritisnite {t:machine.image.update}. Gdje ažuriranje mijenja ključeve Secure Boota računala, radna stanica prvo pita {t:seat.firmware.diskKeyAsk} Bez uređaja pokazuje {t:seat.firmware.none}
4. Kad je ažuriranje pripremljeno ili ažuriranje firmwarea pokazuje {t:seat.firmware.pending}, {t:seat.updates.restart} nudi {t:seat.updates.restartNow}. Spremite svoj rad, pritisnite i potvrdite {t:seat.updates.restartAsk} Radna stanica pokazuje {t:seat.updates.restarting} i pokreće se ponovno u novom sustavu.

## Kako radi

Radna stanica sama preuzima ažuriranja i nikad se sama ne pokreće ponovno: pripremljeno ažuriranje čeka sljedeće ponovno pokretanje, koje birate vi. Sustav se zamjenjuje cijeli. Ako se novi ne uspije pokrenuti, radna stanica se vraća na onaj koji je vozila prije.

Firmware dolazi s Linux Vendor Firmware Servicea, gdje ga objavljuju proizvođači poput Lenova, Della i HP-a, a radna stanica ondje svaki sat provjerava novosti. Firmware uređaja poput diska, priključne stanice ili prijemnika miša instalira se odmah; onaj samog računala (UEFI, njegovi ključevi Secure Boota) pri sljedećem ponovnom pokretanju, prije nego se sustav pokrene. To pokretanje mijenja ono na što je zapečaćena enkripcija diska, pa radna stanica jednom traži ključ za oporavak diska, koji Ponistra čuva uz računalo, i nakon toga ključ ponovno zapečati.

## Ograničenja

- Ponovno pokretanje ne može krenuti dok se ažuriranje preuzima ili priprema.
- Ponovno pokretanje odjavljuje sve s radne stanice.
- Ažurirati se može samo firmware koji proizvođač objavljuje na Linux Vendor Firmware Serviceu; uređaj koji fwupd ne može ažurirati pokazuje zašto.
- Firmware samog računala instalira se samo na struji.

## Povezano

- [Ponistra OS](help:computers/ponistra-os)
- [Radna stanica](help:computers/workstation)
