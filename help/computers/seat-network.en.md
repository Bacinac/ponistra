# Network on the workstation

{t:seat.page.network} in the workstation's settings shows why Ponistra has not opened yet and joins the workstation to a Wi-Fi network.

## How to use it

### Why Ponistra has not opened

1. If the sign-in screen reports a connection problem, open {t:seat.settings} and choose {t:seat.page.network}. The workstation checks the connection every few seconds and shows {t:seat.checking} until the first check ends.
2. Below the cause are the workstation's network connections, {t:seat.link.cable} or {t:seat.link.wireless}, each with its address, {t:seat.link.down} or {t:seat.link.noAddress}, and the address of Ponistra.
3. Do what the cause says:
   - {t:seat.cause.noLink}: {t:seat.cause.noLink.text}
   - {t:seat.cause.noAddress}: {t:seat.cause.noAddress.text}
   - {t:seat.cause.noDns}: the network is connected, but Ponistra's name does not resolve; the network's name server may be down.
   - {t:seat.cause.portal}: {t:seat.cause.portal.text} {t:seat.portal} opens the network's sign-in page, as in a hotel or at an airport.
   - {t:seat.cause.unreachable}: the network works, but Ponistra does not answer. It may be restarting; try again in a minute.
   - {t:seat.cause.notConfigured}: {t:seat.cause.notConfigured.text}
   - {t:seat.cause.unknown}: {t:seat.cause.unknown.text}
4. Once the cause is {t:seat.cause.ok} and someone is signed in, Ponistra opens by itself.

### Joining a Wi-Fi network

1. Under {t:seat.wifi} the workstation lists the networks in sight, the strongest first. {t:seat.wifi.scan} searches again; {t:seat.wifi.scanning} shows while it searches.
2. Press a network. A {t:seat.wifi.secured} asks for its {t:seat.wifi.passphrase}; then press {t:seat.wifi.connect}.
3. The joined network is marked {t:seat.wifi.connected}; networks the workstation remembers are marked {t:seat.wifi.known} and join again without the password.
4. {t:seat.wifi.disconnect} leaves the network; {t:seat.wifi.forget} also forgets its password.
5. A network that does not show its name: press {t:seat.wifi.hidden} and enter its {t:seat.wifi.name} and password.

## How it works

The workstation checks the way to Ponistra in steps: a connected cable or Wi-Fi, an address from the network, Ponistra's name, a sign-in page of the network in between, and Ponistra's answer. The first step that fails is the cause shown. A detail under the cause says what the workstation saw.

The workstation keeps the password of every network it joined and joins a known network by itself whenever it is in sight. A wrong password shows {t:seat.wifi.wrongPassphrase} and is not kept.

## Limits

- {t:seat.wifi.enterprise}
- {t:seat.wifi.hiddenMissing}: the name is written differently or the network is out of reach.
- {t:seat.wifi.off}: the Wi-Fi device ({t:seat.wifi.device}) is turned off, often by a switch or key on the laptop.
- {t:seat.wifi.down} and {t:seat.agentDown} mean a service of the workstation stopped; restart the workstation.
- {t:seat.wifi.none}: the workstation sees no network; move closer or plug in a cable.

## Related

- [The workstation](help:computers/workstation)
- [Bluetooth on the workstation](help:computers/seat-bluetooth)
