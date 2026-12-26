# Infra

The Ponistra OS computers you manage are run from Ponistra: their state on one screen, their pages, alerts, managers, disk recovery key and backup password. Docker hosts stand beside them.

## How to use it

### Opening a computer

1. On the module bar, press {t:rail.computers}. An administrator also reaches it through {t:admin.title}, {t:computers.title}.
2. In {t:computers.infrastructure}, select a computer or one of its Docker guests. If you manage the network, select a site linked to the computer to open its map. The bars in the rows below show CPU, memory and disk usage. The first page has a line for each computer you manage, with the version of Ponistra OS and the update channel ({t:computers.channel.stable} or {t:computers.channel.test}), and {t:machine.pressure.busy} or {t:machine.pressure.congested} while something slows the computer. Its alerts stand above the lines, not on them. A computer that is not connected says {t:computers.offline} and when it was last seen, without measurements.
3. The lines stand in columns whose heads name the unit: {t:machine.resource.cpu} in %, {t:machine.resource.memory} as used / total in GB and {t:machine.chart.network} in MB/s now; {t:computers.disk.fullest} with the fullest pool or data disk, used / total in GB, and its name; {t:docker.kind.containers} (running / all) when its guests run Docker; for a server also {t:machine.guests} (running / all), red while a guest that should run does not, and {t:computers.backup} with the age of the newest one. On a phone each value carries its name, {t:computers.disk} for the disk. A measure a computer does not have stands as —. The charts of the last 90 minutes are on the computer's {t:machine.page.overview}. {t:computers.backup.none} and {t:computers.backup.unset} stand where there is no backup. Press a measure for its detail.
4. Beside a line's name one icon counts what is wrong with it, only while there is something: a yellow triangle for {t:machine.alert.warning} or a red circle once one is {t:machine.alert.critical}, with the number beside it and each in a few words on hover. It counts the computer's alerts of level {t:computers.severity.warning} and {t:computers.severity.critical} that are not ignored (one of level {t:computers.severity.info} stands only on the computer's page), guests another machine now leads ({t:computers.copies.ledAway}), copies the server runs itself ({t:computers.copies.leads}), guests it holds stopped ({t:machine.standby.held}), a standby installation that would not take Ponistra over from that server and its guests' Docker hosts that do not answer; on a server with another Linux its faults. Failed containers are counted on the {t:docker.kind.containers} tile, and a computer, Docker host or server that does not answer says so by its state. The icon opens the line's page, where each stands with what can be done about it and {t:machine.alert.ignore}; all of them together stand on the page of alarms.
5. A Docker host without Ponistra OS has the same line, with its CPU, memory, disk, network and containers. An administrator sees the servers with another Linux that Ponistra watches the same way.
6. The left column groups them under {t:computers.servers}, {t:computers.workstations} and {t:docker.kind.containers}, each computer with the icon of its state, whose tooltip says {t:computers.connected} or {t:computers.offline}, with its system under the name (Ponistra OS with its version and channel, a server with another Linux its own system), a flask while it follows the test channel, the congestion mark and the number of what is wrong with it, counted as in its line, red once one is {t:machine.alert.critical}. {t:docker.kind.containers} opens the list of every Docker host, which the column then shows too: a guest's row leads to the guest's page, where its containers are, and the column stays open there; only a Docker host without Ponistra OS has a page of its own. A red circle beside the heading means a failure on one of them. Drag a row with the mouse to put a group in your own order, or choose {t:tab.up} or {t:tab.down} after a right click or, on a touch screen, after a long press. The first page follows the order, which is yours alone; rows you never placed follow by name. A computer that was installed anew and enrolled again under another name says Replaced by with the name of its new entry in the tooltip of its state, in its line, there and beside its name on its page.
7. Press a computer. Below its name are the computer's pages, the same as on its own page. {t:machine.page.system} also has what Ponistra keeps of it, also while the computer is not connected.
8. {t:computers.rename}, on a long press or right click on the computer's name on its page, in {t:tree.actions} (⋯) at the top of its page, or on a right click in the left column, gives it a name of your choice while it is connected. Left empty, the computer goes by its hostname again. {t:machine.rename} on {t:machine.page.system} changes the hostname itself.
9. While there is nothing to show, the page says: {t:computers.none}

### What Ponistra keeps of a computer

1. Open the computer and press {t:machine.page.system}.
2. Under {t:computers.managers}, press {t:computers.manager.add}, choose a person and press {t:computers.manager.addButton}; {t:tree.cancel} closes the field. A right click or long press on a manager's name offers {t:computers.manager.remove}.
3. Under {t:computers.secret.recovery_key} and {t:computers.secret.backup_password} stands {t:computers.secret.kept} with the time the computer handed them over, and under the key {t:computers.secret.disk} with the identifier of the encrypted disk it opens. Press {t:computers.secret.show} and confirm it is you. The key stands large in groups of four characters; {t:computers.secret.copy} copies it.
4. {t:computers.openings} lists who opened which secret, when and from which address.
5. On the computer's page press {t:tree.actions} (⋯) at the top and choose {t:computers.remove}. While Ponistra keeps the recovery key, the dialog offers {t:computers.remove.openKey}: open it and keep it before you confirm the removal.
6. Right-clicking a computer in the left column offers {t:machine.page.system} and {t:computers.remove.button}. For several computers at once long-press a computer or press it with {k:Mod}, add the others and choose {t:computers.remove.button} on the choice bar. The confirmation reads: {t:computers.remove.many} Several computers are removed at once only while Ponistra keeps a recovery key for none of them; remove a computer with a key on its own, so that you keep the key first.

### Workstation: users and taskbar

1. Open a workstation and press {t:machine.page.system}.
2. Under {t:computers.persons}, press {t:computers.person.add}, choose a person and press {t:computers.manager.addButton}. Only these people sign in at the computer's screen, and the files of the computer belong to whichever of them is signed in on it. A right click or long press on a name offers {t:computers.person.remove}.
3. Under {t:computers.taskbar} stands {t:computers.taskbar.following} and the office's apps. {t:computers.taskbar.own} gives the computer a list of its own, which starts as the office's; {t:computers.taskbar.followOffice} brings it back to the office's list.
4. On a list of its own, press {t:computers.app.add}, choose the {t:computers.app.kind} and press {t:computers.app.addButton}:
   - {t:computers.app.kind.ponistra-path}: a {t:computers.app.page} of Ponistra, such as Mail or Files.
   - {t:computers.app.kind.guest}: a {t:computers.app.server} you manage and a {t:computers.app.guest} on it; the app opens the guest's console.
   - {t:computers.app.kind.url} and {t:computers.app.kind.player}: a {t:computers.app.name} and an {t:computers.app.address} that starts with https://.
5. {t:computers.app.up} and {t:computers.app.down} change the order, {t:computers.app.remove} removes an app. Every change is saved at once.
6. An administrator makes the office's list in the left column under {t:computers.taskbar.office}, the same way.

{t:computers.alarms} below them in the left column opens every [alarm](help:computers/alarms). Administrators can open sites and private router drafts under {t:sites.title}.

### Codes and computers without a manager

1. {t:computers.codes} lists the one-time codes you made that no computer has used yet: the code's end and its deadline. A right click or long press on a code offers {t:computers.code.delete}, which cancels it.
2. An administrator sees under {t:computers.orphaned} the computers nobody manages any more; a right click or long press on one offers {t:computers.takeOver}, which makes them its manager.

## How it works

A computer stays connected to Ponistra over a link it opens itself, so it needs no public address or open port. The computer's pages in Ponistra send each request over that link, and the computer runs it as your account, by your email address, and records it among its tasks. What only the computer's own page may do, enrolling in Ponistra and leaving it, is not offered here. An ISO file for a guest is first uploaded to Ponistra in pieces, and Ponistra then sends it to the computer.

While a computer is not connected, its name shows {t:computers.offline} and when it was last connected, and its pages show an error rather than old data.

Only a manager sees a computer. An administrator sees {t:rail.computers} even without a computer. The first manager is the administrator who made the code the computer enrolled with; any manager adds other users of the installation. A computer always keeps at least one manager, so the last cannot be removed. When no manager is active any more, for example because their account was deleted, the computer appears to administrators under {t:computers.orphaned}. A person who is not a manager but owns a guest on the computer opens only that guest's console and snapshot files; the computer checks the ownership.

An alert that arises, changes its level or clears is sent to every active manager as a [notification](help:account/notifications) that opens the computer. An alert of level {t:computers.severity.critical} is sent with the highest urgency. While it lasts, the notification comes again every 12 hours. Alerts are not sent by email. An alert ignored on the [computer's page](help:computers/machine) is not sent and does not count beside the computer's name until it says something else or arises anew.

The managers are also notified when a server has been off its link for 2 minutes. After a restart from Ponistra, or when a new version was staged from it within the last 24 hours, the alarm waits 15 minutes. Ponistra's own restart is not told as a server's fault. A workstation that is off is no fault. While a meeting runs, Ponistra holds every server every minute for 3 minutes, so nothing a server starts by itself, the network going back to its preferred side or a guest back from its copy, cuts the call; the meeting's end lets them go.

A guest is faulty when it ran, has not for 2 minutes and nobody stopped it on the server's page. A guest that has an owner and does not start with the server is not told of. A container is faulty when Docker marks it unhealthy, when it restarts over and over, or when it should run and cannot start; one stopped by hand is no fault. A Docker that does not answer is told of after 10 minutes. Of the containers of a guest with an owner only the owner is notified, if a manager too. While a server is off its link, its guests and containers are not told of separately.

The computer hands over its recovery key and backup password by itself, and Ponistra keeps them encrypted. Every opening asks you to [confirm it is you](help:account/confirm) and is recorded on the computer with the person, time and address; the list shows the latest 100. A deleted person stands as {t:computers.someone}. An opened secret stays on the screen until you leave the page.

Managers sign in to the computer's own page with their Ponistra account through an application Ponistra keeps for the computer under its hostname. A new hostname renames it too; the name of your choice is kept on the computer and changes neither. When the computer leaves Ponistra or is removed, the application goes and nobody signs in through Ponistra any more.

Removing deletes the computer from Ponistra with its key and password and ends its link; the computer can then enroll again only with a new code. The recovery key in Ponistra is its only copy: the computer deletes it as soon as it hands it over, and when it replaces it, it hands over the new one. Without it the disk does not open when the TPM refuses, such as after a change of Secure Boot or the BIOS, or another mainboard. On the computer's screen the key is typed with dashes, without them or with spaces. A computer that left Ponistra from its own page stays on the list with its key and password, but its pages no longer open. The key comes with the disk it opens, and the computer asks Ponistra each time it connects which disk its key opens: when Ponistra keeps none, such as after the computer left another Ponistra and enrolled here, or one of another disk, the computer makes a new key, hands it over and only then deletes the old one from the disk. A key handed over before Ponistra kept the disk is renewed this way once.

When a computer is installed anew and enrolled again, its old entry stays with a key that no longer opens anything. Ponistra recognises the same computer by its maker, model and serial number: an entry that is not connected, enrolled before another entry of the same computer whose newest key opens another disk, shows Replaced by with that entry's name and is removed with {t:computers.remove.button} as any other. A computer whose firmware gives no real serial number is never marked so.

A workstation's taskbar holds the apps Ponistra sends the computer over its link, at most 12 and one OPUS Player. The office's list holds for every workstation without a list of its own. The default list contains Ponistra, {t:rail.files}, {t:rail.mail} and {t:rail.calendar}. An app that opens a site gets the site's own icon, which Ponistra finds once and keeps with the list; where it finds none, the taskbar shows the icon of the app's kind. Ponistra sends the list right after every change and each time the computer connects, and a computer that is not connected keeps the last list it got. The message {t:computers.taskbar.unsent} names the connected computers that did not take the list.

On a workstation enrolled in Ponistra, one Ponistra password opens the screen, its lock and Ponistra, for the people under {t:computers.persons} alone; no local password does. The computer asks Ponistra at every sign-in and unlock, which checks the password as its own sign-in does, directory passwords included, and counts a wrong one as a failed sign-in. An account with an authenticator app also gives its code when signing in after the computer starts or after a sign-out, never at the lock. The browser of the person who signed in opens in Ponistra without another sign-in, in a browser profile and a folder of their own. While Ponistra cannot be reached, the lock opens with the password last checked on that computer, and someone who never signed in there cannot sign in. A person removed from the list is signed out the next time the computer asks. The journal records such a sign-in as {t:journal.way.workstation}. An order given to a computer through Ponistra (a restart, a system update, taking the pair's addresses, starting a guest's standby copy and returning from it) is recorded by the journal as {t:journal.kind.machine_ordered}, with the person who gave it.

The congestion mark comes from the computer's last minute of measurements; its description says what slows the computer. The page asks every connected computer each minute. What a computer did not answer within 10 seconds shows as a dash, described as {t:computers.unsaid}.

A workstation that is off is no problem and comes last. Guests put aside by a restore and stopped copies of another machine's guests are not counted among {t:machine.guests}.

The list and the state are read again as soon as they change, without reloading the page.

## Limits

- Only an administrator adds new computers, with {t:computers.add}.
- {t:computers.secret.none} The computer hands the secret over after its installation; until then there is nothing to open.
- {t:computers.error.computer_offline} The computer is off or has no network; wait until it connects again.
- {t:computers.error.computer_timeout} and {t:computers.error.stream_not_opened} The computer is busy or the link breaks; try again.
- {t:computers.error.request_too_large} The request does not fit the link; a file goes through an upload.
- {t:computers.error.forbidden} You neither manage that computer nor own the guest.
- {t:computers.error.not_found} The computer was removed or you no longer manage it.
- {t:computers.error.last_manager} Add another manager first.
- {t:computers.error.invalid_user} A manager can only be an active user of the installation, not a visitor or a shared mailbox.
- {t:computers.error.not_kept} The computer has not handed that secret over yet.
- {t:computers.error.secret_unreadable} The key the secret was encrypted with no longer exists on the installation; tell the administrator.
- {t:computers.error.invalid_upload} The file's upload did not finish; upload it again.
- {t:computers.error.invalid_taskbar} An app lacks a name of up to 40 characters or an https:// address, or the list has more than 12 apps or two OPUS Players.
- {t:computers.watch.unsupported} Update Ponistra OS; until then the server watches nothing.
- {t:computers.watch.failed} The server did not take its targets; Ponistra tries again every minute.
- A server whose Ponistra OS does not know the hold is told of with "Update the server's Ponistra OS: it cannot hold back changes during a meeting", and one that refuses it with the reason.
- A server can watch only while an administrator has {t:alarms.telegram} turned on.
- {t:computers.error.watch_address} {t:computers.error.watch_no_address}
- {t:computers.error.not_server} Only a server watches.
- {t:computers.error.not_workstation} Only a workstation has users and a taskbar.
- A workstation's screen takes no passkey: someone whose sign-in needs a passkey, or whose only second factor is one, does not sign in there.
- Only an administrator makes the office's list.

## Related

- [Files of guests on computers](help:files/guests)
- [Notifications](help:account/notifications)
- [Confirming it is you](help:account/confirm)
- [The server's page](help:computers/machine)
