# Pričuva gosta

Pričuva gosta drži njegovu zaustavljenu kopiju na drugom poslužitelju, staru najviše jedan interval, koja se diže kad gostov poslužitelj utihne.

## Kako se koristi

### Spajanje poslužitelja koji čuva kopije

1. U Ponistri se ništa ne spaja unaprijed: {t:machine.standby.edit} pod {t:machine.standby.target} nudi ostale poslužitelje kojima upravljate i koji su povezani s Ponistrom, a izabrani spaja pri spremanju.
2. Na stranici {t:machine.page.guests} poslužitelja, {t:machine.standby.targets} navodi spojene poslužitelje, u Ponistri njihovim imenom s poveznicom na njihovu stranicu, kada je koji spojen ({t:machine.standby.joined}) i goste čija je pričuvna kopija na njemu. {t:machine.standby.addTarget} spaja još jedan.
3. Na vlastitoj stranici poslužitelja, bez Ponistre, {t:machine.standby.addTarget} traži {t:machine.transfer.tokenGiven}: napravite ga na drugom poslužitelju s {t:machine.transfer.receive}. Dok nijedan poslužitelj nije spojen, token traži i sam {t:machine.standby.edit}.
4. {t:machine.standby.removeTarget} zaboravlja poslužitelj; onemogućeno je dok je na njemu pričuvna kopija nekog gosta. Ako se uklonjeni poslužitelj nije javio, redak „{t:machine.standby.trustLeft}” navodi povjerenje koje još drži.

### Postavljanje

1. Na stranici gosta otvorite {t:machine.backup}. Pod {t:machine.standby} pritisnite {t:machine.standby.edit}.
2. Odaberite {t:machine.standby.target}, koliko se često kopira ({t:machine.standby.interval}, od `1m` do `59m` ili od `1h` do `24h`) i kako se kopija diže ({t:machine.standby.start}: {t:machine.standby.start.auto} ili {t:machine.standby.start.manual}) te kako se gost vraća s kopije koja je radila ({t:machine.standby.comeback}: {t:machine.standby.start.auto} ili {t:machine.standby.start.manual}).
3. Pritisnite {t:machine.backup.save}. {t:machine.standby.remove} zaustavlja kopiranje; kopija ostaje na drugom poslužitelju kao njegov gost.

### Praćenje

1. Odjeljak pokazuje kad je napravljena {t:machine.standby.last} i gdje je {t:machine.standby.copy}: {t:machine.standby.copy.stopped}, {t:machine.standby.copy.runs}, {t:machine.standby.copy.ran} ili {t:machine.standby.copy.none}.
2. Gost kojeg poslužitelj drži zaustavljenim jer mu kopija radi ili je radila označen je kao zadržan, s razlogom kad pokazivač stane iznad i pod {t:machine.standby.heldWhy}; onaj čijom kopijom sada upravlja drugo računalo nosi {t:computers.copies.ledAway} i ime tog računala u oblačiću.
3. Poslužitelj koji drži kopije navodi ih na stranici {t:machine.page.guests} pod {t:machine.standby.copies}: {t:machine.standby.source}, {t:machine.standby.age} kopije i {t:machine.standby.sourceState}, {t:machine.standby.answers} ili {t:machine.standby.silent}.

### Povratak gosta s kopije

1. Na stranici poslužitelja s kojeg je gost došao otvorite gosta i njegovu pričuvu. Dok kopija radi ili je radila, uz {t:machine.standby.remove} stoji {t:machine.standby.return}.
2. Pritisnite ga. Potvrda nosi naziv gosta i upozorava: {t:machine.standby.returnText}
3. Potvrdite s {t:machine.standby.return}. Zadaci poslužitelja pokazuju kako teče; odbijanje stoji crveno u odjeljku.

### Ručno pokretanje kopije

1. Na stranici poslužitelja koji drži kopiju otvorite {t:machine.page.guests}.
2. Pod {t:machine.standby.copies} pritisnite {t:machine.standby.startCopy} uz kopiju. Gumb je onemogućen, s razlogom uz njega, dok izvor još odgovara ili je poslužitelj ograđen.

## Kako radi

Svaki interval gostov poslužitelj snima gosta i njegove diskove i šalje ono što se promijenilo od zadnje snimke. Kopija zadržava identitet gosta, i MAC adrese, pa preuzima i gostove adrese. Zaustavljena je i ne pokreće se sa svojim poslužiteljem.

Kopija s načinom {t:machine.standby.start.auto} sama se pokreće samo na aktivnoj strani para usmjernika, kad joj izvor šuti 30 sekundi. Kopija s načinom {t:machine.standby.start.manual} čeka {t:machine.standby.startCopy}. Kad je kopija jednom radila, gostov poslužitelj po povratku drži gosta zaustavljenim, pa nikad ne rade oba odjednom; kopija je od tada gost.

Povratak prenosi kopiju natrag preko gosta na njegovu poslužitelju: kopija koja radi prenosi se jednom dok radi, zaustavlja se i prenosi još jednom, a gost se ovdje pokreće ako je kopija radila. Ništa se od dvoga ne spaja, pa nestaje ono što je gost ovdje zapisao nakon pokretanja kopije. Kopija je zatim opet zaustavljena kopija, a kopiranje se nastavlja.

Uz {t:machine.standby.comeback} {t:machine.standby.start.auto} gost se vraća sam, istim povratkom, kad njegov poslužitelj 10 minuta neprekidno vidi da kopija radi i nije zadržan. Dok u Ponistri traje sastanak, ona zadržava svaki poslužitelj povezan s njom, pa se tijekom razgovora ni gost ni mreža ne vraćaju. Neuspjeli samostalni povratak ponovno pokreće kopiju i pokušava se opet za sat vremena. Uz {t:machine.standby.start.manual} gost čeka {t:machine.standby.return}.

## Ograničenja

- Ponistra nudi samo poslužitelje kojima upravljate i koji su s njom povezani; svaki drugi spaja se na vlastitoj stranici poslužitelja, njegovim tokenom.
- Poslužitelj mora dosegnuti Incus drugoga na vratima 8443.
- Drugi poslužitelj treba mreže koje gost koristi; disk s uređaja poslužitelja ne može se kopirati.
- {t:machine.standby.startCopy} postoji samo na vlastitoj stranici poslužitelja, nikad kroz Ponistru.
- Gost se ne vraća dok radi na svom poslužitelju, s kopije koja nikad nije radila ni kad drugi poslužitelj kopiju više nema. Radni prostor vraća se samo nalogom svog vlasnika.
- Na starijem Ponistra OS-u povratak se odbija porukom: {t:machine.standby.returnOutdated}
- Na starijem Ponistra OS-u {t:machine.standby.comeback} se ne može mijenjati: {t:machine.standby.comebackOutdated}
- Zaustavljena kopija ne vraća se sama.

## Povezano

- [Stranica gosta](help:computers/machine-guest)
- [Kopije](help:computers/machine-backups)
