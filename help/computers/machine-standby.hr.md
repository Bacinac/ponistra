# Pričuva gosta

Pričuva gosta drži njegovu zaustavljenu kopiju na drugom poslužitelju, staru najviše jedan interval, koja se diže kad gostov poslužitelj utihne.

## Kako se koristi

### Postavljanje

1. Na stranici gosta otvorite {t:machine.backup}. Pod {t:machine.standby} pritisnite {t:machine.standby.edit}.
2. Odaberite {t:machine.standby.target}, koliko se često kopira ({t:machine.standby.interval}, od `1m` do `59m` ili od `1h` do `24h`) i kako se kopija diže ({t:machine.standby.start}: {t:machine.standby.start.auto} ili {t:machine.standby.start.manual}).
3. Pritisnite {t:machine.backup.save}. {t:machine.standby.remove} zaustavlja kopiranje; kopija ostaje na drugom poslužitelju kao njegov gost.

### Praćenje

1. Odjeljak pokazuje kad je napravljena {t:machine.standby.last} i gdje je {t:machine.standby.copy}: {t:machine.standby.copy.stopped}, {t:machine.standby.copy.runs}, {t:machine.standby.copy.ran} ili {t:machine.standby.copy.none}.
2. Gost kojeg poslužitelj drži zaustavljenim jer mu kopija radi ili je radila označen je kao zadržan, s razlogom kad pokazivač stane iznad i pod {t:machine.standby.heldWhy}.
3. Poslužitelj koji drži kopije navodi ih na stranici {t:machine.page.guests} pod {t:machine.standby.copies}: {t:machine.standby.source}, {t:machine.standby.age} kopije i {t:machine.standby.sourceState}, {t:machine.standby.answers} ili {t:machine.standby.silent}.

### Ručno pokretanje kopije

1. Na stranici poslužitelja koji drži kopiju otvorite {t:machine.page.guests}.
2. Pod {t:machine.standby.copies} pritisnite {t:machine.standby.startCopy} uz kopiju. Gumb je onemogućen, s razlogom uz njega, dok izvor još odgovara ili je poslužitelj ograđen.

## Kako radi

Svaki interval gostov poslužitelj snima gosta i njegove diskove i šalje ono što se promijenilo od zadnje snimke. Kopija zadržava identitet gosta, i MAC adrese, pa preuzima i gostove adrese. Zaustavljena je i ne pokreće se sa svojim poslužiteljem.

Kopija s načinom {t:machine.standby.start.auto} sama se pokreće samo na aktivnoj strani para usmjernika, kad joj izvor šuti 30 sekundi. Kopija s načinom {t:machine.standby.start.manual} čeka {t:machine.standby.startCopy}. Kad je kopija jednom radila, gostov poslužitelj po povratku drži gosta zaustavljenim, pa nikad ne rade oba odjednom; kopija je od tada gost.

## Ograničenja

- Drugi poslužitelj mora biti na popisu {t:machine.standby.target}, koji drži poslužitelje s kojima je ovaj spojen za kopije.
- Drugi poslužitelj treba mreže koje gost koristi; disk s uređaja poslužitelja ne može se kopirati.
- {t:machine.standby.startCopy} postoji samo na vlastitoj stranici poslužitelja, nikad kroz Ponistru.

## Povezano

- [Stranica gosta](help:computers/machine-guest)
- [Kopije](help:computers/machine-backups)
