# Sustav računala

{t:machine.page.system} pokazuje što je računalo, njegove temperature i vezu s Ponistrom, navodi što je na njemu učinjeno i ponovno pokreće poslužitelj.

## Kako se koristi

### Što je računalo

1. Otvorite {t:machine.page.system}. {t:machine.machine} daje {t:machine.hostname} i kad je računalo {t:machine.bootedAt}; {t:machine.rename} mijenja naziv.
2. {t:machine.hardware} daje {t:machine.serial}, {t:machine.cpu}, memoriju, {t:machine.secureBoot} ({t:machine.secureBoot.on}, {t:machine.secureBoot.off} ili {t:machine.secureBoot.legacy}) i {t:machine.tpm}, odnosno {t:machine.tpm.none}.
3. {t:machine.temperatures} pokazuju temperaturu procesora i svakog diska, s grafom zadnjeg dana. {t:machine.sensors} navodi svaki senzor ({t:machine.sensor}) s temperaturom ({t:machine.temperature}) i kritičnom vrijednosti ({t:machine.critical}). Prijenosno računalo pokazuje i {t:machine.batteries}: svaku bateriju ({t:machine.battery}) s napunjenošću ({t:machine.battery.charge}), stanjem ({t:machine.battery.health}) i brojem ciklusa ({t:machine.battery.cycles}).
4. {t:machine.alerts} riješena u zadnjih 30 dana navedena su pod {t:machine.alerts.cleared}.
5. Na radnoj stanici ovdje {t:machine.page.network} navodi njezina sučelja sa stanjem i adresama.

### Zadaci

1. {t:machine.tasks} navode zadnjih deset: svaki zadatak ({t:machine.task}) s onim na čemu je učinjen ({t:machine.task.target}), tko ga je i čime pokrenuo ({t:machine.task.by}), kad je {t:machine.task.started} i {t:machine.task.finished} te stanje ({t:machine.state}): {t:machine.job.running}, {t:machine.job.ok} ili {t:machine.job.error}.
2. {t:machine.tasks.all} pokazuje ostatak zadnjih 30 dana. Bez zadataka piše {t:machine.tasks.none}

### Ponovno pokretanje poslužitelja

1. Pritisnite {t:machine.restart}. Potvrda nosi naziv poslužitelja i kaže: {t:machine.restart.text} Na poslužitelju na kojem radi Ponistra, dok je pričuvna instalacija ne može preuzeti, kaže i {t:computers.restart.alone}
2. Pritisnite {t:machine.restart.confirm}. Stranica kaže: {t:machine.restart.started}

### Veza s Ponistrom

1. Pod {t:machine.ponistra} je stanje veze: {t:machine.ponistra.state.notEnrolled}, {t:machine.ponistra.state.connecting}, {t:machine.ponistra.state.connected}, {t:machine.ponistra.state.offline} ili {t:machine.ponistra.state.revoked}, uz {t:machine.ponistra.since} i vrijeme. Uz njega su {t:machine.ponistra.url}, kad je računalo {t:machine.ponistra.enrolledAt} i {t:machine.ponistra.error}.
2. Za spajanje pritisnite {t:machine.ponistra.enroll}, upišite {t:machine.ponistra.url} i {t:machine.ponistra.code} izrađen u Infri te potvrdite.
3. {t:machine.ponistra.leave} prekida vezu. Potvrda kaže: {t:machine.ponistra.leaveText}

### Poslužitelj bez Ponistre

1. Na vlastitoj stranici poslužitelja, pod {t:machine.ponistra.here}, pritisnite {t:machine.ponistra.setUp}.
2. Upišite naziv gosta ({t:machine.name}) i domenu na kojoj će se Ponistra otvarati, pa pritisnite {t:machine.guest.create}.
3. Kad gost radi, slijedite {t:machine.ponistra.open} s prikazanom adresom {t:machine.ponistra.setupCode} koji piše: postajete administrator te Ponistre.
4. Natrag na stranici poslužitelja pritisnite {t:machine.ponistra.enroll}. Poslužitelj sam uzima kod za upis od te Ponistre, pa se ništa ne upisuje.

## Kako radi

Svaka radnja na računalu je zadatak, tko god ju je zatražio: kroz ovu stranicu, kroz Ponistru, na samom računalu ili po njegovu rasporedu. Stupac {t:machine.task.by} kaže koje, i račun kad ga je zatražio račun.

Ponovno pokretanje najprije zaustavlja sve goste, zatim poslužitelj, a gosti koji se pokreću s poslužiteljem vraćaju se nakon njega. Upisano računalo predaje Ponistri ključ za oporavak diska i lozinku kopija, pa ostaju sigurni i kad se računalo izgubi. Dok to nije učinilo, stranica kaže {t:machine.ponistra.keyOnMachine} ili {t:machine.ponistra.passwordOnMachine}

## Ograničenja

- {t:machine.restart} je onemogućen dok traje ažuriranje, prijenos, kopiranje ili vraćanje, dok se gost izrađuje ili uvozi i dok promjena mreže čeka potvrdu; razlog koji navodi poslužitelj stoji crveno ispod. Starija inačica odgovara: {t:machine.restart.unsupported}
- Usmjernik koji drži adrese svog para dok ih drugi usmjernik ne bi preuzeo i poslužitelj čiji gost ima pričuvnu kopiju koja još nije napravljena ili je starija od tri svoja intervala to crveno kažu uz {t:machine.restart}, riječima poslužitelja. Potvrda ponavlja svaki razlog s onim što slijedi, {t:machine.restart.forced.pair} ili {t:machine.restart.forced.copy} Nakon potvrde poslužitelj se ipak ponovno pokreće.
- Stariji Ponistra OS takve razloge ne daje prije pritiska; na usmjerniku koji drži adrese svog para stranica tada kaže: {t:machine.pair.peer.outdated}
- Računalo se u Ponistru upisuje samo sa svoje stranice, ne kroz Ponistru.
- {t:machine.ponistra.enroll} pod {t:machine.ponistra.here} odbija se dok netko ne upiše prikazani kod i ne postane administrator. Gost koji je postavila starija inačica poslužitelja ovdje ne pokazuje adresu; upišite ga kodom iz Infre.
- Radna stanica na ovoj stranici nema ponovno pokretanje.

## Povezano

- [Ponistra OS](help:computers/ponistra-os)
- [Stranica računala](help:computers/machine)
