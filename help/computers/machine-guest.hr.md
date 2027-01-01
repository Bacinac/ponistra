# Stranica gosta

Stranica gosta pokazuje što je gost i kako radi, otvara njegovu konzolu i drži njegove postavke, vatrozid, snimke i kopije.

## Kako se koristi

### Što je gost

1. Na stranici {t:machine.page.guests} pritisnite ime gosta. Uz ime stoji njegovo stanje; dok radnja traje, njezin gumb kaže {t:machine.guest.starting} ili {t:machine.guest.stopping} ili {t:machine.guest.restarting} Desni klik ili dugi pritisak na ime, ili {t:tree.actions} (⋯) na vrhu, nudi {t:computers.rename}; naziv po želji ne mijenja naziv gosta u mreži, koji stoji pod {t:machine.guest.details} kao {t:machine.name.technical}.
2. Pod {t:machine.guest.details} su redci {t:machine.guest.kind}, {t:machine.guest.template} iz kojeg je nastao, {t:machine.guest.description}, procesor i memorija (koliko je dok radi koristi {t:machine.guest.uncached} prema stropu, isto to {t:machine.guest.cached}, koliko smije narasti, {t:machine.guest.hotplug}, i njezin {t:machine.guest.peak}), {t:machine.guest.processes} dok radi, redak {t:machine.guest.updates} ({t:machine.yes} ili {t:machine.no}), {t:machine.guest.snapshotPolicy}, kad je {t:machine.guest.createdAt} i {t:machine.guest.lastUsedAt}.
3. Dok radi, njegovo je opterećenje iznad kartica, a pritisak na graf otvara karticu {t:machine.page.pressure}. Memorija je ondje {t:machine.measure.memoryUsed}, nacrtana prema stropu gosta, a crta joj se prekida gdje nije izmjerena; na starijem Ponistra OS-u to je memorija s predmemorijom datoteka. Ta kartica drži njegovu povijest kao i za računalo. {t:machine.tasks} navode što mu je učinjeno i tko je to učinio. Otvorena kartica stoji u adresi stranice, pa je poveznica, Natrag i ponovno učitavanje otvaraju istu.
4. Na grafu potrošnje GPU-a odaberite naziv kontejnera za prikaz njegovih procesa i njihovih oznaka na domaćinu. Ukupna potrošnja gosta već uključuje njegove kontejnere. Za prikaz vrijednosti prijeđite pokazivačem preko stupca, dodirnite ga ili ga odaberite tipkom Tab. Crtica označava da mjerenje nije dostupno.

### Pokretanje, zaustavljanje i konzola

1. {t:machine.guest.start}, {t:machine.guest.restart} i {t:machine.guest.stop} su na vrhu stranice, tim redom kao i na stranici kontejnera; što se sada ne može, zasivljeno je. Kad zaustavljanje ili ponovno pokretanje ne uspije, stranica nudi {t:machine.guest.forceStop} ili {t:machine.guest.forceRestart}.
2. Dok radi, otvorite {t:machine.console.text} za kontejner, odnosno {t:machine.console.screen} i {t:machine.console.serial} za virtualni stroj. Konzola se otvara u pregledniku. {t:machine.journal} uz nju otvara [dnevnik](help:computers/machine-journal) gosta.
3. U tekstnoj konzoli pritisnite {k:Enter} za prijavu: javlja se gostova vlastita prijava.
4. Na zaslonu virtualnog stroja gumb {t:machine.console.ctrlAltDel} šalje tu kombinaciju tipki gostu.
5. Kad tekstnu konzolu drži netko drugi, {t:machine.console.takeOver} je preuzima od njega. Kad se veza zatvori, stranica kaže {t:machine.console.ended} {t:machine.console.reconnect} je otvara ponovno.

### Postavke

1. Pritisnite {t:tree.actions} (⋯) na vrhu i odaberite {t:machine.guest.settings}. Postavite procesor ({t:machine.resource.cpu}) i memoriju ({t:machine.resource.memory}), skupinu ({t:machine.guest.group}; {t:machine.guest.group.recipe} zadržava receptovu), {t:machine.guest.autostart} i opis ({t:machine.guest.description}).
2. Procesor ima {t:machine.resources.cores}, ili umjesto toga {t:machine.resources.set} poput `0-3` ili `0,2,4-5`, svoje {t:machine.resources.guarantee} (jezgre koje dobiva kad svaki gost želi sve što može) i svoj {t:machine.resources.cap} (najviše što smije koristiti, prazno za bez stropa), u jezgrama s decimalama.
3. Memorija je u GB, u koracima od 0,5 GB: njezin {t:machine.resources.cap}, a za kontejner i {t:machine.resources.guarantee}, koje mu jezgra sustava ostavlja i kad memorije ponestane; memorija virtualnog stroja sva je zajamčena, a {t:machine.resources.hotplug} kaže koliko smije narasti dok radi (0 za nimalo). Ispod polja gosta koji radi stoji koliko memorije sada koristi {t:machine.guest.uncached} prema stropu; predmemorija datoteka je memorija koju gost vraća kad mu zatreba, pa je ovo broj koji strop mora primiti. Na starijem Ponistra OS-u stranica ondje kaže: {t:machine.memoryUsed.outdated} Pod {t:machine.guest.details} procesor uz jezgre pokazuje svoje {t:machine.guest.guarantee} i {t:machine.guest.cap}.
4. Pritisnite {t:machine.backup.save}. Ono što virtualni stroj koji radi ne može odmah primiti poslužitelj navodi, a gumb postaje {t:machine.guest.saveRestart}.
5. Pod {t:machine.guest.details} redak {t:machine.guest.updates} uključuje se gumbom {t:machine.guest.updates.on}, a isključuje gumbom {t:machine.guest.updates.off}; dok se mijenja, gumb kaže {t:machine.guest.updates.changing}

### Mreža

1. Otvorite karticu {t:machine.network}. Svaka mrežna kartica stoji sa svojom mrežom ({t:machine.network}), {t:machine.network.vlan} ({t:machine.guest.nic.untagged} kad ga nema), {t:machine.network.mac} i adresom ({t:machine.network.address}): stalnom adresom s pristupnikom, {t:machine.network.mode.dhcp} ili {t:machine.guest.ip.own}, a ispod su adrese koje gost sada ima.
2. Pritisnite {t:machine.guest.nic.change} na kartici ili {t:machine.guest.nic.add}. Odaberite mrežu ({t:machine.network}), na {t:machine.network.lan} {t:machine.network.vlan} među onima koje nudi poslužitelj, te {t:machine.network.mac} ako mora biti zadana.
3. Pod {t:machine.network.address} odaberite {t:machine.guest.ip.own}, {t:machine.network.mode.dhcp} ili {t:machine.network.mode.static}. Stalna adresa počinje s pristupnikom i DNS-om svojeg VLAN-a i mora biti u njegovoj podmreži. Poslužitelj je upisuje u gosta; gdje ne može, kao u ugašenom virtualnom stroju, adresa je zatvorena, a razlog stoji ispod.
4. Pritisnite {t:machine.backup.save} ili {t:machine.guest.nic.remove} da karticu uklonite. Ono što virtualni stroj koji radi ne može odmah primiti poslužitelj navodi, a gumb postaje {t:machine.guest.saveRestart}; svako drugo odbijanje stoji s razlogom u obrascu.
5. Na starijem Ponistra OS-u kartica kaže: {t:machine.guest.network.outdated}

### Prostor

1. Otvorite karticu {t:machine.page.storage}. Prvi je korijen gosta `/`, a zatim svaki njegov volumen po putanji ({t:machine.guest.disk.path}), sa svojim volumenom ({t:machine.guest.disk.volume}), koliko je zauzeto ({t:machine.used}) i slobodno ({t:machine.free}), veličinom ({t:machine.size}) i, kod korijena, koliko od toga drže snimke ({t:machine.snapshots}). Sve količine su u GB.
2. Pritisnite {t:machine.guest.disk.resize} (olovka) u retku, upišite novu veličinu u cijelim GB i pritisnite {t:tree.save}. Disk kontejnera raste i smanjuje se dok kontejner radi; korijen virtualnog stroja samo raste. Veličina ne može biti manja od onoga što disk drži, a svako drugo odbijanje poslužitelj navodi s razlogom u obrascu.
3. Na starijem Ponistra OS-u kartica kaže: {t:machine.guest.storage.outdated}

### Vatrozid

1. Otvorite karticu {t:machine.firewall}. Pokazuje {t:machine.firewall.ingressDefault} i {t:machine.firewall.egressDefault}, pravila za {t:machine.firewall.ingress} i {t:machine.firewall.egress} ({t:machine.firewall.noRules} kad ih nema), a pod {t:machine.firewall.nics} svaku mrežnu karticu kao {t:machine.firewall.attached} ili {t:machine.firewall.unattached}.
2. Pritisnite {t:machine.firewall.edit}. Odaberite što biva s prometom {t:machine.firewall.ingressDefault} i {t:machine.firewall.egressDefault}: {t:machine.firewall.action.allow}, {t:machine.firewall.action.drop} ili {t:machine.firewall.action.reject}.
3. {t:machine.firewall.rule.add} dodaje pravilo: {t:machine.firewall.rule.action}, {t:machine.firewall.rule.protocol} ({t:machine.firewall.any} ili jedan), {t:machine.firewall.rule.source} za dolazni ili {t:machine.firewall.rule.destination} za odlazni promet, {t:machine.firewall.rule.port} i {t:machine.firewall.rule.description}. {t:machine.firewall.rule.remove} uklanja pravilo.
4. Pritisnite {t:machine.firewall.save}. Pravila vrijede odmah.

### Brisanje

1. Pritisnite {t:tree.actions} (⋯) na vrhu i odaberite {t:machine.guest.delete}. Potvrda pita {t:machine.guest.deleteHeading} i kaže {t:machine.guest.deleteText}
2. Za gosta čija izrada nije uspjela kaže umjesto toga {t:machine.guest.deleteFailed} Za gosta kakav je bio prije vraćanja kaže: {t:machine.guest.deleteReplaced}
3. Pričuvnu kopiju drugog poslužitelja koja je ovdje radila poslužitelj ne briše na prvu potvrdu: tada se otvara {t:machine.guest.deleteRanHeading} s razlogom koji navodi poslužitelj i rečenicom {t:machine.guest.deleteRanText} Tek {t:machine.guest.deleteRan} je briše. Prije toga vratite je na izvor (vidi [pričuvne kopije](help:computers/machine-standby)).
4. Ako Ponistra OS poslužitelja ne kaže je li kopija radila, potvrda brisanja pričuvne kopije upozorava: {t:machine.guest.deleteOutdated}

## Kako radi

Nakon vraćanja gost kaže {t:machine.guest.restoredFrom} sa snimkom ili kopijom te {t:machine.guest.previousKept} s imenom gosta kakav je bio. Taj gost kaže {t:machine.guest.replaced} s datumom. Brisanje tog gosta potvrđuje povrat.

Snimke gosta su snimke samo njegova korijena. Volumen drži ono što gost iznova preuzima ili gradi, kao Dockerovo spremište, pa snimke gosta nikad ne čuvaju ono što je zamijenjeno; volumeni ipak idu sa sigurnosnim kopijama gosta, njegovom pričuvnom kopijom i slanjem na drugi poslužitelj. Veličina korijena broji i njegove snimke, a poslužitelj upozorava kad one drže više od polovice nje.

Izvor i odredište pravila vatrozida su adrese, mreže ili rasponi, odvojeni zarezima, prazno za bilo koje; priključak traži TCP ili UDP. Vatrozid pamti veze: odgovori na gostove vlastite veze uvijek se vraćaju. Adrese, DHCP i DNS poslužitelja uvijek prolaze, a razašiljanja stižu do svakog gosta. Vatrozid putuje s gostovim kopijama, snimkama i prijenosima. Mrežna kartica koja nije na nekom od mostova poslužitelja ne može se filtrirati, i stranica kaže zašto.

Opis gosta kaže ono što se na gostu ne mijenja samo od sebe, pod četiri naslova, svaki u svom retku: Svrha (čemu gost služi i njegovo mjesto uz druge goste), Aplikacija (njezino ime), Podaci (mapa u gostu i mapa poslužitelja iz koje dolazi), Izdanje (kako nova inačica stiže do gosta). Adrese, mreža, procesori, memorija, kontejneri i datumi ne idu u njega, jer ih stranica pokazuje uživo.

Stranica radnog okruženja drugog računa otvara se, ali konzola ostaje zatvorena: {t:machine.guest.foreignConsole}

## Ograničenja

- {t:machine.unsupported} Kartica ili gumb kojih inačica poslužitelja nema kažu to umjesto svog sadržaja.
- Gost koji se izrađuje, ili čija izrada nije uspjela, nema snimki, kopija, vatrozida ni opterećenja dok ne bude gotov.
- Tekstnu konzolu drži jedna osoba u isto vrijeme.
- Opis gosta je običan tekst od najviše 2000 znakova; gost izrađen iz recepta nema ga dok ga netko ne napiše.

## Povezano

- [Snimke gosta](help:computers/machine-snapshots)
- [Pričuva gosta](help:computers/machine-standby)
- [Gosti](help:computers/machine-guests)
