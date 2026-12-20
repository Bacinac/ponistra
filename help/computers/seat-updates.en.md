# Updates on the workstation

{t:seat.page.updates} in the workstation's settings shows which system the workstation runs, restarts it into a prepared update and updates the firmware of the computer and its devices.

## How to use it

1. Open {t:seat.page.updates}. Under {t:seat.updates.image} stand {t:machine.image.booted}, {t:machine.image.staged} and {t:machine.image.available}, and the {t:machine.channel} the workstation follows.
2. {t:machine.image.check} looks for a newer system; when one is found, {t:machine.image.update} downloads and prepares it. The last such task shows with its state: {t:machine.job.running}, {t:machine.job.ok} or {t:machine.job.error}.
3. Under {t:seat.firmware}, {t:machine.image.check} fetches the list of firmware from the Linux Vendor Firmware Service; the last check or update shows as {t:seat.firmware.job.check} or {t:seat.firmware.job.update}. Each device the workstation can update stands with its version, and {t:seat.firmware.available} marks one with newer firmware. Open it to see {t:seat.firmware.vendor}, {t:seat.firmware.installed} and the newer version, and press {t:machine.image.update}. Where the update changes the computer's Secure Boot keys, the workstation first asks {t:seat.firmware.diskKeyAsk} Without devices it shows {t:seat.firmware.none}
4. Once an update is prepared, or a firmware update shows {t:seat.firmware.pending}, {t:seat.updates.restart} offers {t:seat.updates.restartNow}. Save your work, press it and confirm {t:seat.updates.restartAsk} The workstation shows {t:seat.updates.restarting} and starts again in the new system.

## How it works

The workstation downloads updates by itself and never restarts by itself: a prepared update waits for the next restart, which you choose. The system is replaced whole. When the new one fails to start, the workstation goes back to the one it ran before.

Firmware comes from the Linux Vendor Firmware Service, where makers such as Lenovo, Dell and HP publish it, and the workstation checks it for news every hour. Firmware of a device such as a disk, a dock or a mouse's receiver installs at once; that of the computer itself (UEFI, its Secure Boot keys) installs at the next restart, before the system starts. That restart changes what the disk's encryption is sealed to, so the workstation asks once for the disk's recovery key, which Ponistra keeps under the computer, and seals the key again after it.

## Limits

- A restart cannot start while an update is being downloaded or prepared.
- A restart signs everyone out of the workstation.
- Only firmware its maker publishes on the Linux Vendor Firmware Service can be updated; a device fwupd cannot update shows why.
- Firmware of the computer itself installs only on power.

## Related

- [Ponistra OS](help:computers/ponistra-os)
- [The workstation](help:computers/workstation)
