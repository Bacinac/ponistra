# Potrošnja tokena

Koliko su tokena potrošili razgovori radnog prostora, po projektu, modelu, krugu, razgovoru, danu i tjednu, uz limite pretplate i trošak AI-ja same Ponistre, te za svaki projekt zašto je potrošnja bila takva i na što je otišla.

## Kako se koristi

1. Na stranici {t:rail.projects} pritisnite {t:workspace.view.spend}, skroz desno u retku s {t:workspace.view.chat} (na telefonu s {t:workspace.view.overview}).
2. Na vrhu stoji zadnji mjesec: {t:workspace.spend.input}, {t:workspace.spend.output}, {t:workspace.spend.cacheRead} i {t:workspace.spend.cacheWrite} u tokenima, {t:workspace.spend.worth} i {t:workspace.spend.api}.
3. Pod {t:workspace.spend.weeks} (stupac {t:workspace.spend.weekOf}) svaki od zadnjih 12 tjedana tjednog prozora ima {t:workspace.spend.worth}, {t:workspace.limits.week} izmjeren na kraju tjedna i za projekte koji su potrošili najviše njihov dio tjednog prozora. Tjedan koji je skočio iznad prosjeka prethodnih ima u stupcu {t:workspace.spend.above} za koliko je iznad i što nosi najveći dio razlike: razgovor, krug ili projekt.
4. Ispod su isti stupci {t:workspace.spend.projects} (stupac {t:workspace.spend.project}), {t:workspace.spend.models} ({t:workspace.spend.model}), {t:workspace.spend.rounds} ({t:workspace.spend.round}) i {t:workspace.spend.chats} ({t:workspace.spend.chat}), svaki redak sa stupcem {t:workspace.spend.week}. Ako zadržite pokazivač na razgovoru, piše njegova oznaka sesije.
5. Pod {t:workspace.hours.days} za svaki dan stoji {t:workspace.spend.turns}, {t:workspace.spend.worth}, {t:workspace.spend.session} i {t:workspace.limits.week} kako su izmjereni toga dana, te {t:workspace.spend.api}.
6. Na dnu, pod {t:workspace.spend.actions}, stoji svaka radnja Ponistre koja je u mjesecu koristila AI, s brojem izvođenja i troškom.
7. Za drugi mjesec odaberite ga u polju {t:workspace.hours.month}.
8. Pritisnite ime projekta pod {t:workspace.spend.projects} ili u zaglavlju {t:workspace.spend.weeks} da otvorite njegovu analizu, a {t:workspace.spend.back} da se vratite.

U analizi projekta:

- {t:workspace.spend.weeks}: za svaki tjedan {t:workspace.spend.worth}, {t:workspace.spend.week}, {t:workspace.spend.median} i {t:workspace.spend.p90} (koliko je konteksta čitao jedan poziv modela), {t:workspace.spend.perPrompt} (koliko je poziva, s pomoćnim agentima, otišlo na jedan vaš upit), {t:workspace.spend.opening} (koliko je pročitao prvi poziv razgovora započetih toga tjedna, medijan) i {t:workspace.spend.chatsCount}.
- {t:workspace.spend.steps} (stupac {t:workspace.spend.step}, s {t:workspace.spend.time}): koliko je stajao svaki korak plana projekta, u dolarima po cijeni API-ja i u vremenu, i {t:workspace.spend.withoutStep} za razgovore koji nisu bili ni na jednom koraku.
- {t:workspace.spend.commits} (stupac {t:workspace.spend.commit}): koliko je stajao svaki od zadnjih 30 commita, od commita prije njega, a na vrhu {t:workspace.spend.uncommitted} od zadnjeg commita do danas.

Dok ništa nije izmjereno, stoji {t:workspace.spend.none}

### Potrošnja po favoritu

U [Projektima](help:agents/projects) uz naziv projekta otvorite {t:workspace.roundHistory}. Potrošnja po favoritu temelji se na ukupnim brojačima pojedine sesije Codexa i na odgovorima Claude Codea. Unos iz predmemorije već je uključen u ulaz. Pod {t:workspace.roleCounts} provjerite broj pokrenutih razgovora. Stupac {t:workspace.tokenTotal} zbraja ulaz i izlaz. Uz {t:workspace.missingCounts} provjerite koliko razgovora nije ušlo u taj zbroj. Oznaka {t:workspace.changedRoles} prati razgovore kojima ste promijenili model ili razinu, a potrošnja ostaje uz početni favorit. Zauzeće konteksta i postotak iskorištene pretplate zasebne su mjere.

## Kako radi

Tokene broji radni prostor iz istih zapisa razgovora iz kojih mjeri [vrijeme rada](help:agents/projects), svake minute: za svaki odgovor modela koliko je pročitao kao novi ulaz, koliko je napisao, koliko je pročitao iz cachea i koliko je u njega upisao. Jedan odgovor Claude Code zapisuje u više redaka s istim brojevima, pa se svaki broji jednom; i odgovor koji je zapis presjekao napola broji se jednom. Pomoćni agenti koje je razgovor pokrenuo broje se pod tim razgovorom. Razgovor koji je u krugu broji se i pod tim krugom, od trenutka kad je u njemu. Ponistra tokene drži u svojoj bazi po satu i modelu, s oznakom dokle je koji zapis pročitan, pa ponovno čitanje ništa ne broji dvaput, a izbrojeno ostaje i kad se zapis razgovora obriše. Prvi put radni prostor pročita sve zapise koje još ima od početka, pa potrošnja stoji i za razgovore od prije.

Pretplata se ne plaća po tokenu, pa {t:workspace.spend.worth} kaže koliko bi isti tokeni stajali po cijenama API-ja u dolarima: upis u cache po 1,25 cijene ulaza, čitanje iz cachea po njegovoj cijeni. Ta težina otprilike prati kako ih broje limiti pretplate, pa je mjerilo za usporedbu, a ne račun. Modeli za koje Ponistra nema cijenu ne ulaze u iznos; iznos tada nosi zvjezdicu, a ispod mjeseca piše koji su to modeli. {t:workspace.spend.week} dijeli iznos retka s onim što je od početka tekućeg tjednog prozora potrošeno i kaže koliki je to otprilike dio tjednog limita.

Tjedni se ravnaju po tjednom prozoru pretplate: tjedan završava kad se prozor obnovio, kako su ga izmjerila mjerenja limita, a bez ijednog mjerenja traje od ponedjeljka do ponedjeljka. Kad Claude Code radi na više računa, tjedni i postoci su zadanog računa, a mjerenja ostalih računa u njih ne ulaze. Dio tjednog prozora za projekt je njegov dio iznosa tjedna pomnožen s izmjerenim postotkom. Tjedan se označi kad je barem 20 % iznad prosjeka do četiri prethodna tjedna u kojima je bilo potrošnje, a takvih mora biti barem dva. Kao uzrok stoji razgovor kad nosi barem pola razlike, inače krug kad nosi barem pola, inače projekt koji nosi najviše.

Za analizu radni prostor uz tokene broji i oblik potrošnje: koliko je konteksta čitao svaki poziv (u razredima koji rastu za četvrtinu udvostručenja, pa su medijan i p90 točni na desetak posto), koliko ste upita sami upisali u sat i koliko je pročitao prvi poziv razgovora. Prvi put nakon nadogradnje radni prostor zato još jednom pročita sve zapise koje ima od početka i izbroji njihove tokene iznova, umjesto onoga što je za njih izbrojio prije. Svaki sat ostaje pod krugom pod kojim je bio. Razgovor koji je otvorio skill `nastavi` upiše se na ploču plana svog projekta u redak `sessions/<ime>` s krugom i koracima na kojima radi. Ponistra ga u tom retku nađe po imenu sesije i krugu i zapamti korake, pa veza ostaje i kad se redak na kraju kruga obriše. Razgovor na nekoliko koraka dijeli svoj iznos i vrijeme na njih jednako. Vrijeme koraka je vrijeme rada njegovih razgovora, a vrijeme commita vrijeme rada na projektu između dva commita, kako ga broji [vrijeme rada](help:agents/projects). Commite radni prostor čita iz git povijesti svakog projekta, samo s glavne linije grane na kojoj stoji mapa projekta.

Limite radni prostor javlja Ponistri pri svakoj promjeni petosatnog ili tjednog prozora, a Ponistra svako mjerenje čuva; za dan stoji najviši izmjereni petosatni prozor i zadnje izmjereni tjedni. {t:workspace.spend.api} i {t:workspace.spend.actions} su ono što je Ponistra sama platila svojim ključem za AI, iz troška svake radnje. Razgovora stoji najviše 50, onih s najvećim iznosom. Stranica se osvježi sama kad stignu novi tokeni ili novo mjerenje.

## Ograničenja

Stranicu vidi samo vlasnik radnog prostora ({t:error.not_the_owner}). Broje se samo razgovori čiji su zapisi u radnom prostoru, oni pokrenuti na stranici i oni pokrenuti u njegovu terminalu; razgovori iste pretplate na drugim računalima troše limite, ali ovdje ne stoje. Tokeni razgovora čiji je zapis obrisan prije nego što ga je radni prostor pročitao nisu izbrojeni. Dani su po hrvatskom vremenu. Bez ploče `Plan <ime projekta>` analiza ne pokazuje korake, samo commite i vrijeme. Ako sesija usred kruga dobije novo ime, zadrži korake s imenom pod kojim je prvi put nađena; razgovor koji nikad nije nađen stoji pod {t:workspace.spend.withoutStep}. Razgovori izvan zapisa radnog prostora nisu ni u tjednima, pa je dio tjednog prozora gornja procjena. Zapisi obrisani prije nadogradnje zadržavaju svoje tokene, ali bez oblika potrošnje.

## Povezano

- [Projekti](help:agents/projects)
- [Upis vremena rada](help:agents/hours)
