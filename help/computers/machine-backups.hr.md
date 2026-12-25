# Kopije

{t:machine.backup} poslužitelja svake noći kopira njegove goste i skupove podataka u restic repozitorij po vašem izboru te iz kopije vraća gosta, skup podataka ili jednu datoteku.

## Kako se koristi

### Postavljanje pravila

1. Otvorite {t:machine.backup}. Dok pravila nema, piše {t:machine.backup.none} Pritisnite {t:machine.backup.set}.
2. Odaberite odredište ({t:machine.backup.to}) i ispunite njegova polja:
   - {t:machine.backup.to.onedrive} i {t:machine.backup.to.gdrive}: pritisnite {t:machine.backup.signIn.onedrive} ili {t:machine.backup.signIn.gdrive}; nakon prijave vraćate se na pravilo. Na vlastitoj stranici poslužitelja, ili dok administrator nije povezao Ponistru s tim pružateljem, umjesto toga zalijepite {t:machine.backup.rclone}.
   - {t:machine.backup.to.r2}: {t:machine.backup.account}, {t:machine.backup.jurisdiction} ({t:machine.backup.jurisdiction.any}, {t:machine.backup.jurisdiction.eu} ili {t:machine.backup.jurisdiction.fedramp}), {t:machine.backup.bucket}, {t:machine.backup.accessKey} i {t:machine.backup.secretKey}.
   - {t:machine.backup.to.b2} i {t:machine.backup.to.s3}: {t:machine.backup.endpoint}, {t:machine.backup.bucket}, {t:machine.backup.accessKey} i {t:machine.backup.secretKey}.
   - {t:machine.backup.to.hetzner} i {t:machine.backup.to.sftp}: {t:machine.backup.server}, {t:machine.backup.port} i {t:machine.backup.user}; kopirajte {t:machine.backup.sshKey} gumbom {t:publicKey.copy} i dodajte ga u `authorized_keys` odredišta. Mapa ({t:machine.backup.folder}) koja počinje s `/` je poslužiteljeva, svaka druga je računova.
   - {t:machine.backup.to.rest}: {t:machine.backup.address} i {t:machine.backup.cacert} ako ima vlastiti.
   - {t:machine.backup.to.disk}: disk ({t:machine.backup.disk}) priključen na poslužitelj.
   - {t:machine.backup.to.other}: {t:machine.backup.repository} kako ga piše restic, uz {t:machine.backup.env} kao `NAZIV=vrijednost`, jednu po retku.
3. Po potrebi promijenite {t:machine.backup.at} i koliko kopija pravilo čuva ({t:machine.backup.keep}): {t:machine.backup.keep.hourly}, {t:machine.backup.keep.daily}, {t:machine.backup.keep.weekly} i {t:machine.backup.keep.monthly}. Pod {t:machine.backup.test} odaberite koliko se često proba najnovija kopija svakog gosta: {t:machine.backup.test.1d}, {t:machine.backup.test.7d} kako je na početku, {t:machine.backup.test.14d}, {t:machine.backup.test.30d} ili {t:machine.backup.test.never}.
4. Za repozitorij koji već ima kopije upišite {t:machine.backup.repositoryPassword}.
5. Pritisnite {t:machine.backup.save}. Prvi put se pojavi {t:machine.backup.password} uz poruku: {t:machine.backup.passwordMade}

### Što se kopira

1. Pravilo pokazuje {t:machine.backup.repository}, {t:machine.backup.lastRun} ({t:machine.backup.running} dok traje), a do prve kopije {t:machine.backup.never}. {t:machine.backup.run} kopira sve odmah; {t:machine.backup.edit} mijenja pravilo.
2. Pod {t:machine.backup.coverage} je svaki gost i skup podataka ({t:machine.data.name}) sa zadnjom i sljedećom kopijom. Gost s vlastitim pravilom označen je s {t:machine.backup.exception}.
3. {t:machine.backup.datasetAdd} dodaje skup podataka s intervalom; {t:machine.backup.exclude} izostavlja ono što leži ispod njega. Desnim klikom na redak odaberite {t:machine.backup.coveredEdit} ili {t:machine.backup.datasetRemove}; dugi pritisak, ili pritisak uz {k:Mod}, bira više gostiju ili više skupova ({t:machine.backup.datasets}) za zajedničku promjenu.
4. U obrascu {t:machine.backup.coveredEdit} ili na stranici gosta pod {t:machine.backup.exceptionEdit} odredite učestalost kopiranja ({t:machine.backup.every}, primjerice `6h`, `1d` ili `never`). Za pravilo razreda ispraznite polje. Zadana je vrijednost {t:machine.backup.nightly}. Vrijeme sljedeće kopije prikazuje se pod {t:machine.backup.next}.
5. Pod {t:machine.backup.snapshots} odredite za koliko sati, dana, tjedana i mjeseci želite čuvati snimke. Za pravilo razreda ispraznite sva četiri polja. Za isključivanje automatskih snimki upišite četiri nule. Ako upišete barem jednu vrijednost, ostala prazna polja računaju se kao nule.

### Vraćanje

1. Pod {t:machine.backup.copies} svaka kopija ({t:machine.backup.copy}) pokazuje čija je ({t:machine.backup.of}), gosta ili skupa podataka ({t:machine.backup.dataset}), i s kojeg je računala ({t:machine.backup.host}). Bez kopija piše {t:machine.backup.noCopies} Najprije stoji 20 najnovijih; {t:machine.backup.olderCopies} pokazuje sljedećih 20.
2. Na kopiji pritisnite {t:machine.backup.restore} i upišite slobodan naziv. Za gosta: {t:machine.backup.restoreGuest} Za skup podataka: {t:machine.backup.restoreDataset}
3. Za jednu datoteku otvorite kopiju kontejnera ili skupa podataka, nađite datoteku i pritisnite {t:machine.files.restore}.
4. Za brisanje kopija na jednoj odaberite {t:machine.backup.deleteCopy}, ili dugo pritisnite kopiju ili je pritisnite uz {k:Mod}, dodajte ostale, pa odaberite {t:machine.backup.deleteCopy} na traci izbora ili pritisnite {k:Delete} i potvrdite.

### Proba vraćanja

1. Pravilo pod {t:machine.backup.test} pokazuje koliko se često kopije probaju.
2. Na stranici gosta, pod {t:machine.backup}, njegova zadnja proba ({t:machine.backup.test}) stoji kao datum s ikonom čiji oblačić kaže {t:machine.backup.test.ok}, a za virtualni stroj i je li {t:machine.backup.test.agent} ili samo {t:machine.backup.test.running}; ili {t:machine.backup.test.failed} s razlogom koji daje poslužitelj; prije prve piše {t:machine.backup.test.none} Uz nju stoji {t:machine.backup.test.next}.
3. {t:machine.backup.test.run} na stranici gosta odmah proba njegovu najnoviju dobru kopiju.
4. Neuspjela proba stoji i kao crvena ikona uz zadnju kopiju gosta ({t:machine.backup.last}) u popisu gostiju i u popisu {t:machine.backup.coverage}, a na gostu diže upozorenje dok neka proba ne prođe.

### Prestanak kopiranja

1. Pritisnite {t:tree.actions} (⋯) uz {t:machine.backup.run} i odaberite {t:machine.backup.remove}. Potvrda kaže: {t:machine.backup.removeText}

## Kako radi

Svaka razina čuvanja broji samo razdoblja u kojima postoji kopija ili snimka. Ako za dane upišete 7, čuva se najnovija kopija iz svakog od posljednjih 7 dana u kojima postoji kopija.

Jedno pravilo kopira svakog gosta od njegova prvog pokretanja, bez dodavanja. Koliko često, određuje razred gosta, a iznimka gosta vrijedi samo za njega. Poslužitelj nikad ne pokazuje svoje ključeve; dok pravilo ostaje na istom repozitoriju, prazna polja ih zadržavaju, a drugi repozitorij traži svoje. Prijava na disk u oblaku čuva se na poslužitelju, pa kopiranje ne ovisi o Ponistri. Na Google Driveu poslužitelj vidi samo datoteke koje je sam napravio.

Lozinka kopija otvara kopije i kad poslužitelja više nema; upisani poslužitelj sam je predaje Ponistri, gdje je među tajnama računala.

Proba vraćanja vraća najnoviju kopiju gosta u privremenog gosta kojeg nijedan popis ne pokazuje, bez mreže i bez uređaja gosta iz kojeg je došla, pokrene ga i opet obriše. Kontejner prolazi ako i 30 sekundi kasnije radi; virtualni stroj ako se Incusov agent u njemu javi unutar 5 minuta, a inače ako tada još radi, što dokazuje da mu se disk pokreće, ali ne i ono što poslužuje. Poslužitelj proba jednog po jednog gosta, prvo onog koji je najdulje bez probe, u šest sati od {t:machine.backup.at}. Kopija koja ne stane u zadani pool s petinom viška vraća se u privremeni pool na ZFS poolu računala koji ima najviše mjesta, a briše se s probom.

Jednom tjedno poslužitelj resticom provjerava strukturu repozitorija. Neuspjela provjera podiže kritično upozorenje na poslužitelju, jer se kopije možda neće moći vratiti, a neuspjelo uklanjanje starih kopija upozorenje; svako stoji dok isti korak, ili kasnija provjera, ne uspije.

Vraćanje nikad ne prepisuje: gost se vraća pod novim nazivom, zaustavljen, datoteka na isto mjesto, a ono što je ondje stajalo dobiva novo ime. Brisanje kopije uklanja iz repozitorija podatke koje drži samo ta kopija.

## Ograničenja

- {t:machine.backup.older} Na starijem poslužitelju {t:machine.backup.edit} čeka ažuriranje, jer bi izgubio ključeve.
- {t:machine.backup.showPassword} postoji samo na vlastitoj stranici poslužitelja.
- Ako je prijava na disk u oblaku odbijena: {t:computers.error.cloud_no_drive} {t:computers.error.cloud_signed_out}
- Kopija virtualnog stroja ne otvara se kao datoteke; vraća se cijeli gost.
- Kopije postoje samo na poslužitelju, ne na radnoj stanici.
- Stariji Ponistra OS ne proba vraćanje; stranica kaže: {t:machine.backup.test.outdated}

## Povezano

- [Snimke gosta](help:computers/machine-snapshots)
- [Pohrana](help:computers/machine-storage)
- [Pričuva gosta](help:computers/machine-standby)
