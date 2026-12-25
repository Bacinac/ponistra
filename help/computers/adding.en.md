# Adding a computer

An administrator makes an `install.conf` file with a one-time code for a new computer, so the Ponistra OS computer installs from a stick without questions and enrolls in Ponistra by itself.

## How to use it

1. Open {t:rail.computers} or {t:admin.title}, {t:computers.title}.
2. Press {t:computers.add} and leave {t:watches.machine} at {t:watches.machine.os}. For a server with another Linux choose {t:watches.machine.other}, as [Servers without Ponistra OS](help:computers/servers) describes.
3. Choose the {t:computers.install.role}: {t:computers.install.role.workstation} or {t:computers.install.role.server}.
4. Type the {t:computers.install.hostname}. An empty field means {t:computers.install.hostname.auto}.
5. Choose the {t:computers.install.language} ({t:computers.install.language.hr} or {t:computers.install.language.en}) and the {t:computers.install.keyboard}: {t:computers.install.keyboard.language}, {t:computers.install.keyboard.hr} or {t:computers.install.keyboard.us}.
6. Under {t:computers.install.network}, choose {t:computers.install.network.dhcp} or {t:computers.install.network.static}. A static address takes the {t:machine.network.cidr}, the {t:machine.network.gateway} and, if wanted, the {t:machine.network.dns}.
7. For a workstation that connects wirelessly, type the {t:computers.install.wifi} and the {t:computers.install.wifiPassword}. For a server, type the {t:computers.install.sshKey}, one key or address of a key list per line, or `none`. The field shows the two formats as {t:computers.install.sshExample}.
8. Type the {t:computers.install.password} and repeat it in {t:computers.install.passwordAgain}.
9. Check {t:computers.install.serial}. Leave it blank for {t:computers.install.onlyDisk}. Under {t:computers.install.disk}, choose {t:computers.install.empty}, {t:computers.install.free} or {t:computers.install.erase}. On a server, leave the quota blank for the standard pool or enter a whole number of GB for the data dataset. The media dataset gets the remaining budget after space for guests and the pool reserve.
10. Press {t:computers.install.make}. The {t:computers.code} appears with its deadline ({t:computers.code.expires}).
11. Press {t:computers.install.download}. Copy the file onto the stick, beside the file already on it.
12. Under {t:computers.sticks}, download the current release's {t:computers.stick.network} or {t:computers.stick.full} and write it to the stick before copying the file onto it.

### Importing from Linux

Before entering the answers, choose {t:computers.install.direct}. Run `python3 ponistra-inventory-send.py` on the source computer with access to the settings you want to collect. Keep the form open. The script sends the inventory to this Ponistra over HTTPS using a private, single-use token valid for ten minutes. Delete the script after use.

For a local file, choose {t:computers.install.collect}, run `python3 ponistra-inventory.py > inventory.json` on the source computer, then choose {t:computers.install.import} and select the file.

Check the name, address, gateway, DNS and wired port. The existing router keeps routing. The VLANs, guests, mounts and datasets are for review only. The inventory does not restore data or set up backups. To import the public keys, choose {t:computers.install.useKeys} and check each key before making the file. Each import resets the erase choice. Select a disk if there is more than one. Its serial number must match exactly.

While the form shows {t:computers.install.wait}, check the expiry time. After transfer, {t:computers.install.router} identifies the gateway. Review {t:computers.install.mounts} and {t:computers.install.serialDevices} before moving the guests.

On a server, {t:computers.install.quota} creates separate data and media datasets in one pool. Leave it empty for {t:computers.install.auto}.

### Remote boot trial

For isolated tests only. This procedure has not been verified on physical hardware. Keep it off production machines. Verify an independent way to manage the machine throughout a reboot.

An imported server needs TPM 2.0, UEFI, a name, a static address with DNS, a wired port, direct SSH public keys and an explicit choice to erase the selected disk. After making the file, choose {t:computers.install.remote}. The script contains the enrollment code. Keep it private and use it within two hours.

As root, run `python3 ponistra-remote.py` to check the image without restarting. The `trial --independent-access` arguments restart the computer into RAM. Ponistra must receive a successful trial response for this profile before it allows installation. The `install --independent-access --erase SERIAL` arguments restart the computer and authorize erasure of the disk with the given serial number. Delete the script after use.

## How it works

The code is valid for 7 days and for one computer only, and it is shown only once; Ponistra keeps only its digest and shows its end in {t:computers.codes}. The file carries this Ponistra's public address, the code, and the admin account's password as an argon2id hash, never the password itself. The Wi-Fi password is written into the file as it is, so keep or wipe the stick after the installation.

At its first start the computer enrolls in Ponistra with the code and hands over its disk recovery key. You become its first manager, and the computer appears in {t:rail.computers}. Its managers sign in to the computer's own page at its address in the local network with their Ponistra account; the admin account stays for when Ponistra cannot be reached.

The answers are checked as the installation checks them, so the stick does not stop on a wrong value. What is left empty, such as the role or the name, the installation asks in a form on a phone or computer in the same network. {t:computers.install.network.dhcp} is the default network, and without {t:computers.install.erase} the disk is erased only if it is empty or already holds Ponistra OS.

The {t:computers.stick.network} is smaller and downloads the system during the installation; the {t:computers.stick.full} carries it. Ponistra reads the release list from Ponistra OS's release server.

## Limits

- {t:computers.install.invalid} Check the disk serial numbers for missing or duplicate values.
- {t:computers.install.noTpm}
- {t:computers.install.needsKeys} Check the keys or enter one directly.
- {t:computers.error.invalid_disk}
- {t:computers.error.invalid_data_gb}
- {t:computers.error.remote_unavailable}

- Only an administrator adds a computer, and the code asks you to [confirm it is you](help:account/confirm).
- {t:computers.install.passwordDiffers}
- {t:computers.error.public_url_not_https}
- {t:computers.error.name_taken} Choose another name or leave the field empty.
- {t:computers.error.invalid_name}
- {t:computers.error.invalid_network} The address may not be the network's own address, and the gateway must be within the network.
- {t:computers.error.invalid_wifi}
- {t:computers.error.invalid_wifi_password}
- {t:computers.error.wifi_server}
- {t:computers.error.invalid_ssh_key} A key is written on one line, as in a `.pub` file; `none` does not go with other keys.
- {t:computers.error.invalid_password}
- {t:computers.error.release_unreachable} The file and the code stay valid; download the stick later.

## Related

- [Infra](help:computers/computers)
- [Confirming it is you](help:account/confirm)
