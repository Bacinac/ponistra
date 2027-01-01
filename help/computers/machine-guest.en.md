# A guest's page

A guest's page shows what the guest is and how it runs, opens its console and holds its settings, firewall, snapshots and copies.

## How to use it

### What the guest is

1. On {t:machine.page.guests} press the guest's name. Its state stands beside the name; while an action runs, its button says {t:machine.guest.starting} or {t:machine.guest.stopping} or {t:machine.guest.restarting} A right click or a long press on the name, or {t:tree.actions} (⋯) at the top, offers {t:computers.rename}; a name of your choice leaves the guest's name on the network as it is, which stands under {t:machine.guest.details} as {t:machine.name.technical}.
2. Under {t:machine.guest.details} are its {t:machine.guest.kind}, the {t:machine.guest.template} it was made from, its {t:machine.guest.description}, processor and memory (what it uses {t:machine.guest.uncached} against its cap while it runs, the same {t:machine.guest.cached}, how far it may grow {t:machine.guest.hotplug} and its {t:machine.guest.peak}), {t:machine.guest.processes} while it runs, whether it {t:machine.guest.updates} ({t:machine.yes} or {t:machine.no}), its {t:machine.guest.snapshotPolicy}, when it was {t:machine.guest.createdAt} and {t:machine.guest.lastUsedAt}.
3. While it runs, its load is above the tabs, and pressing a chart opens the tab {t:machine.page.pressure}. The memory there is {t:machine.measure.memoryUsed}, drawn against the guest's cap, and its line breaks where it was not measured; on an older Ponistra OS it is the memory with the file cache. That tab holds its history as the computer's does. {t:machine.tasks} lists what was done to it and by whom. The tab open is in the page's address, so a link, Back and a reload open the same one.
4. In the GPU usage chart, select a container name to see its processes and their IDs on the host. The guest total already includes its containers. Hover over a bar, tap it or focus it with the keyboard to see its value. A dash means the driver did not report that measurement.

### Start, stop and console

1. {t:machine.guest.start}, {t:machine.guest.restart} and {t:machine.guest.stop} are at the top of the page, in this order, as on a container's page; what cannot be done now is greyed out. When stopping or restarting fails, the page offers {t:machine.guest.forceStop} or {t:machine.guest.forceRestart}.
2. While it runs, open {t:machine.console.text} for a container, or {t:machine.console.screen} and {t:machine.console.serial} for a virtual machine. The console opens in the browser. {t:machine.journal} beside it opens the guest's [journal](help:computers/machine-journal).
3. In a text console press {k:Enter} for a login prompt: the guest's own login answers.
4. On a virtual machine's screen, {t:machine.console.ctrlAltDel} sends that key combination to the guest.
5. When someone else holds the text console, {t:machine.console.takeOver} takes it from them. When the connection closes the page says {t:machine.console.ended} {t:machine.console.reconnect} opens it again.

### Settings

1. Press {t:tree.actions} (⋯) at the top and choose {t:machine.guest.settings}. Set the {t:machine.resource.cpu} and {t:machine.resource.memory}, the {t:machine.guest.group} ({t:machine.guest.group.recipe} keeps the recipe's), {t:machine.guest.autostart} and {t:machine.guest.description}.
2. The processor has {t:machine.resources.cores}, or {t:machine.resources.set} such as `0-3` or `0,2,4-5` instead, its {t:machine.resources.guarantee} (the cores it gets when every guest wants all it can) and its {t:machine.resources.cap} (the most it may use, empty for none), in cores with decimals.
3. Memory is in GB, in steps of 0.5 GB: its {t:machine.resources.cap}, and for a container its {t:machine.resources.guarantee}, which the kernel leaves it even when memory runs short; a virtual machine's memory is all guaranteed, and {t:machine.resources.hotplug} says how far it may grow while it runs (0 for not at all). Below the fields of a guest that runs stands what it uses now {t:machine.guest.uncached} against its cap; the file cache is memory the guest gives back when it needs it, so this is the figure a cap must hold. On an older Ponistra OS the page says there: {t:machine.memoryUsed.outdated} Under {t:machine.guest.details} the processor shows its {t:machine.guest.guarantee} and {t:machine.guest.cap} beside its cores.
4. Press {t:machine.backup.save}. What a running virtual machine cannot take at once, the server names, and the button becomes {t:machine.guest.saveRestart}.
5. Under {t:machine.guest.details}, {t:machine.guest.updates} is switched with {t:machine.guest.updates.on} and {t:machine.guest.updates.off}; while it changes the button says {t:machine.guest.updates.changing}

### Network

1. Open the tab {t:machine.network}. Each network card stands with its {t:machine.network}, {t:machine.network.vlan} ({t:machine.guest.nic.untagged} without one), {t:machine.network.mac} and {t:machine.network.address}: a fixed address with its gateway, {t:machine.network.mode.dhcp}, or {t:machine.guest.ip.own}, with the addresses the guest has now below.
2. Press {t:machine.guest.nic.change} on a card, or {t:machine.guest.nic.add}. Choose the {t:machine.network}, on {t:machine.network.lan} the {t:machine.network.vlan} among those the server offers, and the {t:machine.network.mac} if it must be a given one.
3. Under {t:machine.network.address} choose {t:machine.guest.ip.own}, {t:machine.network.mode.dhcp} or {t:machine.network.mode.static}. A fixed address starts with the gateway and DNS of its VLAN and must lie in its subnet. The server writes it into the guest; where it cannot, as in a stopped virtual machine, the address is closed and the reason stands below.
4. Press {t:machine.backup.save}, or {t:machine.guest.nic.remove} to take the card away. What a running virtual machine cannot take at once, the server names, and the button becomes {t:machine.guest.saveRestart}; any other refusal stands with its reason in the form.
5. On an older Ponistra OS the tab says: {t:machine.guest.network.outdated}

### Storage

1. Open the tab {t:machine.page.storage}. The guest's root `/` stands first, then each of its volumes by {t:machine.guest.disk.path}, with its {t:machine.guest.disk.volume}, how much is {t:machine.used} and {t:machine.free}, its {t:machine.size} and, for the root, how much of that its {t:machine.snapshots} hold. All amounts are in GB.
2. Press {t:machine.guest.disk.resize} (pencil) on a row, enter the new {t:machine.size} in whole GB and press {t:tree.save}. A container's disk grows and shrinks while it runs; a virtual machine's root only grows. The size cannot go below what the disk holds, and the server names any other refusal with its reason in the form.
3. On an older Ponistra OS the tab says: {t:machine.guest.storage.outdated}

### Firewall

1. Open the tab {t:machine.firewall}. It shows {t:machine.firewall.ingressDefault} and {t:machine.firewall.egressDefault}, the rules for {t:machine.firewall.ingress} and {t:machine.firewall.egress} ({t:machine.firewall.noRules} when there are none) and under {t:machine.firewall.nics} each network card as {t:machine.firewall.attached} or {t:machine.firewall.unattached}.
2. Press {t:machine.firewall.edit}. Choose what happens to {t:machine.firewall.ingressDefault} and {t:machine.firewall.egressDefault}: {t:machine.firewall.action.allow}, {t:machine.firewall.action.drop} or {t:machine.firewall.action.reject}.
3. {t:machine.firewall.rule.add} adds a rule: its {t:machine.firewall.rule.action}, {t:machine.firewall.rule.protocol} ({t:machine.firewall.any} or one), {t:machine.firewall.rule.source} for incoming or {t:machine.firewall.rule.destination} for outgoing, {t:machine.firewall.rule.port} and {t:machine.firewall.rule.description}. {t:machine.firewall.rule.remove} takes a rule away.
4. Press {t:machine.firewall.save}. The rules hold at once.

### Deleting

1. Press {t:tree.actions} (⋯) at the top and choose {t:machine.guest.delete}. The confirmation asks {t:machine.guest.deleteHeading} and says {t:machine.guest.deleteText}
2. For a guest whose making failed it says instead {t:machine.guest.deleteFailed} For the guest as it was before a restore it says: {t:machine.guest.deleteReplaced}
3. A standby copy of another server's guest that ran here is not deleted on the first confirmation: {t:machine.guest.deleteRanHeading} opens instead, with the reason the server gives and the sentence {t:machine.guest.deleteRanText} Only {t:machine.guest.deleteRan} deletes it. Bring it back to its source first (see [standby copies](help:computers/machine-standby)).
4. Where the server's Ponistra OS does not tell whether the copy ran, the confirmation to delete a standby copy warns: {t:machine.guest.deleteOutdated}

## How it works

After a restore the guest says {t:machine.guest.restoredFrom} with the snapshot or copy, and {t:machine.guest.previousKept} with the name of the guest as it was. That one says {t:machine.guest.replaced} with the date. Deleting that one confirms the restore.

A guest's snapshots are snapshots of its root alone. A volume holds what the guest pulls or builds again, such as Docker's store, so the guest's snapshots never keep what it replaced; volumes still go with the guest's backup copies, its standby copy and a send to another server. The root's size counts its snapshots too, and the server warns when they hold more than half of it.

A firewall rule's source and destination are addresses, networks or ranges, separated by commas, empty for any; a port needs TCP or UDP. The firewall remembers connections: answers to the guest's own connections always come back. Addresses, DHCP and the server's DNS always pass, and broadcasts reach every guest. The firewall travels with the guest's copies, snapshots and transfers. A network card that is not on one of the server's bridges cannot be filtered, and the page says why.

A guest's description says what does not change on the guest by itself, under four headings, each on its own line: Purpose (what the guest is for and its part beside other guests), Application (its name), Data (the folder in the guest and the server's folder it comes from), Release (how a new version reaches the guest). Addresses, network, processors, memory, containers and dates stay out of it, since the page shows them live.

Another account's workspace shows its page, but its console stays closed: {t:machine.guest.foreignConsole}

## Limits

- {t:machine.unsupported} A tab or button the server's version does not have says so instead.
- A guest being made, or one that failed, has no snapshots, copies, firewall or load until it is made.
- A text console has one holder at a time.
- A guest's description is plain text of at most 2000 characters; a guest made from a recipe shows none until one is written.

## Related

- [Snapshots of a guest](help:computers/machine-snapshots)
- [Standby of a guest](help:computers/machine-standby)
- [Guests](help:computers/machine-guests)
