# Mreža na radnoj stanici

{t:seat.page.network} u postavkama radne stanice pokazuje zašto se Ponistra još nije otvorila i spaja radnu stanicu na Wi-Fi mrežu.

## Kako se koristi

### Zašto se Ponistra nije otvorila

1. Ako zaslon za prijavu prijavljuje poteškoće s vezom, otvorite {t:seat.settings} i odaberite {t:seat.page.network}. Radna stanica provjerava vezu svakih nekoliko sekundi. Do završetka prve provjere prikazuje se {t:seat.checking}
2. Ispod uzroka su mrežne veze radne stanice, {t:seat.link.cable} ili {t:seat.link.wireless}, svaka sa svojom adresom ili oznakom ({t:seat.link.down}, {t:seat.link.noAddress}), te adresa Ponistre.
3. Učinite ono što uzrok kaže:
   - {t:seat.cause.noLink}: {t:seat.cause.noLink.text}
   - {t:seat.cause.noAddress}: {t:seat.cause.noAddress.text}
   - {t:seat.cause.noDns}: mreža je spojena, ali se ime Ponistre ne razrješava; poslužitelj imena te mreže možda ne radi.
   - {t:seat.cause.portal}: {t:seat.cause.portal.text} {t:seat.portal} otvara stranicu za prijavu na mrežu, kao u hotelu ili zračnoj luci.
   - {t:seat.cause.unreachable}: mreža radi, ali se Ponistra ne javlja. Možda se ponovno pokreće; pokušajte za minutu.
   - {t:seat.cause.notConfigured}: {t:seat.cause.notConfigured.text}
   - {t:seat.cause.unknown}: {t:seat.cause.unknown.text}
4. Kad je uzrok {t:seat.cause.ok} i netko je prijavljen, Ponistra se otvara sama.

### Spajanje na Wi-Fi mrežu

1. Pod {t:seat.wifi} radna stanica navodi mreže u dometu, najjače prve. {t:seat.wifi.scan} traži ponovno; dok traži, stoji {t:seat.wifi.scanning}
2. Pritisnite mrežu. Zaštićena mreža ({t:seat.wifi.secured}) traži lozinku ({t:seat.wifi.passphrase}); zatim pritisnite {t:seat.wifi.connect}.
3. Mreža na koju je radna stanica spojena označena je s {t:seat.wifi.connected}; mreže koje radna stanica pamti označene su s {t:seat.wifi.known} i spajaju se ponovno bez lozinke.
4. {t:seat.wifi.disconnect} odspaja mrežu; {t:seat.wifi.forget} zaboravlja i njezinu lozinku.
5. Mreža koja ne pokazuje svoje ime: pritisnite {t:seat.wifi.hidden} i upišite naziv ({t:seat.wifi.name}) i lozinku.

## Kako radi

Radna stanica put do Ponistre provjerava korak po korak: spojen kabel ili Wi-Fi, adresa od mreže, ime Ponistre, stranica za prijavu na mrežu između i odgovor Ponistre. Prvi korak koji ne uspije prikazani je uzrok. Pojedinost ispod uzroka kaže što je radna stanica vidjela.

Radna stanica pamti lozinku svake mreže na koju se spojila i sama se spaja na poznatu mrežu kad god je u dometu. Kriva lozinka javlja {t:seat.wifi.wrongPassphrase} i ne pamti se.

## Ograničenja

- {t:seat.wifi.enterprise}
- {t:seat.wifi.hiddenMissing}: ime je napisano drukčije ili je mreža izvan dometa.
- {t:seat.wifi.off}: Wi-Fi uređaj ({t:seat.wifi.device}) je isključen, često prekidačem ili tipkom na laptopu.
- {t:seat.wifi.down} i {t:seat.agentDown} znače da je stala usluga radne stanice; ponovno pokrenite radnu stanicu.
- {t:seat.wifi.none}: radna stanica ne vidi nijednu mrežu; približite se ili priključite kabel.

## Povezano

- [Radna stanica](help:computers/workstation)
- [Bluetooth na radnoj stanici](help:computers/seat-bluetooth)
