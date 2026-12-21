# Snapshots of a guest

The tab {t:machine.snapshots} on a guest's page takes a guest's snapshots, brings the guest or a single file back from one, and copies one into a new guest.

## How to use it

### Taking a snapshot

1. On a guest's page open {t:machine.snapshots} and press {t:machine.snapshot.new}.
2. Enter its {t:machine.snapshot.name} and, if it should go by itself, when it {t:machine.snapshot.expiresAt}.
3. Press {t:machine.snapshot.make}.

### The list

1. Each {t:machine.snapshot} shows when it was {t:machine.snapshot.createdAt} and when it {t:machine.snapshot.expiresAt}; one of a virtual machine that kept its running state is marked {t:machine.snapshot.stateful}. With none the tab says {t:machine.snapshots.none}
2. Right-click a snapshot, or press the button at the end of its row, for {t:machine.snapshot.restore}, {t:machine.snapshot.copy} and {t:machine.snapshot.delete}, which first asks {t:machine.snapshot.deleteHeading}
3. To delete several at once, long-press a snapshot or press it with {k:Mod}, add the others and choose {t:machine.snapshot.delete} on the choice bar.

### Bringing the guest back

1. Choose {t:machine.snapshot.restore} on a snapshot. The confirmation asks {t:machine.snapshot.restoreHeading} and names the guest kept beside it.
2. Confirm. While it runs the row says {t:machine.snapshot.restoring}

### A copy as a new guest

1. Choose {t:machine.snapshot.copy}. {t:machine.snapshot.copyHeading} opens.
2. Enter the new guest's name and confirm. While it runs the row says {t:machine.snapshot.copying}

### A single file

1. Press a container's snapshot by its name. {t:machine.files} opens at the guest's root; {t:machine.files.preparing}
2. Open the {t:machine.files.path} you need. Each entry shows its {t:machine.files.name}, {t:machine.files.mode}, {t:machine.files.owner} and when it was {t:machine.files.modified}; an empty folder says {t:machine.files.empty}
3. Press {t:machine.files.restore} on a file or a folder. The confirmation asks {t:machine.files.restoreHeading}
4. Confirm. While it runs it says {t:machine.files.restoring} Then it says that the file is back and what the one that stood there is now called.

## How it works

A restore never loses anything: the guest becomes the snapshot, and the guest as it was stays beside it, stopped, under its name with `-before-` and the date. Deleting that one confirms the restore. Any snapshot can be brought back, not only the newest.

A copy is a new guest beside this one, stopped, with new MAC addresses, so it can run beside the guest without clashing on the network.

A file comes back to the same place with its owner, permissions and time. What stands there gets a new name and stays.

The guest’s {t:machine.guest.snapshotPolicy} keeps the newest automatic snapshot from each selected period. A daily count of 7 covers the last 7 days with snapshots. Days without a snapshot do not count. Manual snapshots stay until you delete them or their own expiry date arrives.

## Limits

- {t:machine.files.virtual}
- {t:machine.guest.foreignFiles}
- A deleted snapshot is gone for good.

## Related

- [A guest's page](help:computers/machine-guest)
- [Backups](help:computers/machine-backups)
