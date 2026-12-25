# Guests

{t:machine.page.guests} of a server lists its guests by kind, makes new ones from recipes and brings over containers from Proxmox.

## How to use it

### The list

1. Open {t:machine.page.guests}. Guests stand in the groups {t:machine.recipes.workspaces}, {t:machine.recipes.apps}, {t:machine.recipes.services}, {t:machine.recipes.build} and {t:machine.guests.other}; with none the page says {t:machine.guests.none}
   In a Ponistra that runs as a pair of a primary and a standby installation, the guests that carry it stand first, in the group {t:machine.guests.system}, and each has its role beside its state: {t:machine.guest.role.primary} is the guest that holds the pair's address, {t:machine.guest.role.standby} the guest at the standby installation's address. A guest the server keeps stopped carries {t:machine.standby.held} with its reason on hover, and one whose copy another machine now leads carries {t:computers.copies.ledAway} and that machine on hover. The role changes by itself when the standby takes over or the primary comes back, without reloading the page. On the server's own page, without Ponistra, there is no such group.
2. Below a guest's name is what runs on it and, for a workspace, whose it is. The column {t:machine.state} shows whether it runs; a guest someone stopped is yellow, and one a restore replaced says {t:machine.guest.replacedAt} with the date.
3. The column {t:machine.addresses} shows the first two addresses the guest is reached at, without those of Docker's networks; the others show on hover. The column {t:machine.resource.cpu} tells in percent how busy the guest's own cores are, and how many it has stands under {t:machine.guest.details}; {t:machine.resource.memory} what it uses of its cap, both in GB; {t:machine.chart.network} what it sends and receives now, in MB/s; and in Ponistra {t:docker.kind.containers} how many of its Docker containers run. The column {t:machine.backup.last} says when the guest was last copied, {t:machine.backup.failed} or {t:machine.backup.waiting}.
4. At the end of a guest's row, and on right-clicking it, are {t:machine.guest.start}, or {t:machine.guest.restart} and {t:machine.guest.stop} while it runs. For several guests at once long-press a guest or press it with {k:Mod}, add the others from any group and choose the action on the choice bar. A right click or a long press on one guest also offers {t:computers.rename}: the guest then goes by a name of your choice and, with the field left empty, by its technical name again, with a capital.
5. Press a guest's name to open [its page](help:computers/machine-guest).

### A new guest

1. Press {t:machine.guest.new} and choose a recipe from its group. {t:machine.recipes.back} goes back to the list of recipes.
2. Enter the {t:machine.guest.name}. If it does not fit, the form says: {t:machine.guest.nameRule}
3. Choose its {t:machine.guest.class}: {t:machine.class.production}, {t:machine.class.work} or {t:machine.class.build}. The class sets how often the guest is copied.
4. Change the processor, memory and {t:machine.disk} if the recipe's are not enough. The recipe's {t:machine.guest.volumes} stand below with their paths and sizes; their size changes on the guest's page once it is made.
5. Fill in what the recipe asks. An image is chosen with {t:machine.iso.choose}, a wired port with {t:machine.port.choose}, a choice with {t:machine.choice.choose}. A folder of this server that the recipe proposes, such as `/mnt/apps/` with the guest's name, follows the name as you type it; the server makes it with the guest and keeps it when the guest is deleted. Empty, the guest gets no folder.
6. For a workspace enter the {t:machine.guest.owner}: a local account or a Ponistra account's e-mail; left empty, it is yours. Only the owner opens the guest's console and files.
7. Under {t:machine.network} keep {t:machine.network.recipe}, or {t:machine.network.nat} for a recipe without a network of its own, or choose {t:machine.network.lan} or another network of the server; choose or enter a {t:machine.network.vlan} if the guest belongs to one; on {t:machine.network.lan} it is one of those the server offers.
8. Below the form the recipe says what its firewall lets in ({t:machine.recipe.opens}), or: {t:machine.recipe.opensAll}
9. Press {t:machine.guest.create}. The guest shows as being made, then starts.

### Moving guests to another server

1. On the server that receives, press {t:tree.actions} (⋯) beside {t:machine.guest.new} and choose {t:machine.transfer.receive}: the server opens its Incus to the server you give the token to, for one transfer within an hour. Press {t:machine.transfer.token}, then {t:control.copy} beside it; the token holds until the time beside {t:machine.transfer.until}.
2. On the server that sends, choose {t:machine.transfer.send} from the same menu and paste it into {t:machine.transfer.tokenGiven}.
3. Tick the guests to send, and under {t:machine.transfer.volumes} name any other volumes to send with them.
4. Tick {t:machine.transfer.move} to move them: the guests start there and leave this server, keeping their identity. Without it: the copies arrive stopped, with new MAC addresses, and the guests stay here.
5. Press {t:machine.transfer.start}.

### Installation images

1. Press {t:tree.actions} (⋯) beside {t:machine.guest.new} and choose {t:machine.isos}. Press {t:machine.iso.upload} and choose an ISO file. {t:machine.iso.sending} shows how far it is.
2. The table has the columns {t:machine.iso}, {t:machine.size} in GB and {t:machine.iso.added}; with no images it says {t:machine.isos.none}
3. Under {t:machine.actions}, {t:machine.iso.delete} asks {t:machine.iso.deleteHeading} and removes it once confirmed.

### Importing from Proxmox

1. Press {t:tree.actions} (⋯) beside {t:machine.guest.new} and choose {t:machine.import}. {t:machine.import.heading} opens.
2. Press {t:control.copy} beside {t:machine.import.key}, which then says {t:control.copied}, and add the key to root's `authorized_keys` on the Proxmox host.
3. Enter the {t:machine.import.host}, the container's {t:machine.import.vmid} and the guest's {t:machine.guest.name} and {t:machine.guest.class}.
4. Under {t:machine.import.bridges} pair each Proxmox bridge the container uses with a network of this server, `vmbr0` with the server's LAN being the first. {t:machine.import.add} adds a pair, {t:machine.import.remove} takes one away.
5. Under {t:machine.import.binds} pair each mount Proxmox gave the container from outside it with a {t:machine.import.hostPath}.
6. Tick {t:machine.import.dropFirewall} when the container had Proxmox firewall rules you do not need, and {t:machine.import.start} if it should run at once.
7. Press {t:machine.import.submit}. The guest shows as importing until it is in place.

## How it works

A guest goes into the group of the recipe that made it, unless another group is chosen in its settings. A guest imported from Proxmox or restored from a copy goes among workspaces when it has an owner, among build when its class is {t:machine.class.build}, and under {t:machine.guests.other} otherwise.

A workspace belongs to an account, by default the one that made it. Another account's guest stays on the list, but only its owner opens its console and the files of its snapshots and copies.

{t:machine.network.recipe} is the network the recipe was written for. {t:machine.network.nat} reaches out through the server but cannot be reached from the LAN; {t:machine.network.lan} puts the guest on the LAN as a computer of its own. A VLAN joins the guest to that VLAN of the server's network.

An installation image waits on the server for a recipe of a virtual machine that installs from it.

An import copies the container over SSH as root, with the server's own key, and keeps its MAC addresses, so it keeps its addresses in DHCP. Whatever cannot be carried over ends the import with an error and leaves nothing behind; the container on Proxmox is not changed. Its firewall is made once it is in place, and only then is it started.

## Limits

- {t:machine.guests.closed} {t:machine.guest.new} and {t:machine.import} stay greyed out until then.
- On a server without a LAN bridge, a recipe for the LAN goes to the server's first network instead, marked {t:machine.network.noLan}.
- While the server has no installation image, the choice of an image says {t:machine.iso.none}, and while no wired port is set aside for guests, the choice of a port says {t:machine.port.none}.
- {t:machine.iso.nameRule}
- Only containers are imported from Proxmox, not virtual machines. A device the container used that this server lacks fails the import.
- A guest being made cannot be deleted until it is made or has failed.

## Related

- [A guest's page](help:computers/machine-guest)
- [Backups](help:computers/machine-backups)
- [A computer's page](help:computers/machine)
