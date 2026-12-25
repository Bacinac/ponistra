# Gosti

{t:machine.page.guests} poslužitelja navodi njegove goste po vrsti, izrađuje nove iz recepata i preuzima kontejnere iz Proxmoxa.

## Kako se koristi

### Popis

1. Otvorite {t:machine.page.guests}. Gosti stoje u skupinama {t:machine.recipes.workspaces}, {t:machine.recipes.apps}, {t:machine.recipes.services}, {t:machine.recipes.build} i {t:machine.guests.other}; bez njih stranica kaže {t:machine.guests.none}
   U Ponistri koja radi kao par glavne i pričuvne instalacije, gosti koji je nose stoje prvi, u skupini {t:machine.guests.system}, a uz stanje svaki nosi svoju ulogu: {t:machine.guest.role.primary} je gost koji drži adresu para, {t:machine.guest.role.standby} gost na adresi pričuvne instalacije. Gost kojeg poslužitelj drži zaustavljenim nosi {t:machine.standby.held} s razlogom u oblačiću, a onaj čijom kopijom sada upravlja drugo računalo nosi {t:computers.copies.ledAway} i to računalo u oblačiću. Uloga se mijenja sama kad pričuva preuzme ili se glavna vrati, bez osvježavanja stranice. Na vlastitoj stranici poslužitelja, bez Ponistre, te skupine nema.
2. Ispod imena gosta piše što na njemu radi i, za radno okruženje, čije je. Stupac {t:machine.state} pokazuje radi li; gost kojeg je netko zaustavio žut je, a gost kojeg je zamijenilo vraćanje kaže {t:machine.guest.replacedAt} s datumom.
3. Stupac {t:machine.addresses} pokazuje prve dvije adrese na kojima se gost dohvaća, bez adresa Dockerovih mreža; ostale se vide kad pokazivač stane iznad. Stupac {t:machine.resource.cpu} kaže u postocima koliko su zauzete gostove jezgre, a koliko ih ima stoji pod {t:machine.guest.details}; {t:machine.resource.memory} koliko troši od svog stropa, oboje u GB; {t:machine.chart.network} što upravo šalje i prima, u MB/s; a u Ponistri {t:docker.kind.containers} koliko njegovih Docker kontejnera radi. Stupac {t:machine.backup.last} kaže kad je gost zadnji put kopiran, {t:machine.backup.failed} ili {t:machine.backup.waiting}.
4. Na kraju retka gosta, i na desni klik, su {t:machine.guest.start}, odnosno {t:machine.guest.restart} i {t:machine.guest.stop} dok radi. Za više gostiju odjednom dugo pritisnite gosta ili ga pritisnite uz {k:Mod}, dodajte ostale iz bilo koje skupine i odaberite radnju na traci izbora. Desni klik ili dugi pritisak na jednog gosta nudi i {t:computers.rename}: gost tada nosi naziv po želji, a s praznim poljem opet svoj tehnički naziv, s velikim početnim slovom.
5. Pritisnite ime gosta da otvorite [njegovu stranicu](help:computers/machine-guest).

### Novi gost

1. Pritisnite {t:machine.guest.new} i odaberite recept iz njegove skupine. {t:machine.recipes.back} vraća na popis recepata.
2. Upišite {t:machine.guest.name}. Ako ne odgovara, obrazac kaže: {t:machine.guest.nameRule}
3. Odaberite razred ({t:machine.guest.class}): {t:machine.class.production}, {t:machine.class.work} ili {t:machine.class.build}. Razred određuje koliko se često gost kopira.
4. Promijenite procesor, memoriju i {t:machine.disk} ako ono što daje recept nije dovoljno. Volumeni recepta ({t:machine.guest.volumes}) stoje ispod s putanjama i veličinama; veličina im se mijenja na stranici gosta kad je napravljen.
5. Ispunite ono što recept traži. Slika se bira kroz {t:machine.iso.choose}, žičani priključak kroz {t:machine.port.choose}, izbor kroz {t:machine.choice.choose}. Mapa ovog poslužitelja koju recept predlaže, kao `/mnt/apps/` s imenom gosta, prati ime dok ga upisujete; poslužitelj je stvara s gostom i zadržava kad se gost obriše. Prazna znači da gost ne dobiva mapu.
6. Za radno okruženje upišite vlasnika ({t:machine.guest.owner}): račun ili e-adresu računa Ponistre; prazno polje znači vaš račun. Konzolu i datoteke gosta otvara samo vlasnik.
7. Pod {t:machine.network} ostavite {t:machine.network.recipe}, odnosno {t:machine.network.nat} za recept bez vlastite mreže, ili odaberite {t:machine.network.lan} ili drugu mrežu poslužitelja; odaberite ili upišite {t:machine.network.vlan} ako gost pripada nekom; na {t:machine.network.lan} to je jedan od onih koje nudi poslužitelj.
8. Ispod obrasca recept kaže što njegov vatrozid propušta ({t:machine.recipe.opens}), ili: {t:machine.recipe.opensAll}
9. Pritisnite {t:machine.guest.create}. Gost se pokazuje kao da se izrađuje, a zatim se pokreće.

### Seljenje gostiju na drugi poslužitelj

1. Na poslužitelju koji prima pritisnite {t:tree.actions} (⋯) uz {t:machine.guest.new} i odaberite {t:machine.transfer.receive}: poslužitelj otvara svoj Incus poslužitelju kojem date žeton, za jedan prijenos unutar sat vremena. Pritisnite {t:machine.transfer.token}, pa {t:control.copy} uz njega; žeton vrijedi do vremena koje piše uz {t:machine.transfer.until}.
2. Na poslužitelju koji šalje odaberite {t:machine.transfer.send} iz istog izbornika i zalijepite ga u {t:machine.transfer.tokenGiven}.
3. Označite goste koje šaljete, a pod {t:machine.transfer.volumes} navedite druge volumene koji idu s njima.
4. Označite {t:machine.transfer.move} da ih preselite: gosti se pokreću ondje i odlaze s ovog poslužitelja, zadržavajući identitet. Bez toga: kopije stižu zaustavljene, s novim MAC adresama, a gosti ostaju ovdje.
5. Pritisnite {t:machine.transfer.start}.

### Instalacijske slike

1. Pritisnite {t:tree.actions} (⋯) uz {t:machine.guest.new} i odaberite {t:machine.isos}. Pritisnite {t:machine.iso.upload} i odaberite ISO datoteku. {t:machine.iso.sending} pokazuje dokle je stigla.
2. Tablica pokazuje stupce {t:machine.iso}, {t:machine.size} u GB i {t:machine.iso.added}; bez slika kaže {t:machine.isos.none}
3. Pod {t:machine.actions}, {t:machine.iso.delete} pita {t:machine.iso.deleteHeading} i uklanja je nakon potvrde.

### Uvoz iz Proxmoxa

1. Pritisnite {t:tree.actions} (⋯) uz {t:machine.guest.new} i odaberite {t:machine.import}. Otvara se {t:machine.import.heading}.
2. Pritisnite {t:control.copy} uz {t:machine.import.key}, koji tada kaže {t:control.copied}, i dodajte ključ u rootov `authorized_keys` na Proxmox računalu.
3. Upišite {t:machine.import.host}, {t:machine.import.vmid} kontejnera te {t:machine.guest.name} i razred ({t:machine.guest.class}) gosta.
4. Pod {t:machine.import.bridges} spojite svaki most Proxmoxa koji kontejner koristi s mrežom ovog poslužitelja; prvi je par `vmbr0` s LAN-om poslužitelja. {t:machine.import.add} dodaje par, {t:machine.import.remove} ga uklanja.
5. Pod {t:machine.import.binds} spojite svako montiranje koje je Proxmox dao kontejneru izvana s {t:machine.import.hostPath}.
6. Označite {t:machine.import.dropFirewall} kad je kontejner imao pravila vatrozida Proxmoxa koja vam ne trebaju, i {t:machine.import.start} ako treba odmah raditi.
7. Pritisnite {t:machine.import.submit}. Gost se pokazuje kao da se uvozi dok ne bude na mjestu.

## Kako radi

Gost ulazi u skupinu recepta iz kojeg je nastao, osim ako se u njegovim postavkama ne odabere druga skupina. Gost uvezen iz Proxmoxa ili vraćen iz kopije ide među radna okruženja kad ima vlasnika, među gradnju kad mu je razred {t:machine.class.build}, a inače pod {t:machine.guests.other}.

Radno okruženje pripada računu, prema zadanom onom koji ga je izradio. Gost drugog računa ostaje na popisu, ali samo njegov vlasnik otvara njegovu konzolu i datoteke njegovih snimki i kopija.

{t:machine.network.recipe} je mreža za koju je recept pisan. {t:machine.network.nat} izlazi van kroz poslužitelj, ali se do njega ne dolazi iz LAN-a; {t:machine.network.lan} stavlja gosta u LAN kao zasebno računalo. VLAN spaja gosta s tim VLAN-om mreže poslužitelja.

Instalacijska slika čeka na poslužitelju recept virtualnog stroja koji se s nje instalira.

Uvoz kopira kontejner preko SSH-a kao root, vlastitim ključem poslužitelja, i zadržava njegove MAC adrese, pa zadržava i adrese u DHCP-u. Sve što se ne može prenijeti završava uvoz greškom i ne ostavlja ništa za sobom; kontejner na Proxmoxu se ne mijenja. Njegov vatrozid nastaje kad je na mjestu, i tek se tada pokreće.

## Ograničenja

- {t:machine.guests.closed} {t:machine.guest.new} i {t:machine.import} su do tada sivi.
- Na poslužitelju bez mosta LAN-a recept za LAN ide umjesto toga na prvu mrežu poslužitelja, označenu s {t:machine.network.noLan}.
- Dok na poslužitelju nema instalacijske slike, izbor slike kaže {t:machine.iso.none}, a dok nijedan žičani priključak nije odvojen za goste, izbor priključka kaže {t:machine.port.none}.
- {t:machine.iso.nameRule}
- Iz Proxmoxa se uvoze samo kontejneri, ne virtualni strojevi. Uređaj koji je kontejner koristio, a ovaj poslužitelj ga nema, ruši uvoz.
- Gost koji se izrađuje ne može se obrisati dok ne bude gotov ili ne padne.

## Povezano

- [Stranica gosta](help:computers/machine-guest)
- [Kopije](help:computers/machine-backups)
- [Stranica računala](help:computers/machine)
