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
3. Po potrebi promijenite {t:machine.backup.at} i koliko kopija pravilo čuva ({t:machine.backup.keep}): {t:machine.backup.keep.hourly}, {t:machine.backup.keep.daily}, {t:machine.backup.keep.weekly} i {t:machine.backup.keep.monthly}.
4. Za repozitorij koji već ima kopije upišite {t:machine.backup.repositoryPassword}.
5. Pritisnite {t:machine.backup.save}. Prvi put se pojavi {t:machine.backup.password} uz poruku: {t:machine.backup.passwordMade}

### Što se kopira

1. Pravilo pokazuje {t:machine.backup.repository}, {t:machine.backup.lastRun} ({t:machine.backup.running} dok traje), a do prve kopije {t:machine.backup.never}. {t:machine.backup.run} kopira sve odmah; {t:machine.backup.edit} mijenja pravilo.
2. Pod {t:machine.backup.coverage} je svaki gost i skup podataka ({t:machine.data.name}) sa zadnjom i sljedećom kopijom. Gost s vlastitim pravilom označen je s {t:machine.backup.exception}.
3. {t:machine.backup.datasetAdd} dodaje skup podataka s intervalom; {t:machine.backup.exclude} izostavlja ono što leži ispod njega. Desnim klikom na redak odaberite {t:machine.backup.coveredEdit} ili {t:machine.backup.datasetRemove}; dugi pritisak, ili pritisak uz {k:Mod}, bira više gostiju ili više skupova ({t:machine.backup.datasets}) za zajedničku promjenu.
4. U gostovu {t:machine.backup.coveredEdit}, ili na njegovoj stranici pod {t:machine.backup.exceptionEdit}, upišite drugi raspored snimki ({t:machine.backup.snapshots}) ili koliko se često kopira ({t:machine.backup.every}: `6h`, `1d`, `never`). Prazno polje vraća pravilo njegova razreda, prema zadanom {t:machine.backup.nightly}; stranica pokazuje kad je sljedeća kopija ({t:machine.backup.next}).

### Vraćanje

1. Pod {t:machine.backup.copies} svaka kopija ({t:machine.backup.copy}) pokazuje čija je ({t:machine.backup.of}), gosta ili skupa podataka ({t:machine.backup.dataset}), i s kojeg je računala ({t:machine.backup.host}). Bez kopija piše {t:machine.backup.noCopies}
2. Na kopiji pritisnite {t:machine.backup.restore} i upišite slobodan naziv. Za gosta: {t:machine.backup.restoreGuest} Za skup podataka: {t:machine.backup.restoreDataset}
3. Za jednu datoteku otvorite kopiju kontejnera ili skupa podataka, nađite datoteku i pritisnite {t:machine.files.restore}.
4. Za brisanje kopija na jednoj odaberite {t:machine.backup.deleteCopy}, ili dugo pritisnite kopiju ili je pritisnite uz {k:Mod}, dodajte ostale, pa odaberite {t:machine.backup.deleteCopy} na traci izbora ili pritisnite {k:Delete} i potvrdite.

### Prestanak kopiranja

1. Pritisnite {t:machine.backup.remove}. Potvrda kaže: {t:machine.backup.removeText}

## Kako radi

Jedno pravilo kopira svakog gosta od njegova prvog pokretanja, bez dodavanja. Koliko često, određuje razred gosta, a iznimka gosta vrijedi samo za njega. Poslužitelj nikad ne pokazuje svoje ključeve; dok pravilo ostaje na istom repozitoriju, prazna polja ih zadržavaju, a drugi repozitorij traži svoje. Prijava na disk u oblaku čuva se na poslužitelju, pa kopiranje ne ovisi o Ponistri. Na Google Driveu poslužitelj vidi samo datoteke koje je sam napravio.

Lozinka kopija otvara kopije i kad poslužitelja više nema; upisani poslužitelj sam je predaje Ponistri, gdje je među tajnama računala.

Vraćanje nikad ne prepisuje: gost se vraća pod novim nazivom, zaustavljen, datoteka na isto mjesto, a ono što je ondje stajalo dobiva novo ime. Brisanje kopije uklanja iz repozitorija podatke koje drži samo ta kopija.

## Ograničenja

- {t:machine.backup.older} Na starijem poslužitelju {t:machine.backup.edit} čeka ažuriranje, jer bi izgubio ključeve.
- {t:machine.backup.showPassword} postoji samo na vlastitoj stranici poslužitelja.
- Ako je prijava na disk u oblaku odbijena: {t:computers.error.cloud_no_drive} {t:computers.error.cloud_signed_out}
- Kopija virtualnog stroja ne otvara se kao datoteke; vraća se cijeli gost.
- Kopije postoje samo na poslužitelju, ne na radnoj stanici.

## Povezano

- [Snimke gosta](help:computers/machine-snapshots)
- [Pohrana](help:computers/machine-storage)
- [Pričuva gosta](help:computers/machine-standby)
