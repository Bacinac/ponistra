# Pogoni

Računi pogona koji vode razgovore u Projektima, Claude Code (Anthropic), Codex (OpenAI) i Antigravity (Google), i stoji li potrošnja svakoga u bočnoj traci Projekata.

## Kako se koristi

### Dodavanje pogona

1. Otvorite postavke računa i pod {t:settings.ai} odaberite {t:settings.engines}.
2. Na izborniku {t:workspace.engines.add} desno od naslova odaberite tvrtku pogona. Radni prostor tada pokreće službenu prijavu tog pogona; Codex i Antigravity prvi put se pritom i instaliraju, što potraje minutu ili dvije.
3. Kad se pojavi poveznica {t:workspace.engines.open}, otvorite je, prijavite se i dopustite pristup.
4. Kopirajte ono što prijava na kraju pokaže: Anthropic i Google pokažu kôd, a Codex vas pošalje na adresu koja počinje s `http://127.0.0.1:1455/` i koju preglednik ne otvara, pa kopirajte cijelu adresu iz trake preglednika.
5. Zalijepite kôd ili adresu u polje {t:workspace.engines.address} i pritisnite {t:workspace.engines.finish}. Kad prijava uspije, pogon stoji u popisu pod {t:settings.engines}, s imenom pogona i pretplatom kad je pogon javlja.

Ako se prijava ne pokrene, ispod stoji razlog, a {t:workspace.engines.signIn} je pokreće ponovno. {t:tree.cancel} zatvara prijavu.

### Računi za Claude

Claude Code može raditi na više pretplata, svaka na svom računu, a radni prostor sam bira na kojoj razgovori rade.

Radni prostor provjerava izvore zapisa memorije kroz Claude Code na pretplati dodijeljenoj razgovoru ili na aktivnom računu za Claude. Zasebna provjera prima predloženi zapis, a za izmjenu postojećeg zapisa samo ono što se mijenja, te navedeni izvadak bez pristupa alatima. Za provjeru je potrebna prijava na račun za Claude. Bez nje, ili kad se odgovor provjere ne može pročitati, agent čuje da provjera nije dostupna, a zapis se ne sprema.

1. Pod {t:workspace.accounts} pritisnite {t:workspace.accounts.add}.
2. Upišite {t:workspace.accounts.name}, primjerice ime pretplate, i pritisnite {t:workspace.engines.signIn}.
3. Kad se pojavi {t:workspace.engines.open}, otvorite je u pregledniku prijavljenom na taj račun i dopustite pristup.
4. Zalijepite kôd koji stranica pokaže u {t:workspace.engines.address} i pritisnite {t:workspace.engines.finish}. Račun stoji u popisu.
5. Na izborniku retka ({t:tree.actions}) {t:workspace.accounts.makeStandard} određuje račun na kojemu razgovori rade kad nema razloga za drugi, a {t:workspace.accounts.remove} ga uklanja kad potvrdite pitanje {t:workspace.accounts.removeTitle} Račun tada {t:workspace.accounts.removeWarning} Dok nijedan račun nije dodan, piše {t:workspace.accounts.none} Uz račun stoji {t:workspace.accounts.active} kad razgovori rade na njemu i {t:workspace.accounts.standard} za zadani.

Na kojima računima razgovori smiju raditi, određuje se u bočnoj traci Projekata: ime svakog računa iznad njegovih limita je gumb koji ga isključuje i ponovno uključuje, a limiti isključenog stoje prigušeno. Dok su uključeni svi, izbor je prepušten pravilu; među nekoliko uključenih pravilo bira samo među njima, a jedini uključeni drži sve razgovore na sebi. Zadnji uključeni račun ne može se isključiti.

### Potrošnja u bočnoj traci

1. U popisu pod {t:settings.engines} pronađite pogon.
2. Uključite ili isključite {t:workspace.engines.limits}. Izbor se sprema odmah.

### Zadani modeli

1. Pod {t:workspace.defaults} odaberite {t:workspace.defaults.chat} i {t:workspace.defaults.coordinator} među modelima koje Claude Code nudi. Izbor se sprema odmah.
2. Novi razgovor bez odabranog modela kreće na modelu za razgovore, a koordinator novog kruga na modelu za koordinatore. Isto vrijedi za razgovore kruga kojima koordinator nije zadao model, za zakazane razgovore i za razgovore koje projekt pozove bez modela.

### Zadana razina razmišljanja

1. Pod {t:workspace.defaults.effort} stoji svaki model prijavljenog pogona koji nudi izbor, s razinama razmišljanja koje podržava, pod imenima koja im daje pogon. Odaberite jednu, ili {t:workspace.effort.own} da model radi na razini koju pogon sam odabere. Izbor se sprema odmah.
2. Novi razgovor, koordinator kruga, predani razgovor i razgovor kojemu promijenite model rade na zadanoj razini modela na kojemu rade, osim ako je razgovoru u njegovom prikazu odabrana vlastita razina koju model nudi.

### Osobni favoriti

U [Projektima](help:agents/projects) spremite modele i razine razmišljanja za obje uloge pod jednim nazivom. Pod {t:workspace.favorites} vidite spremljene kombinacije i projekte u kojima su zadane. Za uklanjanje favorita koji koristi projekt otvorite novi krug u tom projektu i pritisnite {t:workspace.unpinProject}. Zatim u postavkama pogona pritisnite gumb za uklanjanje uz naziv favorita. Povijest i izmjerena potrošnja ostaju sačuvane.

## Kako radi

Prijavu čuva sam pogon u radnom prostoru, svojim službenim alatom (`claude auth login`, prijava Codexa, `agy acp --login`); Ponistra prenosi samo kôd ili adresu koju zalijepite i tokene pogona ne drži.

Račun za Claude prijavljuje se tokenom koji `claude setup-token` izda za godinu dana. Prijava teče u zasebnoj privremenoj mapi, pa prijavu vlasnika u radnom prostoru ne dira, a token radni prostor drži samo kod sebe, u datoteci koju čita samo on, i daje ga razgovoru pri pokretanju. I `claude` koji razgovor pokrene u svojoj ljusci, primjerice `claude -p` neke skripte, radi na računu razgovora, a ne na prijavi vlasnika. Ponistra tokene ne vidi.

Kad postoji barem jedan račun, Ponistra po svakom mjerenju odlučuje na kojemu razgovori rade, ovim redom:

1. Jedini račun koji je u bočnoj traci ostao uključen, dok god je jedini; isključeni računi ne ulaze u izbor.
2. Račun koji nije zadani i čiji ostatak tjednog limita do obnove ne bi bio potrošen tempom kojim ga razgovori troše, uz to da petosatni prozor ne dopušta više od jednog prozora potrošnje u pet sati. Takav račun ostaje na redu do obnove svog tjednog limita. Od više takvih ide onaj čiji se tjedni limit prvi obnavlja.
3. Zadani račun.
4. Bilo koji drugi račun koji ima mjesta, prvi onaj koji se prvi obnavlja.

Račun ima mjesta dok mu je tjedni limit ispod 100 % i petosatni prozor ispod 95 %. Zato razgovori prelaze na drugi račun kad je zadani pun ili se petosatni prozor drugog računa približi kraju, a vraćaju se kad se prozor obnovi. Razgovor koji ne radi prelazi odmah, a onaj koji radi nakon svog koraka, nastavljajući isti razgovor. Razgovor koji je limit zaustavio usred posla nastavlja sam čim račun na kojemu radi ima mjesta, i kad je to drugi račun. Kad nijedan račun nema mjesta, razgovori čekaju obnovu. Pun tjedni limit jednog modela, primjerice Fablea, ne puni tjedni limit računa: razgovori na drugim modelima rade dalje na istom računu.

Razgovor koji je projekt pozvao za račun po svojem izboru (Projekti, poziv iz koda projekta) izuzet je iz tog izbora: ostaje na tom računu dok kasniji poziv ne navede drugi ili dok račun ne uklonite, a nakon što ga limit zaustavi, nastavlja kad taj račun opet ima mjesta.

Limite svakog računa radni prostor čita iz odgovora samih razgovora; račun čije je mjerenje staro, aktivni nakon pet minuta, a ostali nakon pola sata, izmjeri jednim kratkim upitom najmanjem modelu. Limit pojedinog modela, primjerice Fablea, javlja se samo u odgovorima tog modela, pa radni prostor čuva zadnji koji je čuo, i preko restarta, do njegova resetiranja.

Zadane modele čuva radni prostor, pa vrijede i za razgovore koje pokrene bez stranice. Model koji krug navede, model izabran u obrascu i model u pozivu projekta imaju prednost. Dok zadani model nije odabran, razgovor dobiva zadani model Claude Codea. Odjeljak stoji tek kad je Claude Code pri ruci i javio svoje modele.

Bočna traka Projekata pokazuje potrošnju svakog prijavljenog pogona kojemu niste isključili {t:workspace.engines.limits}, svaku pod imenom tvrtke i u istom obliku. Pogon koji nije prijavljen u bočnoj traci ne stoji. Izbor vrijedi za vaš račun i stiže na svaku otvorenu stranicu Projekata odmah.

## Ograničenja

- Stranicu ima samo vlasnik radnog prostora.
- Odjava pogona ovdje ne postoji; prijava vrijedi dok je pogon sam ne odbaci.
- {t:workspace.refused.invalid_address} Zalijepljeno nije adresa ni kôd te prijave; prijava ostaje otvorena za novi pokušaj.
- {t:workspace.refused.not_signing_in} Prijava je u međuvremenu završila ili je radni prostor restartan; odaberite pogon ponovno.
- {t:workspace.refused.not_started} Pogon nije dao poveznicu na vrijeme; pokušajte ponovno.
- {t:workspace.refused.timed_out} Prijava je trajala predugo; pokrenite je ponovno.
- {t:workspace.refused.not_installed} Pogon se nije uspio instalirati u radni prostor.
- Kad nijedan pogon nije prijavljen, piše: {t:workspace.engines.none}
- {t:workspace.refused.invalid_name} Naziv računa ima od 1 do 40 znakova u jednom retku.
- {t:workspace.refused.name_taken} Svaki račun ima svoj naziv.
- {t:workspace.refused.code_refused} Stranica računa nije prihvatila kôd, primjerice jer je nepotpun ili iz ranije prijave.
- {t:workspace.refused.not_kept} Prijava nije dala token; pokrenite je ponovno.
- {t:workspace.refused.no_account} i {t:workspace.refused.invalid_account} Račun je u međuvremenu uklonjen.
- Tempo računa poznat je tek kad su razgovori na njemu potrošili barem dva posto tjednog limita; dotad se računa da ga treba trošiti, pa razgovori na njega prijeđu da ga izmjere.

## Povezano

- [Projekti](help:agents/projects)
- [Potrošnja tokena](help:agents/spend)
