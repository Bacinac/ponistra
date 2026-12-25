# Dodavanje računala

Administrator za novo računalo izrađuje datoteku `install.conf` s jednokratnim kodom, pa se računalo s Ponistra OS-om instalira sa sticka bez pitanja i samo upiše u Ponistru.

## Kako se koristi

1. Otvorite {t:rail.computers} ili {t:admin.title}, {t:computers.title}.
2. Pritisnite {t:computers.add} i pod {t:watches.machine} ostavite {t:watches.machine.os}. Za poslužitelj s drugim Linuxom odaberite {t:watches.machine.other}, kako opisuju [Serveri bez Ponistra OS-a](help:computers/servers).
3. Odaberite {t:computers.install.role}: {t:computers.install.role.workstation} ili {t:computers.install.role.server}.
4. Upišite {t:computers.install.hostname}. Prazno polje znači {t:computers.install.hostname.auto}.
5. Odaberite {t:computers.install.language} ({t:computers.install.language.hr} ili {t:computers.install.language.en}) i {t:computers.install.keyboard}: {t:computers.install.keyboard.language}, {t:computers.install.keyboard.hr} ili {t:computers.install.keyboard.us}.
6. Pod {t:computers.install.network} odaberite {t:computers.install.network.dhcp} ili {t:computers.install.network.static}. Stalna adresa traži {t:machine.network.cidr}, {t:machine.network.gateway} i po želji {t:machine.network.dns}.
7. Radnoj stanici koja se spaja bežično upišite {t:computers.install.wifi} i {t:computers.install.wifiPassword}. Poslužitelju upišite {t:computers.install.sshKey}, po jedan ključ ili adresu popisa ključeva u retku, ili `none`. Primjer obaju oblika prikazuje se kao {t:computers.install.sshExample}.
8. Upišite {t:computers.install.password} i ponovite je u polju {t:computers.install.passwordAgain}.
9. Provjerite polje {t:computers.install.serial}. Ostavite ga praznim za odabir {t:computers.install.onlyDisk}. Pod {t:computers.install.disk} odaberite {t:computers.install.empty}, {t:computers.install.free} ili {t:computers.install.erase}. Na poslužitelju ostavite kvotu praznu za uobičajeni raspored ili unesite cijeli broj GB za skup podataka. Skupu za medije pripada ostatak nakon izdvajanja prostora za goste i pričuvu.
10. Pritisnite {t:computers.install.make}. Pojavljuje se {t:computers.code} s rokom ({t:computers.code.expires}).
11. Pritisnite {t:computers.install.download}. Kopirajte datoteku na stick, uz datoteku koja je već na njemu.
12. Pod {t:computers.sticks} preuzmite {t:computers.stick.network} ili {t:computers.stick.full} trenutačnog izdanja i zapišite ga na stick prije nego što na nj kopirate datoteku.

### Uvoz s Linuxa

Prije unosa odgovora odaberite {t:computers.install.direct}. Na izvornom računalu pokrenite `python3 ponistra-inventory-send.py` s pristupom postavkama koje želite prikupiti. Ostavite obrazac otvoren. Skripta šalje popis ovoj Ponistri putem HTTPS-a uz tajni jednokratni kod koji vrijedi deset minuta. Nakon uporabe izbrišite skriptu.

Za lokalnu datoteku odaberite {t:computers.install.collect}, na izvornom računalu pokrenite `python3 ponistra-inventory.py > inventory.json`, zatim odaberite {t:computers.install.import} i odaberite datoteku.

Provjerite naziv, adresu, pristupnik, DNS i žičani priključak. Usmjeravanje ostaje na postojećem usmjerniku. VLAN-ovi, gosti, točke montiranja i skupovi podataka služe samo za pregled. Uvoz ne vraća podatke ni postavke sigurnosnih kopija. Za prijenos javnih ključeva odaberite {t:computers.install.useKeys} i prije izrade datoteke provjerite svaki ključ. Svaki uvoz poništava odabir brisanja. Ako ima više diskova, odaberite jedan. Serijski se broj mora točno podudarati.

Dok obrazac prikazuje {t:computers.install.wait}, provjerite do kada vrijedi prijenos. Nakon prijenosa provjerite pristupnik u retku {t:computers.install.router}. Prije preseljenja gostiju pregledajte retke {t:computers.install.mounts} i {t:computers.install.serialDevices}.

Na poslužitelju unosom kvote ({t:computers.install.quota}) dobivate odvojene skupove za podatke i medije u istom spremištu. Za zadani raspored ({t:computers.install.auto}) polje ostavite prazno.

### Proba udaljenog pokretanja

Samo za izdvojene probe. Postupak nije provjeren na fizičkoj opremi. Nemojte ga izvoditi na računalima u produkciji. Provjerite postoji li neovisan način upravljanja računalom tijekom cijelog ponovnog pokretanja.

Uvezeni poslužitelj zahtijeva TPM 2.0, UEFI, naziv, stalnu adresu s DNS-om, žičani priključak, izravno upisane javne SSH ključeve i izričit odabir brisanja odabranog diska. Nakon izrade datoteke odaberite {t:computers.install.remote}. Skripta sadržava kod za upis. Čuvajte je kao tajnu i upotrijebite u roku od dva sata.

Kao root pokrenite `python3 ponistra-remote.py` za provjeru slike bez ponovnog pokretanja. Argumenti `trial --independent-access` ponovno pokreću računalo iz radne memorije. Ponistra mora primiti potvrdu uspješne probe za taj profil prije nego što dopusti instalaciju. Argumenti `install --independent-access --erase SERIAL` ponovno pokreću računalo i odobravaju brisanje diska s navedenim serijskim brojem. Nakon uporabe izbrišite skriptu.

## Kako radi

Kod vrijedi 7 dana i samo za jedno računalo, a prikazuje se samo jednom; Ponistra pamti samo njegov sažetak, a u popisu {t:computers.codes} pokazuje njegov završetak. Datoteka nosi javnu adresu ove Ponistre, kod i lozinku računa admin kao argon2id sažetak, nikad samu lozinku. Lozinka Wi-Fi mreže zapisuje se u datoteku kakva jest, pa stick nakon instalacije čuvajte ili obrišite.

Računalo se pri prvom pokretanju upiše u Ponistru tim kodom i preda joj ključ za oporavak diska. Vi postajete njegov prvi upravitelj, a računalo se pojavljuje u {t:rail.computers}. Na vlastitu stranicu računala na njegovoj adresi u lokalnoj mreži upravitelji se prijavljuju Ponistrinim računom, a račun admin ostaje za kad Ponistra nije dostupna.

Odgovori se provjeravaju kao što ih provjerava instalacija, pa stick ne staje zbog krive vrijednosti. Ono što ostane prazno, kao uloga ili naziv, instalacija pita u obrascu na mobitelu ili računalu u istoj mreži. {t:computers.install.network.dhcp} je zadana mreža, a disk se bez {t:computers.install.erase} briše samo ako je prazan ili na njemu već je Ponistra OS.

{t:computers.stick.network} je manji i sustav preuzima tijekom instalacije; {t:computers.stick.full} ga nosi sa sobom. Popis izdanja Ponistra čita s poslužitelja izdanja Ponistra OS-a.

## Ograničenja

- {t:computers.install.invalid} Provjerite nedostaje li serijski broj diska ili se ponavlja.
- {t:computers.install.noTpm}
- {t:computers.install.needsKeys} Provjerite ključeve ili upišite ključ izravno.
- {t:computers.error.invalid_disk}
- {t:computers.error.invalid_data_gb}
- {t:computers.error.remote_unavailable}

- Dodaje samo administrator, a kod traži [potvrdu da ste to vi](help:account/confirm).
- {t:computers.install.passwordDiffers}
- {t:computers.error.public_url_not_https}
- {t:computers.error.name_taken} Odaberite drugi naziv ili ostavite polje prazno.
- {t:computers.error.invalid_name}
- {t:computers.error.invalid_network} Adresa ne smije biti adresa same mreže, a pristupnik mora biti u njoj.
- {t:computers.error.invalid_wifi}
- {t:computers.error.invalid_wifi_password}
- {t:computers.error.wifi_server}
- {t:computers.error.invalid_ssh_key} Ključ se piše u jednom retku, kao u datoteci `.pub`; `none` ne ide uz druge ključeve.
- {t:computers.error.invalid_password}
- {t:computers.error.release_unreachable} Datoteka i kod vrijede i dalje; stick preuzmite kasnije.

## Povezano

- [Infra](help:computers/computers)
- [Potvrda da ste to vi](help:account/confirm)
