# Pričuvna instalacija

Druga instalacija na drugom poslužitelju neprestano prati bazu i datoteke glavne, pa sama preuzima rad kad se poslužitelj glavne gasi ili ponovno pokreće te, kad par ima svjedoke, i kad glavna nestane bez najave; bez svjedoka administrator je jednom naredbom pokreće umjesto glavne koja je propala.

## Kako se koristi

### Postavljanje

1. Na glavnom poslužitelju, u direktoriju instalacije, pokrenite `./ponistra pair <adresa pričuve>` s adresom na kojoj glavni poslužitelj doseže pričuvni.
2. Na pitanje o adresi para upišite slobodnu IPv4 adresu lokalne mreže u kojoj stoje oba poslužitelja ili ostavite prazno ako paru ne treba. Portove proslijeđene na usmjerivaču i lokalni proxy usmjerite na tu adresu umjesto na vlastitu adresu glavnog poslužitelja.
3. Na pitanje o svjedocima upišite IPv4 adrese uređaja te mreže koji odgovaraju kad god ona radi, primjerice njezinih preklopnika i usmjerivača, jedan ili tri, ili ostavite prazno ako pričuva smije preuzeti samo na naredbu čovjeka.
4. Na pitanje o domu para upišite adresu poslužitelja na kojem glavna treba raditi dok su oba u redu, kako ga drugi poslužitelj doseže, ili `none`.
5. Na pričuvnom poslužitelju otvorite prazan direktorij i u njega kopirajte datoteku `.env` i naredbu `ponistra` glavne instalacije.
6. Pokrenite `sh ponistra standby <adresa glavne>` s adresom na kojoj pričuvni poslužitelj doseže glavni.
7. Na pitanje kamo domena pokazuje nakon preuzimanja upišite adresu `<id>.cfargotunnel.com` Cloudflareova tunela pričuvnog poslužitelja ili ostavite prazno ako TLS završava na pričuvi ili imena preusmjeravate sami.
8. Na stranici {t:health.title} glavne instalacije, pod {t:health.standby}, provjerite da se pričuva javlja i da uz {t:health.standby.takeover} piše {t:health.standby.takeover.yes}.

### Ponovno pokretanje poslužitelja

1. Ponovno pokrenite ili ugasite poslužitelj glavne kao i inače. Ponistra prije toga prelazi na drugi poslužitelj i nema je desetak sekundi.
2. Drugi poslužitelj ponovno pokrenite tek kad prvi opet prati. Dok ne prati, na prvoj stranici [Infre](help:computers/computers) piše zašto, a na pitanje prije ponovnog pokretanja stoji {t:computers.restart.alone}
3. Želite li prijeći na drugi poslužitelj bez gašenja, na glavnom pokrenite `./ponistra handover`.
4. Dom para mijenjate naredbom `./ponistra home <adresa>` na glavnoj, a `./ponistra home none` ga uklanja.

### Preuzimanje nakon kvara

Kad par ima svjedoke, pričuva preuzima sama i opet prima upise oko 40 sekundi nakon što glavna nestane. Kad ih nema ili kad je uz {t:health.standby.takeover} pisalo {t:health.standby.takeover.no}:

1. Ako se glavnom poslužitelju još može pristupiti, zaustavite ga.
2. Na pričuvnom poslužitelju pokrenite `./ponistra promote`.
3. Imena koja naredba ispiše na kraju preusmjerite na pričuvni poslužitelj sami.

### Povratak

1. Kad se stari glavni poslužitelj vrati i doseže novu glavnu, sam postaje njezina pričuva. Pod {t:health.standby} na novoj glavnoj {t:health.standby.rejoined} daje trenutak.
2. Ima li upise korisnika kojih nova glavna nema, umjesto toga čeka, a pod {t:health.standby} stoji {t:health.standby.rejoin.held} s mapom. Pogledajte što je sačuvala, pa na njemu pokrenite `./ponistra standby <adresa nove glavne>`.
3. Ako pita kamo domena pokazuje nakon preuzimanja, odgovorite za ovaj poslužitelj, kao pri postavljanju pričuve.
4. Kad par ima dom, glavna se u njega vraća sama. Inače, želite li izvorne uloge natrag, na novoj glavnoj pokrenite `./ponistra handover`.

## Kako radi

Baza pričuve stalno prima izmjene baze glavne, unutar nekoliko sekundi. Pričuva svakih 10 sekundi preuzima s glavne datoteke koje baza navodi, a nije ih još dobila, i provjerava svaku prije nego što je spremi. Jednom na sat prođe sve datoteke te izbrisane premjesti na stranu i čuva 7 dana, kao i glavna. Na pričuvi uz to samo čeka učitana Ponistra, koja ne poslužuje nikoga dok se ne preuzme, pa se ondje nitko ne može prijaviti. Veza među poslužiteljima ide kroz TLS, s lozinkom izvedenom iz tajne instalacije.

Pod {t:health.standby} stoje {t:health.standby.peer}, posljednji trenutak koji baza i datoteke pričuve sadrže ({t:health.standby.database}, {t:health.standby.files}), koliko koje zaostaje ({t:health.standby.databaseLag}, {t:health.standby.filesLag}) i {t:health.standby.missing}. Ima li par adresu, ondje stoje i {t:health.standby.address} te je li {t:health.standby.addressHere}, uz to {t:health.standby.witnesses} i podatak {t:health.standby.takeover}. Kad pričuva ne prati, ispod naslova piše zašto:

- {t:health.standby.problem.no_slot}
- {t:health.standby.problem.disconnected}
- {t:health.standby.problem.replaced}
- {t:health.standby.problem.database_late} Baza zaostaje više od 5 minuta.
- {t:health.standby.problem.slot_unreserved}
- {t:health.standby.problem.slot_lost} Glavna čuva najviše 16 GB izmjena za pričuvu koja ih ne prima.
- {t:health.standby.problem.files_silent} Pričuva se nije javila više od 5 minuta.
- {t:health.standby.problem.files_failed} Iza toga stoji razlog.
- {t:health.standby.problem.files_late} Najstarija datoteka koja nedostaje zaostaje više od 30 minuta.
- {t:health.standby.problem.keeper_silent}
- {t:health.standby.problem.other_release}

Kad glavna ne drži adresu para, ondje piše i zašto:

- {t:health.standby.problem.address_silent} Nije se javio više od 3 minute.
- {t:health.standby.problem.address_failed} Iza toga stoji razlog.
- {t:health.standby.problem.address_elsewhere} Iza toga stoji hardverska adresa uređaja.
- {t:health.standby.problem.address_free}

Kad pričuva ne bi preuzela sama iako par ima svjedoke, ondje piše i zašto:

- {t:health.standby.takeover.takeover_silent} Nije javila više od 3 minute.
- {t:health.standby.takeover.blind}
- {t:health.standby.takeover.no_keeper}
- {t:health.standby.takeover.other_release}
- {t:health.standby.takeover.old_pair}
- {t:health.standby.takeover.closed}

Potraje li problem adrese 2 minute, problem {t:health.problem.address} stoji među [alarmima](help:computers/alarms) i stiže administratorima na isti način. Potraje li problem pričuve 10 minuta, problem {t:health.problem.standby} stoji među alarmima, upisuje se u dnevnik i stiže kao obavijest administratorima. Za staru glavnu koja čeka problem je {t:health.problem.replaced}.

Adresu para drži samo glavna: dodaje je svom mrežnom sučelju i najavljuje lokalnoj mreži, pa usmjerivač i ostali uređaji odmah šalju njoj. Pričuva i stara glavna koja je zamijenjena otpuštaju je. Glavna koja adresu ne drži uzima je kad pričuva potvrdi da je ona glavna ili kad se za adresu ne javlja nijedan drugi uređaj u mreži, pa stara glavna koja se vrati dok ne može doći do nove ostavlja adresu novoj.

Na oba poslužitelja radi servis `ponistra-keeper`. Kad se poslužitelj glavne gasi, servis najprije provjeri da pričuva prati bazu, ima sve datoteke i istu inačicu, zatim zaustavi Ponistru, pričeka da pričuva primi posljednju izmjenu i tek joj tada preda rad, pa se ništa ne gubi. Kad se ugašeni poslužitelj vrati, sam postaje pričuva nove glavne. Ako pričuva ne može preuzeti, Ponistra se ne predaje i ponovno radi kad se poslužitelj vrati. Ako se pričuva izgubi baš u trenutku predaje, stara glavna ne radi dok se pričuva ne javi; `./ponistra promote` na njoj pokreće je svejedno.

Svjedoci zamjenjuju treći poslužitelj koji bi presudio između dvaju. Svake 2 sekunde svaka ih strana pita i vidi svoju mrežu dok većina odgovara: jedan od jednoga, dva od tri. Pričuva preuzima kad 30 sekundi neprekidno baza glavne ne odgovara, nijedan uređaj ne odgovara za adresu para, a pričuva sama u svakom pogledu vidi svoju mrežu. Ne preuzima ako glavnu nije vidjela otkad je sama pokrenuta, ako njezina baza nije pratila glavnu kad je glavna zadnji put viđena ili dok je glavna namjerno zaustavljena radi primopredaje, ažuriranja ili povrata. Glavna koja 10 sekundi ne vidi ni svoju mrežu ni pričuvu prestaje primati upise i pušta adresu para, dakle staje znatno prije nego što pričuva smije preuzeti. Upise opet prima kad pričuva odgovori i nije preuzela ili kad vidi svoju mrežu, a adresu para ne drži nijedan drugi uređaj. Glavna koja i dalje doseže pričuvu radi dalje i bez svjedoka.

Pri preuzimanju pričuva postaje glavna i u nekoliko sekundi drži adresu para, zatim pokreće Ponistru i radi prvu sigurnosnu kopiju. Ako je pod [Mrežom](help:admin/network) spremljen Cloudflareov token, izravna imena usmjerava na svoju javnu adresu, a domenu na svoj tunel. Kopija izvan poslužitelja nastavlja se u istom spremniku, pa snimke stare glavne ostaju dostupne za povrat.

Stara glavna kad se vrati pita pričuvu je li preuzela i, ako jest, prestaje raditi. To pamti i nakon ponovnih pokretanja, bez obzira na to može li doći do nove glavne. Dok čeka, `ponistra status` na njoj kaže da je zamijenjena, a `ponistra update` i `ponistra backup` ondje ne rade. Naredba `ponistra standby` na njoj dovodi njezinu bazu na stanje nove glavne, a kopira je cijelu kad promjene od razilaska više nisu sačuvane ni na jednom poslužitelju, i čini je njezinom pričuvom.

Servis `ponistra-keeper` na staroj glavnoj tu naredbu pokreće sam čim dosegne novu glavnu. Najprije pročita što je njezina baza upisala nakon razilaska i taj dio dnevnika baze, uz sažetak, čuva u `volumes/keeper/dropped/<vrijeme>` instalacije. Ponistrino vlastito knjigovodstvo, poput stanja para, ne broji se; svaki drugi upis nakon razilaska zadržava staru glavnu za čovjeka, kao i stara glavna koja nije radila na vremenskoj liniji nove ({t:health.standby.rejoin.held.unrelated}) ili čiji se dnevnik ne može pročitati ({t:health.standby.rejoin.held.unreadable}). Nova glavna ishod upisuje u [dnevnik](help:admin/journal) i prikazuje ga pod {t:health.standby}: {t:health.standby.rejoined} ili {t:health.standby.rejoinHeld}, {t:health.standby.dropped}, {t:health.standby.droppedWrites} i njihove {t:health.standby.droppedTables}.

Dom para je poslužitelj na kojem glavna radi dok su oba u redu. Glavna izvan doma vraća se u njega urednom primopredajom kad je pričuva u domu 10 minuta neprekidno u redu, ne traje sastanak, par ne drži ažuriranje, primopredaja ni povrat, a u zadnjem satu nije propao nijedan pokušaj povratka. {t:health.standby.home} ga imenuje, a {t:health.standby.homeHere} kaže je li glavna ondje. Dok se ne vrati, {t:health.standby.homeWaiting} kaže što: {t:health.standby.home.waiting.standby}, {t:health.standby.home.waiting.settling} s vremenom, {t:health.standby.home.waiting.meeting}, {t:health.standby.home.waiting.failed} ili {t:health.standby.home.waiting.held}; a neuspjeli povratak stoji pod {t:health.standby} kao {t:health.standby.home.failed} s greškom. Dnevnik promjeni glavne daje uzrok {t:journal.cause.home}.

## Ograničenja

- Bez svjedoka ili bez adrese para preuzimanje nakon kvara glavne uvijek je odluka čovjeka; pričuva tada sama preuzima samo kad se poslužitelj glavne uredno gasi.
- Ono što je glavna potvrdila u zadnjem trenutku prije iznenadnog kvara možda nije stiglo do pričuve i tada ga nema na novoj glavnoj.
- Glavna čiji je poslužitelj stajao zamrznut dulje od pola minute može nekoliko sekundi nakon nastavka potvrđivati upise, prije nego što otkrije da je zamijenjena; ti se upisi gube.
- Ako pričuva preuzme pa i sama nestane, stara glavna koja se vrati sama ne može znati da je zamijenjena i radi dalje; ono što je pričuva u međuvremenu primila gubi se ako se pričuva ne vrati.
- Stara glavna s upisima korisnika kojih nova glavna nema, ili ona koja nije radila na vremenskoj liniji nove glavne, ne postaje pričuva sama: `./ponistra standby <adresa nove glavne>` na njoj odbacuje ono što je imala samo ona, a od toga ostaje samo dnevnik baze sačuvan u `volumes/keeper/dropped`.
- Servis `ponistra-keeper` traži systemd i administratorska prava na poslužitelju. Predaja može trajati do 3 minute, pa domaćin kontejnera ili virtualnog stroja u kojem je Ponistra mora toliko čekati da se on ugasi.
- Bez svjedoka stara glavna koja se vrati dok ne može doći do nove ne zna da je zamijenjena i radi dalje. Ono što se u to vrijeme upiše u nju gubi se pri povratku, zato je zaustavite prije ručnog preuzimanja kad god možete.
- Pričuva radi istu inačicu Ponistre kao glavna: naredba `./ponistra update` na pričuvi uzima onu na koju je ažurirana baza glavne, pa najprije ažurirajte glavnu.
- Ponistra na pričuvi ne radi sigurnosne kopije dok se ne preuzme.
- Pričuvni poslužitelj mora doći do porta baze glavnog (5432), a glavni do istog porta pričuvnog.
- Adresa para je IPv4 adresa, a oba poslužitelja moraju stajati u istoj lokalnoj mreži.
- Ako se poslužitelj stare glavne još javlja za adresu para, a njezinoj se bazi ne može pristupiti, nova glavna adresu ne uzima: zaustavite stari poslužitelj.

## Povezano

- [Stanje sustava](help:admin/health)
- [Kopija izvan poslužitelja](help:admin/offsite)
- [Mreža](help:admin/network)
