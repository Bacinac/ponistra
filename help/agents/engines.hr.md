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

### Potrošnja u bočnoj traci

1. U popisu pod {t:settings.engines} pronađite pogon.
2. Uključite ili isključite {t:workspace.engines.limits}. Izbor se sprema odmah.

## Kako radi

Prijavu čuva sam pogon u radnom prostoru, svojim službenim alatom (`claude auth login`, prijava Codexa, `agy acp --login`); Ponistra prenosi samo kôd ili adresu koju zalijepite i tokene pogona ne drži.

Bočna traka Projekata pokazuje potrošnju svakog prijavljenog pogona kojemu niste isključili {t:workspace.engines.limits}, svaku pod imenom tvrtke i u istom obliku. Pogon koji nije prijavljen u bočnoj traci ne stoji. Izbor vrijedi za vaš račun i stiže na svaku otvorenu stranicu Projekata odmah.

## Ograničenja

- Stranicu ima samo vlasnik radnog prostora.
- Antigravity limite pretplate ne javlja, pa za njega bočna traka nema što pokazati.
- Odjava pogona ovdje ne postoji; prijava vrijedi dok je pogon sam ne odbaci.
- {t:workspace.refused.invalid_address} Zalijepljeno nije adresa ni kôd te prijave; prijava ostaje otvorena za novi pokušaj.
- {t:workspace.refused.not_signing_in} Prijava je u međuvremenu završila ili je radni prostor restartan; odaberite pogon ponovno.
- {t:workspace.refused.not_started} Pogon nije dao poveznicu na vrijeme; pokušajte ponovno.
- {t:workspace.refused.timed_out} Prijava je trajala predugo; pokrenite je ponovno.
- {t:workspace.refused.not_installed} Pogon se nije uspio instalirati u radni prostor.
- Kad nijedan pogon nije prijavljen, piše: {t:workspace.engines.none}

## Povezano

- [Projekti](help:agents/projects)
- [Potrošnja tokena](help:agents/spend)
