# Standby of a guest

A guest's standby keeps a stopped copy of it on another server, at most one interval old, which comes up when the guest's server falls silent.

## How to use it

### Joining the server that keeps the copies

1. In Ponistra nothing is joined beforehand: {t:machine.standby.edit} offers, under {t:machine.standby.target}, the other servers you manage that are connected to Ponistra, and joins the one you choose when you save.
2. On the server's {t:machine.page.guests}, {t:machine.standby.targets} lists the joined servers, in Ponistra by their name with a link to their page, when each was {t:machine.standby.joined} and the guests whose standby is on it. {t:machine.standby.addTarget} joins another.
3. On the server's own page, without Ponistra, {t:machine.standby.addTarget} asks for the {t:machine.transfer.tokenGiven}: make it on the other server with {t:machine.transfer.receive}. With no server joined yet, {t:machine.standby.edit} asks for the token itself.
4. {t:machine.standby.removeTarget} forgets a server; it is disabled while a guest's standby is on it. Where the removed server did not answer, the line "{t:machine.standby.trustLeft}" names the trust it still holds.

### Setting it

1. On a guest's page open {t:machine.backup}. Under {t:machine.standby} press {t:machine.standby.edit}.
2. Choose the {t:machine.standby.target}, how often it is copied ({t:machine.standby.interval}, `1m` to `59m` or `1h` to `24h`) and how the copy comes up ({t:machine.standby.start}: {t:machine.standby.start.auto} or {t:machine.standby.start.manual}) and how the guest comes back from a copy that ran ({t:machine.standby.comeback}: {t:machine.standby.start.auto} or {t:machine.standby.start.manual}).
3. Press {t:machine.backup.save}. {t:machine.standby.remove} stops the copies; the copy stays on the other server as its guest.

### Watching it

1. The section shows when the {t:machine.standby.last} was made and where the {t:machine.standby.copy} stands: {t:machine.standby.copy.stopped}, {t:machine.standby.copy.runs}, {t:machine.standby.copy.ran} or {t:machine.standby.copy.none}.
2. A guest the server keeps stopped because its copy runs or has run is marked as held, with the reason on hover and under {t:machine.standby.heldWhy}; one whose copy another machine now leads carries {t:computers.copies.ledAway} and that machine's name on hover.
3. The server that keeps copies lists them on its {t:machine.page.guests} under {t:machine.standby.copies}: the {t:machine.standby.source}, the {t:machine.standby.age} of the copy and the {t:machine.standby.sourceState}, {t:machine.standby.answers} or {t:machine.standby.silent}.

### Bringing a guest back from its copy

1. On the page of the server the guest came from, open the guest and its standby. While the copy runs or has run, {t:machine.standby.return} stands beside {t:machine.standby.remove}.
2. Press it. The confirmation names the guest and warns: {t:machine.standby.returnText}
3. Confirm with {t:machine.standby.return}. The server's tasks show how it goes; a refusal stands in red in the section.

### Starting a copy by hand

1. On the page of the server that keeps the copy, open {t:machine.page.guests}.
2. Under {t:machine.standby.copies} press {t:machine.standby.startCopy} beside the copy. It is disabled, with the reason beside it, while the source still answers or the server is fenced.

## How it works

Every interval the guest's server takes a snapshot of the guest and its disks and sends what changed since the last one. The copy keeps the guest's identity, its MAC addresses included, so it takes over the guest's addresses. It is stopped and does not start with its server.

An {t:machine.standby.start.auto} copy starts by itself only on the active side of a router pair, once its source has been silent for 30 seconds. A {t:machine.standby.start.manual} one waits for {t:machine.standby.startCopy}. Once a copy has run, the guest's server keeps the guest stopped when it comes back, so the two never run at once; the copy is the guest from then on.

A return copies the copy back over the guest on its own server: a copy that runs is copied once as it runs, stopped, and copied once more, and the guest starts here if the copy ran. Nothing of the two is brought together, so what the guest here wrote after the copy started is gone. The copy is then a stopped copy again, and the passes go on.

With {t:machine.standby.comeback} {t:machine.standby.start.auto} the guest comes back by itself, by the same return, once its server has seen the copy run for 10 minutes without a break and is not held. While a meeting runs in Ponistra, it holds every server it is connected to, so neither a guest nor the network moves back during the call. A return by itself that fails starts the copy again and is tried again an hour later. With {t:machine.standby.start.manual} the guest waits for {t:machine.standby.return}.

## Limits

- Ponistra offers only servers you manage that are connected to it; any other is joined on the server's own page by its token.
- The server must reach the other one's Incus on port 8443.
- The other server needs the networks the guest uses; a disk from a device of the server cannot be copied.
- {t:machine.standby.startCopy} is only on the server's own page, never through Ponistra.
- A guest does not come back while it runs on its own server, from a copy that never ran, or when the other server no longer has the copy. A workspace comes back only on its owner's order.
- On an older Ponistra OS the return is refused with: {t:machine.standby.returnOutdated}
- On an older Ponistra OS {t:machine.standby.comeback} cannot be changed: {t:machine.standby.comebackOutdated}
- A copy that was stopped does not come back by itself.

## Related

- [A guest's page](help:computers/machine-guest)
- [Backups](help:computers/machine-backups)
