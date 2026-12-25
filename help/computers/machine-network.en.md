# The server's network

{t:machine.page.network} sets how a server itself sits on the network: its port, its address, the bridge that puts guests on the LAN, its VLANs and the ports kept for guests.

## How to use it

### Reading it

1. Open {t:machine.page.network}. {t:machine.network.machine} shows {t:machine.network.uplink} ({t:machine.network.everyPort} or one port), its {t:machine.network.address}, {t:machine.network.dns}, whether it has a {t:machine.network.bridge}, its {t:machine.network.vlans} and its {t:machine.network.guestPorts}. On a server in a site, {t:machine.network.site} names the site and leads to it.
2. Below, each {t:machine.network.link} has its {t:machine.network.kind} ({t:machine.network.kind.port}, {t:machine.network.kind.bridge}, {t:machine.network.kind.vlan}, {t:machine.network.kind.wifi} or {t:machine.network.kind.bond}), its {t:machine.network.mac}, its {t:machine.state}, whether it is {t:machine.network.carrier}, its {t:machine.addresses}, and whether it is a {t:machine.network.guestPort}. A link of the computer's network takes a name on a right click or a long press on its row, with {t:computers.rename}; its technical name then stands below.
3. {t:machine.network.losses} shows, for each port that lost its link, the {t:machine.network.lossCount}, the seconds {t:machine.network.downSeconds} and the {t:machine.network.lastLoss}, with {t:machine.network.stillOut} while it is still out, and below them the same by {t:machine.network.hour}, the newest first. Without a loss it says so for the days the server keeps.

### Changing it

1. Press {t:machine.network.change}. An alert about a port opens the form with that port already chosen as {t:machine.network.uplink}.
2. Choose {t:machine.network.uplink}: {t:machine.network.everyPort}, or one port. A port without a cable is marked {t:machine.network.noCarrier}.
3. Under {t:machine.network.address} choose {t:machine.network.mode.dhcp}, {t:machine.network.mode.static} with the {t:machine.network.cidr}, {t:machine.network.gateway} and {t:machine.network.dns}, or {t:machine.network.mode.none}.
4. Tick {t:machine.network.bridge} to put guests on the LAN through the bridge.
5. Under {t:machine.network.vlans}, {t:machine.network.vlanAdd} adds one: its {t:machine.network.vlan} number, the server's address on it and whether it is a {t:machine.network.vlanBridge}. {t:machine.network.vlanRemove} takes one away.
6. Under {t:machine.network.guestPorts} tick the wired ports guests get for themselves.
7. Press {t:machine.network.apply}.

### Confirming the change

1. The page shows {t:machine.network.trial} and how long is left before it undoes itself.
2. When the address changes, the page says {t:machine.network.reach} with the new address. Open it there.
3. Press {t:machine.network.confirm} to keep the change, or {t:machine.network.revert} to go back at once.

### A pair of routers

1. On a router that shares a site's addresses with a second one, {t:machine.pair} stands below the network: its {t:machine.pair.role} ({t:machine.pair.role.active}, {t:machine.pair.role.standby} or {t:machine.pair.role.fenced}) with the reason the server gives for it in its tooltip, {t:machine.pair.holder} while the other router has them, and the {t:machine.addresses} of the pair, grey while this server does not hold them.
2. On the side that does not hold the addresses, press {t:machine.pair.take}. The page asks {t:machine.pair.takeHeading} and warns: {t:machine.pair.takeText}
3. The page follows the pair for half a minute and shows the new role and its reason. A refusal stands in red below.
4. On the side that holds the addresses, {t:machine.pair.peer} says whether the other one is {t:machine.pair.peer.ready} or {t:machine.pair.peer.notReady}, with the server's reason below.

## How it works

The change applies at once. If nobody confirms it within 2 minutes, the server goes back to the network it had, so a mistake never leaves it unreachable. Confirming from the new address proves the server answers there.

With the bridge, the server's address sits on `br0` and guests on the LAN join that bridge as computers of their own. A VLAN with a bridge for guests lets guests join that VLAN untagged. A port kept for guests carries no address of the server; a guest gets it as its own network card.

The router of a site, its DHCP, DNS and firewall are set in Ponistra's Site networks, not here. While a site runs a server's network, {t:machine.network.change} is closed and an alert about one of its ports leads to the site's ports, where the trunk opens with the server's new port.

The addresses of a pair stay with the router that holds them until it fails; a router back from an outage stands by. They come back to it only on the order given here.

## Limits

- {t:machine.pair.take} is offered only while both of the server's links, to the LAN and to the internet, answer; the side that holds the addresses has no such button, and a server without a pair has no {t:machine.pair} at all.
- On an older Ponistra OS the order is refused with: {t:machine.pair.outdated}
- While the other router is not ready, the side that holds the addresses warns before it restarts or updates from its {t:machine.page.system}. A router that has just started is ready ten minutes later.
- An older Ponistra OS does not say whether the other router is ready; in place of {t:machine.pair.peer} the page says: {t:machine.pair.peer.outdated}

- The server does not restart while a network change waits to be confirmed.
- With {t:machine.network.everyPort} the server has neither a bridge nor VLANs; choose one port for them. The other wired ports then stay up without an address.
- A change made by hand in the server's network files is overwritten by the next change here.
- The server keeps its link losses for a number of days, by the hour. On an older Ponistra OS, in place of {t:machine.network.losses} the page says: {t:machine.network.lossesOutdated}

## Related

- [Infra](help:computers/computers)
- [Guests](help:computers/machine-guests)
