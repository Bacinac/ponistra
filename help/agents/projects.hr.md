# Projekti

Pult radnog prostora za kod: projekti s krugovima i razgovorima, razgovor s agentom ovdje na stranici i tijek svega što ste od radnog prostora tražili.

## Kako se koristi

### Prijava pogona

Razgovore vodi Claude Code (Anthropic), Codex (OpenAI) ili Antigravity (Google). Svaki se prijavljuje jednom, u postavkama pod {t:settings.engines} ([Pogoni](help:agents/engines)).

### Novi razgovor

1. Na traci modula pritisnite {t:rail.projects}. Ako je prečac {t:rail.projects} na programskoj traci sustava Ponistra OS Desktop, otvorite ga ondje.
2. Pronađite projekt. {t:workspace.general} je radni prostor kao cjelina, za razgovore koji ne pripadaju jednom projektu.
3. Pritisnite ikonu {t:workspace.newChat} desno od imena projekta (naziv se pokaže kad mišem prijeđete preko nje).
4. Obrazac se otvara na mjestu razgovora (na telefonu umjesto popisa), s pokazivačem već u polju. U polje {t:workspace.newChatText} upišite prvu poruku ili pritisnite {t:speech.dictate} i izgovorite je. Slike dodajete kao u poruci na stranici.
5. Ispod polja stoji {t:workspace.model} na kojemu će razgovor krenuti, onaj koji bi razgovor i inače dobio: model iz {t:workspace.defaults.chat} u [Pogonima](help:agents/engines). Da krene na drugom, pritisnite ga i odaberite drugi; razgovor na njemu odgovara već na prvu poruku, a model odabran uz {t:workspace.startWhen} čeka s naredbom do pokretanja. Kad je uz Claude Code prijavljen i Codex ili Antigravity, izbornik nudi pogone: pokažite pogon i odaberite njegov model, a gumb tada nosi ime pogona i modela.
6. Pritisnite {t:workspace.startChat} ili Enter, kao u poruci na stranici; dok radni prostor ne odgovori, gumb se vrti i novi pritisak ne šalje ništa. Razgovor počinje u radnom prostoru i pokaže se na mjestu obrasca. Da počne kasnije, pritisnite {t:workspace.startWhen} (odjeljak Pokretanje na uvjet).

### Povratak u razgovor

1. Na stranici {t:rail.projects} pronađite razgovor ispod njegova projekta. Zatvoreni razgovori stoje iza imena projekta: pritisnite ime.
2. Pritisnite naslov zatvorenog razgovora. Pokaže se uz popis, kao razgovor u radu.
3. Pošaljite mu poruku i radni prostor ga nastavlja. Da ga umjesto toga nastavite u terminalu projekta, ondje upišite `claude --resume` i odaberite ga.

### Razgovor s agentom na stranici

1. Na stranici {t:rail.projects} pritisnite razgovor. Na telefonu se tada otvara {t:workspace.view.chat} (ikone u zaglavlju, koje stoji dok se stranica pomiče, prebacuju između {t:workspace.view.overview} i {t:workspace.view.chat}, svaka s imenom u oblačiću, a izbornik {t:workspace.view.more} uz njih nudi [{t:workspace.view.memory}](help:agents/memory), {t:workspace.view.hours}, [{t:workspace.view.spend}](help:agents/spend), terminal i datoteke); na računalu popis stoji u lijevom stupcu, kao mape uz dokumente, a razgovor desno od njega, dok ga gumb {t:workspace.view.memory} u retku s {t:workspace.view.chat}, ne zamijeni memorijom agenta. Svaki se pomiče zasebno, a širina popisa mijenja se povlačenjem tanke crte između popisa i razgovora. Dok ništa ne odaberete, ondje je koordinator zadnjeg kruga.
2. U polje {t:workspace.say} upišite poruku ili pritisnite {t:speech.dictate} i izgovorite je.
3. Za sliku je zalijepite u polje (Ctrl+V), povucite je na polje ili pritisnite {t:workspace.addImage}. Pokaže se umanjena ispod polja; {t:workspace.removeImage} je uklanja prije slanja. Desni klik u polje lijepi tekst iz međuspremnika na mjesto pokazivača, a sliku kad u međuspremniku nema teksta. Ne dopusti li preglednik čitanje međuspremnika, ispod polja piše: {t:error.clipboard_refused}
4. Pritisnite {t:workspace.send} ili Enter; Shift+Enter počinje novi redak, a na telefonu Enter počinje novi redak, pa se šalje gumbom; ondje se on i {t:workspace.stop} prikazuju samo ikonom, a česte riječi stoje u svom retku. Dok radni prostor ne odgovori, gumb se vrti i novi pritisak ne šalje ništa. Za česte riječi pritisnite {t:workspace.quick.catchup}, {t:workspace.quick.continue} ili {t:workspace.quick.handoff}; svaka se šalje odmah. Poslana poruka odmah stoji na dnu razgovora. Dok je agent ne pročita, uokvirena je i ispod nje piše {t:workspace.unread}. Kad pogon preuzme poruku, ona postaje dio razgovora: Claude Code i Codex preuzimaju je prije sljedećeg koraka, a kad je Codex ne može preuzeti dok radi, njegov se rad zaustavlja i poruka počinje sljedeći; Antigravity je preuzima kad završi. Do tada je {t:workspace.withdraw} (X u poruci) vraća u polje za pisanje, ispred onoga što ste već počeli pisati, pa je možete spojiti s novom i poslati jednom; slike poslane s njom ne vraćaju se. Ako ju je agent u međuvremenu uzeo, ispod nje piše {t:error.already_read} Ako slanje ne uspije, ispod poruke piše razlog. Obavijest nestaje kad se u razgovoru pojavi vaša poruka poslana više od minute nakon pogreške.
5. Za tekst agentova odgovora pritisnite {t:workspace.copy} ispod njega; blok koda ima svoj {t:workspace.copy} u gornjem desnom kutu, koji kopira samo kod. Gumb na trenutak pokaže {t:workspace.copied}, a ako preglednik ne dopusti pisanje u međuspremnik, {t:workspace.copyFailed}. Početak agentova odgovora na vašu posljednju poruku ostaje na vidiku čim je napisan, i kad se ispod razgovora otvore pitanja ili poruka drugog razgovora ili gotov zadatak u pozadini nakon njega pokrene nov potez. Kad razgovor pomaknete sami, ostaje gdje ste ga ostavili; pomaknut do dna, prati ono što se piše.
6. {t:workspace.model} na kojemu razgovor radi stoji uz {t:workspace.send}. Pritisnite ga i odaberite drugi; vrijedi od sljedećeg odgovora. Ako razgovor radi u terminalu, promjena čeka da se smiri, a radni prostor ga tada preuzme. Ponuđeni su modeli pogona na kojemu razgovor radi, a model ostaje i kad se radni prostor restarta.
7. Uz model stoji {t:workspace.effort} kojom razgovor radi, pod imenom koje joj daje pogon (Low, High, Max). Pritisnite je i odaberite drugu među onima koje model nudi; vrijedi od sljedećeg odgovora i ostaje i kad se radni prostor restarta. Razgovor kojemu promijenite model zadržava svoju razinu ako je novi model nudi, a inače radi na razini {t:workspace.effort.own}, onoj koju pogon sam odabere. Model koji ne nudi izbor ne pokazuje razinu.
8. Dok agent radi ili čeka vas, uz {t:workspace.send} stoji {t:workspace.stop}. Pritisnite ga i agent prekida ono što radi, kao Esc u `claude` u terminalu; dopuštenje koje je čekao odbijeno je, a razgovor ostaje otvoren i čeka vašu sljedeću poruku. Poruka koju ste poslali, a agent je još nije pročitao, ne gubi se: njome počinje njegov sljedeći korak. Razgovor koji radi u terminalu zaustavlja se ondje, pa je gumb onemogućen. Gumb ili poruka „stani” zaustavlja automatiku za taj razgovor i nakon ponovnog pokretanja radnog prostora. Za nastavak sami pošaljite „nastavi”, samo, ispred naloga („nastavi i popravi ovo”) ili iza kratkog uvoda („ok, nastavi”, „zanemari prethodnu poruku i nastavi”). Zaustavljanje ostaje na snazi kad je riječ zanijekana („nemoj nastaviti”, „ne nastavi”), postavljena kao pitanje („nastavi?”, „da nastavi?”) ili samo navedena u navodnicima. Krug zaustavljenog koordinatora tada pokreće razgovore koji su čekali, svaki jednom. Drugi razgovori ne mogu pokrenuti nastavak. Dok tako miruje, uz razgovor, i u njegovu krugu, piše {t:workspace.state.stopped}, a u razgovoru na mjestu zaustavljanja stoji {t:workspace.harness.stopped}.

### Odgovor razgovoru koji čeka

1. Na stranici {t:rail.projects}, dok neki razgovor čeka, na vrhu popisa stoji {t:workspace.waitingForYou} (na telefonu u {t:workspace.view.overview}, a broj uz taj gumb kaže koliko razgovora čeka).
2. Ondje stoji svaki razgovor koji čeka vaš odgovor ili dopuštenje, s onim što pita.
3. Na dopuštenje pritisnite {t:workspace.yes} ili {t:workspace.no}.
4. Razgovor koji vam postavlja pitanja s ponuđenim odgovorima ondje nema gumba, nego crvenu oznaku s brojem pitanja (Pitanja za vas: 2). Kliknite razgovor ili oznaku i pitanja se pojave u razgovoru, svako za sebe: naslov, pitanje i po jedan gumb za svaki ponuđeni odgovor, s njegovim opisom ispod.
5. Na svako pitanje pritisnite odgovor. Gdje se smije odabrati više odgovora, svaki pritisak uključuje ili isključuje jedan. Umjesto ponuđenog odgovora možete upisati svoj u polje {t:workspace.ownAnswer} ispod pitanja.
6. Kad svako pitanje koje ga traži ima odgovor, pritisnite {t:workspace.sendAnswers}. Pitanje koje pogon ostavlja neobaveznim, kao što Codex ostavlja svoje polje za dodatni odgovor ili napomenu, može ostati bez odgovora. Pitanje zatim ostaje u razgovoru kao riječi agenta, s naslovom i ponuđenim odgovorima, a ispod njega vaš odgovor.
7. Za dodatno pitanje upišite poruku u razgovor i pritisnite {t:workspace.send}. Poruka ne popunjava odgovore. Ako pogon prima poruke tijekom rada, obrazac ostaje otvoren. U suprotnom se obrazac zatvara kako bi agent primio poruku.

Isti {t:workspace.yes} i {t:workspace.no}, odnosno ista pitanja, stoje i u razgovoru kad je odabran razgovor koji čeka. Na računalu razgovor iznad pitanja zadržava barem trećinu visine, a dulja pitanja pomiču se unutar svog okvira.

### Izbornik razgovora

1. Na stranici {t:rail.projects} desnom tipkom miša pritisnite bilo koji razgovor.
2. Odaberite što treba:
   - {t:tree.rename} daje razgovoru novo ime, do 100 znakova; pod istim ga imenom navodi i `claude --resume` u terminalu.
   - {t:workspace.handOver} nastavlja razgovor u novom, na pogonu i modelu koje odaberete iz istog izbornika kao za novi razgovor. Nudi se dok razgovor miruje. Ispod razgovora stoji {t:workspace.handingOver} dok stari pogon piše predaju, a zatim se otvara novi razgovor kojemu je predaja prva poruka. Stari se zatvara i ostaje u povijesti. Na vrhu novog stoji poveznica na prethodni razgovor, a na vrhu starog poveznica na nastavak, pa se lanac predaja prolazi u oba smjera. Ako pošaljete poruku dok agent piše predaju, prijenos se otkazuje i razgovor se nastavlja ovdje.
   - {t:workspace.moveUnder} premješta razgovor pod koordinatora drugog kruga istog projekta.
   - {t:workspace.auto}, u izborniku koordinatora, uključuje i isključuje da koordinator sam spoji posao kruga.
   - {t:workspace.close} zaustavlja razgovor u radu, u radnom prostoru i u terminalu. Razgovor kruga ostaje u krugu; ostali razgovor koji ne radi nestaje s popisa projekta i arhivira se sam, bez obzira na to gdje je zaustavljen.
   - {t:workspace.archive} uklanja razgovor s popisa projekta; ako je u radu, najprije se zatvara, kao kod {t:workspace.close}. Arhiviranje koordinatora kruga završava cijeli krug, zatvoren ili ne, i arhivira njegove razgovore. Arhivirani razgovor vraća se na popis tek kad mu ponovno napišete poruku, primjerice nakon `claude --resume` u terminalu, ili kad mu poruku pošalje drugi razgovor.

### Više razgovora odjednom

1. Dugo pritisnite razgovor u popisu projekta ili ga pritisnite uz {k:Mod}; nakon toga dodir ili klik dodaje razgovor u odabir ili ga iz njega uklanja, a {k:Shift} odabire sve do njega. Traka odabira pokazuje {t:explorer.selected} s brojem odabranih. {k:Escape} poništava odabir, a {k:Mod-a} odabire sve razgovore projekta.
2. Na traci odabira {t:workspace.close} zaustavlja odabrane koji su u radu, a {t:workspace.archive} ih uklanja s popisa projekta; {k:Delete} ih isto tako arhivira. Desni klik na odabrani razgovor nudi iste radnje.
3. Razgovori kruga koji još nisu pokrenuti ne odabiru se.
4. Razgovori otvorenog kruga ne odabiru se ni pojedinačno, a kvačica uz njih je onemogućena: krug se odabire, zatvara i arhivira preko retka svog koordinatora, a arhiviranje koordinatora završava sve njegove krugove, i u drugim projektima. Dok krug nije objedinjen, rad njegovih razgovora čeka u njihovim granama, pa bi ručno zatvoren razgovor mogao ostati izvan objedinjavanja. U samom razgovoru i dalje stoje {t:workspace.stop} i polje za poruku, a u njegovom izborniku preimenovanje, nastavak i premještanje u drugi krug.
5. Odabir je otvoren u jednom projektu: odabir započet u drugom projektu poništava prethodni.

### Novi krug

1. Na stranici {t:rail.projects} pritisnite ikonu {t:workspace.newRound} desno od imena projekta.
2. U polje {t:workspace.newRoundText} upišite zadatak ili pritisnite {t:speech.dictate} i izgovorite ga. Ako polje ostavite prazno, koordinator kreće od plana projekta.
3. Pod {t:workspace.coordinator} odaberite pogon i {t:workspace.model} za razgovor koji dijeli posao. Početni odabir dolazi iz postavke {t:workspace.defaults.coordinator} u [Pogonima](help:agents/engines).
4. Pod {t:workspace.workers} odaberite {t:workspace.sameModel} ili odaberite pogon i model za sve izvođače. Uz {t:workspace.coordinatorChooses} koordinator može birati za svaki zadatak. Ako izbor ostavi otvorenim, primjenjuju se zadane postavke radnog prostora.
5. Pritisnite {t:workspace.openRound} ili Enter. Koordinator se otvara na mjestu obrasca i dijeli posao na razgovore. Pritisnite razgovor koji još nije pokrenut da biste pročitali njegov zadatak.

### Favoriti po projektu

1. U obrascu {t:workspace.newRound} odaberite model za svaku ulogu. Ako oba rade na istom modelu, odaberite {t:workspace.sameModel}. Pod {t:workspace.coordinatorEffort} i {t:workspace.workerEffort} izaberite razine koje pogon nudi.
2. Pritisnite {t:workspace.saveFavorite}, unesite naziv i pritisnite {t:tree.save}. Spremljeni favorit dostupan vam je u svim projektima u tom radnom prostoru.
3. Odaberite stavku pod {t:workspace.favorites}. Pritisnite {t:workspace.useForProject} ako želite da se taj izbor ponudi za svaki novi krug u ovom projektu. Pritisnite {t:workspace.unpinProject} za povratak na zadane postavke. Otvoreni razgovori i zakazani krugovi zadržavaju svoj izbor.
4. Promjenom modela ili razine razmišljanja prelazite na {t:workspace.customRoles} za taj krug. Novu kombinaciju možete spremiti pod drugim nazivom. Uz poruku „{t:workspace.refused.effort_unconfirmed}” razgovor se prekida prije prve poruke.

U {t:workspace.roundHistory} tablica {t:workspace.favoriteTokens} prikazuje potrošnju razgovora pokrenutih s pojedinim favoritom unutar projekta. Svaka se sesija broji jednom. Ulaz uključuje tokene iz predmemorije. Zbroj obuhvaća samo izmjerene sesije. Uz favorit se prikazuje broj sesija bez očitanja i onih kojima ste tijekom rada promijenili postavke.

### Modeli u krugu

1. Pritisnite {t:workspace.roundHistory} uz naziv projekta.
2. Otvorite krug. Uz uloge {t:workspace.coordinator} i {t:workspace.worker} s rednim brojem provjerite sesiju, pogon, vrijeme i stanje. Izvođač prolazi kroz stanja {t:workspace.state.new}, {t:workspace.assignment.starting} i {t:workspace.assignment.started}. Oznaka {t:workspace.assignment.replaced} prati predaju zadatka drugom razgovoru. Uz {t:workspace.assignment.failed} stoji razlog.
3. Usporedite {t:workspace.requested} i {t:workspace.observed}. Oznaka {t:workspace.unconfirmed} znači da pogon još nije potvrdio model. Kad pogon javi {t:workspace.effort}, povijest prikazuje i tu vrijednost te vrijeme svake promjene.

### Krug razgovora

1. Na stranici {t:rail.projects} pronađite krug ispod njegova projekta. Krug počinje retkom {t:workspace.coordinator}, razgovorom koji je krug otvorio i nosi njegovo ime, a ispod koordinatora, uvučeni, stoje razgovori kruga.
2. Ako razgovori još nisu krenuli, pritisnite {t:workspace.start}. Radni prostor pokreće svaki razgovor kruga sa zadatkom koji mu je upisan.
3. Pritisnite razgovor kruga da ga pročitate u razgovoru na stranici.
4. Kad su svi razgovori kruga gotovi, koordinator spaja posao kruga sam čim prestane raditi, ako je u njegovu izborniku uključeno {t:workspace.auto}. Kad je isključeno, napišite mu „objedini” kad želite.

5. Kad je posao spojen, provjera ga je našla zelenim, a push ga još nije odnio, ispod retka koordinatora umjesto toga stoji {t:workspace.push}; ako je koordinator krug već zatvorio, gumb stoji ispod njegova retka u popisu razgovora projekta. Pritisnite ga. Koordinator tada pusha posao; izdanje na produkciju i dalje traži vašu izričitu riječ u razgovoru.
6. Kad koordinator javi da je sve gotovo (objedinjavanje, plan, memorija i push ako ste ga tražili) i miruje, ispod njegova retka stoji {t:workspace.close}. Pritisnite ga i koordinator se zaustavlja.

### Pokretanje na uvjet

1. Na stranici {t:rail.projects} pritisnite sat ({t:workspace.startWhen}) uz {t:workspace.start} ispod koordinatora kruga koji još nije krenuo ili {t:workspace.startWhen} uz {t:workspace.startChat} u obrascu novog razgovora, nakon što ste upisali prvu poruku.
2. U polju {t:workspace.when.on} odaberite kada:
   - {t:workspace.when.time}: dan i sat. Za razgovor u polju {t:workspace.when.repeat} birate {t:workspace.when.once}, {t:workspace.when.daily} ili {t:workspace.when.weekly}.
   - {t:workspace.when.reset}: kad se obnovi tjedni limit pretplate.
   - {t:workspace.when.below}: kad je petosatni prozor ispod postotka u polju {t:workspace.when.percent}.
   - {t:workspace.when.round}: kad se zatvori krug koji odaberete u polju {t:workspace.when.which}; nudi se dok postoji drugi otvoren krug.
   - {t:workspace.when.red}: kad noćni run svih testova tog projekta ne prođe.
3. Da posao ne pojede tjedan, uključite {t:workspace.when.pausing} i upišite {t:workspace.when.pause}.
4. Pritisnite {t:workspace.when.set}. Krug ili razgovor tada čeka ispod svog projekta ili koordinatora, s opisom uvjeta; {t:workspace.cancelWhen} ga otkazuje.

### Premještanje u drugi krug

1. Na stranici {t:rail.projects} mišem povucite razgovor na krug istog projekta i pustite ga. Okvir oko kruga pokazuje da ga prima. Isto radi {t:workspace.moveUnder} u izborniku razgovora, i na telefonu.
2. Razgovor ulazi u krug. Ako je bio u drugom krugu, njegov koordinator dobije poruku da razgovor više nije njegov.
3. Razgovor i novi koordinator dobiju poruku o premještanju čim ih mogu pročitati: kad završe korak na kojem rade i ne čekaju vaš odgovor. Razgovor javi koordinatoru svoje korake i područje, a koordinator ga vodi kao ostale i uključuje u objedinjavanje.

Ako koordinator još nije preuzeo automatsku naredbu za objedinjavanje, možete dodati razgovor u njegov krug. Ponistra tada povlači naredbu i ponovno je šalje kad svi razgovori, uključujući novi, završe i koordinator bude slobodan. Ako ste sami poslali naredbu za objedinjavanje ili {t:workspace.push}, pričekajte da je koordinator preuzme prije dodavanja razgovora.

Kad povučete koordinatora na drugi krug, on i svi njegovi razgovori prelaze u taj krug. Prethodni krug nestaje s popisa, a njegov koordinator novom koordinatoru šalje izvješće o stanju. Ako prethodni koordinator još nije preuzeo naredbu za objedinjavanje ili {t:workspace.push}, pričekajte da je preuzme. Između različitih mapa istog projekta možete premještati pojedine razgovore, ali za spajanje cijelih krugova oba moraju raditi u istoj mapi. Razgovore možete premještati samo unutar istog projekta.

### Restart radnog prostora

1. Na stranici {t:rail.projects} pritisnite {t:workspace.restart} u zaglavlju. Na telefonu se prikazuje ikona za ponovno pokretanje.
2. Ako nijedan razgovor ne radi, u dijalogu {t:workspace.restartTitle} potvrdite s {t:workspace.restart}. Gumb tada glasi {t:workspace.restarting}, a stranica se vrati kad se radni prostor ponovno javi.
3. Ako razgovori rade, u dijalogu kliknite razgovor da biste ga otvorili. Kad odaberete {t:workspace.restartFinish}, na gumbu piše {t:workspace.restartWaiting} dok se svi razgovori ne smire. Tada se radni prostor ponovno pokreće. {t:workspace.restartForce} odmah prekida razgovore.
4. Dok restart čeka, ponovni pritisak na gumb pokazuje razgovore koji još rade; {t:workspace.restartCancel} ga otkazuje, a {t:workspace.restartForce} ne čeka dalje.

### Projekti uz rad u Ponistri

1. Na računalu pritisnite {t:rail.projects} u traci modula ili odaberite tu naredbu u kutiji za pretraživanje.
2. Stranica se otvara u zasebnom prozoru bez trake modula, smještenom kao prozor sastanka: preko cijelog najvećeg drugog zaslona ako računalo ima više zaslona i dopustili ste upravljanje prozorima, inače preko prozora Ponistre. U Ponistri radite dalje.

Ponovni odlazak na {t:rail.projects} dovodi taj isti prozor u prvi plan, umjesto da otvori novi. {t:meeting.nextScreen} u zaglavlju prozora seli ga na sljedeći zaslon i ispunjava ga, kad računalo ima više zaslona; to traži dopuštenje za upravljanje prozorima u postavkama stranice. Uzak prozor ima gumbe za razgovor i memoriju kao na telefonu, a širok popis i razgovor jedan uz drugi, sa širinom popisa koju mijenjate razdjelnikom kao u kartici Ponistre. Obavijest o radnom prostoru otvara se u tom prozoru dok je otvoren. Novu verziju Ponistre prozor preuzima kad ga sklonite iz vida ili kad ga minutu ne dirate, i zatim ponovno otvara chat ili terminal koji je pokazivao. Čeka dok je terminal u prvom planu, poruka neposlana ili izmjena datoteke nespremljena. Ako preglednik ne dopusti zaseban prozor, stranica se otvara u kartici Ponistre i to kaže; skočne prozore dopuštate u postavkama stranice u pregledniku, a ikona {t:workspace.beside} u zaglavlju tada ponovno pokušava. Na telefonu se stranica otvara u kartici. Stranica može imati temu drukčiju od ostatka Ponistre, u kartici i u svom prozoru: {t:frame.theme.projects} u izborniku računa ([Tema i jezik](help:start/appearance)).

### Terminal

1. Na stranici {t:rail.projects} pritisnite ikonu {t:workspace.terminal.open} desno od imena projekta.
2. Ako u zadnjih 8 sati niste potvrdili tko ste, potvrdite to.
3. Terminal se otvara na mjestu razgovora, u mapi projekta. Čim odaberete razgovor drugog projekta, terminal je tog projekta. Tipkajte naredbe kao u svakom terminalu; Ctrl+C prekida naredbu, a Ctrl+V lijepi. I desni klik lijepi tekst iz međuspremnika, a kad je u terminalu nešto označeno, kopira označeno.
4. Gumb {t:workspace.view.terminal} na vrhu (na telefonu u izborniku {t:workspace.view.more}) vraća terminal dok gledate razgovor ili memoriju; naredba u njemu za to vrijeme radi dalje.
5. {t:workspace.terminal.close} desno iznad terminala zatvara ga i završava ljusku sa svime što je u njoj pokrenuto.

Kad se veza prekine, na primjer dok se Ponistra ažurira, mreža zastane ili telefon zaspi, ispod terminala piše {t:workspace.terminal.lost} Ljuska za to vrijeme radi dalje, a čim se veza vrati, terminal pokaže sve što je u međuvremenu ispisala. Kad ljuska završi (naredba `exit`), terminal se sam zatvori; ikona {t:workspace.terminal.open} otvara novu ljusku. Ako isti terminal otvorite na drugom uređaju ili u drugom prozoru, ondje se nastavlja, a ovdje piše {t:workspace.terminal.taken} {t:workspace.terminal.reopen} ga vraća ovamo. Ako se terminal ne može otvoriti, ispod njega piše: {t:workspace.terminal.unopened} {t:workspace.terminal.reopen} pokušava ponovno.

### Docker gosta

Naredba u terminalu, u razgovoru ili u skripti pokrenutoj iz njih doseže Docker gosta na stroju s Ponistra OS-om kojim upravljate, preko Ponistre, bez SSH-a u gosta:

1. `export DOCKER_HOST=$(ponistra-docker office/web)` imenuje gosta imenom računala stroja i imenom gosta; `docker` i `docker compose` tada ondje rade kao na vlastitom Dockeru, uključujući i cijev u `docker run -i`. `ponistra-docker office/web ps` ondje pokreće jednu naredbu `docker`.
2. Kad ne može, `ponistra-docker` kaže zašto i završava s greškom: ne upravljate strojem, takvog stroja ili gosta nema, gost ne radi, stroj nije povezan ili je njegov Ponistra OS stariji od 0.2.215 i treba ga ažurirati.

Svaka veza naredbe `docker` ide vezom stroja s Ponistrom i u gostu radi kao root, u Vaše ime, pa je svaka koja nešto mijenja među zadacima stroja. Gost s vlastitim vlasnikom otvara se samo tom vlasniku. Odbijanje nakon toga glasi `Error response from daemon: ponistra: …`, a naredba kojoj veza padne dok radi završava s greškom. Adresa vrijedi dok se radni prostor ne pokrene ponovno, pa je skripta svaki put kad krene traži od `ponistra-docker`.

### Datoteke

1. Na stranici {t:rail.projects} pritisnite ikonu {t:workspace.files.open} desno od imena projekta.
2. Mapa projekta otvara se na stranici [{t:rail.files}](help:files/manager), gdje stoji i u stablu ispod gosta u kojem radni prostor radi, ili pod {t:files.workspace} dok ne radi ni na jednom računalu kojim upravljate. Kad su {t:rail.projects} otvoreni u vlastitom prozoru uz aplikaciju, mapa se otvara u novoj kartici preglednika.
3. Pritisnite datoteku. Tekst se otvara u uređivaču s brojevima redaka i bojama po vrsti datoteke; {k:Mod-f} traži u njoj, {k:Mod-z} poništava izmjenu. PDF, slika, zvuk i videozapis otvaraju se u novoj kartici preglednika. Arhiva, poruka e-pošte (EML, MSG), kontakti (VCF), kalendar (ICS) i slika koju preglednik ne prikazuje (BMP, ICO, TIFF, PSD) otvaraju se na mjestu popisa sa svojim sadržajem; ostale datoteke nude samo {t:file.download}.
4. Uredite tekst. Uz naziv stoji ikona upozorenja {t:workspace.files.unsaved}.
5. Pritisnite {t:workspace.files.save} ili {k:Mod-s}. Kad je datoteka zapisana, ikona je {t:workspace.files.saved}.
6. {t:workspace.files.back} vraća na mapu.

Izrada mapa, slanje, preimenovanje, kopiranje, premještanje, brisanje, svojstva i ZIP rade kao na svakom izvoru [{t:rail.files}](help:files/manager).

Datoteka koja nije tekst ili je veća od 1 MB ne otvara se u uređivaču: uz njezinu veličinu piše {t:workspace.files.binary} ili {t:workspace.files.large} Mapa bez ičega u sebi kaže {t:workspace.files.empty}

Ako ste izmijenili datoteku pa se vratite na mapu ili odete na drugu, Ponistra pita {t:workspace.files.discard} uz napomenu {t:workspace.files.discardBody} {t:workspace.files.discardConfirm} odbacuje izmjene, a odustajanjem ostajete u datoteci.

### Vrijeme rada

1. Na stranici {t:rail.projects} pritisnite {t:workspace.view.hours} u retku s {t:workspace.view.chat} (na telefonu u izborniku {t:workspace.view.more}).
2. Za zadnji mjesec stoji vrijeme po projektu, {t:workspace.hours.total} i {t:workspace.hours.wall}, a ispod, pod {t:workspace.hours.days}, isto po danu, svaki projekt u svom stupcu.
3. Za drugi mjesec odaberite ga u polju {t:workspace.hours.month}.
4. Upis u Clockify ili TaskStreamer i brisanje transkripata postavljaju se gumbom {t:workspace.hours.settings} ([Upis vremena rada](help:agents/hours)).

## Kako radi

Popis se slaže iz samog radnog prostora: projekt je svaka mapa s Gitom u korijenu radnog prostora i u njegovim mapama čije ime počinje podvlakom (`_tools/public-gate`), osim arhive `_archive`, pa se nova mapa pojavi sama. Projekt nosi ime svog plana („Plan DIDA” → DIDA), a bez njega ime mape s velikim početnim slovom. Projekti stoje abecednim redom i ne mijenjaju mjesto kad se na njima radi, a uz svaki stoje razgovori koji su u radu; razgovor otvorenog kruga stoji samo u svom krugu, a kad je krug zatvoren, uvučen ispod svog koordinatora. Desno od imena projekta, u istom retku, mali su gumbi {t:workspace.newRound}, {t:workspace.newChat}, {t:workspace.terminal.open} i {t:workspace.files.open}. Plan projekta otvara se radnjom {t:workspace.openPlan} iz izbornika projekta (desni klik ili dugi pritisak na ime). Projekt na kojemu se trenutno ne radi premješta se radnjom {t:workspace.others.put} iz izbornika projekta (desni klik ili dugi pritisak na ime): stoji na dnu pod {t:workspace.others}, s brojem takvih projekata, i otvara se klikom. Čim u njemu počne razgovor ili krug, sam se vraća u glavni popis i ondje ostaje; {t:workspace.others.back} ga vraća ručno. Izbor se pamti uz račun, isti na svakom uređaju. {t:workspace.general} je uvijek na vrhu. Klik na ime projekta pokaže i ostale od njegovih 5 zadnjih razgovora, svaki s ostatkom svog kruga, a broj uz ime kaže koliko ih je. Stranica prati radni prostor: kad razgovor počne ili prestane raditi, zastane na pitanju, krug se promijeni ili provjera projekta završi, stranica se osvježi sama, na svakom uređaju na kojemu je otvorena.

Svaka vaša poruka i svaki agentov odgovor u razgovoru nose na vrhu vrijeme kad su napisani, a vaše prikvačeno zadnje pitanje lijevo od teksta, a kad se dan promijeni, iznad prve poruke tog dana stoji redak s danom.

Radni prostor instalira Claude Code pri prvom pokretanju vlastitim instalacijskim programom Claude Codea, u početnu mapu radnog prostora, a odande se Claude Code sam ažurira. Razgovori i terminal pokreću isti program s istom prijavom, spremljenom u radnom prostoru, pa jedna prijava vrijedi za oboje. Ponistri pristupa ključem koji radni prostor dobije sam pri pokretanju, pa za Ponistrin MCP poslužitelj ne treba prijava ([Povezivanje vanjskog agenta](help:agents/connecting)).

Razgovore vodi sam radni prostor: za svaki drži jedan proces Claude Codea, a s njima razgovarate na stranici. Razgovor je zapisan u radnom prostoru, pa `claude --resume` u njegovu terminalu nastavlja isti razgovor; radni prostor tada pušta svoj proces, jer jedan razgovor nikad ne radi u dva procesa. Radi li ipak u dva, radni prostor zaustavlja stariji čim miruje. Poruka razgovoru koji radi u terminalu čeka da on završi korak, a onda ga radni prostor preuzima. Nakon restarta radni prostor sam nastavlja razgovore koje je vodio. Razgovor otvorenog kruga i njegov koordinator kojima je restart prekinuo korak dobiju poruku da nastave od mjesta gdje su stali; onaj koji ste sami zaustavili čeka vas.

Razgovor na Codexu ili Antigravityju radni prostor vodi isto, kroz Agent Client Protocol: Codex kroz prilagodnik `codex-acp`, Antigravity kroz `agy acp`. Codex razgovor počinje u svojemu načinu automatske provjere, u kojemu mijenja datoteke projekta i pokreće naredbe, a pita samo za ono što Codexova vlastita provjera ocijeni nesigurnim; Antigravity razgovor u svojemu automatskom načinu, u kojemu bez pitanja mijenja datoteke projekta i pokreće naredbe u vlastitom izoliranom okruženju, a pita samo prije naredbe koja iz njega mora izaći. Ponistrini alati na oba rade bez pitanja, kao i na Claude Codeu. Razgovor drži sam pogon; radni prostor uz njega zapisuje što je rečeno, pa se razgovor na popisu čita, broji i imenuje kao i onaj Claude Codea, a kad ga radni prostor ponovno pokrene, pogon ga ispriča cijelog, i ono što se u međuvremenu reklo u terminalu. Codex prima dodatno pitanje dok radi ako njegov prilagodnik podržava tu mogućnost. Odgovor se prikazuje čim počne stizati. Ako pogon ne može primiti poruku tijekom rada, ona čeka sljedeći korak. Codex i njegov prilagodnik radni prostor ažurira pri svakom pokretanju, a Antigravity se ažurira sam. Koordinator i izvođači mogu početi na različitim pogonima.

Ponistra za svaki razgovor čuva cilj, potvrđene odluke, otvorena pitanja, činjenice, obavljene radnje i sljedeći korak. Agent ih može dopuniti alatom `working_state`. Kada promijenite pogon, Ponistra traži od starog pogona da sažme rad bez uporabe alata ili izmjena plana i zajedničke memorije. Novi pogon automatski dobiva radno stanje. Ako stari pogon ne može odgovoriti, novi dobiva spremljeno stanje i putanju prijepisa za pojedinosti koje nedostaju. Preuzima istu ulogu u krugu, o čemu koordinator dobiva poruku. Prekinuta predaja počinje iznova nakon ponovnog pokretanja radnog prostora.

Na početku razgovora i kada pošaljete novi zadatak razgovoru koji miruje, Ponistra pretražuje memoriju projekta. Kada se izbor promijeni, šalje odgovarajuću dopunu uz vašu poruku.

Razgovor na stranici pokazuje zadnja dva vaša pitanja i sve nakon njih; {t:workspace.earlier} na vrhu dohvaća prethodna, a vaše zadnje pitanje ostaje prikovano na vrhu dok čitate ispod njega; {t:frame.expand} uz dugo pitanje pokazuje ga cijelo, a {t:frame.collapse} ga svodi na jedan redak. Vaše poruke stoje desno, agentove lijevo s oblikovanjem (podebljano, kod, popisi, tablice), ono što je agentu javio sam alat (pozadinski zadatak je završio, stigla je poruka druge sesije, razgovor je sažet) kao kratak redak u sredini, a uzastopne pozive alata složene u jedan redak s brojem alata, koji se otvara klikom; razgovor se tada pomakne da otvoreni popis bude vidljiv, a njegov početak ostane na vrhu. Dok agent radi, razgovor se osvježava svakih pet sekundi, inače kad agent završi korak. Poruka ne ide kroz AI Ponistre: svaka je redak u bazi Ponistre, a radni prostor je predaje procesu tog razgovora, kao da ste je sami napisali. Slike idu s porukom; uz poruku sa slikama razgovor na stranici pokazuje njihov broj. Slika veća od 1568 točaka po duljoj stranici prije slanja se smanjuje. {t:workspace.yes} i {t:workspace.no} odgovaraju na dopuštenje, a pitanja s ponuđenim odgovorima dobivaju svaki svoj odgovor: razgovor ih prima kao da ste ih odabrali u `claude` u terminalu. Obavijest na telefonu o takvom razgovoru nosi njegovo prvo pitanje i nema gumba, nego otvara razgovor.

Svaki razgovor ima dva retka. U prvom su naslov, stanje i vrijeme zadnje promjene; stanje i vrijeme imaju svaki svoj stupac, jednak u cijelom popisu, pa predug naslov skraćen je trotočjem prije njih. U drugom, sitnije, stoji {t:workspace.coordinator} kad je to koordinator kruga, ime sesije kad se razlikuje od naslova i dvije mjere:

- {t:workspace.changes}: broj datoteka koje je taj razgovor mijenjao i koje imaju necommitane promjene, s dodanim i obrisanim retcima. Broje se datoteke koje je agent pisao svojim alatima za uređivanje; promjena naredbom iz terminala tu se ne vidi. Razgovori kruga rade u istom stablu, pa mjera kaže koliko necommitanog posla stoji u datotekama tog razgovora. Radni prostor čita stablo pokraj stranice, najviše svakih petnaest sekundi, pa se mjera pojavi trenutak nakon razgovora i može za toliko kasniti za promjenom.
- {t:workspace.context}: koliko je tokena agent zadnji put pročitao, u tisućama. Iznad 300 000 broj je istaknut ({t:workspace.contextLarge}), jer svaki sljedeći korak tada stoji višestruko više od koraka u svježem razgovoru.

Na vrhu popisa, pod naslovom {t:workspace.host}, stoji stanje poslužitelja na kojem radi radni prostor, svaka vrijednost uz svoju ikonu i kao postotak: {t:workspace.host.cpu} (opterećenje u zadnjoj minuti prema broju procesorskih niti poslužitelja), {t:workspace.host.memory}, {t:workspace.host.swap} (kad ga poslužitelj ima) i {t:workspace.host.disk} na kojemu su projekti. Od 90 % vrijednost je crvena. Ako zadržite pokazivač na vrijednosti, piše koliko je zauzeto od ukupnog, a na procesoru opterećenje i broj niti. Radni prostor stanje mjeri svaki put kad ga stranica čita: pri otvaranju, pri svakoj promjeni koju stranica pokazuje i kad se vratite na nju. Klik na vrijednosti ({t:workspace.host.measure}) mjeri odmah; dok mjerenje traje, zasivljen je.

Ispod njega stoje limiti pretplate svakog prijavljenog pogona kojemu u postavkama pod {t:settings.engines} niste isključili {t:workspace.engines.limits}, svaki pod imenom tvrtke (Anthropic, OpenAI) i u istom obliku, svaki limit kao traka s postotkom potrošenog: {t:workspace.limits.session} (petosatni prozor, kad postoji), {t:workspace.limits.week} i tjedni limit pojedinog modela, primjerice Fable. Od 80 % traka je crvena. Desno od postotka piše kad se limit obnavlja: samo sat kad je to danas, inače i datum. Kad Claude Code radi na više računa (vidi [Pogoni](help:agents/engines)), pod Anthropic stoje svi računi, svaki pod svojim imenom sa svojim limitima, a račun na kojemu razgovori upravo rade podebljan je i označen točkom. Ime računa je gumb koji ga isključuje i uključuje: razgovori rade samo na uključenima, limiti isključenog stoje prigušeno, a dok su uključeni svi, bira pravilo. Kad su uključeni krediti koji se plaćaju odvojeno od pretplate, ispod stoji {t:workspace.limits.credits} s iznosom, a kad model nakon svog limita radi na kreditima, umjesto toga crveno stoji {t:workspace.limits.spending} s iznosom. Radni prostor limite mjeri sam, svakih pet minuta i nakon koraka razgovora koji vodi, programom samog pogona, bez ijednog tokena i bez prijave izvan njega, a stranica se nakon svakog mjerenja osvježi sama. Desno u retku naslova stoji {t:workspace.limits.measured} s vremenom zadnjeg mjerenja. Klik na trake ili na vrijeme ({t:workspace.limits.measure}) mjeri odmah i pokazuje novo stanje za sekundu ili dvije. Codex javlja petosatni i tjedni limit svoje pretplate na ChatGPT. Pogon koji nije prijavljen ondje ne stoji.

Ostatak tjednog limita koji redovni rad do obnove ne bi potrošio radni prostor troši sam, na auditu jednog projekta. Kad račun na kojemu razgovori rade izmjeri limite, Ponistra procijeni koliko će od tjedna ostati: ostatak tjedna umanjen za dosadašnju potrošnju po satu do obnove. Ako ostaje barem koliko jedan audit stoji, a nijedan razgovor ne radi na drugom računu, pokrene razgovor na najjačem modelu koji račun nudi (Fable, a kad je njegov tjedni limit gotovo pun, Opus) nad projektom na kojemu se radilo zadnjih sedam dana, a nema otvoren krug ni drugi rad u planu; prednost ima projekt čija je ocjena najstarija ili je nema. Taj razgovor samo mjeri: ocjenu projekta upisuje u njegov plan, a nalaze kao korake, ne mijenjajući kod. Ponistra ga zatvara čim potroši procijenjeni ostatak, kad razgovori prijeđu na drugi račun ili kad se tjedni limit obnovi. Projekt na kojemu je audit završio tog tjedna ne dolazi ponovno na red, a nakon prekinutog ili neuspjelog audita sljedeći čeka sat.

Plan projekta je ploča naslova „Plan <ime>” koju možete čitati. Plan „Plan OPUS” pripada i mapama `opus-library` i `opus-player`, jer se ime projekta poklapa i s početkom mape; takav projekt nosi ime svoje mape.

Projekt s provjerama (mapa `.git/ponistra-check`) ispod imena, crveno, pokazuje noćni run svih testova koji je pao: {t:workspace.gate.night} {t:workspace.gate.failed}, broj palih testova i vrijeme. Push čeka testove do kojih njegova promjena dopire, i one u pregledniku, pa je ono što pusti kroz njih prošlo. Pad za stablo koje nije zadnje pushano nosi dodatak {t:workspace.gate.older}. Push ponovno pokreće testove koji su noću pali; čim ih provjera prođe sve, noćni pad više ne stoji crveno. Noć traži i poznate ranjivosti u ovisnostima s kojima radi produkcija, one za koje postoji ispravljena inačica; takav pad stoji crveno dok ih neka sljedeća noć ne nađe. Dok sve prolazi, ondje ne stoji ništa.

Krug je skup razgovora u jednom projektu koje je koordinator otvorio odjednom, svakoga sa svojim zadatkom. Koordinator sam dobije ime kruga, cilj kruga u nekoliko riječi koji mu je dao pri podjeli („Kod: limiti i memorija”), u krugu i u popisu sesija; krug bez imena koordinator zove {t:workspace.coordinator}. Razgovor kojemu zadatak još nije poslan nosi naslov iz prvog retka zadatka. Uz svaki razgovor kruga stoji njegovo stanje i vrijeme zadnje promjene:

- {t:workspace.state.new}: zadatak je upisan, ali još nije poslan. Pritisak na takav razgovor pokaže cijeli zadatak.
- {t:workspace.state.working}: agent radi.
- {t:workspace.state.compacting}: agent sažima razgovor koji je dosegao granicu konteksta, pa nastavlja sa sažetkom. Ispod retka, i u otvorenom razgovoru, traka pokazuje koliko je prošlo od uobičajenog trajanja, srednjeg od zadnjih sažimanja u radnom prostoru, a uz nju oba vremena u minutama i sekundama (0:40 / 1:14). Kad sažimanje traje dulje, traka stoji pri kraju i piše {t:workspace.compacting.over}; prije prvog dovršenog sažimanja traka samo treperi, a uz nju stoji koliko je prošlo.
- {t:workspace.state.background}: agent je završio potez, ali naredba koju je pokrenuo u pozadini, recimo provjera ili drugi Claude Code, još radi.
- {t:workspace.state.waiting}: agent čeka vaš odgovor ili dopuštenje. Ako zadržite pokazivač na oznaci, piše što čeka.
- {t:workspace.state.idle}: agent je završio i čeka sljedeću poruku.
- {t:workspace.state.done}: razgovor kruga koji miruje javio je Ponistrinim alatom `report_to_round` da mu je zadatak gotov. Što je javio, stoji ispod njegova retka. Dvije minute nakon što je javio i utihnuo radni prostor ga zaustavlja, pa krug koji dugo traje ne drži razgovor koji samo čeka, a ponovno pokretanje radnog prostora ga ne pokreće iznova; ostaje u svom krugu, a vaša poruka ili poruka njegova koordinatora ponovno ga pokreće.
- {t:workspace.state.unreported}: razgovor kruga koji miruje nije javio dokle mu je zadatak. Svaki razgovor kruga uz zadatak dobije uputu da javi kad je gotov ili kad mu treba vaša odluka, na kojem god pogonu radio; onaj koji je javio da čeka vašu odluku pokazuje {t:workspace.state.waiting}, a ispod retka što čeka. Kad ponovno radi, pokazuje rad dok ne stane.
- {t:workspace.state.closed}: razgovor ne radi ni u radnom prostoru ni u terminalu.
- {t:workspace.state.cut}: razgovor je stao prije nego što je odgovorio, jer mu je korak prekinuo restart radnog prostora, greška ili {t:workspace.stop}. Nije gotov dok ne odgovori.

{t:workspace.push} šalje vašu uputu koordinatoru. Automatsko objedinjavanje, poruke drugih razgovora i obavijesti čekaju da vam agent odgovori. Dok je koordinator nije uzeo, ispod retka kruga piše koja mu je riječ poslana, a {t:workspace.push} se ne nudi. {t:workspace.push}, {t:workspace.restart}, terminal i spremanje datoteke prije slanja traže ponovnu potvrdu identiteta ako zadnja nije iz posljednjih 8 sati.

{t:workspace.auto} je uključeno za svaki novi krug. Kad su svi razgovori kruga gotovi, a koordinator ne radi, koordinator dobije „objedini sam od sebe” i spaja krug bez pitanja; ako je tada još radio, dobije to čim stane. Gotov je razgovor koji je to javio i miruje ({t:workspace.state.done}); razgovor koji nije javio, onaj koji ponovno radi i prekinut ({t:workspace.state.cut}) nisu, a prekinut koordinator tu riječ ne dobije. Riječ koju koordinator nije uzeo prije nego što je krug zatvoren više se ne predaje. Naiđe li na pitanje, grešku ili razgovor koji još radi, staje i javlja vam se; krug tada čeka vas. Push nikad ne ide sam od sebe. Kad se krug zatvori, njegovi razgovori i koordinator ostaju na popisu dok koordinatora ne zatvorite s {t:workspace.close}, i kad više ne rade; poruka svakoga od njih ponovno pokreće. Tek tada se razgovori kruga zatvaraju i arhiviraju zajedno s koordinatorom. Arhivirani razgovor koji poslije sami otvorite ostaje na popisu.

Naredba poslana razgovoru (poruka, odgovor, novo ime, {t:workspace.close}, objedinjavanje, {t:workspace.push}, {t:workspace.archive} ili {t:workspace.stop}) stoji na dnu tog razgovora sa stanjem dok se ne izvrši: {t:workspace.progress.sent}, {t:workspace.progress.taken} (radni prostor ju je primio) ili {t:workspace.progress.failed} s razlogom; kad je {t:workspace.progress.done}, nestaje. Ako arhiviranje ne uspije, razlog se pokaže i ispod naslova projekta. Stanje se mijenja samo, na svakom uređaju.

Dok se radni prostor ne javlja, na primjer dok se njegov poslužitelj restarta, na vrhu piše da se ne javlja i od kada je prikazano stanje. Stranica tada pokazuje projekte, krugove i zadnjih 30 vaših poruka svakog razgovora s popisa, s odgovorima, kakvi su bili u to vrijeme, a i memorija se čita i uređuje. Poruka i novi razgovor koje tada pošaljete nose oznaku {t:workspace.held} i kreću sami, redom kojim ste ih napisali, čim se radni prostor javi; dotad ih možete povući. Terminal, datoteke i ostale naredbe dostupni su tek kad se javi.

Kad padne poslužitelj radnog prostora, njegova topla kopija na drugom poslužitelju preuzima istu adresu, a radni prostor se ponovno javlja s te kopije, kakav je bio kad je kopija zadnji put uzeta, nekoliko minuta prije pada. Ono što je rečeno nakon toga kopija nema: te poruke i odgovori ostaju u svojim razgovorima s oznakom {t:workspace.state.lost} i posivljeni, a razgovor započet nakon toga ostaje na popisu u tom stanju, samo za čitanje. Vaše poruke koje su čekale radni prostor svejedno kreću, a poruka razgovoru kojeg kopija nema ne uspijeva, uz razlog. Razgovor kruga koji je radio sam nastavlja s kopije; drugi prekinuti razgovor pokazuje {t:workspace.state.cut} i nastavlja porukom. Ono što kopija nema ostaje na stranici tjedan dana.

Odabir izvođača vezan je uz koordinatora kojeg ste otvorili. Ima prednost pred odabirom u zadatku. Ostali projekti i razgovori zadržavaju svoje postavke. Razina razmišljanja određuje se zasebno za svaki razgovor čak i kad je model isti. Povijest prikazuje otvorene krugove i posljednjih 30 zatvorenih krugova tog projekta. Zapis o dodjeli uloga izostavlja tekst zadataka i izvještaja.

Dok u krugu ima neposlanih razgovora koji nisu pokrenuti, ispod retka koordinatora stoji gumb {t:workspace.start}. Kad koordinator zatvori krug, krug nestaje sa stranice, a njegovi razgovori stoje uvučeni ispod koordinatora. Radni prostor ih ne zaustavlja, kao ni koordinatora, jer on nakon spajanja još ažurira plan i memoriju, pusha, izdaje i restarta: kad sve završi, upiše to u datoteku kruga, a stranica mu tada, dok miruje, nudi {t:workspace.close}, koje zatvara i njega i razgovore njegova kruga. Nova riječ koju mu pošaljete sa stranice ({t:workspace.push}, objedinjavanje ili poruka) tu ponudu povlači dok ponovno ne javi da je gotov. Zaustavljeni koordinator nastavlja se porukom sa stranice ili u terminalu.

Restart ponovno stvara radni prostor iz njegove Docker Compose definicije, s njegovom najnovijom slikom, a s njim i sve ostalo što ta definicija sadrži. Prekida sve razgovore; one koje vodi radni prostor nastavlja sam, a ostali se nastavljaju porukom ili u terminalu. Zato restart ne ide sam dok neki razgovor radi ili čeka vas, nego vas pita. Poruku da završi dobije samo razgovor koji vodi radni prostor; razgovor otvoren u terminalu dobio bi je tek kad stane, pa ga restart samo čeka. Radni prostor čeka da odgovorite na otvorena pitanja i da agenti dovrše odgovore na vaše poruke. Dok se u radnom prostoru vrti {t:workspace.check} (noćni run) ili {t:workspace.release}, dijalog ih navodi i ne nudi restart, ni prisilni. Run koji se vrti izvan radnog prostora, primjerice noćni na poslužitelju, restart ne prekida. Proces Claude Codea koji je pokrenuo neki razgovor (`claude -p` iz njegove naredbe, pomoćni proces) radni prostor ne vodi kao zaseban razgovor, nego kao posao tog razgovora: dok radi, taj razgovor stoji kao {t:workspace.state.background}, a dijalog restarta navodi njega.

Terminal je ljuska bash vlasnika radnog prostora: vidi iste datoteke, Git, Docker i alate. Svaki projekt ima svoju ljusku u radnom prostoru. Ona živi dok sama ne završi ili dok je ne zatvorite gumbom {t:workspace.terminal.close}; prelazak na drugu stranicu, terminal drugog projekta, zatvaranje preglednika ili prekid veze ostavljaju je da radi, a ikona {t:workspace.terminal.open} vraća vas u nju sa svime što je u međuvremenu ispisala. Ponovno pokretanje radnog prostora završava sve ljuske. Docker Compose u njoj odbija pokrenuti, zaustaviti ili ponovno stvoriti vlastiti projekt radnog prostora, jer bi to napola zaustavilo ljusku koja izvodi naredbu i ostavilo radni prostor ugašen; to izvana radi {t:workspace.restart}. Ono što ljuska ispiše ide kroz Ponistru do preglednika; radni prostor pamti samo zadnja dva megabajta ispisa svake ljuske, u memoriji, za povratak u nju. Boje terminala prate temu sučelja. Na računalu je terminal visok koliko i stranica, a na telefonu tri petine zaslona. Istodobno može biti otvoreno najviše osam terminala.

Datoteke čita i piše sam radni prostor, a Ponistra ih samo prenosi i ne sprema. Svaka putanja vrijedi samo unutar mape projekta: simbolička veza koja vodi van, veza koja ne vodi nikamo i stavka koja nije ni datoteka ni mapa stoje na popisu, ali se ne otvaraju. Preimenuje se, premješta i briše sama stavka, veza, a nikad ono na što pokazuje. Mapa `.git` u korijenu projekta ne prikazuje se i u njoj se ništa ne mijenja. Spremanje zapisuje cijelu datoteku odjednom, s istim dopuštenjima, i samo ako je na disku još ono što je uređivač učitao: razgovor ili druga sesija mogu pisati u isto stablo. Ako se datoteka u međuvremenu promijenila, piše {t:workspace.files.changed} {t:workspace.files.reload} učitava ono što je sada na disku i odbacuje vaše izmjene, a {t:workspace.files.overwrite} zapisuje vaše preko toga. Dok izmjena nije spremljena, a datoteka se na disku promijeni, uređivač zadržava vaš tekst; inače prikazuje novi sadržaj kad ga stranica ponovno pročita. Učitana datoteka pojavljuje se cijela ili nikako, a ona čije ime već postoji u mapi odbija se. Brisanje je trajno: koš Ponistre ga ne čuva, a mapa odlazi sa svime u sebi.

Vrijeme rada radni prostor mjeri sam iz zapisa razgovora koje već čita: svakog razgovora, i onih pokrenutih u terminalu, svaki trenutak koji je razgovor zapisao, poruku, odgovor ili alat. Trenuci jednog projekta, iz svih njegovih razgovora, čine blok rada dok između dva ne prođe više od 15 minuta; blok traje barem 2 minute i broji se na dan kad je počeo, po hrvatskom vremenu. Projekti na kojima se radilo istodobno broje se svaki puno vrijeme, pa {t:workspace.hours.total} dana smije prijeći 24 sata; {t:workspace.hours.wall} je vrijeme u kojemu se radilo na bilo kojem projektu, bez preklapanja. Projekt je mapa u korijenu radnog prostora u kojoj je razgovor počeo, i kad je počeo u njezinoj podmapi; razgovor u samom korijenu broji se pod {t:workspace.general}. Radni prostor svake minute pročita što je u zapisima novo i javi to Ponistri, koja vrijeme drži u svojoj bazi s oznakom dokle je koji zapis pročitan; ono što je jednom zapisano ostaje i kad se zapis razgovora obriše, a ponovno čitanje istog zapisa ništa ne broji dvaput. Stranica se osvježi sama kad stigne novo vrijeme.

Uvjet provjerava radni prostor, svake minute i pri svakoj promjeni koju javlja stranici. Vrijeme je po hrvatskom satu, pa ponovljeni razgovor kreće u isti sat i nakon prelaska na ljetno vrijeme. Ponovljeni razgovor nakon svakog pokretanja čeka sljedeći put, a svako pokretanje novi je razgovor; svaki drugi uvjet pokreće jednom. Obnova tjednog limita, prag petosatnog prozora i crveni noćni run broje se tek od trenutka kad ste uvjet postavili, pa ga ne ispunjava stanje od prije. S više Claude računa prag petosatnog prozora čita račun na kojemu razgovori tada rade, a obnova tjednog limita račun na kojemu su radili kad ste uvjet postavili, pa prelazak na račun kojemu je tjedan počeo kasnije nije obnova. Ako ste postavili {t:workspace.when.pause}, radni prostor zaustavlja razgovore koje je uvjet pokrenuo čim tjedni limit računa na kojemu rade dosegne taj postotak, a ispod kruga piše {t:workspace.paused}; kad je tjedni prozor računa na kojemu razgovori rade ponovno ispod praga, i zato što su prešli na drugi račun, svaki zaustavljeni razgovor dobije poruku da dovrši posao. Razgovor koji ste u međuvremenu zatvorili ostaje zatvoren. Naredba ponovljenog razgovora stoji na dnu njegova zadnjeg razgovora kao {t:workspace.progress.waiting}.

Projekt može i sam pozvati svoj razgovor, bez ikoga na stranici: njegov kod upiše datoteku `<tema>.json` u mapu `.git/ponistra-call` svojeg stabla, s riječima za razgovor kao `text` i, po želji, s modelom kao `model` i računom kao `account`, jednim od vaših Claudeovih računa po njegovoj oznaci. Tema je kratko ime od malih slova, znamenki i crtica, primjerice `run-tests`. Svaka tema projekta ima jedan razgovor. Dok je taj razgovor na stranici, riječi mu stižu kao poruka, i dok radi; nakon što ga zatvorite ili arhivirate, sljedeći poziv pokreće novi razgovor, nazvan po temi, u mapi projekta. Poziv koji navodi račun otada drži svoj razgovor na tom računu, na kojem god računu rade ostali razgovori, dok račun ne uklonite. Poziv razgovoru koji čeka vaš odgovor ili radi u terminalu čeka dok ga razgovor ne može pročitati. Radni prostor briše svaki poziv koji je izvršio. Briše i onaj koji ne može izvršiti te uz njega ostavlja `<tema>.refused` s razlogom: nema riječi, model koji razgovori ne nude ili `account` koji radni prostor ne čuva.

Promjena u radnom prostoru vlasniku šalje i push obavijest: razgovor čeka odluku, krug je spreman, krug je objedinjen, pao je preglednički ili noćni run, a koordinator kruga završio je korak s porukom ili čeka vaš unos. Javlja se i kad tjedni limit pretplate ili limit pojedinog modela prijeđe 80 %, te kad model nakon svog limita počne trošiti kredite, svako jednom po tjednu limita. Razgovor kruga koji je javio da čeka vašu odluku javlja se onim što je javio, a obavijest otvara taj razgovor. Obavijest o razgovoru ili koordinatoru koji čeka odgovor ili dopuštenje nosi gumbe {t:workspace.yes} i {t:workspace.no}, koji odgovaraju kao u razgovoru na stranici, bez otvaranja Ponistre; ako odgovor ne prođe, otvara se stranica Projekti. Koje obavijesti stižu, uređuje se u [Obavijesti](help:account/notifications).

## Ograničenja

- {t:workspace.refused.round_workers_unavailable} Provjerite verziju radnog prostora. Izbornik izvođača prikazuje se kad ga radni prostor podržava.
- {t:workspace.refused.invalid_worker} {t:workspace.refused.invalid_workers} Odaberite pogon i model zajedno. Kod pojedinačnog odabira koordinator mora poslati po jedan unos za svaki zadatak.
- {t:workspace.refused.invalid_engine} {t:workspace.refused.model_unconfirmed} Provjerite prijavu na pogon i popis dostupnih modela.
- {t:workspace.refused.start_failed} {t:workspace.refused.start_interrupted} Prije ponavljanja zadatka provjerite u povijesti kruga koji su zadaci započeli.
- {t:workspace.refused.prompt_failed} Otvorite razgovor izvođača i provjerite što je dovršio prije nego mu opet pošaljete zadatak.

Stranica postoji samo za vlasnika radnog prostora za kod.

- {t:error.not_the_owner} Radni prostor vidi samo korisnik kojemu je dodijeljen.
- {t:error.workspace_not_linked} Instalacija nema token radnog prostora. Administrator instalacije povezuje radni prostor na poslužitelju, kako opisuju upute za instalaciju.
- {t:error.workspace_unreachable} Radni prostor nije pokrenut ili mu je token drukčiji od onoga u instalaciji. Javlja se i nekoliko sekundi tijekom restarta.
- {t:error.workspace_slow} Radni prostor je naredbu primio, ali pod opterećenjem nije odgovorio na vrijeme. Što je s njom bilo, redak naredbe pokaže čim radni prostor to javi; poruka razgovoru i novi razgovor dotad čekaju i predaju se jednom.
- {t:error.no_round} Krug je u međuvremenu zatvoren i obrisan. Stranica se osvježi sama.
- {t:error.round_closed} Koordinator je krug već zatvorio, pa se više ne pokreće ni ne spaja.
- {t:error.round_started} Krug je već krenuo, pa mu se uvjet više ne postavlja.
- {t:error.no_condition} Krug ili razgovor je u međuvremenu krenuo ili mu je uvjet otkazan.
- {t:error.invalid_when} Vrijeme je prošlo ili nema vremenske zone, postotak nije između 1 i 100, ili krug na koji se čeka ne postoji.
- {t:error.no_chat} Razgovor više ne postoji u radnom prostoru.
- {t:error.no_project} Mapa nije projekt radnog prostora.
- {t:error.unknown_folder} Projekt više nije u radnom prostoru. Zatvorite datoteke i otvorite ih iz projekta na popisu.
- {t:error.outside} Putanja kroz simboličku vezu vodi izvan mape projekta; datoteke izvan projekta otvarate u terminalu radnog prostora.
- {t:error.invalid_path} Putanja nije valjana.
- {t:error.not_found} {t:error.file_missing} Datoteka ili mapa je u međuvremenu obrisana ili preimenovana; osvježite popis.
- {t:error.file_exists} U mapi već stoji stavka tog naziva.
- {t:error.invalid_file_name} Naziv nema kose crte i dug je najviše 255 bajtova.
- {t:error.not_permitted} Korisnik pod kojim radi radni prostor ne smije čitati ili pisati tu datoteku ili mapu.
- {t:error.too_large} Tekst je narastao preko 1 MB, pa se ne sprema iz uređivača.
- {t:error.asked} Koordinatoru je već poslana riječ koju još nije uzeo.
- {t:error.not_waiting} Razgovor je u međuvremenu dobio odgovor.
- {t:error.chat_working} Razgovor je usred koraka, a njegov agent ne prima novu poruku dok korak ne završi.
- {t:error.chat_busy} Naredba poput preimenovanja zauzetog razgovora može isteći nakon sat vremena. Vaše poruke ostaju u redu.
- {t:error.no_agent} U radnom prostoru nije instaliran Claude Code, koji vodi razgovore. Radni prostor ga instalira kad se pokrene i pokušava ponovno pri svakom pokretanju dok nedostaje, pa {t:workspace.restart} pokušava ponovno.
- {t:error.not_ended} Proces razgovora nije se zaustavio.
- {t:workspace.refused.not_signed_in} Codex ili Antigravity nije prijavljen u radnom prostoru ili mu prijava nije uspjela, pa razgovor na njemu ne počinje; prijavite ga u postavkama pod {t:settings.engines}.
- {t:workspace.refused.not_installed} Pogon još nije instaliran; radni prostor ga instalira pri prvoj prijavi.
- {t:workspace.refused.not_signing_in} Prijava je u međuvremenu završila ili je radni prostor restartan, pa adresa ili kôd nema kamo; pokrenite prijavu ponovno.
- {t:workspace.refused.invalid_address} Codex prima samo adresu na koju vas je preglednik poslao, `http://127.0.0.1:1455/auth/callback?…`, a Antigravity kôd bez razmaka.
- {t:workspace.refused.timed_out} Od početka prijave u Codex prošlo je više od 15 minuta.
- {t:workspace.refused.not_started} Pogon nije pokrenuo prijavu; što je javio stoji u logu radnog prostora.
- {t:error.too_many_images} Uz poruku idu najviše četiri slike; višak se ne dodaje.
- {t:error.image_type} Slika nije PNG, JPEG, GIF ni WebP.
- {t:error.image_too_large} Slika je i nakon smanjenja veća od 3,75 MB. GIF se ne smanjuje.
- {t:error.image_unread} Preglednik nije mogao smanjiti sliku.
- {t:error.invalid_images} Uz poruku idu samo slike koje ste sami učitali, u dopuštenoj vrsti i veličini.
- {t:error.known_command} Radni prostor je istu naredbu već primio.
- {t:error.invalid_command} Radni prostor ne poznaje tu naredbu.
- {t:error.invalid_session} Naredba ne nosi valjanu oznaku razgovora.
- {t:error.invalid_round} Naredba ne nosi valjanu oznaku kruga.
- {t:error.workspace_busy} Između otvaranja stranice i potvrde nešto je počelo raditi.
- {t:error.restart_running} Prethodni restart još traje.
- {t:error.restart_waiting} Restart već čeka da razgovori završe; pritisnite gumb da ga otkažete ili prisilite.
- {t:error.no_docker} Radni prostor nema pristup Dockeru pa se gumb za restart ne prikazuje; instalacija ga dobiva samo ako je agentu dan Docker.
- {t:error.not_in_docker} Radni prostor nije pokrenut kao Docker kontejner.
- {t:error.not_from_compose} Radni prostor nije pokrenut kroz Docker Compose, pa nema definicije iz koje bi se ponovno stvorio.
- {t:error.compose_moved} Mapa s definicijom radnog prostora premještena je nakon što je pokrenut. Pokrenite ga jednom iz nove mape na računalu na kojem radi, izvan radnog prostora (`docker compose up -d --force-recreate`), a gumb poslije opet radi sam.
- {t:error.restart_failed} Docker Compose nije mogao ponovno stvoriti radni prostor; što je javio stoji u logu radnog prostora, a radni prostor radi dalje kao prije.

Razgovor bez naslova, primjerice onaj u kojemu još nije bilo odgovora, ne stoji na popisu. Limiti svakog pogona su jedne pretplate, one kojom je pogon prijavljen u radnom prostoru, pa ih troše i razgovori izvan njega; stranica pokazuje stanje zadnjeg mjerenja, najviše pet minuta staro. Claude Code taj podatak daje kao probni, pa oblik koji radni prostor ne prepozna javlja kao {t:workspace.limits.unread}, umjesto da pokaže nulu. Ne može li radni prostor pročitati stanje poslužitelja, umjesto vrijednosti stoji {t:workspace.host.unread}. Antigravity Ponistrine alate prima samo kroz program koji radni prostor pokrene uz njega i koji ih prenosi Ponistri; razgovor na njemu do njih dolazi kao i ostali. Antigravity limite vodi po skupini modela: Gemini daje sesiju i tjedan, kao Claude Code, a modeli Claude i GPT koje Antigravity također nudi stoje u jednom retku pod tim imenom, prema punijem od svojih prozora, petosatnog i tjednog, čim je neki od njih korišten.

## Povezano

- [Upis vremena rada](help:agents/hours)
- [Potrošnja tokena](help:agents/spend)
- [Pogoni](help:agents/engines)
- [Memorija agenta](help:agents/memory)
- [Povezivanje vanjskog agenta](help:agents/connecting)
- [Glasovne naredbe](help:start/voice)
- [Obavijesti](help:account/notifications)
- [Okvir aplikacije](help:start/overview)
