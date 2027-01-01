# A computer's page

A computer with Ponistra OS has the same page at its address on the local network and in {t:rail.computers}: {t:machine.page.overview} shows what is wrong, its load and what its guests are given.

## How to use it

### Signing in

1. Open the computer's address. The page asks to {t:machine.signIn}.
2. Once the computer is in Ponistra, press {t:machine.signIn.ponistra}: Ponistra signs in the computer's managers without asking again.
3. While Ponistra cannot be reached, press {t:machine.signIn.local}, enter the {t:machine.signIn.name} and {t:machine.signIn.password} of the computer's own account, such as admin, and press {t:machine.signIn.submit}.
4. The header shows the account beside {t:machine.via.ponistra} or {t:machine.via.local}. {t:machine.signOut} ends the session. When a session through Ponistra ends, the page goes back through Ponistra by itself.
5. {k:F1} or {t:help.title} in the header opens the help of the tab in front of you, also before signing in.

### State at a glance

In Ponistra the computer's state stands beside its name at the top of each of its tabs; on a server that carries Ponistra a red mark beside it says, on hover, why a standby installation would not take Ponistra over from it.

1. Open {t:machine.page.overview}. {t:machine.alerts} show only while there are any: each alert on one line: the icon of what it is about (a port, a disk, a pool, a guest, a copy, a UPS…), yellow for {t:machine.alert.warning} and red for {t:machine.alert.critical}, the name of what it is about and its figures; the severity, the alert's whole sentence and the date and time it arose are in the icon's tooltip. Among them are a fault the computer finds itself and the system services that stopped with an error. Ponistra writes the names, the figures and the sentence in the interface's language from what the computer reports; a computer with an older Ponistra OS, or an alert Ponistra cannot word, keeps the computer's own English words. An alert has the same line on the page it is put right on and on the page of alarms, and counts in the icon beside the computer's name on the first page. An alert leads to the page it is put right on and stands at its top there, with its action at the end of the line and the rest in {t:tree.actions} (⋯): {t:machine.guest.start} for a guest that stopped, {t:machine.guest.updates.on} for a guest that does not install its security updates and {t:machine.guest.restart} in ⋯ once it waits for a restart, {t:machine.backup.set} for backups with no rule, {t:machine.restart} in ⋯ for a server that waits for a restart, {t:machine.backup.test.run} for a guest whose restore test failed, {t:machine.scrub.now} for a pool with errors or an overdue scrub, {t:machine.network.change} with the port chosen for a port that lost its link; a disk with errors offers {t:machine.scrub.now} of the pool it carries, and in ⋯ the second pool's scrub and {t:machine.disk.selfTest.short} or {t:machine.disk.selfTest.long} ({t:machine.disk.selfTest.stop} while one runs); wherever it stands it has under it its spare, its wear, each error count and whether it stands unchanged since it was first read, last rose or rises and since when, and its last self-test. A computer whose Ponistra OS is older than self-tests says so under the disk's alert. In Ponistra every alert also has {t:machine.alert.ignore} in its ⋯: an ignored alert no longer counts beside the computer's name and is not sent to its managers, and waits on this page under {t:machine.alerts.ignored}, where {t:machine.alert.heed} brings it back. It comes back by itself once it says something else, a disk with more errors or a port that lost its link again, or once it clears and arises anew.
2. On a server, {t:machine.allotted} has a tile for the {t:machine.resource.cpu} and one for the {t:machine.resource.memory}: an icon, the cores given out of all the server's cores, or the memory given out of what guests may have, and a bar filled by that share. The upright line on the bar is the guests' {t:machine.guest.guarantee}; the number of cores, the guarantee and what the {t:machine.allotted.machine} has in all are in the icon's tooltip.
3. Below are the processor, memory, disks and network over the last 90 minutes. On servers and guests with GPU readings, each chart title starts with the model when available. Cards of the same model are numbered. In {t:machine.gpu.loadMemory}, read load in percent on the left axis and {t:machine.gpu.memory} in GB on the right. When the card reports its capacity, read it at the top of the right axis. Where only private allocations are visible, {t:machine.gpu.private} gives a lower bound. Charts show memory in GB to two decimal places and percentages and rates to at most one. A reading of <0.01 GB means some memory is in use, but less than 0.01 GB. Gaps mean no reading was available. Each GPU metric keeps the same colour across charts. In a compact legend, {t:machine.gpu.computeShort} means {t:machine.gpu.compute}, {t:machine.gpu.renderShort} means {t:machine.gpu.render}, and {t:machine.gpu.memoryShort} means {t:machine.gpu.memory}. {t:machine.gpu.encodeShort} and {t:machine.gpu.decodeShort} stand for {t:machine.gpu.encode} and {t:machine.gpu.decode}. The ≥ sign in {t:machine.gpu.privateShort} marks a lower bound. Hover over a label to see its full name.
4. In {t:machine.gpu.consumer}, select a guest to see its containers. Each group shows {t:machine.gpu.compute}, {t:machine.gpu.video} and {t:machine.gpu.render} in percent on the left axis and memory in GB on the right. Integrated graphics use system memory. {t:machine.gpu.host} covers local processes. {t:machine.gpu.shared} covers clients without a single owner. {t:machine.gpu.observed} counts each client once. {t:machine.gpu.total} measures the entire card independently, including work by short-lived processes. Hover over a bar, tap it or focus it with the keyboard to see its value. A dash means no reading was available.
5. {t:machine.guests.down} lists every guest that should run and does not: its name and a state icon, with the state and the error in the icon's tooltip.

### Load

1. On {t:machine.page.overview} press a chart. {t:machine.page.pressure} opens.
2. {t:machine.pressure.causes} names each resource the computer waits for, how much of the time and why, or says {t:machine.pressure.calm}
3. {t:machine.pressure.lastMinute} shows {t:machine.measure.cpu} in percent of all cores, {t:machine.measure.memory}, {t:machine.measure.memoryUsed}, {t:machine.measure.read} and {t:machine.measure.write} of the disks, {t:machine.measure.receive} and {t:machine.measure.send} of the network.
4. On a server, {t:machine.pressure.guests} lists each {t:machine.guest} with its kind, how busy its own cores are in percent ({t:machine.resource.cpu}), its memory in GB (below it how much of that it uses {t:machine.guest.uncached}), its {t:machine.share.disk} and {t:machine.share.network} in MB/s, and under {t:machine.limits} the cores and memory it may use.
5. {t:machine.resources} shows {t:machine.load}, {t:machine.memory} and {t:machine.swap} as {t:machine.used} and {t:machine.free}. {t:machine.pressure.now} gives the share of time spent {t:machine.psi.cpu.some}, {t:machine.psi.memory.some}, {t:machine.psi.memory.full}, {t:machine.psi.io.some} and {t:machine.psi.io.full}.
6. Under {t:machine.pressure.history} choose the {t:machine.pressure.span}: {t:machine.span.90m}, {t:machine.span.24h}, {t:machine.span.7d} or {t:machine.span.30d}. The charts show the processor in percent of the cores the server or the guest has, the memory with its file cache and as {t:machine.measure.memoryUsed}, {t:machine.chart.disk} and {t:machine.chart.network}, with {t:machine.chart.waiting} and {t:machine.chart.stalled} beside them, each for {t:machine.resource.cpu}, {t:machine.resource.memory} and {t:machine.resource.io}; a resource that was {t:machine.pressure.busy} or {t:machine.pressure.congested} is marked so.
7. {t:machine.chart.table} under a chart gives the {t:machine.chart.lowest}, {t:machine.chart.average}, {t:machine.chart.highest} and {t:machine.chart.last} value of the span.

## How it works

The computer takes a sample every minute and keeps them for a day, and a sample every 15 minutes for 30 days. Waiting means some of the work waited for the resource; stalled means all of it did, so nothing moved on. The shares of guests add up to what the server does for its guests, not for itself.

A guest that does not start with the server counts as stopped on purpose, and a guest a restore replaced only waits to be deleted; neither is listed among {t:machine.guests.down}. A guest the server keeps stopped because its standby copy runs elsewhere stays listed, marked as held.

The guarantees of guests that run or start with the server may not pass what it has, and the server refuses such a change; the caps may, and that tile of {t:machine.allotted} then turns red, with a warning icon and the tooltip {t:machine.allotted.over}.

A local account is the computer's own and does not depend on Ponistra. A Ponistra account signs in only when Ponistra names it a manager of this computer. A session ends after 2 hours without use and 24 hours after signing in.

## Limits

- {t:machine.signIn.wrong} After 5 wrong tries from one address the computer stops taking sign-ins from it for a while, which doubles with each further wrong try up to 15 minutes, and shows how many seconds to wait.
- {t:machine.signIn.noAccount}
- {t:machine.desktop.none}
- {t:machine.signIn.error.unavailable}
- {t:machine.signIn.error.expired}
- {t:machine.signIn.error.refused} An administrator makes the account a manager of the computer in {t:rail.computers}.
- {t:machine.signIn.error.ponistra}
- {t:machine.pressure.gathering} The load shows after the first minute.
- A workstation has no guests, so its overview shows neither {t:machine.allotted} nor {t:machine.guests.down}.
- On a server whose Ponistra OS is older than this page, {t:machine.allotted} says: {t:machine.resources.outdated}

## Related

- [Guests](help:computers/machine-guests)
- [System of the computer](help:computers/machine-system)
- [Infra](help:computers/computers)
