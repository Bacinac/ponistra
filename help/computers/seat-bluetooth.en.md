# Bluetooth on the workstation

{t:seat.page.bluetooth} in the workstation's settings pairs headsets, mice, keyboards and other devices with the workstation.

## How to use it

1. Open {t:seat.page.bluetooth}. If several adapters are available, choose one under {t:seat.bluetooth.adapter}. When it shows {t:seat.bluetooth.isOff}, press {t:seat.bluetooth.turnOn}. When it shows {t:seat.bluetooth.on}, use {t:seat.bluetooth.turnOff} to switch it off.
2. Put the device into pairing mode, then press {t:seat.bluetooth.search}. While {t:seat.bluetooth.searching} shows, the devices in reach appear under {t:seat.bluetooth.devices}, each with its {t:seat.bluetooth.signal}. {t:seat.bluetooth.stop} ends the search. The selected adapter lists paired devices under {t:seat.bluetooth.saved} and others under {t:seat.bluetooth.nearby}.
3. Select the keyboard or other device and press {t:seat.bluetooth.pair}. If a {t:seat.bluetooth.passkey} appears, type all six digits on the new keyboard and press {t:seat.bluetooth.enter}. The device shows {t:seat.bluetooth.paired} and then {t:seat.bluetooth.connected}.
4. {t:seat.bluetooth.disconnect} and {t:seat.bluetooth.connect} drop and take back a paired device; {t:seat.bluetooth.remove} makes the workstation forget it.

## How it works

Pairing trusts the device and connects it at once, so it connects again by itself when it is turned on near the workstation. Paired devices stand first, then the others by strength. A search ends by itself after two minutes.

A headset, once connected, shows in [Sound](help:computers/seat-sound) as an output and an input.

## Limits

- {t:seat.bluetooth.pairRefused}
- {t:seat.bluetooth.missing}: add a USB Bluetooth adapter to use devices.
- {t:seat.bluetooth.down}: restart the workstation.
- {t:seat.bluetooth.none} shows when the search found nothing; check that the device is in pairing mode.

## Related

- [Sound on the workstation](help:computers/seat-sound)
- [The workstation](help:computers/workstation)
