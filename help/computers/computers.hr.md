# Infra

Računala s Ponistra OS-om kojima upravljate vode se iz Ponistre: njihovo stanje na jednom zaslonu, stranice, upozorenja, upravitelji, ključ za oporavak diska i lozinka sigurnosnih kopija. Uz njih stoje i Docker domaćini.

## Kako se koristi

### Otvaranje računala

1. Na traci modula pritisnite {t:rail.computers}. Administrator dolazi i kroz {t:admin.title}, {t:computers.title}.
2. U prikazu {t:computers.infrastructure} odaberite računalo ili njegova Docker gosta. Ako upravljate mrežom, naziv lokacije uz računalo otvara njezinu kartu. Trake u recima ispod prikazuju zauzeće procesora, memorije i diska. Na prvoj stranici svako računalo kojim upravljate ima redak s inačicom Ponistra OS-a i kanalom ažuriranja ({t:computers.channel.stable} ili {t:computers.channel.test}) te oznakom {t:machine.pressure.busy} ili {t:machine.pressure.congested} dok računalo nešto usporava. Njegova upozorenja stoje iznad redaka, ne u njima. Za računalo koje nije povezano piše {t:computers.offline} i kad je zadnji put viđeno, bez mjerenja.
3. Redci stoje u stupcima čije zaglavlje imenuje jedinicu: {t:machine.resource.cpu} u %, {t:machine.resource.memory} kao zauzeto / ukupno u GB i {t:machine.chart.network} u MB/s sada; {t:computers.disk.fullest} s najpunijim poolom ili diskom podataka, zauzeto / ukupno u GB, i njegovim imenom; {t:docker.kind.containers} (rade / svi) kad u gostima radi Docker; za poslužitelj i {t:machine.guests} (rade / svi), crveno dok gost koji bi trebao raditi ne radi, te {t:computers.backup} sa starošću najnovije. Na telefonu svaka vrijednost nosi svoje ime, {t:computers.disk} za disk. Mjera koju računalo nema stoji kao —. Grafovi zadnjih 90 minuta su na stranici {t:machine.page.overview} računala. {t:computers.backup.none} i {t:computers.backup.unset} pišu kad kopije nema. Pritisnite mjeru za pojedinosti.
4. Uz ime retka jedna ikona broji što s njim ne valja, samo dok ima čega: žuti trokut za {t:machine.alert.warning} ili crveni krug čim je nešto {t:machine.alert.critical}, uz nju broj, a svako u nekoliko riječi u oblačiću. Broji upozorenja računala razine {t:computers.severity.warning} i {t:computers.severity.critical} koja nisu zanemarena (ono razine {t:computers.severity.info} stoji samo na stranici računala), goste kojima sada upravlja drugo računalo ({t:computers.copies.ledAway}), kopije koje poslužitelj sam pokreće ({t:computers.copies.leads}), goste koje drži zaustavljenima ({t:machine.standby.held}), pričuvnu instalaciju koja ne bi preuzela Ponistru s tog poslužitelja i Docker domaćine njegovih gostiju koji ne odgovaraju; na poslužitelju s drugim Linuxom njegove kvarove. Neispravne kontejnere broji pločica {t:docker.kind.containers}, a računalo, Docker domaćin ili poslužitelj koji ne odgovara to kaže svojim stanjem. Ikona otvara stranicu retka, na kojoj svako stoji sa svojom radnjom i sa {t:machine.alert.ignore}; sva zajedno stoje na stranici alarma.
5. Docker domaćin bez Ponistra OS-a ima isti redak, s CPU-om, memorijom, diskom, mrežom i kontejnerima. Administrator tako vidi i poslužitelje s drugim Linuxom koje Ponistra nadzire.
6. U lijevom stupcu stoje u grupama {t:computers.servers}, {t:computers.workstations} i {t:docker.kind.containers}, svako računalo s ikonom svog stanja, čiji oblačić kaže {t:computers.connected} ili {t:computers.offline}, ispod naziva njegovim sustavom (Ponistra OS s inačicom i kanalom, a poslužitelj s drugim Linuxom svoj sustav), epruvetom dok prati probni kanal, oznakom zagušenosti i brojem onoga što s njim ne valja, prebrojenog kao u njegovu retku, crvenim čim je nešto {t:machine.alert.critical}. {t:docker.kind.containers} otvara popis svih Docker domaćina, koji se tada pokažu i u stupcu: redak gosta vodi na stranicu gosta, gdje su njegovi kontejneri, a stupac ondje ostaje otvoren; vlastitu stranicu ima samo Docker domaćin bez Ponistra OS-a. Crveni krug uz naslov znači kvar na nekom od njih. Povucite redak mišem da grupu složite po svome ili odaberite {t:tab.up} ili {t:tab.down} nakon desnog klika, a na dodirnom zaslonu nakon dugog pritiska. Prva stranica slijedi taj redoslijed, koji je samo vaš; reci koje niste slagali slijede po nazivu. Računalo koje je ponovno instalirano i upisano pod drugim nazivom kaže Zamijenjeno računalom s nazivom svog novog zapisa u oblačiću svog stanja, u svom retku, ondje i uz svoj naziv na svojoj stranici.
7. Pritisnite računalo. Ispod naziva su stranice računala, iste kao na njegovoj vlastitoj stranici. Na stranici {t:machine.page.system} je i ono što o računalu čuva Ponistra, i dok računalo nije povezano.
8. {t:computers.rename}, dugim pritiskom ili desnim klikom na naziv računala na njegovoj stranici, u {t:tree.actions} (⋯) na vrhu njegove stranice ili desnim klikom u lijevom stupcu, daje mu naziv po želji dok je povezano. Ostavite li polje prazno, računalo opet nosi naziv u mreži. {t:machine.rename} na stranici {t:machine.page.system} mijenja sam naziv u mreži.
9. Dok nema ničega za prikaz, stranica piše: {t:computers.none}

### Što Ponistra čuva o računalu

1. Otvorite računalo i pritisnite {t:machine.page.system}.
2. Pod {t:computers.managers} pritisnite {t:computers.manager.add}, odaberite osobu i pritisnite {t:computers.manager.addButton}; {t:tree.cancel} zatvara polje. Upravitelja uklanjate desnim klikom ili dugim pritiskom na njegovo ime i stavkom {t:computers.manager.remove}.
3. Pod {t:computers.secret.recovery_key} i {t:computers.secret.backup_password} piše {t:computers.secret.kept} s vremenom kad ih je računalo predalo, a ispod ključa {t:computers.secret.disk} s oznakom šifriranog diska koji otvara. Pritisnite {t:computers.secret.show} i potvrdite da ste to vi. Ključ stoji krupno u skupinama od četiri znaka; {t:computers.secret.copy} ga kopira.
4. Pod {t:computers.openings} je tko je i kada otvorio koju tajnu i s koje adrese.
5. Na stranici računala pritisnite {t:tree.actions} (⋯) na vrhu i odaberite {t:computers.remove}. Dok Ponistra čuva ključ za oporavak, dijalog nudi {t:computers.remove.openKey}: otvorite ga i spremite prije nego potvrdite uklanjanje.
6. Desni klik na računalo u lijevom stupcu nudi {t:machine.page.system} i {t:computers.remove.button}. Za više računala odjednom dugo pritisnite računalo ili ga pritisnite uz {k:Mod}, dodajte ostala i na traci odabira odaberite {t:computers.remove.button}. Potvrda kaže: {t:computers.remove.many} Više računala uklanja se odjednom samo dok Ponistra nijednome ne čuva ključ za oporavak; računalo s ključem uklonite samo, da ključ prvo spremite.

### Radna stanica: korisnici i traka

1. Otvorite radnu stanicu i pritisnite {t:machine.page.system}.
2. Pod {t:computers.persons} pritisnite {t:computers.person.add}, odaberite osobu i pritisnite {t:computers.manager.addButton}. Samo se te osobe prijavljuju na zaslonu računala, a datoteke računala pripadaju onoj od njih koja je na njemu prijavljena. Desni klik ili dugi pritisak na ime nudi {t:computers.person.remove}.
3. Pod {t:computers.taskbar} piše {t:computers.taskbar.following} i popis aplikacija ureda. {t:computers.taskbar.own} daje računalu vlastiti popis, koji počinje kao popis ureda; {t:computers.taskbar.followOffice} ga vraća na popis ureda.
4. Na vlastitom popisu pritisnite {t:computers.app.add}, odaberite {t:computers.app.kind} i pritisnite {t:computers.app.addButton}:
   - {t:computers.app.kind.ponistra-path}: {t:computers.app.page} Ponistre, na primjer Pošta ili Datoteke.
   - {t:computers.app.kind.guest}: {t:computers.app.server} kojim upravljate i {t:computers.app.guest} na njemu; aplikacija otvara konzolu gosta.
   - {t:computers.app.kind.url} i {t:computers.app.kind.player}: {t:computers.app.name} i {t:computers.app.address} koja počinje s https://.
5. {t:computers.app.up} i {t:computers.app.down} mijenjaju redoslijed, {t:computers.app.remove} uklanja aplikaciju. Svaka promjena sprema se odmah.
6. Administrator popis ureda slaže u lijevom stupcu pod {t:computers.taskbar.office}, na isti način.

{t:computers.alarms} ispod njih u lijevom stupcu otvara sve [alarme](help:computers/alarms). Administratori mogu otvoriti lokacije i privatne nacrte usmjernika pod {t:sites.title}.

### Kodovi i računala bez upravitelja

1. Pod {t:computers.codes} su jednokratni kodovi koje ste izradili, a nijedno ih računalo još nije iskoristilo: završetak koda i rok. Desni klik ili dugi pritisak na kod nudi {t:computers.code.delete}, koji ga poništava.
2. Administrator pod {t:computers.orphaned} vidi računala kojima više nitko ne upravlja; desni klik ili dugi pritisak na računalo nudi {t:computers.takeOver}, kojim postaje njegov upravitelj.

## Kako radi

Računalo je stalno povezano s Ponistrom vezom koju samo otvara, pa mu ne treba javna adresa ni otvoreni port. Stranice računala u Ponistri šalju svaki zahtjev kroz tu vezu, a računalo ga izvodi kao vaš račun, prema vašoj adresi e-pošte, i bilježi ga u svojim zadacima. Ono što smije samo vlastita stranica računala, upis u Ponistru i izlazak iz nje, ovdje se ne nudi. ISO datoteka za gosta najprije se u dijelovima učitava u Ponistru, a Ponistra je zatim šalje računalu.

Dok računalo nije povezano, uz naziv piše {t:computers.offline} i kad je zadnji put bilo na vezi, a njegove stranice ne pokazuju stare podatke nego grešku.

Popis vidi samo upravitelj. Prvi upravitelj je administrator koji je izradio kod kojim se računalo upisalo; svaki upravitelj dodaje druge korisnike instalacije. Računalu uvijek ostaje barem jedan upravitelj, pa se zadnji ne može ukloniti. Kad nijedan upravitelj više nije aktivan, na primjer jer mu je račun obrisan, računalo se pojavljuje administratorima pod {t:computers.orphaned}. Osoba koja nije upravitelj, a vlasnik je gosta na računalu, otvara samo konzolu i datoteke snimki tog gosta; vlasništvo provjerava računalo.

Upozorenje koje nastane, promijeni razinu ili prođe javlja se svim aktivnim upraviteljima [obaviješću](help:account/notifications) koja otvara računalo. Upozorenje razine {t:computers.severity.critical} šalje se s najvećom hitnošću. Dok traje, obavijest se ponavlja svakih 12 sati. E-poštom se upozorenja ne šalju. Upozorenje zanemareno na [stranici računala](help:computers/machine) ne šalje se i ne broji se uz ime računala dok ne kaže nešto drugo ili ne nastane iznova.

Upravitelji dobivaju obavijest i kad poslužitelj 2 minute nije povezan. Nakon ponovnog pokretanja iz Ponistre, ili kad je iz nje u zadnja 24 sata pripremljena nova inačica, alarm čeka 15 minuta. Ponistrino vlastito ponovno pokretanje ne javlja se kao kvar poslužitelja. Ugašena radna stanica nije kvar. Dok traje sastanak, Ponistra svake minute zadržava svaki poslužitelj na 3 minute, pa ništa što poslužitelj pokreće sam, ni povratak mreže na željenu stranu ni povratak gosta s kopije, ne prekida razgovor; kraj sastanka ih pušta.

Gost je u kvaru kad je radio, a 2 minute ne radi i nitko ga nije zaustavio na stranici poslužitelja. Gost koji ima vlasnika i ne pokreće se s poslužiteljem ne javlja se. Kontejner je u kvaru kad ga Docker označi neispravnim, kad se stalno ponovno pokreće ili kad se ne može pokrenuti, a trebao bi raditi; zaustavljen rukom nije kvar. Docker koji ne odgovara javlja se nakon 10 minuta. O kontejnerima gosta koji ima vlasnika obavijest dobiva samo vlasnik, ako je i upravitelj. Dok poslužitelj nije povezan, njegovi gosti i kontejneri ne javljaju se zasebno.

Ključ za oporavak i lozinku sigurnosnih kopija računalo predaje samo, a Ponistra ih čuva šifrirane. Svako otvaranje traži [potvrdu da ste to vi](help:account/confirm) i bilježi se uz računalo s osobom, vremenom i adresom; popis pokazuje zadnjih 100. Obrisana osoba stoji kao {t:computers.someone}. Otvorena tajna ostaje na zaslonu dok ne napustite stranicu.

Upravitelji se na vlastitu stranicu računala prijavljuju Ponistrinim računom, kroz aplikaciju koju Ponistra za računalo čuva pod njegovim nazivom u mreži. Novi naziv u mreži mijenja i nju; naziv po želji čuva samo računalo i ne mijenja ni jedno ni drugo. Kad računalo napusti Ponistru ili se ukloni, aplikacija nestaje i kroz Ponistru se više nitko ne prijavljuje.

Uklanjanje briše računalo iz Ponistre zajedno s ključem i lozinkom i prekida njegovu vezu, a računalo se zatim može ponovno upisati samo novim kodom. Ključ za oporavak u Ponistri jedina je kopija: računalo ga briše čim ga preda, a zamijeni li ga novim, predaje novi. Bez njega se disk ne otvara kad TPM odbije, na primjer nakon promjene Secure Boota ili BIOS-a ili druge matične ploče. Ključ se na zaslonu računala upisuje s crticama, bez njih ili s razmacima. Računalo koje je sa svoje stranice izašlo iz Ponistre ostaje na popisu s ključem i lozinkom, ali mu se stranice više ne otvaraju. Ključ stiže s diskom koji otvara, a računalo pri svakom spajanju pita Ponistru koji disk otvara njezin ključ: kad Ponistra nema nijedan, na primjer nakon što je računalo napustilo drugu Ponistru i upisalo se ovdje, ili ima ključ drugog diska, računalo napravi novi ključ, preda ga i tek tada stari briše s diska. Ključ predan prije nego što je Ponistra pamtila disk tako se jednom obnovi.

Kad se računalo ponovno instalira i ponovno upiše, njegov stari zapis ostaje s ključem koji više ništa ne otvara. Ponistra isto računalo prepoznaje po proizvođaču, modelu i serijskom broju: zapis koji nije spojen, a upisan je prije drugog zapisa istog računala čiji najnoviji ključ otvara drugi disk, pokazuje Zamijenjeno računalom s nazivom tog zapisa i uklanja se gumbom {t:computers.remove.button} kao svaki drugi. Računalo čiji firmver ne daje pravi serijski broj nikad se tako ne označava.

Traka radne stanice ima aplikacije koje Ponistra pošalje računalu kroz vezu, najviše 12 i jedan OPUS Player. Popis ureda vrijedi za svaku radnu stanicu bez vlastitog popisa. Na zadanom su popisu Ponistra, {t:rail.files}, {t:rail.mail} i {t:rail.calendar}. Aplikacija koja otvara stranicu dobiva ikonu te stranice, koju Ponistra pronađe jednom i čuva uz popis; ako je ne pronađe, traka pokazuje ikonu vrste aplikacije. Ponistra popis šalje odmah nakon svake promjene i pri svakom spajanju računala, a računalo koje nije spojeno zadržava zadnji popis koji je dobilo. Poruka {t:computers.taskbar.unsent} navodi po nazivu spojena računala koja popis nisu prihvatila.

Na radnoj stanici upisanoj u Ponistru jedna Ponistrina lozinka otvara zaslon, njegovo zaključavanje i Ponistru, i to samo osobama pod {t:computers.persons}; lokalna lozinka ne otvara ništa. Računalo pri svakoj prijavi i otključavanju pita Ponistru, koja lozinku provjerava kao vlastita prijava, uključujući lozinke iz imenika, a krivu broji kao neuspjelu prijavu. Račun s aplikacijom za autentifikaciju daje i njezin kôd pri prijavi nakon pokretanja računala ili nakon odjave, nikad pri otključavanju. Preglednik osobe koja se prijavila otvara Ponistru bez nove prijave, u vlastitom profilu preglednika i vlastitoj mapi. Dok Ponistra nije dostupna, zaključani zaslon otvara lozinka zadnji put provjerena na tom računalu, a tko se ondje nikad nije prijavio, ne može se prijaviti. Osoba uklonjena s popisa odjavljuje se kad računalo sljedeći put pita. Dnevnik takvu prijavu bilježi kao {t:journal.way.workstation}. Nalog računalu dan kroz Ponistru (ponovno pokretanje, ažuriranje sustava, preuzimanje adresa para, pokretanje pričuvne kopije gosta i povratak s nje) dnevnik bilježi kao {t:journal.kind.machine_ordered}, s osobom koja ga je dala.

Oznaka zagušenosti dolazi iz zadnje minute mjerenja računala; u opisu oznake piše što računalo usporava. Stranica svake minute pita svako povezano računalo. Na mjestu onoga na što računalo nije odgovorilo u 10 sekundi stoji crtica s opisom {t:computers.unsaid}.

Ugašena radna stanica nije problem i dolazi zadnja. Gosti koje je vraćanje stavilo sa strane i zaustavljene kopije tuđih gostiju ne broje se pod {t:machine.guests}.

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
- {t:computers.watch.unsupported} Ažurirajte Ponistra OS; do tada poslužitelj ne nadzire ništa.
- {t:computers.watch.failed} Poslužitelj nije prihvatio ciljeve; Ponistra pokušava ponovno svake minute.
- Poslužitelj čiji Ponistra OS ne poznaje zadršku javlja se porukom „Ponistra OS poslužitelja treba ažurirati: ne odgađa promjene dok traje sastanak”, a onaj koji je odbije s razlogom.
- Poslužitelj može nadzirati samo dok je administrator uključio {t:alarms.telegram}.
- {t:computers.error.watch_address} {t:computers.error.watch_no_address}
- {t:computers.error.not_server} Nadzire samo poslužitelj.
- {t:computers.error.not_workstation} Korisnike i traku ima samo radna stanica.
- Zaslon radne stanice ne prima pristupni ključ: tko se mora prijaviti pristupnim ključem ili mu je on jedini drugi faktor, ondje se ne prijavljuje.
- Traku popisa ureda slaže samo administrator.

## Povezano

- [Datoteke gostiju na računalima](help:files/guests)
- [Obavijesti](help:account/notifications)
- [Potvrda da ste to vi](help:account/confirm)
- [Stranica poslužitelja](help:computers/machine)
