# Printers on the workstation

{t:seat.page.printers} in the workstation's settings adds the office's network printers to the workstation and chooses its default one.

## How to use it

### Adding a printer

1. Open {t:seat.page.printers} and press {t:seat.printers.add}.
2. Under {t:seat.printers.found} the workstation lists the printers it finds on the network and has not added yet; {t:seat.printers.searching} shows while it looks. Press {t:seat.printers.addThis} beside one.
3. A printer that is not listed: enter {t:seat.printers.byAddress}, its name or IP address, and press {t:seat.printers.addThis}.

### Using the printers

1. Under {t:seat.printers.installed} each printer shows its {t:seat.printers.model}, {t:seat.printers.location}, {t:seat.printers.address} and {t:seat.printers.reason}: {t:seat.printers.state.idle}, {t:seat.printers.state.printing} or {t:seat.printers.state.stopped}.
2. {t:seat.printers.makeDefault} makes the printer the one the print dialog offers first; it is marked {t:seat.printers.default}.
3. {t:seat.printers.test} sends a test page. {t:seat.printers.tested}
4. {t:seat.printers.remove} removes the printer from the workstation.

## How it works

The workstation prints without drivers, over IPP Everywhere, which most network printers of recent years speak. A printer is named after its own name. Printing from Ponistra or any other window goes through the browser's print dialog to these printers.

## Limits

- {t:seat.printers.notEverywhere}
- {t:seat.printers.nameTaken}: remove the old one first or add the new one by its address.
- {t:seat.printers.noneFound}: the printer is off, on another network, or already added.
- {t:seat.printers.none} shows until the first printer is added.
- A printer that is stopped cannot print a test page.

## Related

- [The workstation](help:computers/workstation)
