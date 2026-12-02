# Razgovori

Razgovori su kratke poruke među korisnicima instalacije: s jednim kolegom, u skupini ili u razgovoru sastanka.

## Kako se koristi

### Novi razgovor

1. Otvorite [razgovore](/chat) na traci s lijeve strane i pritisnite {t:chat.new}.
2. U polju {t:chat.people} odaberite kolege, ponuđene po imenu čim kliknete u polje, ili upišite njihova imena.
3. Za skupinu po želji upišite {t:chat.groupTitle}.
4. Pritisnite {t:chat.start}. Razgovor se otvara.

### Popis razgovora

1. U lijevom stupcu, pod {t:chat.conversations}, razgovori su složeni po zadnjoj poruci, a uz svaki stoji ta poruka i broj nepročitanih.
2. Razgovor u kojem je sastanak u tijeku stoji na vrhu s oznakom {t:chat.inCall}, i razgovor sastanka bez ijedne poruke. Tako u sastanak koji ste pokrenuli na jednom uređaju ulazite i s drugog: otvorite razgovor i pritisnite {t:meeting.join}.
3. Ispod popisa poveznica vodi na kontakte.

### Razgovor

- {t:meeting.now} u razgovoru otvara sastanak za taj razgovor i zvoni svima u njemu. U razgovoru sastanka, i u svakom razgovoru dok je sastanak u njemu u tijeku, na tom je mjestu {t:meeting.join}.
- {t:meeting.now} u kanalu otvara sastanak bez zvonjenja i objavljuje poruku {t:chat.meetingOpened} s gumbom {t:meeting.join}; tko se pridruži, postaje član kanala.
- Uz izravni razgovor točka i {t:chat.online} pokazuju da kolega ima otvorenu Ponistru, a u skupini zaglavlje kaže koliko ih je na mreži.
- {t:meeting.now} u zaglavlju stranice otvara novi sastanak bez razgovora.
- U izborniku skupine ili razgovora sastanka su {t:invite.add}, {t:tree.rename} (samo za skupinu, u prozoru {t:chat.renameGroup}) i {t:chat.leave}. Isti izbornik otvara se desnim klikom na razgovor u popisu, a za kanal koji smijete ukloniti nudi i {t:channel.remove}.
- Za više razgovora odjednom dugo pritisnite razgovor u popisu ili ga pritisnite uz {k:Mod}, pa dodirom ili klikom dodajte ostale. Traka odabira nudi {t:chat.markRead} i {t:chat.leave}; razgovor jedan na jedan ne može se napustiti.

## Kako radi

Razgovor između dvoje uvijek je jedan: novi razgovor s istim kolegom otvara onaj koji već imate. Razgovor s više kolega je skupina. Svaki sastanak ima svoj razgovor, koji ostaje i nakon sastanka; u njemu pišu i gosti sastanka.

Kad napustite razgovor, njegove poruke više ne vidite, a netko vas može ponovno dodati. Kad ga napusti posljednji član, razgovor nestaje, osim ako su mu poruke u roku čuvanja koji je postavio administrator. Razgovor sastanka čija se snimka još sprema nestaje tek kad je snimka spremljena u mapu onoga tko ju je pokrenuo. Razgovor između dvoje ne napušta se i ne dobiva nove članove.

Na širokom zaslonu stranica se otvara na razgovoru u kojem ste zadnji put bili. Dok nemate nijednog razgovora, popis to kaže, a razgovor bez poruka piše {t:chat.empty}

Za stalne teme i timove postoje [kanali](help:chat/channels), koji se ponašaju drukčije: otvoreni kanal ostaje i kad ga svi napuste, a javljaju se samo spominjanja i odgovori u nitima koje pratite.

## Ograničenja

- Razgovaraju samo korisnici instalacije i gosti sastanka; osobe izvan instalacije ne mogu se dodati u razgovor.

## Povezano

- [Kanali](help:chat/channels)
- [Poruke u razgovoru](help:chat/messages)
- [Reakcije](help:chat/reactions)
- [Sastanci](help:meetings/overview)
