# Računala

Računala s Ponistra OS-om kojima upravljate vode se iz Ponistre: njihovo stanje na jednom zaslonu, stranice, upozorenja, upravitelji, ključ za oporavak diska i lozinka sigurnosnih kopija. Uz njih stoje i Docker domaćini.

## Kako se koristi

### Otvaranje računala

1. Na traci modula pritisnite {t:rail.computers}. Na mobitelu je u izborniku računa. Administrator dolazi i kroz {t:admin.title}, {t:computers.title}.
2. Na prvoj stranici svako računalo kojim upravljate ima karticu. Na njoj su uloga ({t:computers.install.role.workstation} ili {t:computers.install.role.server}), inačica Ponistra OS-a i kanal ažuriranja ({t:computers.channel.stable} ili {t:computers.channel.test}), oznaka {t:machine.pressure.busy} ili {t:machine.pressure.congested} dok računalo nešto usporava te najteže upozorenje koje traje, s razinom ({t:computers.severity.info}, {t:computers.severity.warning} ili {t:computers.severity.critical}) i brojem ostalih. Na kartici računala koje nije povezano piše {t:computers.offline} i kad je zadnji put viđeno, bez mjerenja.
3. Ispod su pločice: {t:machine.resource.cpu}, {t:machine.resource.memory} i {t:machine.chart.network} sada, s tijekom za {t:computers.course}; {t:computers.disk} s najpunijim poolom ili diskom podataka; za poslužitelj i {t:machine.guests} (rade / svi), {t:computers.backup} sa starošću najnovije te {t:docker.kind.containers} (rade / svi) kad u njegovim gostima radi Docker. {t:computers.failed} broji kopije ili kontejnere koji nisu uspjeli. {t:computers.backup.none} i {t:computers.backup.unset} pišu kad kopije nema. Pritisnite pločicu za pojedinosti.
4. Za poslužitelj koji kopira goste na drugo računalo ili drži takve kopije, redak kaže koliko je stara njegova najstarija kopija ({t:computers.copies.last}), koliko kopija drži ({t:computers.copies.kept}), čijim gostima sada upravlja drugo računalo ({t:computers.copies.ledAway}), koje kopije samo pokreće ({t:computers.copies.leads}) i koje goste drži zaustavljenima ({t:machine.standby.held}).
5. Docker domaćin bez Ponistra OS-a ima karticu samo s kontejnerima.
6. U lijevom stupcu su ista računala, svako s oznakom {t:computers.connected} ili {t:computers.offline}, oznakom zagušenosti i brojem upozorenja koja traju. {t:docker.kind.containers} otvara kontejnere svih Docker domaćina. Računalo koje je ponovno instalirano i upisano pod drugim nazivom pokazuje Zamijenjeno računalom s nazivom svog novog zapisa, na kartici, ondje i uz svoj naziv na svojoj stranici.
7. Pritisnite računalo. Ispod naziva su stranice računala, iste kao na njegovoj vlastitoj stranici. Na kraju stranice {t:machine.page.system} je ono što o računalu čuva Ponistra, i dok računalo nije povezano.
8. Dok nema ničega za prikaz, stranica piše: {t:computers.none}

### Što Ponistra čuva o računalu

1. Otvorite računalo i pritisnite {t:machine.page.system}.
2. Pod {t:computers.managers} odaberite osobu u polju {t:computers.manager.add} i pritisnite {t:computers.manager.addButton}. Upravitelja uklanjate gumbom {t:computers.manager.remove} uz njegovo ime.
3. Pod {t:computers.secret.recovery_key} i {t:computers.secret.backup_password} piše {t:computers.secret.kept} s vremenom kad ih je računalo predalo, a ispod ključa {t:computers.secret.disk} s oznakom šifriranog diska koji otvara. Pritisnite {t:computers.secret.show} i potvrdite da ste to vi. Ključ stoji krupno u skupinama od četiri znaka; {t:computers.secret.copy} ga kopira.
4. Pod {t:computers.openings} je tko je i kada otvorio koju tajnu i s koje adrese.
5. Pod {t:computers.remove} pritisnite {t:computers.remove.button}. Dok Ponistra čuva ključ za oporavak, dijalog nudi {t:computers.remove.openKey}: otvorite ga i spremite prije nego potvrdite uklanjanje.
6. Desni klik na računalo u lijevom stupcu nudi {t:machine.page.system} i {t:computers.remove.button}. Za više računala odjednom dugo pritisnite računalo ili ga pritisnite uz {k:Mod}, dodajte ostala i na traci odabira odaberite {t:computers.remove.button}. Potvrda kaže: {t:computers.remove.many} Više računala uklanja se odjednom samo dok Ponistra nijednome ne čuva ključ za oporavak; računalo s ključem uklonite samo, da ključ prvo spremite.

### Radna stanica: korisnici i traka

1. Otvorite radnu stanicu i pritisnite {t:machine.page.system}.
2. Pod {t:computers.persons} odaberite osobu u {t:computers.person.add} i pritisnite {t:computers.manager.addButton}. Samo se te osobe prijavljuju na zaslonu računala, a datoteke računala pripadaju onoj od njih koja je na njemu prijavljena. {t:computers.person.remove} uz ime uklanja osobu.
3. Pod {t:computers.taskbar} piše {t:computers.taskbar.following} i popis aplikacija ureda. {t:computers.taskbar.own} daje računalu vlastiti popis, koji počinje kao popis ureda; {t:computers.taskbar.followOffice} ga vraća na popis ureda.
4. Na vlastitom popisu pritisnite {t:computers.app.add}, odaberite {t:computers.app.kind} i pritisnite {t:computers.app.addButton}:
   - {t:computers.app.kind.ponistra-path}: {t:computers.app.page} Ponistre, na primjer Pošta ili Datoteke.
   - {t:computers.app.kind.guest}: {t:computers.app.server} kojim upravljate i {t:computers.app.guest} na njemu; aplikacija otvara konzolu gosta.
   - {t:computers.app.kind.url} i {t:computers.app.kind.player}: {t:computers.app.name} i {t:computers.app.address} koja počinje s https://.
5. {t:computers.app.up} i {t:computers.app.down} mijenjaju redoslijed, {t:computers.app.remove} uklanja aplikaciju. Svaka promjena sprema se odmah.
6. Administrator popis ureda slaže u lijevom stupcu pod {t:computers.taskbar.office}, na isti način.

Administrator u lijevom stupcu ima i {t:sites.title}.

### Kodovi i računala bez upravitelja

1. Pod {t:computers.codes} su jednokratni kodovi koje ste izradili, a nijedno ih računalo još nije iskoristilo: završetak koda i rok. {t:computers.code.delete} poništava kod.
2. Administrator pod {t:computers.orphaned} vidi računala kojima više nitko ne upravlja i pritiskom na {t:computers.takeOver} postaje njihov upravitelj.

## Kako radi

Računalo je stalno povezano s Ponistrom vezom koju samo otvara, pa mu ne treba javna adresa ni otvoreni port. Stranice računala u Ponistri šalju svaki zahtjev kroz tu vezu, a računalo ga izvodi kao vaš račun, prema vašoj adresi e-pošte, i bilježi ga u svojim zadacima. Ono što smije samo vlastita stranica računala, upis u Ponistru i izlazak iz nje, ovdje se ne nudi. ISO datoteka za gosta najprije se u dijelovima učitava u Ponistru, a Ponistra je zatim šalje računalu.

Dok računalo nije povezano, uz naziv piše {t:computers.offline} i kad je zadnji put bilo na vezi, a njegove stranice ne pokazuju stare podatke nego grešku.

Popis vidi samo upravitelj. Prvi upravitelj je administrator koji je izradio kod kojim se računalo upisalo; svaki upravitelj dodaje druge korisnike instalacije. Računalu uvijek ostaje barem jedan upravitelj, pa se zadnji ne može ukloniti. Kad nijedan upravitelj više nije aktivan, na primjer jer mu je račun obrisan, računalo se pojavljuje administratorima pod {t:computers.orphaned}. Osoba koja nije upravitelj, a vlasnik je gosta na računalu, otvara samo konzolu i datoteke snimki tog gosta; vlasništvo provjerava računalo.

Upozorenje koje nastane, promijeni razinu ili prođe javlja se svim aktivnim upraviteljima [obaviješću](help:account/notifications) koja otvara računalo. Upozorenje razine {t:computers.severity.critical} šalje se s najvećom hitnošću. E-poštom se upozorenja ne šalju.

Ključ za oporavak i lozinku sigurnosnih kopija računalo predaje samo, a Ponistra ih čuva šifrirane. Svako otvaranje traži [potvrdu da ste to vi](help:account/confirm) i bilježi se uz računalo s osobom, vremenom i adresom; popis pokazuje zadnjih 100. Obrisana osoba stoji kao {t:computers.someone}. Otvorena tajna ostaje na zaslonu dok ne napustite stranicu.

Upravitelji se na vlastitu stranicu računala prijavljuju Ponistrinim računom, kroz aplikaciju koju Ponistra za računalo čuva pod njegovim nazivom. Preimenovanje mijenja i nju; kad računalo napusti Ponistru ili se ukloni, aplikacija nestaje i kroz Ponistru se više nitko ne prijavljuje.

Uklanjanje briše računalo iz Ponistre zajedno s ključem i lozinkom i prekida njegovu vezu, a računalo se zatim može ponovno upisati samo novim kodom. Ključ za oporavak u Ponistri jedina je kopija: računalo ga briše čim ga preda, a zamijeni li ga novim, predaje novi. Bez njega se disk ne otvara kad TPM odbije, na primjer nakon promjene Secure Boota ili BIOS-a ili druge matične ploče. Ključ se na zaslonu računala upisuje s crticama, bez njih ili s razmacima. Računalo koje je sa svoje stranice izašlo iz Ponistre ostaje na popisu s ključem i lozinkom, ali mu se stranice više ne otvaraju. Ključ stiže s diskom koji otvara, a računalo pri svakom spajanju pita Ponistru koji disk otvara njezin ključ: kad Ponistra nema nijedan, na primjer nakon što je računalo napustilo drugu Ponistru i upisalo se ovdje, ili ima ključ drugog diska, računalo napravi novi ključ, preda ga i tek tada stari briše s diska. Ključ predan prije nego što je Ponistra pamtila disk tako se jednom obnovi.

Kad se računalo ponovno instalira i ponovno upiše, njegov stari zapis ostaje s ključem koji više ništa ne otvara. Ponistra isto računalo prepoznaje po proizvođaču, modelu i serijskom broju: zapis koji nije spojen, a upisan je prije drugog zapisa istog računala čiji najnoviji ključ otvara drugi disk, pokazuje Zamijenjeno računalom s nazivom tog zapisa i uklanja se gumbom {t:computers.remove.button} kao svaki drugi. Računalo čiji firmver ne daje pravi serijski broj nikad se tako ne označava.

Traka radne stanice ima aplikacije koje Ponistra pošalje računalu kroz vezu, najviše 12 i jedan OPUS Player. Popis ureda vrijedi za svaku radnu stanicu bez vlastitog popisa; dok ga administrator ne promijeni, to su Ponistra i Datoteke. Ponistra popis šalje odmah nakon svake promjene i pri svakom spajanju računala, a računalo koje nije spojeno zadržava zadnji popis koji je dobilo. Poruka {t:computers.taskbar.unsent} navodi po nazivu spojena računala koja popis nisu prihvatila.

Na radnoj stanici upisanoj u Ponistru jedna Ponistrina lozinka otvara zaslon, njegovo zaključavanje i Ponistru, i to samo osobama pod {t:computers.persons}; lokalna lozinka ne otvara ništa. Računalo pri svakoj prijavi i otključavanju pita Ponistru, koja lozinku provjerava kao vlastita prijava, uključujući lozinke iz imenika, a krivu broji kao neuspjelu prijavu. Račun s aplikacijom za autentifikaciju daje i njezin kôd pri prijavi nakon pokretanja računala ili nakon odjave, nikad pri otključavanju. Preglednik osobe koja se prijavila otvara Ponistru bez nove prijave, u vlastitom profilu preglednika i vlastitoj mapi. Dok Ponistra nije dostupna, zaključani zaslon otvara lozinka zadnji put provjerena na tom računalu, a tko se ondje nikad nije prijavio, ne može se prijaviti. Osoba uklonjena s popisa odjavljuje se kad računalo sljedeći put pita. Dnevnik takvu prijavu bilježi kao {t:journal.way.workstation}.

Oznaka zagušenosti dolazi iz zadnje minute mjerenja računala; u opisu oznake piše što računalo usporava. Kartice svake minute pitaju svako povezano računalo. Za ono na što računalo nije odgovorilo u 10 sekundi piše {t:computers.unsaid}. U retku o kopijama gostiju tada piše {t:computers.copies} {t:computers.unsaid}.

Kartice s problemom su prve: upozorenje razine {t:computers.severity.warning} ili {t:computers.severity.critical}, poslužitelj koji nije povezan, zagušenost, disk pun 90 % ili više, neuspjela sigurnosna kopija, gost kojim upravlja drugo računalo ili koji je zadržan, neispravan kontejner ili Docker domaćin koji ne odgovara. Ugašena radna stanica nije problem i dolazi zadnja. Gosti koje je vraćanje stavilo sa strane i zaustavljene kopije tuđih gostiju ne broje se pod {t:machine.guests}.

Popis i stanje osvježavaju se čim se promijene, bez ponovnog učitavanja stranice.

## Ograničenja

- Nova računala dodaje samo administrator, gumbom {t:computers.add}.
- {t:computers.secret.none} Računalo tajnu predaje nakon instalacije; dok to ne učini, nema što otvoriti.
- {t:computers.error.computer_offline} Računalo je ugašeno ili nema mrežu; pričekajte da se ponovno poveže.
- {t:computers.error.computer_timeout} i {t:computers.error.stream_not_opened} Računalo je zauzeto ili veza puca; pokušajte ponovno.
- {t:computers.error.request_too_large} Zahtjev ne stane u vezu; datoteka ide kroz učitavanje.
- {t:computers.error.forbidden} Niste upravitelj tog računala ni vlasnik gosta.
- {t:computers.error.not_found} Računalo je uklonjeno ili ste prestali biti njegov upravitelj.
- {t:computers.error.last_manager} Najprije dodajte drugog upravitelja.
- {t:computers.error.invalid_user} Upravitelj može biti samo aktivan korisnik instalacije, ne gost ni zajednički sandučić.
- {t:computers.error.not_kept} Računalo tu tajnu još nije predalo.
- {t:computers.error.secret_unreadable} Ključ kojim je tajna šifrirana više ne postoji na instalaciji; javite administratoru.
- {t:computers.error.invalid_upload} Učitavanje datoteke nije dovršeno; učitajte je ponovno.
- {t:computers.error.invalid_taskbar} Aplikaciji nedostaje naziv do 40 znakova ili adresa s https://, ili popis ima više od 12 aplikacija ili dva OPUS Playera.
- {t:computers.error.not_workstation} Korisnike i traku ima samo radna stanica.
- Zaslon radne stanice ne prima pristupni ključ: tko se mora prijaviti pristupnim ključem ili mu je on jedini drugi faktor, ondje se ne prijavljuje.
- Traku popisa ureda slaže samo administrator.

## Povezano

- [Datoteke gostiju na računalima](help:files/guests)
- [Obavijesti](help:account/notifications)
- [Potvrda da ste to vi](help:account/confirm)
- [Stranica poslužitelja](help:computers/machine)
