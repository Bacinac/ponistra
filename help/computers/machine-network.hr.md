# Mreža poslužitelja

{t:machine.page.network} određuje kako sam poslužitelj stoji u mreži: njegov priključak, adresu, most koji goste stavlja u LAN, njegove VLAN-ove i priključke čuvane za goste.

## Kako se koristi

### Čitanje

1. Otvorite {t:machine.page.network}. {t:machine.network.machine} pokazuje {t:machine.network.uplink} ({t:machine.network.everyPort} ili jedan priključak), adresu ({t:machine.network.address}), {t:machine.network.dns}, ima li most ({t:machine.network.bridge}), {t:machine.network.vlans} i {t:machine.network.guestPorts}. Na poslužitelju u lokaciji {t:machine.network.site} imenuje lokaciju i vodi do nje.
2. Ispod svako sučelje ({t:machine.network.link}) ima vrstu ({t:machine.network.kind}: {t:machine.network.kind.port}, {t:machine.network.kind.bridge}, {t:machine.network.kind.vlan}, {t:machine.network.kind.wifi} ili {t:machine.network.kind.bond}), adresu {t:machine.network.mac}, {t:machine.state}, je li {t:machine.network.carrier}, {t:machine.addresses} i je li {t:machine.network.guestPort}. Sučelju mreže računala naziv dajete desnim klikom ili dugim pritiskom na njegov redak, stavkom {t:computers.rename}; tehnički naziv tada stoji ispod.
3. {t:machine.network.losses} za svaki priključak koji je izgubio vezu pokazuje {t:machine.network.lossCount}, sekunde {t:machine.network.downSeconds} i {t:machine.network.lastLoss}, uz {t:machine.network.stillOut} dok veze još nema, a ispod isto po satima ({t:machine.network.hour}), najnovije prvo. Bez gubitka to kaže za dane koje poslužitelj čuva.

### Promjena

1. Pritisnite {t:machine.network.change}. Upozorenje o priključku otvara obrazac s tim priključkom već odabranim kao {t:machine.network.uplink}.
2. Odaberite {t:machine.network.uplink}: {t:machine.network.everyPort} ili jedan priključak. Priključak bez kabela označen je s {t:machine.network.noCarrier}.
3. Pod {t:machine.network.address} odaberite {t:machine.network.mode.dhcp}, {t:machine.network.mode.static} uz {t:machine.network.cidr}, {t:machine.network.gateway} i {t:machine.network.dns}, ili {t:machine.network.mode.none}.
4. Označite {t:machine.network.bridge} da gosti preko mosta budu u LAN-u.
5. Pod {t:machine.network.vlans}, {t:machine.network.vlanAdd} dodaje VLAN: njegov broj ({t:machine.network.vlan}), adresu poslužitelja u njemu i je li {t:machine.network.vlanBridge}. {t:machine.network.vlanRemove} ga uklanja.
6. Pod {t:machine.network.guestPorts} označite žičane priključke koje gosti dobivaju za sebe.
7. Pritisnite {t:machine.network.apply}.

### Potvrda promjene

1. Stranica pokazuje {t:machine.network.trial} i koliko je ostalo prije nego što se poništi sama.
2. Kad se adresa mijenja, stranica kaže {t:machine.network.reach} s novom adresom. Otvorite je ondje.
3. Pritisnite {t:machine.network.confirm} da zadržite promjenu ili {t:machine.network.revert} da se odmah vratite.

### Par usmjernika

1. Na usmjerniku koji adrese lokacije dijeli s drugim, ispod mreže stoji {t:machine.pair}: njegova {t:machine.pair.role} ({t:machine.pair.role.active}, {t:machine.pair.role.standby} ili {t:machine.pair.role.fenced}), {t:machine.pair.reason} koji poslužitelj za nju navodi, redak {t:machine.pair.holder} dok ih ima drugi usmjernik te {t:machine.addresses} para, sive dok ih ovaj poslužitelj ne drži.
2. Na strani koja adrese ne drži pritisnite {t:machine.pair.take}. Stranica pita {t:machine.pair.takeHeading} i upozorava: {t:machine.pair.takeText}
3. Stranica par prati pola minute i pokazuje novu ulogu i njezin razlog. Odbijanje stoji crveno ispod.
4. Na strani koja adrese drži {t:machine.pair.peer} kaže je li drugi {t:machine.pair.peer.ready} ili {t:machine.pair.peer.notReady}, s razlogom koji navodi poslužitelj ispod.

## Kako radi

Promjena vrijedi odmah. Ako je nitko ne potvrdi u 2 minute, poslužitelj se vraća na mrežu koju je imao, pa ga pogreška nikad ne ostavlja nedostupnim. Potvrda s nove adrese dokazuje da poslužitelj ondje odgovara.

S mostom je adresa poslužitelja na `br0`, a gosti u LAN-u spajaju se na taj most kao zasebna računala. VLAN s mostom za goste pušta goste u taj VLAN bez oznake. Priključak čuvan za goste nema adresu poslužitelja; gost ga dobiva kao svoju mrežnu karticu.

Usmjernik lokacije, njezin DHCP, DNS i vatrozid postavljaju se u Ponistrinim mrežama lokacija, ne ovdje. Dok mrežu poslužitelja vodi lokacija, {t:machine.network.change} je zatvoreno, a upozorenje o nekom njegovu priključku vodi na priključke lokacije, gdje se trunk otvara s novim priključkom poslužitelja.

Adrese para ostaju kod usmjernika koji ih drži dok on ne zakaže; usmjernik koji se vrati nakon ispada ostaje pričuva. Njemu se vraćaju samo nalogom danim ovdje.

## Ograničenja

- {t:machine.pair.take} nudi se samo dok obje veze poslužitelja, prema LAN-u i prema internetu, odgovaraju; strana koja adrese drži tog gumba nema, a poslužitelj bez para nema ni odjeljak {t:machine.pair}.
- Na starijem Ponistra OS-u nalog se odbija porukom: {t:machine.pair.outdated}
- Dok drugi usmjernik nije spreman, strana koja adrese drži upozorava prije ponovnog pokretanja i ažuriranja sa svoje stranice {t:machine.page.system}. Usmjernik koji se tek pokrenuo spreman je deset minuta kasnije.
- Stariji Ponistra OS ne javlja je li drugi usmjernik spreman; umjesto retka {t:machine.pair.peer} stranica kaže: {t:machine.pair.peer.outdated}

- Poslužitelj se ne pokreće ponovno dok promjena mreže čeka potvrdu.
- S {t:machine.network.everyPort} poslužitelj nema ni most ni VLAN-ove; za njih odaberite jedan priključak. Ostali žičani priključci tada ostaju uključeni bez adrese.
- Promjena napravljena ručno u mrežnim datotekama poslužitelja prepisuje se sljedećom promjenom ovdje.
- Poslužitelj gubitke veze čuva po satima nekoliko dana. Na starijem Ponistra OS-u umjesto odjeljka {t:machine.network.losses} stranica kaže: {t:machine.network.lossesOutdated}

## Povezano

- [Infra](help:computers/computers)
- [Gosti](help:computers/machine-guests)
