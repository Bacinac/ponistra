# Sustav računala

{t:machine.page.system} pokazuje što je računalo, njegove temperature i vezu s Ponistrom, navodi što je na njemu učinjeno i ponovno pokreće poslužitelj.

## Kako se koristi

### Što je računalo

1. Otvorite {t:machine.page.system}. {t:machine.machine} daje {t:machine.hostname} i kad je računalo {t:machine.bootedAt}; {t:tree.actions} (⋯) uz to drži {t:machine.rename}, koji mijenja naziv, i {t:machine.restart}.
2. {t:machine.hardware} daje {t:machine.serial}, {t:machine.cpu}, memoriju, {t:machine.secureBoot} ({t:machine.secureBoot.on}, {t:machine.secureBoot.off} ili {t:machine.secureBoot.legacy}) i {t:machine.tpm}, odnosno {t:machine.tpm.none}.
3. {t:machine.temperatures} pokazuju temperaturu procesora i svakog diska, s grafom zadnjeg dana. {t:machine.sensors} navodi svaki senzor ({t:machine.sensor}) s temperaturom ({t:machine.temperature}) i kritičnom vrijednosti ({t:machine.critical}). Prijenosno računalo pokazuje i {t:machine.batteries}: svaku bateriju ({t:machine.battery}) s napunjenošću ({t:machine.battery.charge}), stanjem ({t:machine.battery.health}) i brojem ciklusa ({t:machine.battery.cycles}). Računalo s UPS-om pokazuje i {t:machine.ups}: radi li {t:machine.ups.power.mains}, {t:machine.ups.power.battery} ili {t:machine.ups.power.none} i od kada, a svaki UPS s {t:machine.ups.charge}, {t:machine.ups.runtime} u minutama i {t:machine.ups.load}, uz oznake {t:machine.ups.charging}, {t:machine.ups.low}, {t:machine.ups.replaceBattery} i {t:machine.ups.overload}.
4. {t:machine.alerts} riješena u zadnjih 30 dana navedena su pod {t:machine.alerts.cleared}.
5. {t:machine.ups.rule} postavlja kada se na bateriji gasi: kad UPS-u ostane {t:machine.ups.rule.runtime}, kad napunjenost padne na {t:machine.ups.rule.charge} ili {t:machine.ups.rule.after}. {t:machine.ups.rule.offDelay} i {t:machine.ups.rule.onDelay} su odgode koje računalo daje UPS-u; uključenje mora biti dulje od isključenja, inače dijalog kaže {t:machine.ups.rule.delays} i {t:machine.ups.rule.save} nije dostupan. Dok gašenje traje, pravilo se ne mijenja. Zadnje gašenje stoji pod {t:machine.ups.shutdown}: kad je {t:machine.ups.shutdown.started}, {t:machine.ups.shutdown.reason}, kad je {t:machine.ups.shutdown.poweredOff} i kad su {t:machine.ups.shutdown.returned}, a u tablici svaki {t:machine.ups.shutdown.guest} sa stanjem ({t:machine.ups.shutdown.state}): {t:machine.ups.guest.stopping}, {t:machine.ups.guest.stopped}, {t:machine.ups.guest.failed}, {t:machine.ups.guest.starting}, {t:machine.ups.guest.started} ili {t:machine.ups.guest.left}. UPS koji nije prihvatio odgode navodi se uz {t:machine.ups.cycleFailed}, a računalo tada ostaje upaljeno.
6. Na radnoj stanici ovdje {t:machine.page.network} navodi njezina sučelja sa stanjem i adresama.

### Zadaci

1. {t:machine.tasks} navode zadnjih deset: svaki zadatak ({t:machine.task}) s onim na čemu je učinjen ({t:machine.task.target}), tko ga je i čime pokrenuo ({t:machine.task.by}), kad je {t:machine.task.started} i {t:machine.task.finished} te stanje ({t:machine.state}): {t:machine.job.running}, {t:machine.job.ok} ili {t:machine.job.error}.
2. {t:machine.tasks.all} pokazuje ostatak zadnjih 30 dana. Bez zadataka piše {t:machine.tasks.none}

### Ponovno pokretanje poslužitelja

1. Pritisnite {t:tree.actions} (⋯) uz {t:machine.machine} i odaberite {t:machine.restart}. Potvrda nosi naziv poslužitelja i kaže: {t:machine.restart.text} Na poslužitelju na kojem radi Ponistra, dok je pričuvna instalacija ne može preuzeti, kaže i {t:computers.restart.alone}
2. Pritisnite {t:machine.restart.confirm}. Stranica kaže: {t:machine.restart.started}

### Veza s Ponistrom

1. Pod {t:machine.ponistra} je stanje veze: {t:machine.ponistra.state.notEnrolled}, {t:machine.ponistra.state.connecting}, {t:machine.ponistra.state.connected}, {t:machine.ponistra.state.offline} ili {t:machine.ponistra.state.revoked}, uz {t:machine.ponistra.since} i vrijeme. Uz njega su {t:machine.ponistra.url}, kad je računalo {t:machine.ponistra.enrolledAt} i {t:machine.ponistra.error}.
2. Za spajanje pritisnite {t:machine.ponistra.enroll}, upišite {t:machine.ponistra.url} i {t:machine.ponistra.code} izrađen u Infri te potvrdite.
3. {t:machine.ponistra.leave}, u {t:tree.actions} (⋯) uz {t:machine.ponistra}, prekida vezu. Potvrda kaže: {t:machine.ponistra.leaveText}

### Poslužitelj bez Ponistre

1. Na vlastitoj stranici poslužitelja, pod {t:machine.ponistra.here}, pritisnite {t:machine.ponistra.setUp}.
2. Upišite naziv gosta ({t:machine.name}) i domenu na kojoj će se Ponistra otvarati, pa pritisnite {t:machine.guest.create}.
3. Kad gost radi, slijedite {t:machine.ponistra.open} s prikazanom adresom {t:machine.ponistra.setupCode} koji piše: postajete administrator te Ponistre.
4. Natrag na stranici poslužitelja pritisnite {t:machine.ponistra.enroll}. Poslužitelj sam uzima kod za upis od te Ponistre, pa se ništa ne upisuje.

## Kako radi

Svaka radnja na računalu je zadatak, tko god ju je zatražio: kroz ovu stranicu, kroz Ponistru, na samom računalu ili po njegovu rasporedu. Stupac {t:machine.task.by} kaže koje, i račun kad ga je zatražio račun. Zadatak pokrenut na zaslonu radne stanice nosi oznaku {t:machine.task.via.seat}.

Ponovno pokretanje najprije zaustavlja sve goste, zatim poslužitelj, a gosti koji se pokreću s poslužiteljem vraćaju se nakon njega. Upisano računalo predaje Ponistri ključ za oporavak diska i lozinku kopija, pa ostaju sigurni i kad se računalo izgubi. Dok to nije učinilo, stranica kaže {t:machine.ponistra.keyOnMachine} ili {t:machine.ponistra.passwordOnMachine}

Na bateriji računalo gasi sve goste čim UPS javi praznu bateriju ili se ispuni pravilo, a gosti višeg prioriteta zaustavljanja idu prvi. Kad svaki UPS može isključiti i ponovno uključiti napajanje, računalo mu zatim zada odgode i ugasi se; UPS isključi napajanje nakon odgode isključenja i vrati ga kad se struja vrati, pa se računalo samo upali ako mu je u firmwareu uključeno paljenje nakon nestanka struje. Kad UPS to ne može, piše {t:machine.ups.noCycle}, a računalo nakon gašenja gostiju ostaje upaljeno dok baterija traje. Kad je struja natrag dvije minute, gosti koje je UPS ugasio ponovno se pokreću. UPS bez struje, s praznom baterijom ili za zamjenu javlja se kao [kvar](help:computers/alarms).

## Ograničenja

- {t:machine.restart} je onemogućen dok traje ažuriranje, prijenos, kopiranje ili vraćanje, dok se gost izrađuje ili uvozi i dok promjena mreže čeka potvrdu; razlog koji navodi poslužitelj stoji crveno ispod. Starija inačica odgovara: {t:machine.restart.unsupported}
- Usmjernik koji drži adrese svog para dok ih drugi usmjernik ne bi preuzeo i poslužitelj čiji gost ima pričuvnu kopiju koja još nije napravljena ili je starija od tri svoja intervala to crveno kažu uz {t:machine.restart}, riječima poslužitelja. Potvrda ponavlja svaki razlog s onim što slijedi, {t:machine.restart.forced.pair} ili {t:machine.restart.forced.copy} Nakon potvrde poslužitelj se ipak ponovno pokreće.
- Stariji Ponistra OS takve razloge ne daje prije pritiska; na usmjerniku koji drži adrese svog para stranica tada kaže: {t:machine.pair.peer.outdated}
- Računalo se u Ponistru upisuje samo sa svoje stranice, ne kroz Ponistru.
- {t:machine.ponistra.enroll} pod {t:machine.ponistra.here} odbija se dok netko ne upiše prikazani kod i ne postane administrator. Gost koji je postavila starija inačica poslužitelja ovdje ne pokazuje adresu; upišite ga kodom iz Infre.
- Radna stanica na ovoj stranici nema ponovno pokretanje.
- Čita se samo UPS spojen USB-om koji govori HID Power Device (APC, CyberPower, Eaton i većina drugih); UPS na serijskom portu ili samo na mreži (SNMP kartica) ne vidi se. Kad se ne može pročitati je li paljenje nakon nestanka struje uključeno, stranica kaže: {t:machine.ups.firmware}. Stariji Ponistra OS ne javlja UPS, pa stranica kaže: {t:machine.ups.outdated}

## Povezano

- [Ponistra OS](help:computers/ponistra-os)
- [Stranica računala](help:computers/machine)
