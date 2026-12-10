# Ažuriranja na radnoj stanici

{t:seat.page.updates} u postavkama radne stanice pokazuje koji sustav radna stanica vozi i ponovno je pokreće u pripremljeno ažuriranje.

## Kako se koristi

1. Otvorite {t:seat.page.updates}. Pod {t:seat.updates.image} stoje {t:machine.image.booted}, {t:machine.image.staged} i {t:machine.image.available} te kanal ({t:machine.channel}) koji radna stanica prati.
2. {t:machine.image.check} traži noviji sustav; kad ga nađe, {t:machine.image.update} ga preuzima i priprema. Posljednji takav zadatak stoji sa svojim stanjem: {t:machine.job.running}, {t:machine.job.ok} ili {t:machine.job.error}.
3. Kad je ažuriranje pripremljeno, {t:seat.updates.restart} nudi {t:seat.updates.restartNow}. Spremite svoj rad, pritisnite i potvrdite {t:seat.updates.restartAsk} Radna stanica pokazuje {t:seat.updates.restarting} i pokreće se ponovno u novom sustavu.

## Kako radi

Radna stanica sama preuzima ažuriranja i nikad se sama ne pokreće ponovno: pripremljeno ažuriranje čeka sljedeće ponovno pokretanje, koje birate vi. Sustav se zamjenjuje cijeli. Ako se novi ne uspije pokrenuti, radna stanica se vraća na onaj koji je vozila prije.

## Ograničenja

- Ponovno pokretanje ne može krenuti dok se ažuriranje preuzima ili priprema.
- Ponovno pokretanje odjavljuje sve s radne stanice.

## Povezano

- [Ponistra OS](help:computers/ponistra-os)
- [Radna stanica](help:computers/workstation)
