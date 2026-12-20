# Napajanje na radnoj stanici

{t:seat.page.power} u postavkama radne stanice određuje kad neaktivna radna stanica zaključava zaslon i spava, što čini zatvaranje poklopca, kako laptop puni bateriju i osvjetljenje njegove tipkovnice.

## Kako se koristi

1. Otvorite {t:seat.page.power}. Pod {t:seat.power.idle} odaberite vrijeme uz {t:seat.power.lockAfter} i uz {t:seat.power.sleepAfter}, ili {t:seat.power.never}.
2. Na laptopu, pod {t:seat.power.lid}, odaberite što se zbiva {t:seat.power.lidClosed}: {t:seat.power.lid.suspend}, {t:seat.power.lid.lock} ili {t:seat.power.lid.ignore}.
3. Pod {t:seat.power.battery} odaberite kako se baterija puni. Laptop koji nudi načine punjenja ima {t:seat.power.charging}: {t:seat.power.charge.standard}, {t:seat.power.charge.long_life}, {t:seat.power.charge.fast}, {t:seat.power.charge.adaptive}, {t:seat.power.charge.custom}, {t:seat.power.charge.trickle} ili {t:seat.power.charge.bypass}, koliko ih nudi. Laptop s pragovima punjenja, poput ThinkPada, ima {t:seat.power.chargeEnd} i {t:seat.power.chargeStart}.
4. Pod {t:seat.power.keyboard} postavite {t:seat.power.keyboardLight}: {t:seat.power.off}, {t:seat.power.on} ili razinu gdje ih tipkovnica ima više.

## Kako radi

Zaključani zaslon se i zatamni do sljedećeg pritiska tipke ili pomaka miša, a otvara se lozinkom prijavljene osobe. Spavanje ne dolazi prije zaključavanja, pa ponuđena vremena za spavanje počinju od vremena zaključavanja. Bez promjene zaslon se zaključava nakon 5 minuta, a radna stanica spava nakon 15.

Poklopac radi jednako na bateriji i na struji. Laptop na priključnoj stanici sa zatvorenim poklopcem radi dalje.

Laptop koji stalno stoji na struji dulje traje kad mu baterija nije stalno puna: {t:seat.power.charge.long_life}, ili zaustavljanje na 80 %, drži je ispod punog. Radna stanica punjenje postavlja ponovno pri svakom pokretanju, pa vrijedi i ondje gdje ga sam laptop zaboravi. Osvjetljenje tipkovnice ostaje kako je postavljeno i nakon ponovnog pokretanja.

## Ograničenja

- {t:seat.power.lid} se pokazuje samo na računalu s poklopcem.
- {t:seat.power.battery} se pokazuje samo gdje laptop sustavu dopušta postaviti punjenje, {t:seat.power.keyboard} samo gdje tipkovnica ima osvjetljenje.

## Povezano

- [Radna stanica](help:computers/workstation)
- [Zaslon na radnoj stanici](help:computers/seat-display)
