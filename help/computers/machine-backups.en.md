# Backups

{t:machine.backup} of a server copies its guests and datasets every night to a restic repository of your choice, and restores a guest, a dataset or a single file from a copy.

## How to use it

### Setting up the rule

1. Open {t:machine.backup}. Until a rule exists it says {t:machine.backup.none} Press {t:machine.backup.set}.
2. Choose the {t:machine.backup.to} and fill in its fields:
   - {t:machine.backup.to.onedrive} and {t:machine.backup.to.gdrive}: press {t:machine.backup.signIn.onedrive} or {t:machine.backup.signIn.gdrive}; after the sign-in you are back on the rule. On the server's own page, or when an administrator has not connected Ponistra to that provider, paste an {t:machine.backup.rclone} instead.
   - {t:machine.backup.to.r2}: the {t:machine.backup.account}, the {t:machine.backup.jurisdiction} ({t:machine.backup.jurisdiction.any}, {t:machine.backup.jurisdiction.eu} or {t:machine.backup.jurisdiction.fedramp}), the {t:machine.backup.bucket}, {t:machine.backup.accessKey} and {t:machine.backup.secretKey}.
   - {t:machine.backup.to.b2} and {t:machine.backup.to.s3}: the {t:machine.backup.endpoint}, {t:machine.backup.bucket}, {t:machine.backup.accessKey} and {t:machine.backup.secretKey}.
   - {t:machine.backup.to.hetzner} and {t:machine.backup.to.sftp}: the {t:machine.backup.server}, {t:machine.backup.port} and {t:machine.backup.user}; copy the {t:machine.backup.sshKey} with {t:publicKey.copy} and add it to the target's `authorized_keys`. A {t:machine.backup.folder} starting with `/` is the server's, any other the account's.
   - {t:machine.backup.to.rest}: its {t:machine.backup.address}, and the {t:machine.backup.cacert} if it is its own.
   - {t:machine.backup.to.disk}: a {t:machine.backup.disk} plugged into the server.
   - {t:machine.backup.to.other}: the {t:machine.backup.repository} as restic writes it, with {t:machine.backup.env} as `NAME=value` one per line.
3. If needed, change the {t:machine.backup.at} and how many copies it {t:machine.backup.keep}: {t:machine.backup.keep.hourly}, {t:machine.backup.keep.daily}, {t:machine.backup.keep.weekly} and {t:machine.backup.keep.monthly}. Under {t:machine.backup.test} choose how often each guest's newest copy is tried: {t:machine.backup.test.1d}, {t:machine.backup.test.7d} as it is at first, {t:machine.backup.test.14d}, {t:machine.backup.test.30d} or {t:machine.backup.test.never}.
4. For a repository that already holds copies, enter the {t:machine.backup.repositoryPassword}.
5. Press {t:machine.backup.save}. The first time, the {t:machine.backup.password} appears with: {t:machine.backup.passwordMade}

### What is copied

1. The rule shows its {t:machine.backup.repository}, its {t:machine.backup.lastRun} ({t:machine.backup.running} while it runs) and {t:machine.backup.never} until the first one. {t:machine.backup.run} copies everything at once; {t:machine.backup.edit} changes the rule.
2. Under {t:machine.backup.coverage} is every guest and dataset ({t:machine.data.name}) with its last and next copy. A guest with a rule of its own is marked {t:machine.backup.exception}.
3. {t:machine.backup.datasetAdd} adds a dataset with its interval; {t:machine.backup.exclude} leaves out what lies below it. Right-click a row and choose {t:machine.backup.coveredEdit} or {t:machine.backup.datasetRemove}; a long press, or a press with {k:Mod}, chooses several guests or several {t:machine.backup.datasets} to change together.
4. In {t:machine.backup.coveredEdit} or on a guest’s page under {t:machine.backup.exceptionEdit}, set how often to back up the guest ({t:machine.backup.every}, e.g. `6h`, `1d` or `never`). Clear the interval to use the class rule, normally {t:machine.backup.nightly}. The next backup appears under {t:machine.backup.next}.
5. Under {t:machine.backup.snapshots}, set the number of hours, days, weeks and months to retain. Clear all four fields to inherit the class rule. Enter four zeros to stop automatic snapshots. If you enter any value, the other empty fields count as zero.

### Restoring

1. Under {t:machine.backup.copies} each {t:machine.backup.copy} shows what it is {t:machine.backup.of}, a guest or a {t:machine.backup.dataset}, and the {t:machine.backup.host} it came from. With none it says {t:machine.backup.noCopies} The newest 20 stand first; {t:machine.backup.olderCopies} shows the next 20.
2. Press {t:machine.backup.restore} on a copy and enter a free name. For a guest: {t:machine.backup.restoreGuest} For a dataset: {t:machine.backup.restoreDataset}
3. To bring back a single file, open a container's or a dataset's copy, find the file and press {t:machine.files.restore}.
4. To delete copies, choose {t:machine.backup.deleteCopy} on one, or long-press a copy or press it with {k:Mod}, add the others, then choose {t:machine.backup.deleteCopy} on the choice bar or press {k:Delete} and confirm.

### Testing restores

1. The rule shows how often copies are tried under {t:machine.backup.test}.
2. On a guest's page, under {t:machine.backup}, its last {t:machine.backup.test} stands as its date with an icon whose tooltip says {t:machine.backup.test.ok}, and for a virtual machine whether {t:machine.backup.test.agent} or only {t:machine.backup.test.running}; or {t:machine.backup.test.failed} with the server's reason; before the first one, {t:machine.backup.test.none} Beside it stands the {t:machine.backup.test.next}.
3. {t:machine.backup.test.run} on the guest's page tries its newest good copy at once.
4. A failed test also stands as a red icon beside the guest's {t:machine.backup.last} in the lists of guests and of {t:machine.backup.coverage}, and raises an alert on the guest until a test passes.

### Stopping backups

1. Press {t:tree.actions} (⋯) beside {t:machine.backup.run} and choose {t:machine.backup.remove}. The confirmation says: {t:machine.backup.removeText}

## How it works

Each retention level counts only periods with a backup or snapshot. For a daily count of 7, the newest copy from each of the last 7 days with a copy is kept.

One rule copies every guest from its first start, without adding it. How often comes from the guest's class, and a guest's exception holds for it alone. The server never shows its keys; while the rule stays with the same repository, fields left empty keep them, and another repository asks for its own. A drive's sign-in is kept on the server, so copying does not depend on Ponistra. In Google Drive the server sees only the files it made itself.

The backup password opens the copies even once the server is gone; an enrolled server hands it to Ponistra itself, where it is among the computer's secrets.

A restore test restores a guest's newest copy into a temporary guest that no list shows, without network and without the devices of the guest it came from, starts it and deletes it again. A container passes when it still runs 30 seconds later; a virtual machine when Incus' agent in it answers within 5 minutes, or else when it still runs then, which proves that its disk starts but not what it serves. The server tries one guest at a time, the one tried longest ago first, in the six hours from {t:machine.backup.at}. A copy that does not fit in the default pool with a fifth to spare is restored into a temporary pool on the machine's ZFS pool with the most room, deleted with the test.

Once a week the server checks the repository's structure with restic. A failed check raises a critical alert on the server, since its copies may not restore, and a failed removal of old copies a warning; each stands until that step, or a later check, succeeds.

A restore never overwrites: a guest comes back under a new name, stopped, a file to the same place, and what stood there gets a new name. Deleting a copy removes from the repository the data only that copy holds.

## Limits

- {t:machine.backup.older} {t:machine.backup.edit} waits on an older server until it is updated, since it would lose the keys.
- {t:machine.backup.showPassword} is only on the server's own page.
- If the sign-in to a drive is refused: {t:computers.error.cloud_no_drive} {t:computers.error.cloud_signed_out}
- A virtual machine's copy does not open as files; the whole guest is restored.
- Backups exist only on a server, not on a workstation.
- An older Ponistra OS does not test restores; the page says: {t:machine.backup.test.outdated}

## Related

- [Snapshots of a guest](help:computers/machine-snapshots)
- [Storage](help:computers/machine-storage)
- [Standby of a guest](help:computers/machine-standby)
