# Storage

{t:machine.page.storage} shows a computer's disks and file systems and, on a server, its data by name and the pools that carry it.

## How to use it

### Data

1. On a server open {t:machine.page.storage}. Under {t:machine.data} is the server's data by the names every server has, Apps, Personal, Media, Work and Backup, each with how full its space is, its {t:machine.backup.last} and its {t:machine.data.replica}, the last copy to another server.
2. Press a name to see the datasets mounted at `/mnt/<name>` and below it, each with its own. Datasets mounted elsewhere are under {t:machine.data.other}. A dataset under {t:machine.data.other} takes a name on a right click or a long press on its row, with {t:computers.rename}.

### Disks and pools

1. Under {t:machine.disks} are the pools with their use, {t:machine.pool.fragmentation} and {t:machine.pool.errors}; press a pool to see the disks that carry it and its {t:machine.pool.scrub}: {t:machine.scrub.scanning} with the date, {t:machine.scrub.finished}, {t:machine.scrub.canceled} or {t:machine.scrub.never}. Errors the pool found stand under {t:machine.pool.errorsHeading}. A right click or a long press on a pool offers {t:computers.rename}; its {t:machine.name.technical} stays as it is and shows once the pool is opened. Update Ponistra OS first if the computer answers: {t:machine.unsupported}
2. Each disk shows its {t:machine.state}, its SMART result ({t:machine.smart.passed}, {t:machine.smart.failed} or {t:machine.smart.unknown}) and beside it what wears it: whether it is {t:machine.disk.hdd}, how much of its life is {t:machine.disk.used}, its {t:machine.disk.mediaErrors}, {t:machine.disk.reallocated} and {t:machine.disk.pending}. A disk in no pool has a row of its own, as every disk does on a workstation.
3. In an opened pool, under {t:machine.pool.scrubEvery}, choose {t:machine.scrub.every.monthly} or {t:machine.scrub.every.quarterly}; {t:machine.scrub.now} starts a scrub at once.
4. {t:machine.filesystems} show each mounted file system with its {t:machine.size}, what is used and what is free.

## How it works

A scrub reads every block of the pool and checks it against its checksum, mending what a second copy can mend. It runs in the background and slows the disks while it runs. Media errors and reallocated or pending sectors are the first signs of a disk wearing out; an alert follows when they grow.

Datasets keep their settings on themselves, so they go with the pool when the pool moves to another computer.

## Limits

- {t:machine.hardware.unread} lists what the computer could not read, such as a disk that does not answer SMART; the rest of the page still shows.
- Data and pools exist only on a server; a workstation shows its disks and file systems.
- A scrub cannot be started while one runs.

## Related

- [Backups](help:computers/machine-backups)
- [A computer's page](help:computers/machine)
