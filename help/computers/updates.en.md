# Updates of Ponistra OS

Ponistra OS updates a computer as a whole image: a new one is prepared in the background and applied at the next restart, and the previous one stays to go back to.

## How to use it

### Updating

1. On the computer's page open {t:machine.page.system}. Under {t:machine.image} stand the {t:machine.os} with its edition ({t:machine.variant.base}, {t:machine.variant.server} or {t:machine.variant.desktop}), the {t:machine.kernel}, the {t:machine.agent} and what the computer {t:machine.image.follows}.
2. {t:machine.image.deployments} lists the images on the computer, each with its state: {t:machine.image.booted}, {t:machine.image.staged}, {t:machine.image.available} or {t:machine.image.previous}. An image kept on purpose is marked {t:machine.image.pinned}.
3. Press {t:machine.image.check}. When it finds a newer image, {t:machine.image.update} prepares it.
4. Restart the computer when it suits you. The prepared image starts.
5. While an action runs, its line shows {t:machine.image.job.check}, {t:machine.image.job.update}, {t:machine.image.job.rollback}, {t:machine.image.job.channel} or {t:machine.image.job.role} with its start and end.

### Going back

1. Press {t:machine.image.rollback}. The page says: {t:machine.image.rollbackQueued}
2. Restart the computer.

### The channel

1. Under {t:machine.channel} is {t:machine.channel.stable}, {t:machine.channel.test} or {t:machine.channel.pinned}.
2. Press {t:machine.channel.toTest} or {t:machine.channel.toStable}. With {t:machine.channel.pinned} both are offered, unless the image is pinned by digest. The image of that channel is prepared for the next restart.

### The role

1. Under {t:machine.role} is {t:machine.role.name.server} or {t:machine.role.name.workstation}.
2. Press {t:machine.role.toWorkstation} or {t:machine.role.toServer}. For a workstation: {t:machine.role.workstationText} For a server: {t:machine.role.serverText}
3. For a workstation enter the {t:machine.role.ponistraUrl} it opens, and press {t:machine.role.stage}.
4. Restart the computer.

## How it works

The computer looks for a new image of its channel by itself and prepares it, but never restarts for it: the next restart, whoever makes it, applies it. {t:machine.channel.stable} gets an image at least 7 days after its release, {t:machine.channel.test} every image as soon as it has passed its boot test.

The first start of a new image is a trial. If its health checks fail, the computer restarts, and after three failed starts it goes back to the previous image by itself and never prepares that image again. The trial and its outcome are in the computer's tasks and alerts.

Automatic and manual updates take only an image built after the one prepared, or the one running when nothing is prepared, so a nightly build never overtakes a release built after it. A newer image of the channel replaces a prepared one; a requested rollback stays in place until the next restart. A nightly build shows as the release's version with one more number, which counts the nightly builds of that release.

An update changes only the system. Guests, data, accounts and settings stay as they are.

## Limits

- Only one image action runs at a time; the buttons wait while one runs.
- {t:machine.image.update} stays greyed out until a check finds a newer image.
- On a router that holds its pair's addresses, while the other router would not take them over, the reason stands in red below the buttons, as any restart applies what is prepared. The update, the way back, the channel and the role then ask first, with the reason and what follows, and prepare the image only once confirmed. {t:machine.image.check} asks nothing.
- A computer on {t:machine.channel.pinned} follows one version and has no channel to switch.
- A machine that still holds guests or volumes cannot become a workstation.

## Related

- [Recovery](help:computers/recovery)
- [Ponistra OS](help:computers/ponistra-os)
- [System of the computer](help:computers/machine-system)
