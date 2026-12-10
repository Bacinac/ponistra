# Updates on the workstation

{t:seat.page.updates} in the workstation's settings shows which system the workstation runs and restarts it into a prepared update.

## How to use it

1. Open {t:seat.page.updates}. Under {t:seat.updates.image} stand {t:machine.image.booted}, {t:machine.image.staged} and {t:machine.image.available}, and the {t:machine.channel} the workstation follows.
2. {t:machine.image.check} looks for a newer system; when one is found, {t:machine.image.update} downloads and prepares it. The last such task shows with its state: {t:machine.job.running}, {t:machine.job.ok} or {t:machine.job.error}.
3. Once an update is prepared, {t:seat.updates.restart} offers {t:seat.updates.restartNow}. Save your work, press it and confirm {t:seat.updates.restartAsk} The workstation shows {t:seat.updates.restarting} and starts again in the new system.

## How it works

The workstation downloads updates by itself and never restarts by itself: a prepared update waits for the next restart, which you choose. The system is replaced whole. When the new one fails to start, the workstation goes back to the one it ran before.

## Limits

- A restart cannot start while an update is being downloaded or prepared.
- A restart signs everyone out of the workstation.

## Related

- [Ponistra OS](help:computers/ponistra-os)
- [The workstation](help:computers/workstation)
