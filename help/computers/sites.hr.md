# Mreže lokacija

Mreža lokacije jedan je dokument u Ponistri iz kojeg računala s Ponistra OS-om na toj lokaciji slažu svoju mrežu, usmjernik, DHCP i DNS.

## Kako se koristi

1. Otvorite [Infru](/computers): {t:sites.title} u lijevom stupcu otvara prvu lokaciju, a novu dok nijedne nema; lokacije tada stoje ispod, svaka s domenom.
2. Desni klik ili dugi pritisak na lokaciju nudi {t:sites.add}; upišite {t:sites.name} i pritisnite {t:sites.save}: lokacija tada nastaje i otvara svoje kartice. Postojeću otvarate pritiskom u lijevom stupcu. Svaka se izmjena sprema ondje gdje je napravljena: polje lokacije otvara {t:sites.edit} uz njegov naslov, a sprema ga {t:sites.save} ({t:tree.cancel} ga zatvara bez promjene), ćelija tablice kad je napustite ili pritisnete Enter, kvačica i izbor odmah, a dijalog svojim gumbom {t:sites.save} (nova stavka: {t:sites.addItem}). Prvo spremanje traži da potvrdite da ste to vi, najviše jednom u deset minuta.
3. Na kartici {t:sites.tab.network} upišite {t:sites.name}, a {t:sites.ipv6} uključite samo ako ga lokacija koristi. Pod {t:sites.segments} pritisnite {t:sites.segment.add}: naziv, {t:sites.vlan} (0 je neoznačeni segment), {t:sites.subnet}, {t:sites.gateway}, {t:sites.ownAddress} svakog računala i {t:sites.trust}: {t:sites.trust.all} ili {t:sites.trust.internet}. Adrese se biraju unutar podmreže: upisuje se samo dio za računalo, a uz podmrežu su ponuđeni .1 za pristupnik, .252 i .253 za računala te .100 do .200 za raspon. Uz {t:sites.dhcp} biraju se {t:sites.dhcp.from}, {t:sites.dhcp.to} i {t:sites.dhcp.lease}, a {t:sites.dns} i {t:sites.ntp} s popisa ponuđenih ili upisom druge adrese. Pod {t:sites.connectors} pritisnite {t:sites.connector.add} kako biste povezali sustav koji upravlja switchevima i pristupnim točkama lokacije (danas UniFi): {t:sites.connector.vendor}, {t:sites.connector.address} kontrolera i {t:sites.connector.secret} izrađen u kontroleru. Ponistra pri prvom spremanju vjeruje certifikatu koji kontroler pokaže, a svaki drugi kasnije odbija. Kontroler s više lokacija traži {t:sites.connector.site}. Spremljeni ključ se više ne prikazuje; prazno polje zadržava ga dok adresa ostaje ista. Popis prikazuje adresu kontrolera i njegovu inačicu ako je dostupna. Sustav koji se ne može pročitati pokazuje razlog ispod svoje adrese i javlja se kao greška, kao i switch ili pristupna točka koju sustav vidi isključenom. Uređaj lokacije koji se jednom javio kao pisač javlja se kao kritična greška kad se ne javlja pet minuta, a greška prestaje čim se ponovno javi. Dijalog {t:sites.connector} uređuje povezani sustav, a {t:sites.connector.remove} ga zaboravlja zajedno s ključem.
4. Na kartici {t:sites.tab.devices} (kartica pokazuje koliko ih ima), pod {t:sites.devices}, pritisnite {t:sites.device.add}: {t:sites.displayName} koji ljudi čitaju, naziv za DNS, MAC adresa, {t:sites.segment}, po želji {t:sites.fixedAddress} i {t:sites.everywhere}. {t:sites.everywhere} je iznimka u vatrozidu: uređaj iz svojeg segmenta doseže svaki segment, i preko onoga što dopušta {t:sites.trust} njegova segmenta. {t:sites.fixedAddress} bira se među slobodnim adresama segmenta (bez pristupnika, adresa računala, plutajućih i adresa drugih uređaja), ili {t:sites.dynamic}; smije biti i u rasponu DHCP-a, jer računala stalnu adresu uređaja ne daju drugome, a uređaj koji je drži seli se pri idućoj obnovi zakupa. Segment koji podmreža ne sadrži adresu uređaja ostavlja ga bez nje. Uređaji stoje u tablici čije se ćelije uređuju i spremaju na mjestu: upisano se uzima kad napustite ćeliju ili pritisnete Enter, Escape vraća prijašnju vrijednost, a naslov stupca razvrstava po njemu. {t:sites.search} nalazi uređaj po dijelu naziva za prikaz, naziva, adrese ili MAC adrese, a {t:sites.segment} iznad tablice pokazuje jedan segment ili {t:sites.allSegments}. Adresa koja je već adresa pristupnika, računala, drugog uređaja ili plutajuća označena je crveno, navedena uz {t:sites.addressTaken}, dok je ne promijenite. Iznad tablice {t:sites.online} navodi uređaje kojima su računala lokacije dala adresu, a lokacija ih još ne poznaje, a gdje se oprema lokacije čita, samo one koje ona vidi, jer zakup traje i kad je gost obrisan prije njegova isteka. Popis navodi i uređaje koje računala čuju kao susjede, primjerice uređaj s vlastitom adresom koji ne pita DHCP; za svaki se prikazuju segment, IP adrese, MAC adresa i vrijeme zadnjeg viđenja. Računalo čiji je Ponistra OS prestar da bi javio susjede navedeno je uz {t:sites.neighbours.outdated}. Pritisak na jedan otvara {t:sites.device.add} s već upisanim nazivom, MAC adresom i segmentom. Gdje DHCP vode računala lokacije, stalna adresa upisana u gosta na njegovoj stranici ovdje je uređaj tog gosta: MAC adresa, segment i adresa su zatvoreni, a uređaj se ne može obrisati; mijenja se na stranici gosta.
5. Na kartici {t:sites.tab.publishing}, ako nešto objavljujete, upišite {t:sites.zone} te {t:sites.email}. Pod {t:sites.tunnel} upišite {t:sites.tunnel.account}, {t:sites.tunnel.id} i {t:sites.tunnel.secret} (podaci koje je ispisao `cloudflared tunnel create`) u dijalogu {t:sites.tunnel.add}, jer se troje sprema zajedno; spremljena tajna se više ne prikazuje, a ostavljeno polje zadržava je kakva jest. Za web objave u postavkama mreže treba biti spremljen token javne zone.
6. Pod {t:sites.services} pritisnite {t:sites.service.add}: {t:sites.publicName}, {t:sites.target} (IP adresa ili uređaj sa stalnom adresom; uređaj prati promjenu svoje adrese), {t:sites.port}, {t:sites.kind} i {t:sites.reach}: {t:sites.reach.both}, {t:sites.reach.home} ili {t:sites.reach.outside}. Za web se bira i {t:sites.scheme} ({t:sites.scheme.found} pita jedno od povezanih računala lokacije što cilj govori, HTTP ili HTTPS) te po potrebi {t:sites.noChunk}. {t:sites.standby} na istom portu, uz {t:sites.health} (put na koji odgovaraju oba cilja, npr. `/api/healthz`), preuzima zahtjeve tog imena samo dok cilj dvaput zaredom ne prođe tu provjeru, a pričuvni je prolazi; provjera je svakih 5 sekundi, a cilj ih vraća čim je opet prođe. Pričuva koja na taj put odgovara samo dok drži posao, kao pričuvna instalacija, nikad ne dobije zahtjeve prerano. Poslužitelj čiji je Ponistra OS prestar za pričuvni cilj javlja među kvarovima da ga treba ažurirati. Ime objave mora biti u javnoj zoni.
7. Pod {t:sites.forwards} pritisnite {t:sites.forward.add}: {t:sites.protocol}, {t:sites.publicPort} (jedan ili raspon), {t:sites.target} i po želji {t:sites.targetPort}. Ispod, pod {t:sites.expiry}, stoji sve što lokacija objavljuje s datumom isteka: u stupcu {t:sites.expiry.kind} {t:sites.expiry.domain} zone s registrarom i svaki {t:sites.expiry.certificate} koji računala lokacije drže, s računalom koje ga drži, a u stupcu {t:sites.expiry.expires} datum. Pod {t:sites.expiry.left} stoji broj preostalih dana ili {t:sites.expiry.expired}. Pritisnite {t:sites.names} uz certifikat da biste pretražili javna imena koja pokriva. Web objava za koju neko računalo nema certifikat stoji s oznakom {t:sites.expiry.missing}.
8. Na kartici {t:sites.tab.dns} upišite {t:sites.domain}, pod {t:sites.names} dodajete vlastite zapise gumbom {t:sites.record.add} ({t:sites.address}), a pod {t:sites.blocked} upisujete po jedno ime u retku.
9. Na kartici {t:sites.tab.failover} uključite {t:sites.routedElsewhere} ako lokacija zadržava usmjernik koji ima, a računala trebaju samo objavljivati. Pod {t:sites.machines} pritisnite {t:sites.machine.add}, odaberite {t:sites.machine} i {t:sites.priority}; veća prednost preuzima prva.
10. Pod {t:sites.ports} pritisnite {t:sites.port.add} i odaberite računalo, {t:sites.mac} (dok je računalo povezano, polje nudi njegove priključke) i {t:sites.role}: {t:sites.role.trunk}, {t:sites.role.wan}, {t:sites.role.access}, {t:sites.role.direct} ili {t:sites.role.guest}. Uz {t:sites.role.access} upisuje se {t:sites.vlan}. Uz {t:sites.role.wan} bira se {t:sites.mode}: {t:sites.mode.dhcp} ili {t:sites.mode.static}, s poljima {t:sites.addressPrefix}, {t:sites.gateway} i {t:sites.dns}. Ako pružatelj usluge traži označeni promet na WAN-u, upišite njegovu oznaku ({t:sites.vlan}, 1–4094). Za neoznačeni promet ostavite 0. Upozorenje da je priključak računala izgubio vezu ovdje otvara njegov {t:sites.role.trunk} s priključkom koji ima sada, za spremanje.
11. Pod {t:sites.floating} pritisnite {t:sites.floating.add} i odaberite namjenu: {t:sites.float.ingress}, {t:sites.float.app} ili {t:sites.float.token}. Pod {t:sites.witnesses} gumb {t:sites.witness.add} dodaje adrese koje se moraju javljati da bi računalo preuzelo.
12. Spremljena lokacija ima i karticu {t:sites.tab.map}: mrežu lokacije kakvu računala sada vide, slijeva nadesno od čvora {t:sites.map.internet} preko čvora {t:sites.map.upstream} do računala. {t:sites.map.router} nosi svoju ulogu u paru ({t:sites.map.role.active}, {t:sites.map.role.standby} ili {t:sites.map.role.fenced}) i adrese koje drži, s oznakom {t:sites.map.floating}. Iza usmjernika su segmenti i ono što je na njima: računala, {t:sites.map.guest} (uz {t:sites.map.containers}, broj kontejnera koji rade), {t:sites.map.device} lokacije i {t:sites.map.stranger}, uređaj koji lokacija još ne poznaje. Uz sustav pod {t:sites.connectors} {t:sites.map.view} iznad karte bira {t:sites.map.physical} ili {t:sites.map.logical}. {t:sites.map.physical} je ožičenje bez segmenata: usmjernici vode do switcha iznad kojeg nema ničega, a svaki {t:sites.map.switch} i svaka {t:sites.map.ap} okvir su onoga što na njima visi, sa svojim modelom i onim na čemu sami vise. Uređaj kaže na čemu visi, switch i njegov {t:sites.map.port} ili pristupnu točku, Wi-Fi mrežu i signal u dBm, te navodi svoj segment; gosti stoje u okviru svojeg računala, a ono što sustav ne vidi ni na jednom portu ni na pristupnoj točki stoji pod {t:sites.map.offline}, ili pod {t:sites.map.unplaced} ako je na mreži (primjerice iza switcha koji nijedan sustav ne čita). Aktivni usmjernik stoji na liniji od interneta do switcha, a drugi iznad njega, s linijama kao obilaznica. {t:sites.map.logical} vodi od usmjernika do segmenata, a u svakom stoji sve što je u njemu, switchevi i pristupne točke po svojoj adresi; bez sustava karta je uvijek takva. Usmjernik koji sustav ne vidi crta se na switchu iznad kojeg nema ničega, preko porta tog switcha koji vodi prema njemu. Switch ili pristupna točka koja je i uređaj lokacije nosi njegov {t:sites.displayName} i otvara njegov dijalog. Uređaj koji sustav vidi na mreži je i bez zakupa, kao i uređaj koji neko računalo sada drži kao susjeda, i bez zakupa i bez sustava, a uređaj koji sustav vidi, a lokacija ga ne poznaje, crta se kao {t:sites.map.stranger}. Ikona uz naziv pokazuje stanje na mreži, a riječi su u oblačiću; ostale greške računala (disk, ažuriranja) ostaju na njegovoj stranici: siva je, {t:sites.map.state.off}, za računalo bez veze, zaustavljenog gosta i uređaj bez važećeg zakupa, a {t:sites.map.state.unseen} gdje se oprema lokacije čita i ne vidi ga, upozorenje za usmjernik isključen iz para ({t:sites.map.role.fenced}), a uređaj sa stalnom adresom nema je dok ga nijedno računalo ne drži kao susjeda, jer zakup o njemu ništa ne govori. Kartica pokazuje naziv i vrstu, a segment, usmjernik, switch ili pristupna točka i broj uređaja na sebi, s brojem onih koji su {t:sites.map.on} i {t:sites.map.off}, pa cijela lokacija stane u jedan pogled. Karta zauzima stranicu do dna prozora i ponovo se uklapa u nju kad se kartica otvori ili zatvori, promijeni segment ili podaci. {t:sites.segment} iznad karte prikazuje jedan segment ili {t:sites.allSegments}, a ono što kartica drži složeno je po segmentu. Pritisak na karticu otvara je s adresama, MAC adresom i onim na čemu visi, uz {t:sites.map.seen} s vremenom za uređaj koji je kao susjed viđen u zadnja 24 sata, a nositelja sa svime što je na njemu u punim detaljima; ponovni pritisak je zatvara. Dugi pritisak ili desni klik na karticu otvara njezin izbornik: {t:sites.map.open} otvara stranicu računala ili gosta, {t:sites.edit} dijalog uređaja, a {t:sites.device.add} od nepoznatog uređaja čini uređaj lokacije s već upisanim nazivom, MAC adresom i segmentom. {t:sites.map.switch} ili {t:sites.map.ap} koji se čita kroz sustav ima u tom izborniku još: {t:sites.equipment.rename} daje mu drugi naziv u sustavu, {t:sites.equipment.restart} ga nakon potvrde ponovno pokreće, a {t:sites.equipment.ports} ispisuje portove switcha, svaki s brojem, nazivom, brzinom u Mb/s, vatima koje daje i stavkom {t:sites.segment}, a zatvoreni s oznakom {t:sites.equipment.disabled}. Dugi pritisak ili desni klik na port otvara njegov izbornik: {t:sites.equipment.cycle} prekida napajanje porta koji ga daje i vraća ga, {t:sites.equipment.powerOff} i {t:sites.equipment.powerOn} drže ga isključenim ili uključenim, {t:sites.equipment.disable} i {t:sites.equipment.enable} zatvaraju i otvaraju port, a {t:sites.segment} ga čini pristupnim portom odabranog segmenta, po VLAN-u segmenta. Svaku radnju sustav izvršava odmah i za nju traži svježu prijavu. Što sustav ne može, onemogućeno je, kao i prekid napajanja, zatvaranje ili premještanje porta na kojem visi oprema same lokacije: porta prema usmjerniku i onih na kojima su drugi switchevi i pristupne točke. Uređaj na Wi-Fi-ju i linija do njega crtaju se isprekidano.
13. Ništa se ne sprema naknadno: svaka izmjena iz prethodnih koraka već je spremljena.

Popisi stoje u tablicama s poravnatim stupcima; {t:sites.search.services}, {t:sites.search.forwards} i {t:sites.search.names} nalaze stavku po dijelu onoga što prikazuje, a svaki redak na kraju nudi {t:sites.edit} i {t:sites.delete}. Stavku popisa otvarate pritiskom, a dijalog je sprema gumbom {t:sites.save} (nova stavka: {t:sites.addItem}) ili zatvara bez promjene; odbijenu izmjenu dijalog navodi i ostaje otvoren. Desni klik ili dugi pritisak nudi {t:sites.edit} i {t:sites.delete}. Cijelu lokaciju brišete u lijevom stupcu, u izborniku njezina retka (desni klik ili dugi pritisak): {t:sites.remove}.

### {t:sites.drafts}

U odjeljku {t:sites.ports} provjerite odgovara li oznaka {t:sites.draftLan} kabelu za instalaciju. Ako postoji jedan slobodan PCI Ethernet priključak, može dobiti oznaku {t:sites.draftWan}. Provjerite kabel i postavke DHCP-a na ulaznom usmjerniku. Ako se prikaže {t:sites.sharedMac}, razlikujte priključke prema PCI adresi. Tijekom instalacije ostavite spojen samo LAN i nakon prvog pokretanja provjerite adrese obaju priključaka. Nacrt ne uključuje WAN.

Pri dodavanju računala nakon učitavanja popisa opreme odaberite {t:sites.draftMake}, zatim {t:sites.draftOpen}. Za prazan prijedlog u odjeljku {t:sites.drafts} odaberite {t:sites.draftNew}. {t:sites.draft} dostupan je samo autoru. Uređivanje i naredba {t:sites.draftRemove} ne mijenjaju aktivnu mrežu.

Odjeljak {t:sites.draftObserved} prikazuje izvor svakog zapisa, primjerice {t:sites.source.host}, {t:sites.source.guest}, {t:sites.source.neighbour}, {t:sites.source.device} ili {t:sites.source.service}. Predloženi raspon DHCP-a izostavlja opažene adrese. Usporedite ga s postojećim dodjelama i adresama isključenih uređaja.

Pregledajte odjeljke {t:sites.draftVlans} i {t:sites.draftReview}. Prije unosa naziva ili MAC adrese provjerite zapise s oznakama {t:sites.draft.noName} ili {t:sites.draft.noMac}. Za oznaku {t:sites.draft.outside} provjerite podmrežu, a za {t:sites.draft.conflict} adresu na uređaju. Adresu s oznakom {t:sites.draft.gateway} izostavite iz rezervacija.

Ako se prikaže „{t:sites.error.draft_changed}”, ponovno otvorite nacrt prije uređivanja. Za poruku „{t:sites.error.invalid_inventory}” provjerite popis opreme i ponovno ga učitajte.

## Kako radi

Kad mrežu vodi drugi usmjernik, {t:sites.takeOver} na kartici {t:sites.tab.failover} odmah primjenjuje promjenu. {t:sites.routingWarning}

Svaka spremljena izmjena šalje cijelu mrežu odjednom, pa ono što mora ići zajedno ide zajedno: tunel s tajnom, segment s adresama i rasponom. Spremljena mreža dobiva novu oznaku {t:sites.revision} i odmah se šalje svakom povezanom računalu lokacije; računalo koje nije povezano dobiva je kad se spoji. Računalo novu mrežu drži na probi i zadržava je tek ako 90 sekundi nakon promjene i dalje ima vezu s Ponistrom; inače vraća prethodnu. Izmjenu spremljenu dok je prethodna još na probi Ponistra mu šalje čim proba završi, a dotad iznad kartica piše {t:sites.waiting} s nazivima računala koja još nemaju najnoviju inačicu. Računalo maknuto iz lokacije, ili računalo obrisane lokacije, zaboravlja model, a njegova mreža ostaje kakva jest. Dok lokacija drži računalo, njegova se mreža ne mijenja na stranici računala. Preimenovani segment i uređaj sami se preimenuju ondje gdje su navedeni, a uklonjeno računalo gubi svoje priključke i adrese. Objava, prosljeđivanje i DNS ime koji upućuju na stalnu adresu uređaja drže uređaj po nazivu, pa slijede njegovu adresu bez izmjene; svjedok ide na novu adresu. Uređaj čija stalna adresa pripada gostu nekog računala lokacije nosi naziv i naslov tog gosta kako ih računalo javlja; ne upisuju se, a promjena se preuzima pri svakom spremanju i kad se računalo spoji. Drugi priključak istog gosta dobiva naziv gosta sa segmentom. U popisima objava, prosljeđivanja i DNS imena cilj stoji kao adresa, uz nju naziv uređaja ili gosta. Segment s novom podmrežom nosi svoje uređaje, plutajuće adrese i svjedoke na isto mjesto u novoj podmreži. Što je s izmjenom slijedilo, piše iznad kartica uz {t:sites.followed}, a Cloudflare imena se usmjeravaju iznova pri svakom spremanju.

Kartica {t:sites.tab.map} prikazuje spremljenu lokaciju, ne izmjene na stranici. Računalo koje nije povezano crta se samo iz modela, bez svojih gostiju, zakupa i susjeda; kartu se ponovo čita kad se lokacija, računala, kontejneri ili greške promijene, a zakupi, susjedi i oprema svakih 30 sekundi. Iznad karte {t:sites.neighbours.outdated} navodi računala čiji je Ponistra OS prestar da bi javio susjede.

Uz {t:sites.routedElsewhere} računala ne diraju mrežu, DHCP ni DNS: poslužuju objave i, ako postoji plutajuća adresa namjene {t:sites.float.ingress}, drže je između sebe. Usmjernik tada na imena objava mora odgovarati tom adresom. {t:sites.role.wan} i {t:sites.float.token} se ne nude.

Nakon spremanja Ponistra, ne zadržavajući spremanje, imena objava s dosegom {t:sites.reach.both} i {t:sites.reach.outside} u DNS-u zone usmjerava na tunel lokacije (CNAME); ime koje već vodi drugamo ne dira, nego ga navodi uz poruku {t:sites.unpointed} ({t:sites.unpointed.elsewhere}) ili drugim razlogom, čim Cloudflare odgovori. Ako ga želite preuzeti, uklonite taj zapis u Cloudflareu i spremite ponovo. Zapisi imena koje više ne objavljujete ostaju.

[Povezani agent](help:agents/tools) administratora čita lokacije alatom `read_sites` i mijenja objave, DNS imena i uređaje lokacije radnjama {t:action.sitePublication}, {t:action.sitePublicationRemove}, {t:action.siteName}, {t:action.siteNameRemove}, {t:action.siteDevice} i {t:action.siteDeviceRemove}. Svaka se sprema kao izmjena na ovoj stranici, jednako provjerena i odmah poslana računalima, nad lokacijom kakva jest: izmjena spremljena u međuvremenu najprije se ponovno pročita. Ne traži potvrdu, jer je privola kojom je agent pušten bila potvrđena, i ostaje u dnevniku i među radnjama agenta.

Na lokaciji s WAN priključkom kartica {t:sites.tab.network} sadrži odjeljak {t:sites.internet}. Brzinomjeri prikazuju {t:sites.internet.peak} za {t:sites.internet.down} i {t:sites.internet.up} na istoj ljestvici u MB/s. Trake ispod njih prikazuju promet {t:sites.internet.now}, očitan s aktivnog usmjerivača svake dvije sekunde, a tijekom ručnog testa svake sekunde. Odaberite {t:sites.internet.test} za mjerenje u oba smjera preko dvaju neovisnih operatera javne mreže LibreSpeed uz osam istodobnih prijenosa, 12 sekundi u svakom smjeru: prve 2 sekunde brzina se ustaljuje, a rezultat daju brojači WAN priključka aktivnog usmjerivača u sljedećih 10 sekundi, dakle promet cijele veze zajedno s prometom ostalih uređaja. Tijekom mjerenja gumb prikazuje {t:sites.internet.testing} Poslužitelji vide javnu IP adresu. {t:sites.internet.last} prikazuje operatere i podatak {t:sites.internet.latency} za poslužitelj koji je brže odgovorio. {t:sites.internet.daily} pokreće mjerenje nakon uključivanja i zatim svaka 24 sata, čak i kad je stranica zatvorena. Test traje oko 30 sekundi i prenosi onoliko koliko veza propusti u 24 sekunde. {t:sites.internet.history} prikazuje posljednjih 30 uspješnih paralelnih mjerenja kad postoje barem dva. Poruka {t:sites.internet.failed} navodi vrijeme i razlog, a uspješna mjerenja ostaju sačuvana. Poruka {t:sites.internet.outdated} navodi usmjerivače koje treba ažurirati.

{t:sites.expiry} se čita kad otvorite karticu {t:sites.tab.publishing}: certifikate pita svako povezano računalo lokacije, a za svaki se prikazuje najraniji istek među računalima. Računala obnavljaju certifikat 30 dana prije isteka, pa onaj kojem je ostalo 14 dana ili manje nije obnovljen: tada se javlja upozorenje, a s 3 dana ili manje kritična greška. Istek domene Ponistra čita od registra zone (RDAP) dvaput dnevno i upozorava 30 dana prije, a kritično 7 dana prije. Web objava bez certifikata javlja se ako ga računalo nema ni sat vremena nakon objave. Upozorenja idu administratorima, kao i ostali [kvarovi](help:computers/alarms).

Dodavanje, promjena i brisanje lokacije bilježe se u [dnevnik](help:admin/journal) kao {t:journal.setting.network_site} s nazivom lokacije.

## Ograničenja

Mreže lokacija uređuje samo administrator, uz [potvrdu da ste to vi](help:account/confirm). U lokaciji mogu biti samo poslužitelji, svaki u jednoj. Poruka {t:sites.refused} navodi računala koja najnoviju mrežu nisu prihvatila i njihov razlog, sve dok je ne prihvate. Spremanje se odbija kad nešto ne vrijedi, s nazivom stavke u zagradi:

- {t:computers.error.site_name}
- {t:computers.error.site_name_taken}
- {t:computers.error.site_domain}
- {t:computers.error.site_zone}
- {t:computers.error.site_machine}
- {t:computers.error.site_machine_elsewhere}
- {t:computers.error.site_priority}
- {t:computers.error.site_port_machine}
- {t:computers.error.site_port_mac}
- {t:computers.error.site_port_role}
- {t:computers.error.site_port_vlan}
- {t:computers.error.site_port_wan_twice}
- {t:computers.error.site_port_trunk_twice}
- {t:computers.error.site_direct_address}
- {t:computers.error.site_wan_mode}
- {t:computers.error.site_wan_address}
- {t:computers.error.site_wan_gateway}
- {t:computers.error.site_wan_dns}
- {t:computers.error.site_wan_vlan}
- {t:computers.error.site_wan_vlan_agent}
- {t:computers.error.site_segment_name}
- {t:computers.error.site_segment_vlan}
- {t:computers.error.site_subnet}
- {t:computers.error.site_gateway}
- {t:computers.error.site_own_address}
- {t:computers.error.site_trust}
- {t:computers.error.site_dhcp_range}
- {t:computers.error.site_lease_time}
- {t:computers.error.site_servers}
- {t:computers.error.site_overlap}
- {t:computers.error.site_no_lan}
- {t:computers.error.site_machine_trunk}
- {t:computers.error.site_machine_lan_address}
- {t:computers.error.site_router_address}
- {t:computers.error.site_device_name}
- {t:computers.error.site_device_mac}
- {t:computers.error.site_device_segment}
- {t:computers.error.site_device_address}
- {t:computers.error.site_device_title}
- {t:computers.error.site_record_name}
- {t:computers.error.site_record_address}
- {t:computers.error.site_blocked}
- {t:computers.error.site_service_name}
- {t:computers.error.site_service_kind}
- {t:computers.error.site_service_target}
- {t:computers.error.site_service_port}
- {t:computers.error.site_service_scheme}
- {t:computers.error.site_service_standby}
- {t:computers.error.site_service_health}
- {t:computers.error.site_service_reach}
- {t:sites.error.site_service_zone}
- {t:sites.error.site_service_tunnel}
- {t:sites.error.site_service_token}
- {t:sites.error.site_service_unreached}
- {t:sites.error.site_tunnel}
- {t:sites.error.site_tunnel_account}
- {t:sites.error.site_tunnel_id}
- {t:sites.error.site_tunnel_secret}
- {t:sites.error.site_email}
- {t:sites.error.computer_outdated}
- {t:sites.error.no_wan}
- {t:sites.error.test_running}
- {t:computers.error.site_forward_port}
- {t:computers.error.site_forward_protocol}
- {t:computers.error.site_forward_target}
- {t:computers.error.site_floating_address}
- {t:computers.error.site_floating_role}
- {t:computers.error.site_elsewhere_machines}
- {t:computers.error.site_elsewhere_agent}
- {t:computers.error.site_elsewhere_wan}
- {t:computers.error.site_elsewhere_token}
- {t:computers.error.site_segment_ref}
- {t:sites.error.connector_address}
- {t:sites.error.connector_unreached}
- {t:sites.error.connector_certificate}
- {t:sites.error.connector_secret}
- {t:sites.error.connector_secret_lost}
- {t:sites.error.connector_foreign}
- {t:sites.error.connector_sites}
- {t:sites.error.connector_taken}
- {t:sites.error.connector_vendor}
- {t:sites.equipment.error.invalid}
- {t:sites.equipment.error.cannot}
- {t:sites.equipment.error.gone}
- {t:sites.equipment.error.port}
- {t:sites.equipment.error.unpowered}
- {t:sites.equipment.error.carries}
- {t:sites.equipment.error.vlan}
- {t:sites.equipment.error.secured}
- {t:sites.equipment.error.refused}
- {t:computers.error.site_witness_address}

Istek domene čita se samo za zonu čiji registar odgovara na RDAP; inače umjesto datuma piše {t:sites.expiry.error.no_rdap} (primjerice za .hr), {t:sites.expiry.error.not_found}, {t:sites.expiry.error.no_expiry} ili {t:sites.expiry.error.unreached}, a upozorenja za domenu nema. Računalo čiji Ponistra OS ne javlja koji certifikat poslužuje koje ime navedeno je uz {t:sites.expiry.outdated}, a računalo koje se nije moglo pitati uz {t:sites.expiry.unread}.

## Povezano

- [Infra](help:computers/computers)
