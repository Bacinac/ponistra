# Ponistra OS

Ponistra OS je operacijski sustav uredskih poslužitelja i računala na kojima ljudi rade te tlo na kojem stoji uredska Ponistra. Svako računalo s njim vodi se iz modula {t:rail.computers}.

## Kako se koristi

### Izdanja

- Poslužitelj nosi Ponistru i ostale goste ureda: radne prostore s Windowsima i Linuxom, aplikacije i usluge. Na svojim diskovima drži podatke ureda, kopira ih na drugo mjesto i nema vlastiti zaslon.
- Radna stanica je stolno računalo, laptop ili zaslon osjetljiv na dodir koji otvara Ponistru osobi prijavljenoj na njemu, uz programsku traku s drugim aplikacijama, njegove datoteke u Ponistri, ispis i dijeljenje zaslona. Ne drži ništa svoje: sadržaj živi u Ponistri.

### Kako doći do računala

1. Instalirajte računalo s instalacijskog sticka Ponistra OS-a, koji pita koje izdanje instalirati, ili odgovor čita iz postavki na sticku i ne pita ništa.
2. Računalo se spaja na Ponistru jednokratnim kodom i zatim stoji u modulu {t:rail.computers}.
3. Njegova stranica otvara se iz modula {t:rail.computers} ili na `https://` i imenu računala, i dok Ponistra nije dostupna.

### Obrazac instalera

Obrazac pita samo ono na što `install.conf` na sticku nije odgovorio; odgovori sa sticka već su uzeti.

- Namjena: poslužitelj nema zaslon i vodi se s drugog uređaja; radna stanica prikazuje Ponistru na cijelom zaslonu ljudima u uredu.
- Adresa Ponistre vašeg ureda: pita se samo za radnu stanicu, koja je otvara pri svakom pokretanju, na primjer `https://ponistra.example.com`.
- Lozinka računa admin: prijavljuje na vlastitu stranicu računala, `https://` i ime računala, kad Ponistra nije dostupna.
- Disk za Ponistra OS: uz svaki disk stoje model, serijski broj, veličina, što sadrži i slobodni prostor. Obriši disk briše sve na njemu; Instaliraj u slobodni prostor zadržava sadržaj diska.
- Mreža: statička adresa piše se kao `192.0.2.20/24 gateway 192.0.2.1 dns 1.1.1.1`.
- SSH ključ administratora: pita se samo za poslužitelj; njime se prijavljuje kao root i otključava disk preko SSH-a kad TPM odbije. Jedan ključ po retku ili adresa poput `https://github.com/<ime>.keys`. Bez ključa disk se otključava samo na zaslonu računala.
- Lozinka diska: pita se samo kad računalo nema TPM 2.0 koji bi čuvao ključ diska. Disk je tada traži pri svakom pokretanju, na svom zaslonu, a na poslužitelju i preko SSH-a na portu 2222 s ključem administratora. Izgubi li se, disk otvara ključ za oporavak. TPM se prije instalacije može uključiti u postavkama firmvera (TPM, Intel PTT ili AMD fTPM).
- Ključ za oporavak: prikazuje se jednom, na kraju, s gumbom za kopiranje. Zapišite ga ili fotografirajte i čuvajte odvojeno od računala: otključava disk kad to TPM ne učini. Računalo ga čuva, dostupnog samo administratoru, dok se ne upiše u Ponistru, koja ga tada čuva za upravitelja računala.
- Isključi i Ponovno pokreni završavaju instalaciju: prije ponovnog uključivanja isključenog računala izvadite USB memoriju; ponovno pokretanje kreće s diska.

## Kako radi

### Uvijek dostupno

Poslužitelj pri pokretanju ne čeka ništa osim sistemskog diska, a zaglavljeni se sam ponovno pokreće. Kvar se javlja glasno, upozorenjem ili otkucajem koji utihne, nikad računalom koje čeka na upit.

### Ažurira se cijelo, vraća se cijelo

Novi sustav priprema se u pozadini i primjenjuje pri sljedećem ponovnom pokretanju, koje birate vi. Pokretanje koje ne prođe provjeru samo se vraća na prethodni sustav. Kanal {t:machine.channel.stable} uzima sustave stare barem 7 dana, kanal {t:machine.channel.test} najnovije koji su prošli probu pokretanja.

### Šifrirano

Disk je šifriran, a pri pokretanju ga otvara sigurnosni čip računala; Secure Boot provjerava što se pokreće. Ključ za oporavak diska čuva se u Ponistri.

### Podaci kopirani na drugo mjesto

Poslužitelj drži snimke svojih podataka i kopira goste i podatke u spremište za sigurnosne kopije po vašem izboru, a gost može imati toplu kopiju na drugom poslužitelju koja preuzima kad prvi utihne i sama mu vraća gosta kad se taj poslužitelj ustabili, nikad dok traje sastanak.

Svaki tjedan poslužitelj pokrene zadnju kopiju gosta kao privremenog gosta, provjeri da se podiže i ukloni ga, pa se kopija koja se ne bi dala vratiti otkrije prije nego što zatreba.

### Nestanak struje

Poslužitelj na UPS-u na vrijeme zaustavi goste kad se baterija prazni, zatim zada UPS-u da mu isključi napajanje i ponovno ga uključi kad se struja vrati, pa se poslužitelj i gosti sami ponovno pokrenu.

### Vodi se iz Ponistre

Računalo drži jednu odlaznu vezu prema Ponistri, pa radi i iza usmjernika bez vlastite adrese. Na njega se prijavljuju računi Ponistre, a Ponistra odlučuje tko smije što.

### Mreža lokacije

Poslužitelj može biti usmjernik lokacije, s njezinim adresama, imenima, VLAN-ovima, vezom na internet, objavljenim uslugama i drugim usmjernikom koji preuzima, sve upisano jednom u Ponistri.

### Bez Ponistre

Slika sustava Ponistra OS sadrži vlastitu stranicu računala i zaslon za prijavu na radnu stanicu. Obje su stranice izrađene iz iste inačice Ponistre i ažuriraju se s operacijskim sustavom. Stranica koju otvorite iz modula {t:rail.computers} ažurira se s Ponistrom.

Bez Ponistre poslužitelj radi dalje s onim što je zadnje imao, gostima, sigurnosnim kopijama i mrežom lokacije, a na njegovu stranicu prijavljuje se lokalni račun. Radna stanica zadržava svoje postavke i programsku traku koju je zadnju dobila.

## Ograničenja

- Ponistra OS se ne nudi bez Ponistre.
- Nije puna radna površina s trgovinom aplikacija: radna stanica otvara Ponistru, preglednik i prečace na svojoj programskoj traci, koje zadaje ured, a svaka ih osoba može složiti po svom.
- Poslužitelj ne vozi vlastiti Docker ni grafiku; Docker radi unutar gosta.

## Povezano

- [Infra](help:computers/computers)
- [Stranica računala](help:computers/machine)
- [Radna stanica](help:computers/workstation)
