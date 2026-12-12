# System of the computer

{t:machine.page.system} shows what a computer is, its temperatures and its link to Ponistra, lists what was done on it and restarts a server.

## How to use it

### What the computer is

1. Open {t:machine.page.system}. {t:machine.machine} gives its {t:machine.hostname} and when it {t:machine.bootedAt}; {t:machine.rename} changes the hostname.
2. {t:machine.hardware} gives its {t:machine.serial}, {t:machine.cpu}, memory, {t:machine.secureBoot} ({t:machine.secureBoot.on}, {t:machine.secureBoot.off} or {t:machine.secureBoot.legacy}) and {t:machine.tpm}, or {t:machine.tpm.none}.
3. {t:machine.temperatures} shows the processor's and each disk's, with a chart of the last day. {t:machine.sensors} lists each {t:machine.sensor} with its {t:machine.temperature} and the {t:machine.critical} one. A laptop also shows {t:machine.batteries}: each {t:machine.battery} with its {t:machine.battery.charge}, {t:machine.battery.health} and {t:machine.battery.cycles}.
4. {t:machine.alerts} cleared in the last 30 days are listed under {t:machine.alerts.cleared}.
5. On a workstation, {t:machine.page.network} here lists its interfaces with their state and addresses.

### Tasks

1. {t:machine.tasks} lists the latest ten: each {t:machine.task} with what it was done {t:machine.task.target}, {t:machine.task.by} whom and through what, when it {t:machine.task.started} and {t:machine.task.finished}, and its {t:machine.state}: {t:machine.job.running}, {t:machine.job.ok} or {t:machine.job.error}.
2. {t:machine.tasks.all} shows the rest of the last 30 days. With none it says {t:machine.tasks.none}

### Restarting a server

1. Press {t:machine.restart}. The confirmation names the server and says: {t:machine.restart.text} On the server Ponistra runs on, while the standby installation cannot take over, it also says {t:computers.restart.alone}
2. Press {t:machine.restart.confirm}. The page says: {t:machine.restart.started}

### The link to Ponistra

1. Under {t:machine.ponistra} is the link's state: {t:machine.ponistra.state.notEnrolled}, {t:machine.ponistra.state.connecting}, {t:machine.ponistra.state.connected}, {t:machine.ponistra.state.offline} or {t:machine.ponistra.state.revoked}, {t:machine.ponistra.since} when. Beside it are the {t:machine.ponistra.url}, when it was {t:machine.ponistra.enrolledAt} and its {t:machine.ponistra.error}.
2. To join, press {t:machine.ponistra.enroll}, enter the {t:machine.ponistra.url} and the {t:machine.ponistra.code} made in Infra, and confirm.
3. {t:machine.ponistra.leave} ends the link. The confirmation says: {t:machine.ponistra.leaveText}

### A server without Ponistra

1. On the server's own page, under {t:machine.ponistra.here}, press {t:machine.ponistra.setUp}.
2. Enter the guest's {t:machine.name} and the domain Ponistra will be opened at, then press {t:machine.guest.create}.
3. Once the guest runs, {t:machine.ponistra.open} the address shown {t:machine.ponistra.setupCode} shown: you become that Ponistra's administrator.
4. Back on the server's page, press {t:machine.ponistra.enroll}. The server takes the enrolment code from that Ponistra itself, so nothing is typed.

## How it works

Every action on the computer is a task, whoever asked for it: through this page, through Ponistra, on the computer itself or by its own schedule. The column {t:machine.task.by} says which, and the account when one asked.

A restart stops every guest first, then the server, and the guests that start with the server come back after it. The enrolled computer hands Ponistra its disk's recovery key and its backup password, so they stay safe when the computer is lost. Until it has, the page says {t:machine.ponistra.keyOnMachine} or {t:machine.ponistra.passwordOnMachine}

## Limits

- {t:machine.restart} is disabled while an update, a transfer, a backup or a restore runs, a guest is being made or imported, or a network change waits to be confirmed; the server's reason stands in red below. An older version answers: {t:machine.restart.unsupported}
- A router that holds its pair's addresses while the other router would not take them over, and a server whose guest has a standby copy not made yet or older than three of its intervals, say so in red beside {t:machine.restart}, in the server's own words. The confirmation repeats each reason with what follows, {t:machine.restart.forced.pair} or {t:machine.restart.forced.copy} Confirmed, the server restarts all the same.
- An older Ponistra OS gives no such reasons before the restart is pressed; on a router that holds its pair's addresses the page then says: {t:machine.pair.peer.outdated}
- A computer enrolls in Ponistra only from its own page, not through Ponistra.
- {t:machine.ponistra.enroll} under {t:machine.ponistra.here} is refused until someone has entered the code shown and become the administrator. A guest set up by an older version of the server shows no address here; enroll it with a code from Infra.
- A workstation has no restart on this page.

## Related

- [Ponistra OS](help:computers/ponistra-os)
- [A computer's page](help:computers/machine)
