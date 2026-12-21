# Snimke gosta

Kartica {t:machine.snapshots} na stranici gosta snima gosta, vraća gosta ili jednu datoteku iz snimke i kopira snimku u novog gosta.

## Kako se koristi

### Snimanje

1. Na stranici gosta otvorite {t:machine.snapshots} i pritisnite {t:machine.snapshot.new}.
2. Upišite naziv ({t:machine.snapshot.name}) i, ako treba nestati sama, kad {t:machine.snapshot.expiresAt}.
3. Pritisnite {t:machine.snapshot.make}.

### Popis

1. Svaka snimka ({t:machine.snapshot}) pokazuje kad je {t:machine.snapshot.createdAt} i kad {t:machine.snapshot.expiresAt}; snimka virtualnog stroja koja je sačuvala i njegovo pokrenuto stanje označena je s {t:machine.snapshot.stateful}. Bez snimki kartica kaže {t:machine.snapshots.none}
2. Desnim klikom na snimku, ili gumbom na kraju njezina retka, dobivate {t:machine.snapshot.restore}, {t:machine.snapshot.copy} i {t:machine.snapshot.delete}, koje najprije pita {t:machine.snapshot.deleteHeading}
3. Za brisanje više snimki odjednom dugo pritisnite snimku ili je pritisnite uz {k:Mod}, dodajte ostale i odaberite {t:machine.snapshot.delete} na traci izbora.

### Vraćanje gosta

1. Na snimci odaberite {t:machine.snapshot.restore}. Potvrda pita {t:machine.snapshot.restoreHeading} i navodi gosta koji se čuva uz nju.
2. Potvrdite. Dok traje, redak kaže {t:machine.snapshot.restoring}

### Kopija kao novi gost

1. Odaberite {t:machine.snapshot.copy}. Otvara se {t:machine.snapshot.copyHeading}.
2. Upišite ime novog gosta i potvrdite. Dok traje, redak kaže {t:machine.snapshot.copying}

### Jedna datoteka

1. Pritisnite snimku kontejnera po imenu. Otvara se {t:machine.files} u korijenu gosta; {t:machine.files.preparing}
2. Otvorite mapu ({t:machine.files.path}) koja vam treba. Svaka stavka pokazuje {t:machine.files.name}, {t:machine.files.mode}, {t:machine.files.owner} i {t:machine.files.modified}; prazna mapa kaže {t:machine.files.empty}
3. Na datoteci ili mapi pritisnite {t:machine.files.restore}. Potvrda pita {t:machine.files.restoreHeading}
4. Potvrdite. Dok traje, piše {t:machine.files.restoring} Zatim piše da je datoteka vraćena i kako se sada zove ona koja je ondje stajala.

## Kako radi

Vraćanje nikad ništa ne gubi: gost postaje snimka, a gost kakav je bio ostaje uz njega, zaustavljen, pod svojim imenom s `-before-` i datumom. Brisanje tog gosta potvrđuje vraćanje. Vratiti se može svaka snimka, ne samo najnovija.

Kopija je novi gost uz ovoga, zaustavljen, s novim MAC adresama, pa može raditi uz gosta bez sudara u mreži.

Datoteka se vraća na isto mjesto s vlasnikom, dozvolama i vremenom. Ono što ondje stoji dobiva novo ime i ostaje.

Pravilo gosta ({t:machine.guest.snapshotPolicy}) čuva najnoviju automatsku snimku iz svakog odabranog razdoblja. Ako za dane upišete 7, čuvaju se snimke iz posljednjih 7 dana u kojima su nastale. Dani bez snimke ne računaju se. Ručne snimke ostaju dok ih ne obrišete ili im ne istekne zadani rok.

## Ograničenja

- {t:machine.files.virtual}
- {t:machine.guest.foreignFiles}
- Obrisana snimka nestaje zauvijek.

## Povezano

- [Stranica gosta](help:computers/machine-guest)
- [Kopije](help:computers/machine-backups)
