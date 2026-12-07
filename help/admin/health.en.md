# System health

In one place an administrator sees the installation's version, the problems Ponistra found by itself, whether its services answer, the backups, the storage used and what waits in the queues.

## How to use it

1. Open {t:admin.title} and choose {t:health.title}.
2. If {t:health.problems} stands at the top, read what is not working and since when.
3. Under {t:health.services}, see whether each service says {t:health.answers} or {t:health.silent}.
4. Under {t:health.snapshots}, check {t:health.snapshots.newest} and {t:health.snapshots.due}.
5. To get faults on a phone, press {t:health.offsite.set} under {t:alarms.telegram} and turn on {t:alarms.telegram.send}. Type the {t:alarms.telegram.token}, which BotFather gives in Telegram, and the {t:alarms.telegram.chat} (a number, with a minus for a group, or a channel's public name with @), press {t:alarms.save} and confirm it is you. Then press {t:alarms.telegram.test}; the page says {t:alarms.telegram.sent} once Telegram took it.
6. To hear when Ponistra itself stops, type the {t:alarms.monitor.url} under {t:alarms.monitor}: the address of a check from a service such as healthchecks.io, expected every minute. An empty field stops the calls.
7. Under {t:health.storage} and {t:health.queues}, see how much storage is used and what is waiting.

## How it works

The top of the page shows the installation's {t:status.version}. The page reloads itself every 30 seconds.

### Problems

While it runs, Ponistra checks by itself every 5 minutes what this page shows. A problem is raised only once it lasts: a service not answering after 10 minutes, a queue after an hour in which items wait and none is finished, and late backups ({t:health.problem.snapshots}) and late archiving of the database's changes ({t:health.problem.archive}) after an hour, as the first backup after an update may take that long. A [user source](help:admin/sources) that cannot be read ({t:health.problem.source}) is raised after 2 hours, with its name. A [standby installation](help:admin/standby) that does not follow ({t:health.problem.standby}) or an old primary that waits ({t:health.problem.replaced}) is raised after 10 minutes, and the pair's address the primary does not hold ({t:health.problem.address}) after 2 minutes. A late {t:health.offsite} ({t:health.problem.offsite}) and a disk with less than 10% free are raised at once.

A raised problem stands under {t:health.problems} with the time it was first seen ({t:health.problems.since}), is written to the [journal](help:admin/journal) and reaches as a notification the browsers of every administrator who turned notifications on. A stalled queue is described as {t:health.problem.queue}, a disk as {t:health.problem.disk}. While it lasts, the notification comes again every 12 hours. When the problem ends, a notification says so, it leaves the page and the journal notes it resolved.

### Telegram and the outside monitor

Only critical faults go to Telegram: their start, a reminder every 12 hours and their end. Of this page's problems, the disk, the backups, the archiving, the off-site copy and the standby installation with the pair's address are critical. So are a Ponistra OS server that cannot be reached, a guest or a container that is down and the computers' critical alerts. A message holds the name of what is faulty and what is wrong with it, nothing from documents, mail or conversations. Beside {t:alarms.on} stands the chat the messages go to; at first it is {t:alarms.off}. The token is kept encrypted and never shown again but for its last four characters. A message Telegram does not take is tried again every minute, for a day at most, and the problem {t:health.problem.telegram} is told to the browsers.

Ponistra calls the outside monitor's address every minute only while it really checks for faults. When it stops, or the checking alone does, the call stays out and the outside service tells you. The page shows {t:alarms.monitor.called} with its time, and {t:alarms.monitor.waiting} before the first one.

### Services

{t:health.service.database}, {t:health.service.converter}, {t:health.service.printer}, {t:health.service.ocr} and {t:health.service.meetings} are checked on every load. {t:health.service.relay} is shown only on an installation that has one. {t:health.service.outside} checks whether the meetings' server is reached at the installation's public address, and {t:health.service.dns} shows only with a token for the DNS records and tells whether the last following of the address worked; [Network](help:admin/network) describes both.

### Backups

Backups are made every night and before every update. Beside {t:health.snapshots.newest} and {t:health.snapshots.due} the page shows when the last one was made and when the next is due, and beside {t:health.snapshots.count} how many are kept. When the night's backup is missing, a warning appears here with the command that shows the reason, and while there is no backup yet it says: {t:health.snapshots.none}

Between two backups Ponistra saves the database's changes and the new files every 15 minutes, and beside {t:health.snapshots.archived} the page shows when they were last saved. When they cannot be saved at all it says {t:health.snapshots.archiveError} with the reason, and when they are not saved in time: {t:health.snapshots.archiveLate} So the installation can be restored on its server to any moment of the last 7 days: `ponistra restore "2026-11-10 14:35"`. Without a moment `ponistra restore` brings back the newest state the backups hold, and with a backup's id the state when that backup was made. A file nothing uses any more stays on the disk for 7 more days, as a database restored to an earlier moment may need it.

### Storage and queues

Under {t:health.storage} the page shows how much the {t:health.stored.database} and the {t:health.stored.files} take, beside {t:health.stored.dead} how much the deleted files still waiting take, and for each disk how much of it is free. A disk is named by what it holds: {t:health.disk.files}, {t:health.disk.snapshots} or {t:health.disk.both}.

Under {t:health.queues} the page shows how many items wait in each queue: {t:health.queue.jobs} (waiting or running), {t:health.queue.ocr}, {t:health.queue.text} and {t:health.queue.batches}. The line {t:health.queue.unread} counts the files that were tried but cannot be searched, being damaged or too large.

## Limits

- Only an administrator opens the page.
- Until the off-site copy is set up, losing the server loses the backups too.
- A restore to a moment reaches back 7 days at most; older backups come back only as they were when they were made.
- Ponistra is stopped while a restore runs.
- A problem's notification reaches only an administrator who turned notifications on in some browser, and only while the installation sends notifications.
- While the server is down it does not check itself either: only the {t:alarms.monitor}, or another Ponistra OS server that watches Ponistra, tells of a server that is off.
- {t:alarms.telegram.unsent} Telegram's reason follows. When the chat is not found, send the bot a message first or add it to the group.
- {t:alarms.telegram.lost} Type it again.
- {t:alarms.monitor.failed} The reason follows; the address must begin with https://.

## Related

- [Off-site copy](help:admin/offsite)
- [Standby installation](help:admin/standby)
- [Journal](help:admin/journal)
- [Notifications](help:account/notifications)
