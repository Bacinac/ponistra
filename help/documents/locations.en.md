# Connections to servers

A connection is a folder on a server nothing of Ponistra's can be installed on, such as a shared folder on a Windows computer, a NAS or a device with its own firmware, together with the account Ponistra signs in to it with. Its files open on the {t:rail.files} page, under the device it lies on.

## How to use it

### A device of the site's network

1. On the module bar, press {t:rail.files}. For an administrator who may add connections, a device of a site's network that takes a shared folder (SMB) or an SSH server (SFTP) and has no connection of that kind stands under the site's name with the kind it takes, {t:locations.kind.smb} or {t:locations.kind.sftp}.
2. Press the kind. The dialog {t:locations.add} opens with the device's name and address filled in.
3. For a shared folder complete {t:locations.address} with the share after `\\address\`.
4. Enter {t:locations.username} and {t:locations.auth.password} and press {t:tree.save}.

A right or long press on the site's name offers {t:files.refresh}, which asks its devices again what they take.

### By hand

1. On the {t:rail.files} page with no folder open, press {t:locations.add}.
2. Under {t:explorer.kind} choose {t:locations.kind.smb} or {t:locations.kind.sftp}.
3. For a shared folder enter {t:tree.name} and {t:locations.address} as `\\server\share`, with a subfolder if you wish, then {t:locations.username} (for a domain `DOMAIN\user`) and {t:locations.auth.password}. Enter {t:locations.port} only if it is not 445.
4. For an SSH server enter {t:tree.name}, {t:locations.host} and, if it is not 22, {t:locations.port}. Under {t:locations.path} enter the folder on the server the connection starts from; empty means the account's home folder. Enter {t:locations.username} and under {t:locations.auth} choose {t:locations.auth.password} or {t:locations.auth.key}. If the server is reached only through another one, enter that one under {t:locations.jump} as `user@server:port`.
5. If the server stands in another network, choose under {t:locations.tunnel} the tunnel that reaches it; {t:locations.tunnelNone} means straight.
6. Press {t:tree.save} or {t:tree.cancel}.
7. With a key, open the connection's {t:locations.edit}: the public key stands above the fields. Press {t:publicKey.copy} and add it to `~/.ssh/authorized_keys` of the account on the server and, if the connection goes through another server, of the account on that one too.

### Changing, sharing and removing

1. In the left column of {t:rail.files}, or in the list with no folder open, press the connection's row with the right button or long.
2. {t:locations.edit} opens the same fields; the password changes only if you enter a new one.
3. {t:access.share} opens the access list: add a person, a group or all users and choose {t:access.role.read}, {t:access.role.edit} or {t:access.role.own}.
4. {t:locations.remove} removes the connection after a confirmation.

Pressing the connection opens its [files](help:files/network).

## How it works

When a connection with a password is saved, Ponistra signs in to the server at once, so a connection with a wrong address or sign-in is not saved. A connection with a key is saved without signing in, as the key works only once you add it to the server.

The password and the private key are kept encrypted with the installation's secret key and are never shown, not even to the owner. Ponistra makes the key, a separate one for each connection, and its private half never leaves the installation.

At the first sign-in to an SSH server Ponistra remembers the key the server presented. If it presents another one later, the connection is refused until the owner saves the connection again; changing the server, the port, the server gone through or the tunnel remembers the key anew.

A connection with a tunnel reaches its server only through it, never straight, and the server's name is resolved in the network behind the tunnel. With a server to go through, the tunnel carries the connection to that server, which leads on to the folder. Tunnels are set up by an administrator; {t:locations.tunnel} offers only those switched on and appears only once there is at least one.

In {t:rail.files} a connection stands under the device of a site's network at its address or by the device's name, with the site's name above. One through a tunnel stands under the tunnel's name, and one on no known device under the name of the server it names. Once a connection lies on a device, a computer or a guest, it stays there while that one does not answer at the address, and a changed server, port, server gone through or tunnel forgets it.

To find what a device takes, the site's computer tries ports 445 and 22 at the device's fixed address, all devices at once and each for at most three seconds; the answer stands ten minutes, and a change of the site's network asks again. A device without a fixed address on the site's network is not offered, nor one at the address of a computer you manage or of one of its guests, whose files open under the computer, nor a switch or access point the site's equipment management system reads.

A computer you manage and its guests are not connections: their files are in {t:rail.files} under the computer through its link, so a connection to the address of one of them is refused, saying {t:error.location_on_machine} Beside it, {t:locations.openMachine} leads to that computer's or guest's files.

Everyone the connection is shared with works on the server with the same account, the connection's. The role in Ponistra decides only whether they may read or also change, and only the owner sees and changes the connection's settings; whoever it is shared with has no menu on its row.

Removing a connection takes it from everyone, and the files on the server stay untouched.

## Limits

- Who may add a connection is decided by an administrator under {t:policy.locations.title}. Where you are not allowed, there is no {t:locations.add} button and no device is offered, and an attempt reports {t:error.locations_off} Connections shared with you still open.
- Devices are offered only to an administrator, as they come from the site's network.
- Adding, changing, sharing and removing may ask you to [confirm that it is you](help:account/confirm).
- The server has to be reachable from the server Ponistra runs on, not from your device. Otherwise it says {t:error.location_unreachable} or {t:error.location_host_unknown}
- {t:error.location_login} means a wrong user name or password, or a key not yet added to the server.
- {t:error.location_sftp_missing} means the SSH server does not allow that account to transfer files.
- {t:error.location_not_found} means the folder entered is not on the server.
- {t:error.location_tunnel_down} means the connection's tunnel is not connected right now or an administrator switched it off; the connection works again once the tunnel connects.
- {t:error.invalid_tunnel} means the chosen tunnel is no longer switched on.
- {t:error.invalid_jump} and {t:error.invalid_location_name} describe the field to correct.

## Related

- [Files on the network](help:files/network)
- [Sharing](help:documents/sharing)
- [Confirming that it is you](help:account/confirm)
