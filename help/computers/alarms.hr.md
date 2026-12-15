# Alarmi

Na jednoj su stranici svi kvarovi koji traju, ono što Ponistra nadzire i mjesta na koja javlja.

## Kako se koristi

1. Otvorite [Infru](/computers) i u lijevom stupcu pritisnite {t:computers.alarms}.
2. Pod {t:health.problems} pročitajte što ne radi i od kada. Pritisak na kvar otvara mjesto na kojem je nastao. Uz upozorenje računala ili kvar poslužitelja stoje iste radnje kao na njegovoj stranici, među njima {t:machine.alert.ignore} u {t:tree.actions} (⋯): zanemareni kvar nestaje s popisa i ne javlja se dok ne kaže nešto drugo.
3. Pod {t:computers.alarms.told} uz poslužitelj isključite {t:computers.alarms.server} ili {t:computers.alarms.guest} uz naziv gosta za ono o čemu ne želite obavijest. Gost kojemu je isključeno {t:machine.guest.autostart} ugašen je namjerno: nije kvar i nije na popisu. Vrijedi za sve upravitelje i sprema se odmah.

Ostalo na stranici vidi i postavlja samo administrator.

### Poslužitelji koji nadziru

U tablici {t:computers.watch} svaki poslužitelj ima svoj redak, a stupci su Ponistra i poslužitelji koje može nadzirati. Označite koga nadzire i potvrdite da ste to vi; oznaka se sprema odmah. Adresu drugog poslužitelja Ponistra nađe sama kad su oba u istoj mreži, a inače je pita u prozoru {t:computers.watch.address}. Isti prozor otvara pritisak na adresu uz oznaku. Prije toga treba uključiti Telegram.

### Adrese i poslovi

{t:watches.title} su web adrese i mrežne usluge koje Ponistra provjerava, Cloudflare tuneli čije stanje čita i poslovi koji joj se moraju javiti. {t:watches.new} dodaje novi.

### Telegram

Za kvarove na mobitelu pod {t:alarms.telegram} pritisnite {t:health.offsite.set} i uključite {t:alarms.telegram.send}. Upišite {t:alarms.telegram.token}, koji daje BotFather u Telegramu, i {t:alarms.telegram.chat} (broj, za grupu s minusom, ili javni naziv kanala s @), pritisnite {t:alarms.save} i potvrdite da ste to vi. Zatim pritisnite {t:alarms.telegram.test}; piše {t:alarms.telegram.sent} kad je Telegram primi.

### Vanjski nadzor

Da saznate i kad sama Ponistra stane, pod {t:alarms.monitor} upišite {t:alarms.monitor.url}: adresu provjere iz usluge kao što je healthchecks.io, s očekivanim pozivom svake minute. Prazno polje prestaje pozivati.

## Kako radi

Među kvarovima su oni same instalacije, računala i gostiju, kontejnera, adresa, poslova i poslužitelja bez Ponistra OS-a. Prvi su oni razine {t:computers.severity.critical}. Vidite one o kojima dobivate obavijest: upravitelj kvarove svojih računala, administrator i ostale. Riješeni kvar sam nestane s popisa.

Poslužitelj koji nadzire provjerava svoje ciljeve svake minute i kvar javlja sam, ravno na Telegram, nakon 5 minuta bez odgovora, i kad Ponistra ne radi. Ponistra mu šalje ciljeve i Telegram pri spajanju i nakon svake promjene. Uz svaki cilj piše {t:health.answers}, {t:computers.watch.down} s vremenom ili {t:computers.watch.unchecked}.

### Telegram i vanjski nadzor

Na Telegram idu samo kritični kvarovi: njihov početak, podsjetnik svakih 12 sati i kraj. Od problema same instalacije kritični su disk, sigurnosne kopije i njihovo spremište, arhiviranje, kopija izvan poslužitelja i pričuvna instalacija s adresom para. Kritični su i poslužitelj s Ponistra OS-om koji nije dostupan, gost ili kontejner koji ne radi, kritična upozorenja računala i pisač u mreži lokacije koji se ne javlja pet minuta. Poruka nosi naziv onoga što je u kvaru i opis kvara, ništa iz dokumenata, pošte ni razgovora. Uz {t:alarms.on} piše razgovor u koji poruke idu; na početku je {t:alarms.off}. Token se čuva šifriran i više se ne prikazuje, vide mu se samo zadnja četiri znaka. Poruka koju Telegram ne primi pokušava se ponovno svake minute, najviše jedan dan, a problem {t:health.problem.telegram} javlja se preglednicima.

Adresu vanjskog nadzora Ponistra poziva svake minute samo dok stvarno provjerava kvarove. Stane li ona ili samo provjera, poziv izostane i vanjska usluga to javi. Piše {t:alarms.monitor.called} s vremenom, a prije prvog poziva {t:alarms.monitor.waiting}.

## Ograničenja

- Dok poslužitelj ne radi, ne provjerava ni samoga sebe: o ugašenom poslužitelju javlja samo {t:alarms.monitor} ili drugi poslužitelj s Ponistra OS-om koji nadzire Ponistru.
- {t:alarms.telegram.unsent} Iza toga stoji Telegramov razlog. Kad razgovor nije nađen, botu prvo pošaljite poruku ili ga dodajte u grupu.
- {t:alarms.telegram.lost} Upišite ga ponovno.
- {t:alarms.monitor.failed} Iza toga stoji razlog; adresa mora počinjati s https://.

## Povezano

- [Infra](help:computers/computers)
- [Obavijesti](help:account/notifications)
