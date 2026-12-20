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
4. To replace a disk of a pool, a right click or a long press on the disk in the opened pool offers {t:machine.pool.replace}, which names the {t:machine.pool.replaced}; a disk that failed or went missing shows its state in the pool and the button beside it. Choose the {t:machine.pool.newDisk} among the disks in no pool, at least as large as the one it replaces, and tick {t:machine.pool.wipe} when it held anything before. The pool then rebuilds its data onto the new disk, which {t:machine.pool.resilver} follows with its progress; the old disk leaves the pool once it ends, and both stand marked {t:machine.pool.replacing} until then.
5. An opened pool shows under {t:machine.pool.filling} how it filled day by day, its {t:machine.pool.used} space as a line, and the day it will be full at that pace ({t:machine.pool.fullAt}), or that it is {t:machine.pool.notFilling}. When that day is less than a month away, the date stands on the pool's row as well. A computer with an older Ponistra OS says instead: {t:machine.pool.outdated}
6. {t:machine.filesystems} show each mounted file system with its {t:machine.size}, what is used and what is free in GB, with a bar of how full it is.

## How it works

A scrub reads every block of the pool and checks it against its checksum, mending what a second copy can mend. It runs in the background and slows the disks while it runs. Media errors and reallocated or pending sectors are the first signs of a disk wearing out; an alert follows when they grow.

The computer notes each pool's use once a day and reckons from the median day of the last 30 days when it will reach 90 %, where the pool's reserve begins. A single jump, such as a new guest, does not count toward that pace. It alerts a month before that day, and critically a week before, whether or not the pool is already 80 % full.

Datasets keep their settings on themselves, so they go with the pool when the pool moves to another computer.

## Limits

- {t:machine.hardware.unread} lists what the computer could not read, such as a disk that does not answer SMART; the rest of the page still shows.
- Data and pools exist only on a server; a workstation shows its disks and file systems.
- A scrub cannot be started while one runs.
- While a pool rebuilds onto a new disk, neither a scrub nor another replacement starts in it. The disks of the pool `ponistra`, a part of the disk the computer runs from, are not replaced here: that pool moves with its disk.
- The computer refuses a new disk that is smaller than the one it replaces, the disk it runs from and one that holds data while {t:machine.pool.wipe} is not ticked, and says why. With no disk outside the pools the window says: {t:machine.pool.noSpare}
- The day a pool will be full is reckoned once it has at least 7 daily notes of the last 30 days.

## Related

- [Backups](help:computers/machine-backups)
- [A computer's page](help:computers/machine)
