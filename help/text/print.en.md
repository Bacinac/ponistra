# Printing

A document is printed through the browser's print dialog, or straight on a printer of a site's network, page by page as its page setup lays them out.

## How to use it

1. Click the document's title in the path and in the menu choose {t:print.open}
2. While the pages are being laid out, {t:print.preparing} stands above the document.
3. When the pages are ready, the browser's print dialog opens. In it you choose a printer or saving as PDF.

Where a site's network has a printer, the menu holds {t:print.menu} instead, with {t:print.here} and each of the sites' printers.

1. Choose a printer under {t:print.menu}
2. Set {t:print.copies}, under {t:print.pages} {t:print.pagesAll} or {t:print.pagesSome} with {t:print.from} and {t:print.to}, and {t:print.twoSided} where the printer prints both sides.
3. Click {t:print.print}. Until the printer has printed the pages, {t:print.printing} stands above the document.

## How it works

All the document's tabs are printed, one after another. Each section of a tab is printed on the paper of its page setup, with its header and footer. Page numbers run on through all the tabs, except from a section that starts numbers of its own. Endnotes are printed after the tab's last section.

The pages are laid out on a separate print page, without the app's frame. The server uses the same page when it makes a PDF or PowerPoint file.

A site's printers are the devices of its network, under Site networks, with a fixed address that answer as a printer without a driver (IPP Everywhere or AirPrint); the server asks them again at most every ten minutes. The server makes the document into a PDF and sends it to the printer itself, so printing works the same from a phone. A printer that takes no PDF gets the pages drawn at 300 dots per inch on the paper it has loaded, a page turned where it lies the other way. The job waits until the printer says it has printed; when it runs out of paper or toner, has paper jammed or a cover open, the error says so.

## Limits

- {t:print.open} and {t:print.menu} are not available in a {t:confined.label} folder to those who are not its owners.
- The server must reach the printer's address: a printer is found only on a network the installation reaches.
- Both sides are offered only where the printer prints both sides of what it is sent; a printer that takes only AirPrint's raster gets one side.

## Related

- [Page setup](help:text/page)
- [Saving to a file](help:text/export)
