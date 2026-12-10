# Oporavak

Kad se računalu s Ponistra OS-om ne može pristupiti kroz njegovu stranicu ni kroz Ponistru, vraćaju ga njegov zaslon, SSH i ključ za oporavak diska.

## Kako se koristi

### Čitanje zaslona

1. Pogledajte zaslon računala. Prva konzola, tty1, umjesto prijave pokazuje stanje: što je računalo, adrese na kojima se dohvaća i što ne valja, a osvježava se sama.
2. Na drugoj konzoli, na primjer {k:Alt-F2}, prijava pokazuje naziv sustava, naziv računala, njegovu stranicu i `Alt+F1 Status`. {k:Alt-F1} vraća na stanje.

### Kad disk traži ključ

1. Pokretanje koje traži ključ diska znači da ga TPM više ne otpušta, kao nakon ažuriranja firmvera ili vraćenih ključeva Secure Boota.
2. U Ponistri otvorite {t:rail.computers}, računalo, i pod {t:computers.secret.recovery_key} otvorite ključ.
3. Upišite ga na računalu: 20 znamenki, s crticama ili bez njih.
4. Ili, kad nikog nema za računalom, otključajte ga preko SSH-a s računala čijim je ključem poslužitelj instaliran: `ssh -p 2222 root@<adresa>` i upišite ključ kad ga zatraži.
5. Računalo pri tom pokretanju disk ponovno zapečati u TPM, pa sljedeće pokretanje ne traži ključ.

### Lokalni račun

1. Prijavite se na računalo preko SSH-a kao root administratorovim ključem.
2. `ponistra-agent account set <ime>` postavlja lozinku lokalnog računa stranice, a dodaje ga kad je nov.
3. `ponistra-agent account list` ih navodi, `ponistra-agent account delete <ime>` briše jedan.

### Povratak na prethodnu sliku

1. Na stranici računala otvorite {t:machine.page.system} i pod {t:machine.image} pritisnite {t:machine.image.rollback}.
2. Ponovno pokrenite računalo.

## Kako radi

Poslužitelj nema grafički sloj i na konzoli ništa ne pita, pa ga kvar nikad ne ostavlja da čeka nekoga za sobom: dohvaća mrežu, SSH i svoju stranicu, a kvar javlja na tty1, u svojim upozorenjima i Ponistri.

Hardverski watchdog ponovno pokreće računalo kojem se jezgra smrzne. Nakon pokretanja koje prethodno nije čisto završilo (watchdog, kernel panic, gašenje koje je zapelo ili nestanak struje) računalo diže upozorenje s vremenom i zadnjim što je prethodno pokretanje zapisalo. Ono nestaje dan kasnije.

Novu sliku koja tri puta padne na provjerama zdravlja sama zamjenjuje prethodna. Ključ za oporavak živi samo u Ponistri: računalo ga predaje odmah nakon upisa i ne čuva kopiju. Svako njegovo otvaranje se bilježi.

## Ograničenja

- Otključavanje preko SSH-a odgovara samo na priključku 2222 i samo ključevima s kojima je poslužitelj instaliran; radna stanica bez njih otključava se na svom zaslonu.
- Nova lozinka ili obrisan račun odmah završavaju sesije tog računa.
- Računalo koje je napustilo Ponistru ondje zadržava ključ dok ga upravitelj ne obriše u Ponistri.

## Povezano

- [Ažuriranja Ponistra OS-a](help:computers/updates)
- [Infra](help:computers/computers)
- [Ponistra OS](help:computers/ponistra-os)
