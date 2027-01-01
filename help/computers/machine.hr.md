# Stranica računala

Računalo s Ponistra OS-om ima istu stranicu na svojoj adresi u lokalnoj mreži i u {t:rail.computers}: {t:machine.page.overview} pokazuje što ne valja, opterećenje i što su dobili njegovi gosti.

## Kako se koristi

### Prijava

1. Otvorite adresu računala. Stranica pokazuje {t:machine.signIn}.
2. Kad je računalo u Ponistri, pritisnite {t:machine.signIn.ponistra}: Ponistra prijavljuje upravitelje računala bez ponovnog pitanja.
3. Dok Ponistra nije dostupna, pritisnite {t:machine.signIn.local}, upišite račun ({t:machine.signIn.name}) i lozinku ({t:machine.signIn.password}) vlastitog računa računala, na primjer admin, i pritisnite {t:machine.signIn.submit}.
4. Zaglavlje pokazuje račun uz {t:machine.via.ponistra} ili {t:machine.via.local}. {t:machine.signOut} završava sesiju. Kad sesija kroz Ponistru istekne, stranica se sama vraća kroz Ponistru.
5. {k:F1} ili {t:help.title} u zaglavlju otvara pomoć za karticu pred vama, i prije prijave.

### Stanje na prvi pogled

U Ponistri stanje računala stoji uz njegovo ime na vrhu svake njegove kartice; na poslužitelju koji nosi Ponistru crvena oznaka uz njega u oblačiću kaže zašto pričuvna instalacija ne bi s njega preuzela Ponistru.

1. Otvorite {t:machine.page.overview}. {t:machine.alerts} se vide samo dok ih ima: svako upozorenje u jednom retku: ikona onoga na što se odnosi (port, disk, pool, gost, kopija, UPS…), žuta za {t:machine.alert.warning} i crvena za {t:machine.alert.critical}, ime onoga na što se odnosi i njegove brojke; težina, cijela rečenica upozorenja te datum i vrijeme nastanka su u oblačiću ikone. Među njima su i kvar koji računalo samo nađe te sistemske usluge koje su stale s greškom. Imena, brojke i rečenicu Ponistra piše na jeziku sučelja iz onoga što računalo javi; računalo sa starijim Ponistra OS-om, ili upozorenje koje Ponistra ne zna složiti, ostaje na engleskim riječima računala. Isti redak upozorenje ima i na stranici na kojoj se rješava i na stranici alarma, a na prvoj stranici broji se u ikoni uz ime računala. Upozorenje vodi na stranicu na kojoj se rješava i ondje stoji na vrhu, sa svojom radnjom na kraju retka, a ostalima u {t:tree.actions} (⋯): {t:machine.guest.start} za gosta koji je stao, {t:machine.guest.updates.on} za gosta koji sam ne instalira sigurnosna ažuriranja i {t:machine.guest.restart} u ⋯ kad čeka ponovno pokretanje, {t:machine.backup.set} za kopije bez pravila, {t:machine.restart} u ⋯ za poslužitelj koji čeka ponovno pokretanje, {t:machine.backup.test.run} za gosta čija proba vraćanja nije uspjela, {t:machine.scrub.now} za pool s greškama ili zakašnjelim scrubom, {t:machine.network.change} s odabranim portom za port koji je izgubio vezu; disk s greškama nudi {t:machine.scrub.now} poola koji nosi, a u ⋯ scrub drugog poola te {t:machine.disk.selfTest.short} ili {t:machine.disk.selfTest.long} ({t:machine.disk.selfTest.stop} dok traje); gdje god stoji, ispod njega su pričuva, istrošenost, svaki broj grešaka i stoji li bez promjene otkad je prvi put pročitan, kad je zadnji put narastao ili od kada raste te zadnja samoprovjera. Računalo čiji je Ponistra OS stariji od samoprovjere to kaže ispod upozorenja diska. U Ponistri svako upozorenje ima i {t:machine.alert.ignore} u svom ⋯: zanemareno upozorenje više se ne broji uz ime računala i ne šalje se upraviteljima, a čeka na ovoj stranici pod {t:machine.alerts.ignored}, gdje ga {t:machine.alert.heed} vraća. Samo se vraća čim kaže nešto drugo, disk s više grešaka ili priključak koji je opet izgubio vezu, ili kad prođe pa nastane iznova.
2. Na poslužitelju {t:machine.allotted} ima pločicu za {t:machine.resource.cpu} i pločicu za memoriju ({t:machine.resource.memory}): ikonu, dodijeljene jezgre od ukupnih jezgri poslužitelja, odnosno dodijeljenu memoriju od one koju gosti smiju imati, i traku koja se puni tim udjelom. Okomita crta na traci je {t:machine.guest.guarantee} gostiju; broj jezgri, jamstvo i koliko {t:machine.allotted.machine} ima ukupno su u oblačiću ikone.
3. Ispod su procesor, memorija, diskovi i mreža u zadnjih 90 minuta. Na poslužitelju i kod gosta s očitanjima GPU-a naslov svakog grafa počinje nazivom modela kad je dostupan. Kartice istog modela razlikuju se po broju. Na grafu {t:machine.gpu.loadMemory} na lijevoj osi očitajte opterećenje u postocima, a na desnoj vrijednost {t:machine.gpu.memory} u GB. Ako kartica prijavljuje kapacitet, očitajte ga na vrhu desne osi. Kad su dostupna samo privatna zauzeća, {t:machine.gpu.private} prikazuje donju granicu. Grafovi prikazuju memoriju u GB s dvije decimale, a postotke i brzine s najviše jednom. Oznaka <0,01 GB znači da je zauzeto više od nule, a manje od 0,01 GB memorije. Praznina u grafu znači da očitanje nedostaje. Svaka mjera GPU-a ima istu boju na svim grafovima. U skraćenoj legendi {t:machine.gpu.computeShort} označava izračun, {t:machine.gpu.renderShort} iscrtavanje, a {t:machine.gpu.memoryShort} memoriju. Oznake {t:machine.gpu.encodeShort} i {t:machine.gpu.decodeShort} znače {t:machine.gpu.encode} i {t:machine.gpu.decode}. Znak ≥ u oznaci {t:machine.gpu.privateShort} označava donju granicu. Zadržite pokazivač na oznaci za puni naziv.
4. Na grafu {t:machine.gpu.consumer} odaberite gosta za pregled njegovih kontejnera. Za svaku skupinu stupaca na lijevoj osi očitajte postotke za {t:machine.gpu.compute}, {t:machine.gpu.video} i {t:machine.gpu.render}, a na desnoj memoriju u GB. Integrirana grafika koristi sistemsku memoriju. {t:machine.gpu.host} obuhvaća lokalne procese, a {t:machine.gpu.shared} klijente bez jednog vlasnika. Skupina {t:machine.gpu.observed} broji svakog klijenta jednom. Skupina {t:machine.gpu.total} prikazuje zasebno mjerenje cijele kartice koje uključuje i rad kratkotrajnih procesa. Za prikaz vrijednosti prijeđite pokazivačem preko stupca, dodirnite ga ili ga odaberite tipkom Tab. Crtica označava da nema očitanja.
5. {t:machine.guests.down} navodi svakog gosta koji bi trebao raditi, a ne radi: njegovo ime i ikonu stanja, a stanje i greška su u oblačiću ikone.

### Opterećenje

1. Na stranici {t:machine.page.overview} pritisnite graf. Otvara se {t:machine.page.pressure}.
2. {t:machine.pressure.causes} navodi svaki resurs na koji računalo čeka, koliki dio vremena i zašto, ili kaže {t:machine.pressure.calm}
3. {t:machine.pressure.lastMinute} pokazuje {t:machine.measure.cpu} u postocima svih jezgri, {t:machine.measure.memory}, {t:machine.measure.memoryUsed}, {t:machine.measure.read} i {t:machine.measure.write} diskova te {t:machine.measure.receive} i {t:machine.measure.send} mreže.
4. Na poslužitelju {t:machine.pressure.guests} navodi svakog gosta ({t:machine.guest}) s vrstom, koliko su u postocima zauzete njegove jezgre ({t:machine.resource.cpu}), memorijom u GB (ispod nje koliko od toga koristi {t:machine.guest.uncached}), diskovima ({t:machine.share.disk}) i mrežom ({t:machine.share.network}) u MB/s, a pod {t:machine.limits} jezgre i memoriju koje smije koristiti.
5. {t:machine.resources} pokazuje {t:machine.load}, {t:machine.memory} i {t:machine.swap} kao {t:machine.used} i {t:machine.free}. {t:machine.pressure.now} daje udio vremena za {t:machine.psi.cpu.some}, {t:machine.psi.memory.some}, {t:machine.psi.memory.full}, {t:machine.psi.io.some} i {t:machine.psi.io.full}.
6. Pod {t:machine.pressure.history} odaberite {t:machine.pressure.span}: {t:machine.span.90m}, {t:machine.span.24h}, {t:machine.span.7d} ili {t:machine.span.30d}. Grafovi pokazuju procesor u postocima jezgri koje poslužitelj ili gost ima, memoriju s predmemorijom datoteka i kao {t:machine.measure.memoryUsed}, {t:machine.chart.disk} i {t:machine.chart.network}, uz njih {t:machine.chart.waiting} i {t:machine.chart.stalled}, svaki za stavke {t:machine.resource.cpu}, {t:machine.resource.memory} i {t:machine.resource.io}; resurs koji je bio {t:machine.pressure.busy} ili {t:machine.pressure.congested} tako je i označen.
7. {t:machine.chart.table} ispod grafa daje {t:machine.chart.lowest}, {t:machine.chart.average}, {t:machine.chart.highest} i {t:machine.chart.last} vrijednost razdoblja.

## Kako radi

Računalo uzima uzorak svake minute i čuva ga dan, a uzorak svakih 15 minuta 30 dana. Čekanje znači da je dio posla čekao na resurs; zastoj znači da je čekao sav posao, pa ništa nije išlo dalje. Udjeli gostiju zbrajaju se u ono što poslužitelj radi za goste, ne za sebe.

Gost koji se ne pokreće s poslužiteljem smatra se namjerno zaustavljenim, a gost kojeg je zamijenilo vraćanje samo čeka brisanje; nijedan nije među {t:machine.guests.down}. Gost kojeg poslužitelj drži zaustavljenim jer njegova pričuvna kopija radi drugdje ostaje na popisu, označen kao zadržan.

Jamstva gostiju koji rade ili se pokreću s poslužiteljem ne smiju prijeći ono što on ima i poslužitelj takvu promjenu odbija; strop smije, i tada je u {t:machine.allotted} ta pločica crvena, s ikonom upozorenja i oblačićem {t:machine.allotted.over}.

Lokalni račun je vlastiti račun računala i ne ovisi o Ponistri. Račun Ponistre prijavljuje se samo kad ga Ponistra navodi kao upravitelja ovog računala. Sesija završava nakon 2 sata bez korištenja i 24 sata nakon prijave.

## Ograničenja

- {t:machine.signIn.wrong} Nakon 5 krivih pokušaja s jedne adrese računalo neko vrijeme ne prima prijavu s nje, a to se vrijeme sa svakim novim krivim pokušajem udvostručuje do 15 minuta; pokazuje koliko sekundi treba pričekati.
- {t:machine.signIn.noAccount}
- {t:machine.desktop.none}
- {t:machine.signIn.error.unavailable}
- {t:machine.signIn.error.expired}
- {t:machine.signIn.error.refused} Administrator račun postavlja za upravitelja računala u {t:rail.computers}.
- {t:machine.signIn.error.ponistra}
- {t:machine.pressure.gathering} Opterećenje se pokazuje nakon prve minute.
- Radna stanica nema gostiju, pa njezin pregled ne pokazuje ni {t:machine.allotted} ni {t:machine.guests.down}.
- Na poslužitelju čiji je Ponistra OS stariji od ove stranice {t:machine.allotted} kaže: {t:machine.resources.outdated}

## Povezano

- [Gosti](help:computers/machine-guests)
- [Sustav računala](help:computers/machine-system)
- [Infra](help:computers/computers)
