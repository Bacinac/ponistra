# Datoteke ovog računala

Na radnoj stanici s Ponistra OS-om {t:rail.files} pokazuju i datoteke samog računala: kućnu mapu, preuzimanja i USB diskove, s izbacivanjem diska.

## Kako se koristi

1. Na samom računalu uključite {t:seat.files.allow} (postavke računala, {t:seat.files.remote}).
2. U Ponistri na traci modula pritisnite {t:rail.files}.
3. U lijevom stupcu otvorite {t:files.thisComputer}; ispod su {t:files.seat.home}, {t:files.seat.downloads} i svaki USB disk pod svojim nazivom. Isto stoji na stranici {t:rail.files} dok nijedna mapa nije otvorena.
4. Pritisnite mjesto. Mapa se otvara pritiskom na njezin redak.
5. Prije vađenja USB diska otvorite ga i pritisnite {t:files.eject}. Kad se disk izbaci, otvara se {t:files.seat.home}, a disk se može izvaditi.

Otvaranje, uređivanje, nove mape, učitavanje, preuzimanje, preimenovanje, premještanje, brisanje i kopiranje rade kao na [lokaciji na mreži](help:files/network). Kopiranje i premještanje između računala, mrežnih lokacija i Ponistrinih mapa ide kroz [prijenos](help:files/manager).

## Kako radi

Ponistra ne otvara vezu prema računalu nego traži od njega da je otvori: računalo je stalno povezano s Ponistrom i kroz tu vezu šalje svoje datoteke. Zato računalo ne treba ni SSH ni javnu adresu i može biti iza NAT-a.

Datoteke vidi samo osoba prijavljena na zaslonu računala, jedna od osoba koje upravitelj računala navede pod {t:computers.persons} u Infrastrukturi. Računalo ih otvara samo tom računu i samo dok je na samom računalu uključeno {t:seat.files.allow}. Upravitelj računala ih ne vidi. Dopuštenje je svačije vlastito: sljedeća osoba koja se prijavi na zaslonu počinje bez njega.

Datoteke se otvaraju pod korisnikom zaslona računala i s njegovim pravima. Vide se samo kućna mapa i spojeni USB diskovi; ostatak sustava računalo ne otvara.

Dopuštenje se provjerava pri svakom zahtjevu. Kad se na računalu isključi, sljedeći zahtjev Ponistra odbija i zatvara otvorenu vezu.

USB disk računalo spaja čim se utakne. Disk koji nije spojen, na primjer nakon izbacivanja medija iz čitača kartica, spaja se kad ga otvorite. {t:files.eject} odspaja sve particije diska i gasi ga, pa se može sigurno izvaditi.

Popis mjesta čita se kad otvorite {t:rail.files} i ponovno nakon 10 sekundi, pa se novi disk pokaže kad se popis ponovno pročita. Svako otvaranje računalo bilježi kao zadatak. Veza se zadržava 2 minute nakon zadnjeg zahtjeva.

Brisanje na računalu je trajno: Ponistrino smeće ga ne čuva. Prva promjena može tražiti [potvrdu da ste to vi](help:account/confirm).

## Ograničenja

- {t:files.thisComputer} navodi samo radne stanice s Ponistra OS-om na kojima ste upravo prijavljeni. Radna stanica na kojoj je prijavljen netko drugi ili nitko, ili koja nije spojena, nije navedena. Ako ste prijavljeni na više njih, svaka stoji pod svojim nazivom.
- {t:error.seat_files_off} Dopuštenje se uključuje samo na računalu, nikad iz Ponistre.
- {t:error.seat_offline} Računalo je ugašeno ili nema mrežu; pokušajte kad se ponovno poveže.
- {t:error.seat_not_person} Na zaslonu računala prijavljen je netko drugi.
- {t:error.seat_nobody} Najprije se prijavite na zaslonu računala.
- {t:error.seat_unavailable} Računalo trenutačno ne može čitati svoje diskove; pokušajte ponovno.
- {t:error.seat_volume_missing} Disk je izvađen; osvježite popis.
- {t:error.seat_volume_busy}
- {t:error.not_a_volume}
- {t:error.seat_refused} Razlog računalo bilježi u zadacima.
- {t:error.location_unreachable} i {t:error.location_closed} znače da je veza s računalom prekinuta; pokušajte ponovno.

## Povezano

- [Datoteke](help:files/manager)
- [Datoteke na mreži](help:files/network)
- [Datoteke gostiju na računalima](help:files/guests)
