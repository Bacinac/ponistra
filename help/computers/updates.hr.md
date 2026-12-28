# Ažuriranja Ponistra OS-a

Ponistra OS ažurira računalo kao cijelu sliku: nova se priprema u pozadini i primjenjuje pri sljedećem ponovnom pokretanju, a prethodna ostaje za povratak.

## Kako se koristi

### Ažuriranje

1. Na stranici računala otvorite {t:machine.page.system}. Pod {t:machine.image} stoje {t:machine.os} s izdanjem ({t:machine.variant.base}, {t:machine.variant.server} ili {t:machine.variant.desktop}), {t:machine.kernel}, {t:machine.agent} i ono što računalo prati ({t:machine.image.follows}).
2. {t:machine.image.deployments} navodi slike na računalu, svaku sa stanjem: {t:machine.image.booted}, {t:machine.image.staged}, {t:machine.image.available} ili {t:machine.image.previous}. Slika zadržana namjerno označena je s {t:machine.image.pinned}.
3. Pritisnite {t:machine.image.check}. Kad nađe noviju sliku, {t:machine.image.update} je priprema.
4. Ponovno pokrenite računalo kad vam odgovara. Pokreće se pripremljena slika.
5. Dok radnja traje, njezin redak pokazuje {t:machine.image.job.check}, {t:machine.image.job.update}, {t:machine.image.job.rollback}, {t:machine.image.job.channel} ili {t:machine.image.job.role} s početkom i krajem.

### Povratak

1. Pritisnite {t:machine.image.rollback}. Stranica kaže: {t:machine.image.rollbackQueued}
2. Ponovno pokrenite računalo.

### Kanal

1. Pod {t:machine.channel} piše {t:machine.channel.stable}, {t:machine.channel.test} ili {t:machine.channel.pinned}.
2. Pritisnite {t:machine.channel.toTest} ili {t:machine.channel.toStable}. Uz {t:machine.channel.pinned} nude se oba, osim ako je slika prikovana sažetkom. Slika tog kanala priprema se za sljedeće ponovno pokretanje.

### Uloga

1. Pod {t:machine.role} piše {t:machine.role.name.server} ili {t:machine.role.name.workstation}.
2. Pritisnite {t:machine.role.toWorkstation} ili {t:machine.role.toServer}. Za radnu stanicu: {t:machine.role.workstationText} Za poslužitelj: {t:machine.role.serverText}
3. Za radnu stanicu upišite {t:machine.role.ponistraUrl} koju otvara i pritisnite {t:machine.role.stage}.
4. Ponovno pokrenite računalo.

## Kako radi

Računalo samo traži novu sliku svog kanala i priprema je, ali se zbog nje nikad ne pokreće ponovno: primjenjuje je sljedeće ponovno pokretanje, tko god ga učinio. Kanal {t:machine.channel.stable} dobiva sliku najmanje 7 dana nakon izlaska, kanal {t:machine.channel.test} svaku sliku čim prođe probu pokretanja.

Prvo pokretanje nove slike je proba. Ako njezine provjere zdravlja padnu, računalo se ponovno pokreće, a nakon tri neuspjela pokretanja samo se vraća na prethodnu sliku i tu sliku više nikad ne priprema. Proba i njezin ishod su u zadacima i upozorenjima računala.

Automatsko i ručno ažuriranje uzimaju samo sliku izrađenu nakon pripremljene, odnosno nakon pokrenute kad ništa nije pripremljeno, pa noćna izrada nikad ne preteče izdanje izrađeno nakon nje. Novija slika kanala zamjenjuje pripremljenu; odabrani povratak ostaje na snazi do sljedećeg pokretanja. Noćna izrada vidi se kao verzija izdanja s još jednim brojem, koji broji noćne izrade tog izdanja.

Ažuriranje mijenja samo sustav. Gosti, podaci, računi i postavke ostaju kakvi jesu.

## Ograničenja

- Istovremeno radi samo jedna radnja sa slikom; gumbi čekaju dok jedna traje.
- {t:machine.image.update} ostaje siv dok provjera ne nađe noviju sliku.
- Na usmjerniku koji drži adrese svog para, dok ih drugi usmjernik ne bi preuzeo, razlog stoji crveno ispod gumba, jer svako ponovno pokretanje primjenjuje ono što je pripremljeno. Ažuriranje, povratak, kanal i uloga tada najprije pitaju, s razlogom i posljedicom, a sliku pripremaju tek nakon potvrde. {t:machine.image.check} ne pita ništa.
- Računalo s prikovanom slikom ({t:machine.channel.pinned}) prati jednu inačicu i nema kanal za promjenu.
- Stroj koji još drži goste ili volumene ne može postati radna stanica.

## Povezano

- [Oporavak](help:computers/recovery)
- [Ponistra OS](help:computers/ponistra-os)
- [Sustav računala](help:computers/machine-system)
