# The server's network

{t:machine.page.network} sets how a server itself sits on the network: its port, its address, the bridge that puts guests on the LAN, its VLANs and the ports kept for guests.

## How to use it

### Reading it

1. Open {t:machine.page.network}. {t:machine.network.machine} shows {t:machine.network.uplink} ({t:machine.network.everyPort} or one port), its {t:machine.network.address}, {t:machine.network.dns}, whether it has a {t:machine.network.bridge}, its {t:machine.network.vlans} and its {t:machine.network.guestPorts}.
2. Below, each {t:machine.network.link} has its {t:machine.network.kind} ({t:machine.network.kind.port}, {t:machine.network.kind.bridge}, {t:machine.network.kind.vlan}, {t:machine.network.kind.wifi} or {t:machine.network.kind.bond}), its {t:machine.network.mac}, its {t:machine.state}, whether it is {t:machine.network.carrier}, its {t:machine.addresses}, and whether it is a {t:machine.network.guestPort}. A link of the computer's network takes a name on a right click or a long press on its row, with {t:computers.rename}; its technical name then stands below.

### Changing it

1. Press {t:machine.network.change}. The form says: {t:machine.network.trialRule}
2. Choose {t:machine.network.uplink}: {t:machine.network.everyPort}, or one port. A port without a cable is marked {t:machine.network.noCarrier}.
3. Under {t:machine.network.address} choose {t:machine.network.mode.dhcp}, {t:machine.network.mode.static} with the {t:machine.network.cidr}, {t:machine.network.gateway} and {t:machine.network.dns}, or {t:machine.network.mode.none}.
4. Tick {t:machine.network.bridgeText}.
5. Under {t:machine.network.vlans}, {t:machine.network.vlanAdd} adds one: its {t:machine.network.vlan} number, the server's address on it and whether it is a {t:machine.network.vlanBridge}. {t:machine.network.vlanRemove} takes one away.
6. Under {t:machine.network.guestPorts} tick the wired ports guests get for themselves.
7. Press {t:machine.network.apply}.

### Confirming the change

1. The page shows {t:machine.network.trial} and how long is left before it undoes itself.
2. When the address changes, the page says {t:machine.network.reach} with the new address. Open it there.
3. Press {t:machine.network.confirm} to keep the change, or {t:machine.network.revert} to go back at once.

## How it works

The change applies at once. If nobody confirms it within 2 minutes, the server goes back to the network it had, so a mistake never leaves it unreachable. Confirming from the new address proves the server answers there.

With the bridge, the server's address sits on `br0` and guests on the LAN join that bridge as computers of their own. A VLAN with a bridge for guests lets guests join that VLAN untagged. A port kept for guests carries no address of the server; a guest gets it as its own network card.

The router of a site, its DHCP, DNS and firewall are set in Ponistra's Site networks, not here.

## Limits

- The server does not restart while a network change waits to be confirmed.
- With {t:machine.network.everyPort} the server has neither a bridge nor VLANs; choose one port for them. The other wired ports then stay up without an address.
- A change made by hand in the server's network files is overwritten by the next change here.

## Related

- [Infra](help:computers/computers)
- [Guests](help:computers/machine-guests)
