# Stranica poslužitelja

Poslužitelj s Ponistra OS-om ima istu stranicu na svojoj adresi u lokalnoj mreži i u {t:rail.computers}: goste po vrsti, njihove kopije, diskove i vezu s Ponistrom.

## Kako se koristi

### Prijava

1. Otvorite adresu poslužitelja. Kad je u Ponistri, pritisnite {t:machine.signIn.ponistra}: Ponistra prijavljuje upravitelje poslužitelja bez ponovnog pitanja.
2. Dok Ponistra nije dostupna, pritisnite {t:machine.signIn.local} i prijavite se vlastitim računom poslužitelja, na primjer admin.
3. Zaglavlje pokazuje račun uz {t:machine.via.ponistra} ili {t:machine.via.local}. Kad sesija kroz Ponistru istekne, stranica se sama vraća kroz Ponistru.

### Stanje na prvi pogled

1. {t:machine.page.overview} pokazuje {t:machine.alerts} i kvarove samo dok ih ima, procesor, memoriju, diskove i mrežu u zadnjih 90 minuta, {t:machine.allotted} te {t:machine.guests.down}.
2. Pritisnite graf za cijelo opterećenje: što usporava poslužitelj, udio svakog gosta, čekanje i povijest do 30 dana.
3. {t:machine.page.system} drži podatke o poslužitelju i ažuriranje, uz njih {t:machine.temperatures} i vezu s Ponistrom, a zatim {t:machine.tasks} i već riješena upozorenja. Temperature su one procesora i svakog diska, uz graf zadnjeg dana ako ga inačica poslužitelja čuva; {t:machine.sensors} navodi svaki senzor. {t:machine.tasks.all} pokazuje više od zadnjih deset.
4. Ondje je i {t:machine.restart}. Potvrda nosi naziv poslužitelja: {t:machine.restart.text} Na poslužitelju na kojem radi Ponistra, dok je pričuvna instalacija ne može preuzeti, piše i {t:computers.restart.alone} Nakon potvrde piše: {t:machine.restart.started}

### Gosti

1. Otvorite {t:machine.page.guests}. Gosti stoje u skupinama {t:machine.recipes.workspaces}, {t:machine.recipes.apps}, {t:machine.recipes.services} i {t:machine.recipes.build}.
2. Ispod naziva gosta piše što na njemu radi i, za radno okruženje, čije je. Stanje ugašenog gosta je žuto. Stupac {t:machine.addresses} pokazuje prve dvije adrese na kojima je gost dostupan, bez onih Dockerovih mreža; ostale su vidljive kad pokazivač stoji nad njima. Stupac {t:machine.resource.cpu} kaže koliko su zauzete gostove vlastite jezgre, a iza kose crte koliko ih ima i, kad je prikovan, koje (`4 jezgri (0-3)`); {t:machine.resource.memory} koliko troši od svog stropa; {t:machine.chart.network} koliko sada šalje i prima; a u Ponistri {t:docker.kind.containers} koliko njegovih Docker kontejnera radi. Stupac {t:machine.backup.last} kaže kad je gost zadnji put kopiran, {t:machine.backup.failed} ili {t:machine.backup.waiting}.
3. Na kraju retka gosta, i desnim klikom na njega, stoji {t:machine.guest.start}, a dok gost radi {t:machine.guest.restart} i {t:machine.guest.stop}. Za više gostiju odjednom dugo pritisnite gosta ili ga pritisnite uz {k:Mod}, dodajte ostale iz bilo koje skupine i radnju odaberite na traci odabira.
4. Na stranici gosta {t:machine.guest.settings} određuju {t:machine.resource.cpu} i {t:machine.resource.memory}, {t:machine.guest.group}, {t:machine.guest.autostart} i {t:machine.guest.description}. Procesor ima {t:machine.resources.cores} ili umjesto njih {t:machine.resources.set}, kao `0-3` ili `0,2,4-5`, svoje {t:machine.resources.guarantee} (jezgre koje dobiva kad svi gosti traže sve što mogu) i svoj {t:machine.resources.cap} (najviše što smije uzeti, prazno ako nema stropa), u jezgrama s decimalama. Memorija je u GB, u koracima od 0,5 GB: njezin {t:machine.resources.cap}, a za kontejner i {t:machine.resources.guarantee}, koje mu sustav ostavlja i kad memorije ponestane; memorija virtualnog stroja sva je zajamčena, a {t:machine.resources.hotplug} kaže dokle smije rasti dok radi (0 ako ne raste). Kontejner sve to dobiva dok radi, ali nikad manje memorije nego što je sada drži; virtualni stroj koji radi memoriju povećava do {t:machine.resources.hotplug}, a vraća je polako, a ono što ne može dobiti dok radi poslužitelj imenuje, nakon čega je gumb {t:machine.guest.saveRestart}.
   Opis gosta kaže ono što se na gostu ne mijenja samo od sebe, pod četiri naslova, svaki u svom retku, na engleskom: Purpose (čemu gost služi i njegova uloga uz druge goste), Application (njezino ime), Data (mapa u gostu i mapa računala iz koje dolazi), Release (kako nova inačica stiže na gost). Javna adresa i sve što Ponistra pokazuje uživo, adrese, mreža, procesori, memorija, kontejneri i datumi, u opis ne idu. Opis je običan tekst do 2000 znakova; gost iz recepta bez vlastitog opisa ne pokazuje ga.
5. Pod {t:machine.guest.details} se {t:machine.guest.updates} mijenja s {t:machine.guest.updates.on} i {t:machine.guest.updates.off}; prvo stoji i uz upozorenje gosta koji ih nema. Može potrajati nekoliko minuta. Gost mora raditi i koristiti apt.

### Kopije

1. Otvorite {t:machine.backup} i pritisnite {t:machine.backup.set}.
2. Odaberite {t:machine.backup.to} i ispunite njegova polja:
   - {t:machine.backup.to.onedrive} i {t:machine.backup.to.gdrive}: pritisnite {t:machine.backup.signIn.onedrive} ili {t:machine.backup.signIn.gdrive}; nakon prijave vraćate se na pravilo. Na vlastitoj stranici poslužitelja, ili kad administrator nije povezao Ponistru s tim pružateljem, umjesto toga zalijepite {t:machine.backup.rclone}.
   - {t:machine.backup.to.r2}, {t:machine.backup.to.b2} i {t:machine.backup.to.s3}: {t:machine.backup.bucket}, {t:machine.backup.accessKey} i {t:machine.backup.secretKey}.
   - {t:machine.backup.to.hetzner} i {t:machine.backup.to.sftp}: kopirajte {t:machine.backup.sshKey} s {t:publicKey.copy} i dodajte ga u `authorized_keys` odredišta. {t:machine.backup.folder} koja počinje s `/` je mapa poslužitelja, svaka druga mapa računa.
   - {t:machine.backup.to.rest}: {t:machine.backup.address}, i {t:machine.backup.cacert} ako je vlastiti.
   - {t:machine.backup.to.disk}: disk priključen na poslužitelj.
   - {t:machine.backup.to.other}: {t:machine.backup.repository} kako ga piše restic, uz {t:machine.backup.env} kao `NAZIV=vrijednost` u retku.
3. Po potrebi promijenite {t:machine.backup.at} i koliko kopija {t:machine.backup.keep}.
4. Pritisnite {t:machine.backup.save}. Prvi put se pojavljuje {t:machine.backup.password}; spremite je izvan poslužitelja.
5. {t:machine.backup.run} kopira sve odmah. Pod {t:machine.backup.coverage} je svaki gost i skup podataka sa zadnjom i sljedećom kopijom. {t:machine.backup.datasetAdd} dodaje skup s njegovim razmakom; {t:machine.backup.exclude} izostavlja ono što je ispod njega. Desnim klikom na redak odaberite {t:machine.backup.coveredEdit} ili {t:machine.backup.datasetRemove}; dugim pritiskom, ili pritiskom uz {k:Mod}, odabirete više gostiju ili više skupova koje mijenjate zajedno.
6. Uz {t:machine.backup.coveredEdit} na gostu, ili na njegovoj stranici pod {t:machine.backup.exceptionEdit}, upišite drugačiji raspored snimki ili koliko često se kopira (`6h`, `1d`, `never`). Prazno polje vraća pravilo razreda.
7. Pod {t:machine.backup.copies} pritisnite {t:machine.backup.restore} i upišite slobodan naziv, ili otvorite kopiju spremnika ili skupa podataka i vratite pojedinu datoteku.
8. Više kopija brišete odjednom: dugo pritisnite kopiju ili je pritisnite uz {k:Mod}, dodajte ostale, pa na traci odabira odaberite {t:machine.backup.deleteCopy} ili pritisnite {k:Delete} i potvrdite.

### Pričuvna kopija gosta

1. Na stranici gosta, pod {t:machine.standby}, pritisnite {t:machine.standby.edit}, odaberite {t:machine.standby.target}, koliko često se kopira ({t:machine.standby.interval}, od `1m` do `59m` ili od `1h` do `24h`) i kako kopija ustaje ({t:machine.standby.start}: {t:machine.standby.start.auto} ili {t:machine.standby.start.manual}). {t:machine.standby.remove} prekida kopiranje; kopija ostaje na drugom računalu kao njegov gost.
2. Odjeljak pokazuje kad je napravljena zadnja kopija ({t:machine.standby.last}) i kako kopija stoji na drugom računalu ({t:machine.standby.copy}). Gost kojeg računalo drži zaustavljenim jer njegova kopija radi ili je radila označen je kao {t:machine.standby.held}, a razlog se vidi kad pokazivač stoji nad oznakom i pod {t:machine.standby.heldWhy}.
3. Računalo koje čuva kopije popisuje ih na svojoj stranici Gosti pod {t:machine.standby.copies}: {t:machine.standby.source}, {t:machine.standby.age} kopije i {t:machine.standby.sourceState}. Kopija s pokretanjem {t:machine.standby.start.auto} ustaje sama samo na aktivnoj strani para, kad se izvornik 30 sekundi ne javlja.
4. {t:machine.standby.startCopy} pokreće kopiju ručno. Gumb je samo na samostalnoj stranici računala, nikad kroz Ponistru, a onemogućen je, uz razlog pokraj sebe, dok se izvornik javlja ili je računalo ograđeno.

### Diskovi

1. Otvorite {t:machine.page.storage}. Pod {t:machine.data} su podaci poslužitelja pod nazivima koje ima svaki poslužitelj, Apps, Personal, Media, Work i Backup, svaki s popunjenošću prostora, zadnjom kopijom i replikom ({t:machine.data.replica}); pritisnite naziv da vidite skupove podataka montirane na `/mnt/<naziv>` i ispod njega, svaki sa svojom popunjenošću. Skupovi montirani drugdje su pod {t:machine.data.other}. Pod {t:machine.disks} su bazeni sa zauzećem i greškama; pritisnite bazen da vidite diskove koji ga nose, s njihovim SMART stanjem, i što piše pod {t:machine.pool.scrub}. Disk koji nije ni u jednom bazenu ima svoj redak, kao i svaki disk na poslužitelju koji još nije ažuriran. {t:machine.filesystems} pokazuju slobodan prostor.
2. U otvorenom bazenu pod {t:machine.pool.scrubEvery} odaberite {t:machine.scrub.every.monthly} ili {t:machine.scrub.every.quarterly}; {t:machine.scrub.now} pokreće provjeru odmah.

### Pomoć na daljinu

1. Na stranici radne stanice otvorite {t:machine.page.system} i pod {t:computers.help} pritisnite {t:computers.help.ask}. Uz aplikaciju se otvara sastanak napravljen za to.
2. Osobu za radnom stanicom ondje se pita smijete li vidjeti zaslon. U međuvremenu stranica pokazuje {t:computers.help.asking} i preostalo vrijeme; {t:computers.help.cancel} povlači pitanje.
3. Kad osoba dopusti, sastanak se otvara na njezinoj radnoj stanici, a njezin zaslon ispunjava pozornicu vašeg sastanka. {t:meeting.join} vraća vas u sastanak.
4. Izlazak iz sastanka ili {t:computers.help.end} završava pomoć, a radna stanica prestaje dijeliti zaslon.

### Poslužitelj bez Ponistre

1. Na vlastitoj stranici poslužitelja otvorite {t:machine.page.system}. Pod {t:machine.ponistra.here} pritisnite {t:machine.ponistra.setUp}.
2. Upišite naziv gosta i domenu na kojoj će se Ponistra otvarati, pa pritisnite {t:machine.guest.create}.
3. Kad gost proradi, otvorite pokazanu adresu i upišite pokazani kod: postajete administrator te Ponistre.
4. Vratite se na stranicu poslužitelja i pritisnite {t:machine.ponistra.enroll}. Kod za upis poslužitelj sam uzima od te Ponistre, pa se ništa ne upisuje.

## Kako radi

Gost ide u skupinu recepta iz kojeg je nastao, osim ako mu je u postavkama odabrana druga {t:machine.guest.group}. Gost uvezen iz Proxmoxa ili vraćen iz kopije ide među radna okruženja ako ima vlasnika, među gradnju ako je razreda {t:machine.class.build}, a inače među servise.

Jedno pravilo kopira svakog gosta od njegova prvog pokretanja, bez dodavanja. Koliko se često kopira, određuje razred gosta, a iznimka gosta vrijedi samo za njega. Poslužitelj nikad ne pokazuje svoje ključeve; dok pravilo ostaje na istom repozitoriju, prazna polja ih zadržavaju, a drugi repozitorij traži svoje. Stariji poslužitelj bi ih izgubio, pa {t:machine.backup.edit} ondje čeka dok se ne ažurira. Prijava na pohranu ostaje na poslužitelju, pa kopiranje ne ovisi o Ponistri. Na Google Driveu poslužitelj vidi samo datoteke koje je sam napravio. Lozinka kopija otvara kopije i kad poslužitelja više nema; upisan poslužitelj predaje je Ponistri sam. {t:machine.backup.removeText}

Vraćena kopija nikad ne prepisuje postojeće: gost dolazi pod novim nazivom, zaustavljen, a datoteka na isto mjesto, dok ono što je ondje stajalo dobiva novi naziv.

Pomoć na daljinu pokazuje zaslon tek kad osoba za radnom stanicom to dopusti tada i ondje, i samo dok sastanak traje. Na radnoj stanici sastanak ulazi s isključenom kamerom i uključenim mikrofonom, da možete razgovarati, i izlazi čim bilo koja strana završi pomoć. Kad izađete iz sastanka i ne vratite se u nekoliko sekundi, radna stanica sama završava pomoć, i kad joj veza s Ponistrom upravo tada ne radi. Pitanje na koje nitko ne odgovori završava nakon dvije minute. Svaki zahtjev je zadatak računa koji ga je postavio, među zadacima radne stanice. Na radnoj stanici {t:meeting.help.stop} završava pomoć; ako preglednik nije sam podijelio zaslon, {t:meeting.help.share} ga traži ponovno.

Gost tuđeg računa ostaje na popisu, ali njegovu konzolu i datoteke snimki i kopija otvara samo vlasnik.

## Ograničenja

- Poslužitelj se ne pokreće ponovno dok traje ažuriranje, prijenos, kopiranje ili vraćanje, dok se gost izrađuje ili uvozi i dok promjena mreže čeka potvrdu; umjesto toga piše razlog. Starija inačica odgovara: {t:machine.restart.unsupported}
- Na poslužitelju čiji je Ponistra OS stariji od ove stranice gosti ostaju na popisu, a gdje bi bili njihovi procesori i memorija, stranica kaže: {t:machine.resources.outdated}
- Jamstva gostiju koji rade ili se pokreću s poslužiteljem ne smiju prijeći ono što on ima i poslužitelj takvu promjenu odbija; strop smije, i tada {t:machine.allotted} kaže {t:machine.allotted.over}.
- {t:machine.guests.down} popisuje goste koji se pokreću s poslužiteljem i one s greškom; gost bez {t:machine.guest.autostart} smatra se namjerno zaustavljenim.
- Kopije, gosti i bazeni postoje samo na poslužitelju, ne na radnoj stanici.
- {t:machine.backup.showPassword} postoji samo na vlastitoj stranici poslužitelja; u Ponistri je lozinka pod tajnama računala.
- Ako je prijava na pohranu odbijena: {t:computers.error.cloud_no_drive} {t:computers.error.cloud_signed_out}
- Datoteke kopije virtualnog stroja ne otvaraju se; vraća se cijeli gost.
- Poslužitelj se u Ponistru upisuje samo sa svoje stranice, ne kroz Ponistru.
- {t:machine.ponistra.enroll} pod {t:machine.ponistra.here} odbija se dok netko ne upiše pokazani kod i postane administrator. Gost koji je postavila starija inačica poslužitelja ovdje ne pokazuje adresu; upišite ga kodom iz {t:computers.title} gumbom na vrhu.
- Pomoć na daljinu doseže samo radnu stanicu povezanu s Ponistrom na kojoj je netko prijavljen.
- Ponovno učitavanje sastanka na radnoj stanici završava pomoć; traži se ponovno.

## Povezano

- [Infra](help:computers/computers)
