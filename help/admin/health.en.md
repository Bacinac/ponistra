# System health

In one place an administrator sees the installation's version, whether its services answer, the backups, the storage used and what waits in the queues.

## How to use it

1. Open {t:admin.title} and choose {t:health.title}.
2. Under {t:health.services}, see whether each service says {t:health.answers} or {t:health.silent}.
3. Under {t:health.snapshots}, check {t:health.snapshots.newest} and {t:health.snapshots.due}.
4. Under {t:health.storage} and {t:health.queues}, see how much storage is used and what is waiting.

## How it works

The top of the page shows the installation's {t:status.version}. The page reloads itself every 30 seconds.

### Problems

While it runs, Ponistra checks by itself every 5 minutes what this page shows. A problem is raised only once it lasts: a service not answering after 10 minutes, a queue after an hour in which items wait and none is finished, and late backups ({t:health.problem.snapshots}) and late archiving of the database's changes ({t:health.problem.archive}) after an hour, as the first backup after an update may take that long. A [user source](help:admin/sources) that cannot be read ({t:health.problem.source}) is raised after 2 hours, with its name. A [standby installation](help:admin/standby) that does not follow ({t:health.problem.standby}) or an old primary that waits ({t:health.problem.replaced}) is raised after 10 minutes, and the pair's address the primary does not hold ({t:health.problem.address}) after 2 minutes. A standby that for some reason would not take over by itself when the primary falls ({t:health.problem.takeover}) is raised after 10 minutes, unless the pair has no witnesses, as such a standby is promoted by hand. A late {t:health.offsite} ({t:health.problem.offsite}), a disk with less than 10% free, a nightly backup that failed ({t:health.problem.snapshot}) and a backup repository in which the nightly check found damage ({t:health.problem.repository}) are raised at once, with the reason. A failed backup stops being a problem as soon as the next one is made, and a damaged repository once the nightly check finds it sound.

A raised problem stands among the [alarms](help:computers/alarms) with the time it was first seen, is written to the [journal](help:admin/journal) and reaches as a notification the browsers of every administrator who turned notifications on. In the journal a stalled queue is described as {t:health.problem.queue}, a disk as {t:health.problem.disk}. While it lasts, the notification comes again every 12 hours. When the problem ends, a notification says so, it leaves the alarms and the journal notes it resolved.

### Services

{t:health.service.database}, {t:health.service.converter}, {t:health.service.printer}, {t:health.service.ocr} and {t:health.service.meetings} are checked on every load. {t:health.service.relay} is shown only on an installation that has one. {t:health.service.outside} checks whether the meetings' server is reached at the installation's public address, and {t:health.service.dns} shows only with a token for the DNS records and tells whether the last following of the address worked; [Network](help:admin/network) describes both.

### Backups

Backups are made every night and before every update. Beside {t:health.snapshots.newest} and {t:health.snapshots.due} the page shows when the last one was made and when the next is due, and beside {t:health.snapshots.count} how many are kept. When the night's backup is missing, a warning appears here with the command that shows the reason, and while there is no backup yet it says: {t:health.snapshots.none}

Every night, after the backup or its failure, Ponistra checks the backup repository: whether it holds every part the backups need, and on the way it reads a seventh of the saved data, so that each part is read once a week. Beside {t:health.snapshots.checked} the page shows when the repository was last checked, and when the check finds damage it says {t:health.snapshots.checkError} with the first finding. A damaged repository is repaired on the server, following what `restic check` prints.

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

## Related

- [Alarms](help:computers/alarms)
- [Off-site copy](help:admin/offsite)
- [Standby installation](help:admin/standby)
- [Journal](help:admin/journal)
- [Notifications](help:account/notifications)
