# Site networks

A site network is one document in Ponistra from which the Ponistra OS computers of that site make their network, router, DHCP and DNS.

## How to use it

1. Open [Infra](/computers): {t:sites.title} in the left column opens the first site, and a new one while there is none; the sites then stand beneath it, each with its domain.
2. A right click or long press on a site offers {t:sites.add}; fill in {t:sites.name} and press {t:sites.save}: the site is made then and opens its tabs. An existing one opens from the left column. Each change is saved where it is made: a field of the site opens with {t:sites.edit} beside its heading and is saved with {t:sites.save} ({t:tree.cancel} closes it unchanged), a table's cell as it is left or Enter is pressed, a tick or a choice at once, and a dialog with its {t:sites.save} button (a new item: {t:sites.addItem}). The first save asks you to confirm it is you, at most once in ten minutes.
3. On {t:sites.tab.network} fill in {t:sites.name} and turn {t:sites.ipv6} on only if the site uses it. Under {t:sites.segments} press {t:sites.segment.add}: a name, the {t:sites.vlan} (0 is the untagged segment), {t:sites.subnet}, {t:sites.gateway}, each computer's {t:sites.ownAddress} and the {t:sites.trust}: {t:sites.trust.all} or {t:sites.trust.internet}. Addresses are chosen within the subnet: only the host part is written, and with a subnet given .1 is offered for the gateway, .252 and .253 for the computers and .100 to .200 for the range. {t:sites.dhcp} takes {t:sites.dhcp.from}, {t:sites.dhcp.to} and {t:sites.dhcp.lease}, with {t:sites.dns} and {t:sites.ntp} picked from those offered or added as another address. Under {t:sites.connectors} press {t:sites.connector.add} to join the system that manages the site's switches and access points (today UniFi): the {t:sites.connector.vendor}, the controller's {t:sites.connector.address} and an {t:sites.connector.secret} made in the controller. Ponistra trusts the certificate the controller shows on the first save and refuses any other later. A controller holding several sites asks for the {t:sites.connector.site}. A saved key is not shown again; an empty field keeps it as long as the address stays the same. The list shows the controller’s address and its version when available. A system that cannot be read shows why under its address and is told as a fault, and so is a switch or access point the system sees offline. A device of the site once found answering as a printer is told as a critical fault when it has not answered for five minutes, and the fault ends once it answers again. The {t:sites.connector} dialog edits a joined system, and {t:sites.connector.remove} forgets it with its key.
4. On {t:sites.tab.devices} (the tab shows how many there are), under {t:sites.devices}, press {t:sites.device.add}: a {t:sites.displayName} people read, a name for DNS, the MAC address, the {t:sites.segment}, a {t:sites.fixedAddress} if wanted and {t:sites.everywhere}. {t:sites.everywhere} is an exception in the firewall: the device reaches every segment from its own, beyond what its segment's {t:sites.trust} allows. The {t:sites.fixedAddress} is chosen among the segment's free addresses (not the gateway's, a computer's, a floating one or another device's), or {t:sites.dynamic}; it may lie in the DHCP range, as the computers never hand a device's fixed address to another and a device holding it moves at its next renewal. A segment whose subnet does not hold the device's address leaves it without one. The devices stand in a table whose cells are edited and saved where they are: a typed value is taken when the cell is left or Enter is pressed, Escape brings the value back, and a column's heading sorts by it. {t:sites.search} finds a device by a part of its display name, name, address or MAC, and the {t:sites.segment} above the table shows one segment or {t:sites.allSegments}. An address that is already a gateway's, a computer's, another device's or a floating one is marked red, named beside {t:sites.addressTaken} until it is changed. Above the table, {t:sites.online} lists the devices the site's computers have handed an address to and the site does not know yet, and where the site's equipment is read, only those it sees, as a lease outlives a guest deleted before it runs out. The list also names the devices the computers hear as neighbours, such as a device with an address of its own that never asks DHCP; each entry shows the segment, IP addresses, MAC address and when the device was last seen. A computer whose Ponistra OS is too old to tell of its neighbours is named beside {t:sites.neighbours.outdated}. Pressing one opens {t:sites.device.add} with its name, MAC address and segment filled in. Where the site's computers run DHCP, a fixed address written into a guest on its page is that guest's device here, with its MAC address, segment and address closed and the device kept from deletion; it changes on the guest's page.
5. On {t:sites.tab.publishing}, if you publish anything, fill in {t:sites.zone} and the {t:sites.email}. Under {t:sites.tunnel} enter the {t:sites.tunnel.account}, the {t:sites.tunnel.id} and the {t:sites.tunnel.secret} (what `cloudflared tunnel create` wrote) in the {t:sites.tunnel.add} dialog, as the three are saved together; a saved secret is never shown again, and leaving the field as it is keeps it. For web publications the public zone's token must be saved in the network settings.
6. Under {t:sites.services} press {t:sites.service.add}: the {t:sites.publicName}, the {t:sites.target} (an IP address or a device with a fixed address; a device follows when its address changes), the {t:sites.port}, the {t:sites.kind} and the {t:sites.reach}: {t:sites.reach.both}, {t:sites.reach.home} or {t:sites.reach.outside}. A web publication also takes the {t:sites.scheme} ({t:sites.scheme.found} asks a connected computer of the site what the target speaks, HTTP or HTTPS) and, where needed, {t:sites.noChunk}. A {t:sites.standby} on the same port, with its {t:sites.health} (a path both targets answer, such as `/api/healthz`), takes the name's requests only while the target fails that path twice in a row and the standby passes it, checked every 5 seconds; the target takes them back as soon as it passes again. A standby that answers the path only while it holds the work, as a standby install does, never draws requests early. A server whose Ponistra OS is too old to know a standby reports among the faults that it needs an update. The publication's name must lie in the public zone.
7. Under {t:sites.forwards} press {t:sites.forward.add}: the {t:sites.protocol}, the {t:sites.publicPort} (one or a range), the {t:sites.target} and a {t:sites.targetPort} if wanted. Below, {t:sites.expiry} lists everything the site publishes with its expiry date: under {t:sites.expiry.kind}, the zone's {t:sites.expiry.domain} with its registrar and each {t:sites.expiry.certificate} the site's machines hold, with the machine holding it, and under {t:sites.expiry.expires} the date. {t:sites.expiry.left} gives the days left or {t:sites.expiry.expired}. Press {t:sites.names} beside a certificate to search the public names it covers. A web publication some machine holds no certificate for stands marked {t:sites.expiry.missing}.
8. On {t:sites.tab.dns} fill in {t:sites.domain}, add your own records under {t:sites.names} with {t:sites.record.add} ({t:sites.address}), and under {t:sites.blocked} write one name a line.
9. On {t:sites.tab.failover} turn {t:sites.routedElsewhere} on if the site keeps the router it has and the computers are only to publish. Under {t:sites.machines} press {t:sites.machine.add}, choose the {t:sites.machine} and its {t:sites.priority}; the higher priority takes over first.
10. Under {t:sites.ports} press {t:sites.port.add} and choose the computer, the {t:sites.mac} (while the computer is connected the field offers its ports) and the {t:sites.role}: {t:sites.role.trunk}, {t:sites.role.wan}, {t:sites.role.access}, {t:sites.role.direct} or {t:sites.role.guest}. {t:sites.role.access} takes a {t:sites.vlan}. {t:sites.role.wan} takes a {t:sites.mode}: {t:sites.mode.dhcp} or {t:sites.mode.static}, with {t:sites.addressPrefix}, {t:sites.gateway} and {t:sites.dns}. If your provider requires a tagged WAN, enter its {t:sites.vlan} (1–4094). Leave it at 0 for an untagged WAN. An alert that a computer's port lost its link opens its {t:sites.role.trunk} here with the port it has now, to be saved.
11. Under {t:sites.floating} press {t:sites.floating.add} and choose its use: {t:sites.float.ingress}, {t:sites.float.app} or {t:sites.float.token}. Under {t:sites.witnesses}, {t:sites.witness.add} adds addresses that have to answer before a computer takes over.
12. A saved site also has the {t:sites.tab.map} tab: the site's network as its computers see it now, from left to right from the {t:sites.map.internet} node through {t:sites.map.upstream} to the computers. A {t:sites.map.router} carries its part in the pair ({t:sites.map.role.active}, {t:sites.map.role.standby} or {t:sites.map.role.fenced}) and the addresses it holds, marked {t:sites.map.floating}. Behind the routers stand the segments and what is on them: computers, each {t:sites.map.guest} (with {t:sites.map.containers}, the number of containers running), each {t:sites.map.device} of the site and each {t:sites.map.stranger}, a device the site does not know yet. With a system under {t:sites.connectors}, {t:sites.map.view} above the map chooses {t:sites.map.physical} or {t:sites.map.logical}. {t:sites.map.physical} is the wiring without segments: the routers lead to the switch nothing else is above, and each {t:sites.map.switch} and {t:sites.map.ap} is a frame holding what hangs on it, with its model and what it hangs on itself. A device says what it hangs on, the switch and its {t:sites.map.port} or the access point, the Wi-Fi network and the signal in dBm, and names its segment; guests stand in their computer's frame, and what the system sees on no port and no access point stands under {t:sites.map.offline}, or under {t:sites.map.unplaced} when it is on the network (behind a switch no system reads, say). The active router stands on the line from the internet to the switch, the other above it, its lines a bypass. {t:sites.map.logical} leads from the routers to the segments, each holding everything in it, the switches and access points by their address; without a system the map is always so. A router the system does not see is drawn on the switch nothing else is above, through that switch's port toward it. A switch or access point that is also one of the site's devices carries its {t:sites.displayName} and opens its dialog. A device the system sees is on the network even without a lease, and so is one a computer holds as a neighbour now, without a lease and without a system, and a device the system sees that the site does not know is drawn as {t:sites.map.stranger}. The icon beside a name shows its state on the network, its words in the tooltip, a computer's other faults (disk, updates) staying on its own page: it is grey, {t:sites.map.state.off}, for a computer without its link, a stopped guest and a device without a valid lease, and {t:sites.map.state.unseen} where the site's equipment is read and does not see it, a warning for a router out of the pair ({t:sites.map.role.fenced}), and a device with a fixed address has none while no computer holds it as a neighbour, as no lease tells of it. A card shows its name and kind, and a segment, router, switch or access point also how many devices stand on it, with how many of them are {t:sites.map.on} and {t:sites.map.off}, so the whole site fits in one view. The map takes the page down to the window's bottom and fits itself into it again when a card opens or closes, or the segment or the data changes. {t:sites.segment} above the map shows one segment or {t:sites.allSegments}, and what a card holds stands ordered by segment. Pressing a card opens it with its addresses, MAC address and what it hangs on, with {t:sites.map.seen} and the time for a device seen as a neighbour within the last 24 hours, and a holder with everything on it in full; pressing it again closes it. A long press or right click on a card opens its menu: {t:sites.map.open} opens a computer's or guest's page, {t:sites.edit} a device's dialog, and {t:sites.device.add} makes an unknown device a device of the site with its name, MAC address and segment filled in. A {t:sites.map.switch} or {t:sites.map.ap} read through a system has more in that menu: {t:sites.equipment.rename} gives it another name in the system, {t:sites.equipment.restart} restarts it after a confirmation, and {t:sites.equipment.ports} lists a switch's ports, each with its number, name, speed in Mb/s, the watts it supplies and its {t:sites.segment}, a closed one marked {t:sites.equipment.disabled}. A long press or right click on a port opens its menu: {t:sites.equipment.cycle} cuts the power of a port that supplies it and gives it back, {t:sites.equipment.powerOff} and {t:sites.equipment.powerOn} keep it off or on, {t:sites.equipment.disable} and {t:sites.equipment.enable} close and open the port, and {t:sites.segment} makes it an access port of the segment chosen, by the segment's VLAN. Each is carried out by the system at once and asks for a fresh sign-in. What the system cannot do is disabled, and so is cutting, closing or moving a port the site's own equipment hangs by: the port toward the router and those other switches and access points are on. A device on Wi-Fi, and the line to it, is drawn dashed.
13. Nothing is saved afterwards: each change of the steps above is saved already.

The lists stand in tables with aligned columns; {t:sites.search.services}, {t:sites.search.forwards} and {t:sites.search.names} find an item by a part of what it shows, and each row ends with {t:sites.edit} and {t:sites.delete}. A list item opens when pressed, and its dialog saves it with {t:sites.save} (a new item: {t:sites.addItem}) or closes without a change; a refused change is told in the dialog, which stays open. A right click or long press offers {t:sites.edit} and {t:sites.delete}. A whole site is deleted from the left column, in its row's menu (a right click or a long press): {t:sites.remove}.

### {t:sites.drafts}

Under {t:sites.ports}, match {t:sites.draftLan} to the cable used during installation. A single unused PCI Ethernet port can appear as {t:sites.draftWan}. Verify the cable and the upstream router's DHCP settings. If you see {t:sites.sharedMac}, identify ports by PCI address. Leave only the LAN connected during installation and check both port addresses after the first start. The draft does not enable WAN.

When adding a computer, use {t:sites.draftMake} after loading its inventory, then {t:sites.draftOpen}. For a blank proposal choose {t:sites.draftNew} under {t:sites.drafts}. An {t:sites.draft} is private to its author. Editing or choosing {t:sites.draftRemove} leaves the active network unchanged.

{t:sites.draftObserved} shows the source of each entry, such as {t:sites.source.host}, {t:sites.source.guest}, {t:sites.source.neighbour}, {t:sites.source.device} or {t:sites.source.service}. The suggested DHCP range avoids observed addresses. Check it against existing leases and offline devices.

Check {t:sites.draftVlans} and {t:sites.draftReview}. Verify entries marked {t:sites.draft.noName} or {t:sites.draft.noMac} before assigning a name or MAC. For {t:sites.draft.outside}, check the subnet. For {t:sites.draft.conflict}, verify the address on the device. Keep {t:sites.draft.gateway} out of reservations.

If you see “{t:sites.error.draft_changed}”, reopen the draft before editing. For “{t:sites.error.invalid_inventory}”, check the inventory and load it again.

## How it works

When another router runs the site, {t:sites.takeOver} on {t:sites.tab.failover} applies the change immediately. {t:sites.routingWarning}

Each saved change sends the whole network at once, so what must go together goes together: the tunnel with its secret, a segment with its addresses and range. A saved network gets a new {t:sites.revision} and is sent at once to each connected computer of the site; one that is not connected gets it when it connects. A computer keeps the new network on trial and holds on to it only if 90 seconds after the change it is still connected to Ponistra; otherwise it brings the previous one back. A change saved while the one before is still on trial is sent to it as soon as the trial ends; until then {t:sites.waiting} above the tabs names the computers that do not hold the newest revision yet. A computer taken out of a site, or one of a deleted site, forgets the model and its network stays as it is. While a site holds a computer, its network is not changed on the computer's own page. A renamed segment or device is renamed where it is mentioned, and a removed computer loses its ports and addresses. A publication, forward or DNS name pointing at a device's fixed address holds the device by its name, so it follows its address untouched; a witness moves to the new address. A device whose fixed address belongs to a guest of one of the site's computers carries that guest's name and title as the computer reports them; they are not typed, and a change is taken at every save and whenever the computer connects. Another leg of the same guest gets the guest's name with its segment. In the lists of publications, forwards and DNS names a target stands as its address, with the name of the device or guest beside it. A segment given a new subnet carries its devices, floating addresses and witnesses to the same place in the new subnet. What followed a change is listed above the tabs beside {t:sites.followed}, and Cloudflare's names are pointed anew on every save.

The {t:sites.tab.map} tab shows the saved site, not the changes on the page. A computer that is not connected is drawn from the model alone, without its guests, leases and neighbours; the map is read again when the site, the computers, the containers or the faults change, and for the leases, the neighbours and the equipment every 30 seconds. Above the map, {t:sites.neighbours.outdated} names the computers whose Ponistra OS is too old to tell of their neighbours.

With {t:sites.routedElsewhere} the computers leave the network, DHCP and DNS alone: they publish the publications and, with a floating address of the use {t:sites.float.ingress}, hold it between them. The router must then answer the names of the publications with that address. {t:sites.role.wan} and {t:sites.float.token} are not offered.

After saving, without holding the save up, Ponistra points the names of publications reached {t:sites.reach.both} or {t:sites.reach.outside} at the site's tunnel in the zone's DNS (a CNAME); a name that already points elsewhere is left alone and listed in the message {t:sites.unpointed} ({t:sites.unpointed.elsewhere}) or with another reason, as soon as Cloudflare answers. To take it over, remove that record at Cloudflare and save again. Records of names you no longer publish stay.

A [connected agent](help:agents/tools) of an administrator reads the sites with `read_sites` and changes a site's publications, DNS names and devices with {t:action.sitePublication}, {t:action.sitePublicationRemove}, {t:action.siteName}, {t:action.siteNameRemove}, {t:action.siteDevice} and {t:action.siteDeviceRemove}. Each is saved as a change on this page is, checked the same way and sent to the computers at once, over the site as it stands: a change saved meanwhile is read again first. It asks no confirmation, as the consent that let the agent in was confirmed, and stays in the journal and among the agent's actions.

A site with a WAN port shows {t:sites.internet} on {t:sites.tab.network}. The two dials show the {t:sites.internet.peak} for {t:sites.internet.down} and {t:sites.internet.up} on the same scale in MB/s. The bars below show the traffic {t:sites.internet.now}, read from the active router every two seconds and every second during a manual test. {t:sites.internet.test} selects two independent operators from the public LibreSpeed network and measures both directions with eight concurrent transfers, each direction for 12 seconds: the first 2 let the speed settle, and the active router's WAN counters over the next 10 give the result, the whole link's traffic with the other devices' included. While the test runs the button reads {t:sites.internet.testing} The servers see the public IP address. {t:sites.internet.last} includes the operators and {t:sites.internet.latency} to the quicker server. {t:sites.internet.daily} schedules a test when enabled and every 24 hours after that, even with the page closed. A test takes about 30 seconds and transfers as much as the link carries in 24 seconds. {t:sites.internet.history} plots the last 30 successful parallel tests once there are at least two. {t:sites.internet.failed} gives the time and reason and leaves successful measurements intact. {t:sites.internet.outdated} identifies routers that need an update.

{t:sites.expiry} is read when you open {t:sites.tab.publishing}: every linked machine of the site is asked for its certificates, and each shows the earliest expiry among the machines. The machines renew a certificate 30 days before it expires, so one with 14 days or fewer left was not renewed: a warning is raised then, and a critical fault at 3 days or fewer. Ponistra reads the domain's expiry from the zone's registry (RDAP) twice a day and warns 30 days ahead, critically 7 days ahead. A web publication without a certificate is raised when the machine still has none an hour after publishing. The warnings go to administrators, like the other [faults](help:computers/alarms).

Adding, changing and deleting a site are written to the [journal](help:admin/journal) as {t:journal.setting.network_site} with the site's name.

## Limits

Only an administrator edits site networks, with a [confirmation that it is you](help:account/confirm). Only servers can be in a site, each in one. {t:sites.refused} lists the computers that did not take the newest network, with their reason, until they take it. Saving is refused when something does not hold, with the item named in brackets:

- {t:computers.error.site_name}
- {t:computers.error.site_name_taken}
- {t:computers.error.site_domain}
- {t:computers.error.site_zone}
- {t:computers.error.site_machine}
- {t:computers.error.site_machine_elsewhere}
- {t:computers.error.site_priority}
- {t:computers.error.site_port_machine}
- {t:computers.error.site_port_mac}
- {t:computers.error.site_port_role}
- {t:computers.error.site_port_vlan}
- {t:computers.error.site_port_wan_twice}
- {t:computers.error.site_port_trunk_twice}
- {t:computers.error.site_direct_address}
- {t:computers.error.site_wan_mode}
- {t:computers.error.site_wan_address}
- {t:computers.error.site_wan_gateway}
- {t:computers.error.site_wan_dns}
- {t:computers.error.site_wan_vlan}
- {t:computers.error.site_wan_vlan_agent}
- {t:computers.error.site_segment_name}
- {t:computers.error.site_segment_vlan}
- {t:computers.error.site_subnet}
- {t:computers.error.site_gateway}
- {t:computers.error.site_own_address}
- {t:computers.error.site_trust}
- {t:computers.error.site_dhcp_range}
- {t:computers.error.site_lease_time}
- {t:computers.error.site_servers}
- {t:computers.error.site_overlap}
- {t:computers.error.site_no_lan}
- {t:computers.error.site_machine_trunk}
- {t:computers.error.site_machine_lan_address}
- {t:computers.error.site_router_address}
- {t:computers.error.site_device_name}
- {t:computers.error.site_device_mac}
- {t:computers.error.site_device_segment}
- {t:computers.error.site_device_address}
- {t:computers.error.site_device_title}
- {t:computers.error.site_record_name}
- {t:computers.error.site_record_address}
- {t:computers.error.site_blocked}
- {t:computers.error.site_service_name}
- {t:computers.error.site_service_kind}
- {t:computers.error.site_service_target}
- {t:computers.error.site_service_port}
- {t:computers.error.site_service_scheme}
- {t:computers.error.site_service_standby}
- {t:computers.error.site_service_health}
- {t:computers.error.site_service_reach}
- {t:sites.error.site_service_zone}
- {t:sites.error.site_service_tunnel}
- {t:sites.error.site_service_token}
- {t:sites.error.site_service_unreached}
- {t:sites.error.site_tunnel}
- {t:sites.error.site_tunnel_account}
- {t:sites.error.site_tunnel_id}
- {t:sites.error.site_tunnel_secret}
- {t:sites.error.site_email}
- {t:sites.error.computer_outdated}
- {t:sites.error.no_wan}
- {t:sites.error.test_running}
- {t:computers.error.site_forward_port}
- {t:computers.error.site_forward_protocol}
- {t:computers.error.site_forward_target}
- {t:computers.error.site_floating_address}
- {t:computers.error.site_floating_role}
- {t:computers.error.site_elsewhere_machines}
- {t:computers.error.site_elsewhere_agent}
- {t:computers.error.site_elsewhere_wan}
- {t:computers.error.site_elsewhere_token}
- {t:computers.error.site_segment_ref}
- {t:sites.error.connector_address}
- {t:sites.error.connector_unreached}
- {t:sites.error.connector_certificate}
- {t:sites.error.connector_secret}
- {t:sites.error.connector_secret_lost}
- {t:sites.error.connector_foreign}
- {t:sites.error.connector_sites}
- {t:sites.error.connector_taken}
- {t:sites.error.connector_vendor}
- {t:sites.equipment.error.invalid}
- {t:sites.equipment.error.cannot}
- {t:sites.equipment.error.gone}
- {t:sites.equipment.error.port}
- {t:sites.equipment.error.unpowered}
- {t:sites.equipment.error.carries}
- {t:sites.equipment.error.vlan}
- {t:sites.equipment.error.secured}
- {t:sites.equipment.error.refused}
- {t:computers.error.site_witness_address}

A domain's expiry is read only for a zone whose registry answers RDAP; otherwise the date's place says {t:sites.expiry.error.no_rdap} (as for .hr), {t:sites.expiry.error.not_found}, {t:sites.expiry.error.no_expiry} or {t:sites.expiry.error.unreached}, and the domain raises no warning. A machine whose Ponistra OS does not tell which certificate serves each name is listed beside {t:sites.expiry.outdated}, and one that could not be asked beside {t:sites.expiry.unread}.

## Related

- [Infra](help:computers/computers)
