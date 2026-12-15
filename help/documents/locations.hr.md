# Veze s poslužiteljima

Veza je mapa na poslužitelju na koji se ništa Ponistrino ne može instalirati, kao što su dijeljena mapa na Windows računalu, NAS ili uređaj s vlastitim firmwareom, zajedno s računom kojim se Ponistra na njega prijavljuje. Njezine se datoteke otvaraju na stranici {t:rail.files}, pod uređajem na kojem leži.

## Kako se koristi

### Uređaj mreže lokacije

1. Na traci modula pritisnite {t:rail.files}. Administratoru koji smije dodavati veze uređaj mreže lokacije koji prima dijeljenu mapu (SMB) ili SSH poslužitelj (SFTP), a nema vezu te vrste, stoji pod imenom lokacije s vrstom koju prima, {t:locations.kind.smb} ili {t:locations.kind.sftp}.
2. Pritisnite vrstu. Otvara se prozor {t:locations.add} s upisanim imenom i adresom uređaja.
3. Za dijeljenu mapu dopunite {t:locations.address} imenom mape iza `\\adresa\`.
4. Upišite {t:locations.username} i {t:locations.auth.password} pa pritisnite {t:tree.save}.

Desni ili dugi pritisak na ime lokacije nudi {t:files.refresh}, koji njezine uređaje ponovno pita što primaju.

### Ručno

1. Na stranici {t:rail.files} bez otvorene mape pritisnite {t:locations.add}.
2. Pod {t:explorer.kind} odaberite {t:locations.kind.smb} ili {t:locations.kind.sftp}.
3. Za dijeljenu mapu upišite {t:tree.name} i {t:locations.address} u obliku `\\poslužitelj\mapa`, po želji s podmapom, zatim {t:locations.username} (za domenu `DOMENA\korisnik`) i {t:locations.auth.password}. {t:locations.port} upisujete samo ako nije 445.
4. Za SSH poslužitelj upišite {t:tree.name}, {t:locations.host} i, ako nije 22, {t:locations.port}. Pod {t:locations.path} upišite mapu na poslužitelju od koje veza počinje; prazno znači početnu mapu računa. Upišite {t:locations.username} i pod {t:locations.auth} odaberite {t:locations.auth.password} ili {t:locations.auth.key}. Ako se do poslužitelja dolazi samo preko drugoga, upišite ga pod {t:locations.jump} u obliku `korisnik@poslužitelj:port`.
5. Stoji li poslužitelj u drugoj mreži, pod {t:locations.tunnel} odaberite tunel kroz koji se do nje dolazi; {t:locations.tunnelNone} znači izravno.
6. Pritisnite {t:tree.save} ili {t:tree.cancel}.
7. Uz prijavu ključem otvorite {t:locations.edit} veze: javni ključ stoji iznad polja. Pritisnite {t:publicKey.copy} i dodajte ga u `~/.ssh/authorized_keys` računa na poslužitelju, a ako veza ide preko drugog poslužitelja, i računa na njemu.

### Izmjena, dijeljenje i uklanjanje

1. U lijevom stupcu stranice {t:rail.files}, ili na popisu bez otvorene mape, pritisnite redak veze desnom tipkom ili dugo.
2. {t:locations.edit} otvara ista polja; lozinka se mijenja samo ako upišete novu.
3. {t:access.share} otvara popis pristupa: dodajte osobu, grupu ili sve korisnike i odaberite {t:access.role.read}, {t:access.role.edit} ili {t:access.role.own}.
4. {t:locations.remove} uklanja vezu nakon potvrde.

Pritisak na vezu otvara njezine [datoteke](help:files/network).

## Kako radi

Pri spremanju veze s lozinkom Ponistra se odmah prijavljuje na poslužitelj, pa se veza s krivom adresom ili prijavom ne sprema. Veza s ključem sprema se bez prijave, jer ključ vrijedi tek kad ga dodate na poslužitelj.

Lozinka i privatni ključ čuvaju se šifrirani tajnim ključem instalacije i nikad se ne pokazuju, ni vlasniku. Ključ izrađuje Ponistra, za svaku vezu poseban, i njegov privatni dio ne napušta instalaciju.

Pri prvoj prijavi na SSH poslužitelj Ponistra pamti ključ kojim se poslužitelj predstavio. Predstavi li se poslije drugim, prijava se odbija dok vlasnik ne spremi vezu ponovno; izmjena poslužitelja, porta, poslužitelja za prolaz ili tunela pamti ključ iznova.

Veza s tunelom do poslužitelja dolazi samo kroz njega, nikad izravno, a ime poslužitelja razrješava se u mreži iza tunela. Uz poslužitelj za prolaz kroz tunel se ide do tog poslužitelja, a on dalje vodi do mape. Tunele postavlja administrator; izbornik {t:locations.tunnel} nudi samo uključene i pojavljuje se tek kad postoji barem jedan.

U {t:rail.files} veza stoji pod uređajem mreže lokacije na svojoj adresi ili pod imenom uređaja, s imenom lokacije iznad. Veza kroz tunel stoji pod imenom tunela, a veza ni na jednom poznatom uređaju pod imenom poslužitelja koji navodi. Kad jednom legne na uređaj, računalo ili gosta, ondje ostaje i dok se taj na adresi ne javlja, a izmijenjeni poslužitelj, port, poslužitelj za prolaz ili tunel to mjesto zaboravljaju.

Što uređaj prima, računalo lokacije provjerava pokušajem na portove 445 i 22 na nepromjenjivoj adresi uređaja, sve uređaje odjednom i svaki najviše tri sekunde; odgovor vrijedi deset minuta, a izmjena mreže lokacije pita ponovno. Ne nudi se uređaj bez nepromjenjive adrese u mreži lokacije, ni uređaj na adresi računala kojim upravljate ili nekog od njegovih gostiju, čije se datoteke otvaraju pod računalom, ni switch ili pristupna točka koju čita sustav za upravljanje opremom lokacije.

Računalo kojim upravljate i njegovi gosti nisu veze: njihove su datoteke u {t:rail.files} pod računalom, kroz njegovu vezu s Ponistrom, pa se veza na adresu nekog od njih odbija porukom {t:error.location_on_machine} Uz nju {t:locations.openMachine} vodi do datoteka tog računala ili gosta.

Svi s kojima je veza podijeljena rade na poslužitelju istim računom, onim iz veze. Uloga u Ponistri određuje samo smiju li čitati ili i mijenjati, a postavke veze vidi i mijenja samo vlasnik; kome je podijeljena, na njezinu retku nema izbornika.

Uklanjanjem veza nestaje svima, a datoteke na poslužitelju ostaju netaknute.

## Ograničenja

- Tko smije dodati vezu određuje administrator pod {t:policy.locations.title}. Kad vama nije dopušteno, gumba {t:locations.add} nema i nijedan se uređaj ne nudi, a pokušaj javlja {t:error.locations_off} Veze podijeljene s vama i dalje otvarate.
- Uređaji se nude samo administratoru, jer dolaze iz mreže lokacije.
- Dodavanje, izmjena, dijeljenje i uklanjanje mogu tražiti [potvrdu da ste to vi](help:account/confirm).
- Poslužitelj mora biti dostupan s poslužitelja na kojem radi Ponistra, ne s vašeg uređaja. Inače piše {t:error.location_unreachable} ili {t:error.location_host_unknown}
- {t:error.location_login} znači krivo korisničko ime ili lozinku, ili ključ koji još nije dodan na poslužitelj.
- {t:error.location_sftp_missing} znači da SSH poslužitelj ne dopušta prijenos datoteka tom računu.
- {t:error.location_not_found} znači da upisane mape na poslužitelju nema.
- {t:error.location_tunnel_down} znači da tunel veze trenutno nije spojen ili ga je administrator isključio; veza radi čim se tunel ponovno spoji.
- {t:error.invalid_tunnel} znači da odabrani tunel više nije uključen.
- {t:error.invalid_jump} i {t:error.invalid_location_name} opisuju polje koje treba ispraviti.

## Povezano

- [Datoteke na mreži](help:files/network)
- [Dijeljenje](help:documents/sharing)
- [Potvrda da ste to vi](help:account/confirm)
