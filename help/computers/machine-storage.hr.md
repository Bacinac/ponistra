# Pohrana

{t:machine.page.storage} pokazuje diskove i datotečne sustave računala, a na poslužitelju i njegove podatke po imenima te bazene koji ih nose.

## Kako se koristi

### Podaci

1. Na poslužitelju otvorite {t:machine.page.storage}. Pod {t:machine.data} su podaci poslužitelja po imenima koja ima svaki poslužitelj, Apps, Personal, Media, Work i Backup, svaki s popunjenošću prostora, stupcem {t:machine.backup.last} i stupcem {t:machine.data.replica}, zadnjom kopijom na drugi poslužitelj.
2. Pritisnite ime da vidite skupove podataka montirane na `/mnt/<ime>` i ispod, svaki sa svojim vrijednostima. Skupovi montirani drugdje su pod {t:machine.data.other}. Skupu pod {t:machine.data.other} naziv dajete desnim klikom ili dugim pritiskom na njegov redak, stavkom {t:computers.rename}.

### Diskovi i bazeni

1. Pod {t:machine.disks} su bazeni sa zauzećem, stupcem {t:machine.pool.fragmentation} i brojem grešaka ({t:machine.pool.errors}); pritisnite bazen da vidite diskove koji ga nose i {t:machine.pool.scrub}: {t:machine.scrub.scanning} s datumom, {t:machine.scrub.finished}, {t:machine.scrub.canceled} ili {t:machine.scrub.never}. Greške koje je bazen našao stoje pod {t:machine.pool.errorsHeading}. Desni klik ili dugi pritisak na bazen nudi {t:computers.rename}; njegov {t:machine.name.technical} ostaje isti i vidi se kad ga otvorite. Najprije ažurirajte Ponistra OS ako računalo odgovori: {t:machine.unsupported}
2. Svaki disk pokazuje {t:machine.state}, rezultat SMART-a ({t:machine.smart.passed}, {t:machine.smart.failed} ili {t:machine.smart.unknown}) i uz njega ono što ga troši: je li {t:machine.disk.hdd}, koliko mu je vijeka {t:machine.disk.used}, {t:machine.disk.mediaErrors}, {t:machine.disk.reallocated} i {t:machine.disk.pending}. Disk koji nije ni u jednom bazenu ima svoj redak, kao i svaki disk na radnoj stanici.
3. U otvorenom bazenu, pod {t:machine.pool.scrubEvery}, odaberite {t:machine.scrub.every.monthly} ili {t:machine.scrub.every.quarterly}; {t:machine.scrub.now} odmah pokreće provjeru.
4. Za zamjenu diska u bazenu desni klik ili dugi pritisak na disk u otvorenom bazenu nudi {t:machine.pool.replace}, gdje piše i {t:machine.pool.replaced}; disk koji je otkazao ili nestao pokazuje svoje stanje u bazenu i gumb uz njega. Odaberite {t:machine.pool.newDisk} među diskovima koji nisu ni u jednom bazenu, barem jednako velik kao onaj koji zamjenjuje, i označite {t:machine.pool.wipe} ako je na njemu ranije išta bilo. Bazen zatim obnavlja svoje podatke na novi disk, a {t:machine.pool.resilver} pokazuje koliko je gotovo; stari disk izlazi iz bazena kad obnova završi, a do tada oba nose oznaku {t:machine.pool.replacing}.
5. Otvoreni bazen pod {t:machine.pool.filling} pokazuje kako se punio iz dana u dan, crtom za {t:machine.pool.used}, i datum kad će prema tom tijeku biti pun ({t:machine.pool.fullAt}) ili da {t:machine.pool.notFilling}. Kad je taj dan manje od mjesec dana daleko, datum stoji i u retku bazena. Računalo sa starijim Ponistra OS-om umjesto toga kaže: {t:machine.pool.outdated}
6. {t:machine.filesystems} pokazuju svaki montirani datotečni sustav s veličinom ({t:machine.size}), zauzetim i slobodnim prostorom u GB te trakom punjenja.

## Kako radi

Provjera bazena čita svaki blok bazena i uspoređuje ga s njegovim kontrolnim zbrojem, popravljajući ono što druga kopija može popraviti. Radi u pozadini i dok traje usporava diskove. Greške medija te premješteni ili neriješeni sektori prvi su znakovi trošenja diska; kad rastu, slijedi upozorenje.

Računalo jednom dnevno bilježi zauzeće svakog bazena i iz srednjeg dana zadnjih 30 dana procjenjuje kad će zauzeće doći do 90 %, granice iznad koje bazen drži pričuvu. Pojedinačan skok, poput novog gosta, ne ulazi u taj tempo. Upozorava mjesec dana prije toga dana, a ozbiljno tjedan dana prije, bez obzira je li bazen već pun 80 %.

Skupovi podataka drže svoje postavke na sebi, pa idu s bazenom kad se bazen preseli na drugo računalo.

## Ograničenja

- {t:machine.hardware.unread} navodi ono što računalo nije moglo pročitati, poput diska koji ne odgovara na SMART; ostatak stranice i dalje se vidi.
- Podaci i bazeni postoje samo na poslužitelju; radna stanica pokazuje svoje diskove i datotečne sustave.
- Provjera se ne može pokrenuti dok jedna već traje.
- Dok se bazen obnavlja na novi disk, u njemu ne kreće ni provjera ni druga zamjena. Diskovi bazena `ponistra`, dijela diska s kojeg računalo radi, ovdje se ne mijenjaju: taj bazen ide sa svojim diskom.
- Računalo odbija novi disk manji od onoga koji zamjenjuje, disk s kojeg radi i disk na kojem ima podataka dok {t:machine.pool.wipe} nije označeno, i kaže zašto. Kad izvan bazena nema nijednog diska, prozor kaže: {t:machine.pool.noSpare}
- Dan kad će bazen biti pun procjenjuje se kad ima barem 7 dnevnih zapisa iz zadnjih 30 dana.

## Povezano

- [Kopije](help:computers/machine-backups)
- [Stranica računala](help:computers/machine)
