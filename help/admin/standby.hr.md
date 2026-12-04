# Pričuvna instalacija

Druga instalacija na drugom poslužitelju neprestano prati bazu i datoteke glavne, pa je administrator jednom naredbom pokreće umjesto glavne kad ona propadne.

## Kako se koristi

### Postavljanje

1. Na glavnom poslužitelju, u direktoriju instalacije, pokrenite `./ponistra pair <adresa pričuve>` s adresom na kojoj glavni poslužitelj doseže pričuvni.
2. Na pričuvnom poslužitelju otvorite prazan direktorij i u njega kopirajte datoteku `.env` i naredbu `ponistra` glavne instalacije.
3. Pokrenite `sh ponistra standby <adresa glavne>` s adresom na kojoj pričuvni poslužitelj doseže glavni.
4. Na pitanje kamo domena pokazuje nakon preuzimanja upišite adresu `<id>.cfargotunnel.com` Cloudflareova tunela pričuvnog poslužitelja ili ostavite prazno ako TLS završava na pričuvi ili imena preusmjeravate sami.
5. Na stranici {t:health.title} glavne instalacije, pod {t:health.standby}, provjerite da se pričuva javlja.

### Preuzimanje

1. Ako se glavnom poslužitelju još može pristupiti, zaustavite ga.
2. Na pričuvnom poslužitelju pokrenite `./ponistra promote`.
3. Imena koja naredba ispiše na kraju preusmjerite na pričuvni poslužitelj sami.

### Povratak

1. Kad je stari glavni poslužitelj ponovno dostupan, na njemu pokrenite `./ponistra standby <adresa nove glavne>`.
2. Želite li izvorne uloge natrag, na njemu pokrenite `./ponistra promote`, a na drugom poslužitelju `./ponistra standby` s njegovom adresom.

## Kako radi

Baza pričuve stalno prima izmjene baze glavne, unutar nekoliko sekundi. Pričuva svakih 10 sekundi preuzima s glavne datoteke koje baza navodi, a nije ih još dobila, i provjerava svaku prije nego što je spremi. Jednom na sat prođe sve datoteke te izbrisane premjesti na stranu i čuva 7 dana, kao i glavna. Na pričuvi ne radi ništa drugo dok se ne preuzme, pa se ondje nitko ne može prijaviti. Veza među poslužiteljima ide kroz TLS, s lozinkom izvedenom iz tajne instalacije.

Pod {t:health.standby} stoje {t:health.standby.peer}, posljednji trenutak koji baza i datoteke pričuve sadrže ({t:health.standby.database}, {t:health.standby.files}), koliko koje zaostaje ({t:health.standby.databaseLag}, {t:health.standby.filesLag}) i {t:health.standby.missing}. Kad pričuva ne prati, ispod naslova piše zašto:

- {t:health.standby.problem.no_slot}
- {t:health.standby.problem.disconnected}
- {t:health.standby.problem.database_late} Baza zaostaje više od 5 minuta.
- {t:health.standby.problem.slot_unreserved}
- {t:health.standby.problem.slot_lost} Glavna čuva najviše 16 GB izmjena za pričuvu koja ih ne prima.
- {t:health.standby.problem.files_silent} Pričuva se nije javila više od 5 minuta.
- {t:health.standby.problem.files_failed} Iza toga stoji razlog.
- {t:health.standby.problem.files_late} Najstarija datoteka koja nedostaje zaostaje više od 30 minuta.

Potraje li to 10 minuta, problem {t:health.problem.standby} stoji pod {t:health.problems} na stranici [Stanje sustava](help:admin/health), upisuje se u dnevnik i stiže kao obavijest administratorima.

Pri preuzimanju pričuva postaje glavna, pokreće Ponistru i odmah radi prvu sigurnosnu kopiju. Ako je pod [Mrežom](help:admin/network) spremljen Cloudflareov token, izravna imena usmjerava na svoju javnu adresu, a domenu na svoj tunel. Kopija izvan poslužitelja nastavlja se u istom spremniku, pa snimke stare glavne ostaju dostupne za povrat.

Stara glavna kad se vrati pita pričuvu je li preuzela i, ako jest, prestaje raditi. To pamti i nakon ponovnih pokretanja, bez obzira na to može li doći do nove glavne. Naredba `ponistra standby` na njoj vraća njezinu bazu na stanje nove glavne i čini je njezinom pričuvom.

## Ograničenja

- Preuzimanje je uvijek odluka čovjeka; pričuva nikad ne preuzima sama.
- Stara glavna koja se vrati dok ne može doći do nove ne zna da je zamijenjena i radi dalje. Ono što se u to vrijeme upiše u nju gubi se pri povratku, zato je zaustavite prije preuzimanja kad god možete.
- Pričuva radi istu inačicu Ponistre kao glavna: naredba `./ponistra update` na pričuvi uzima onu na koju je ažurirana baza glavne, pa najprije ažurirajte glavnu.
- Ponistra na pričuvi ne radi sigurnosne kopije dok se ne preuzme.
- Pričuvni poslužitelj mora doći do porta baze glavnog (5432), a glavni do istog porta pričuvnog.

## Povezano

- [Stanje sustava](help:admin/health)
- [Kopija izvan poslužitelja](help:admin/offsite)
- [Mreža](help:admin/network)
