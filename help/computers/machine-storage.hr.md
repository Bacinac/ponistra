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
4. {t:machine.filesystems} pokazuju svaki montirani datotečni sustav s veličinom ({t:machine.size}), zauzetim i slobodnim prostorom.

## Kako radi

Provjera bazena čita svaki blok bazena i uspoređuje ga s njegovim kontrolnim zbrojem, popravljajući ono što druga kopija može popraviti. Radi u pozadini i dok traje usporava diskove. Greške medija te premješteni ili neriješeni sektori prvi su znakovi trošenja diska; kad rastu, slijedi upozorenje.

Skupovi podataka drže svoje postavke na sebi, pa idu s bazenom kad se bazen preseli na drugo računalo.

## Ograničenja

- {t:machine.hardware.unread} navodi ono što računalo nije moglo pročitati, poput diska koji ne odgovara na SMART; ostatak stranice i dalje se vidi.
- Podaci i bazeni postoje samo na poslužitelju; radna stanica pokazuje svoje diskove i datotečne sustave.
- Provjera se ne može pokrenuti dok jedna već traje.

## Povezano

- [Kopije](help:computers/machine-backups)
- [Stranica računala](help:computers/machine)
