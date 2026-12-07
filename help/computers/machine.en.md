# The server's page

A server with Ponistra OS has the same page at its address on the local network and in {t:rail.computers}: its guests by kind, their copies, its disks and its link to Ponistra.

## How to use it

### Signing in

1. Open the server's address. Once it is in Ponistra, press {t:machine.signIn.ponistra}: Ponistra signs in the server's managers without asking again.
2. While Ponistra cannot be reached, press {t:machine.signIn.local} and sign in with the server's own account, such as admin.
3. The header shows the account beside {t:machine.via.ponistra} or {t:machine.via.local}. When a session through Ponistra ends, the page goes back through Ponistra by itself.

### State at a glance

1. {t:machine.page.overview} shows {t:machine.alerts} and faults only while there are any, the processor, memory, disks and network over the last 90 minutes, and {t:machine.guests.down}.
2. Press a chart for the load in full: what slows the server, each guest's share, waiting and the history up to 30 days.
3. {t:machine.page.system} holds what the server is, its temperatures, its updates, its link to Ponistra, the alerts already cleared and the {t:machine.tasks}. {t:machine.tasks.all} shows more than the latest ten.

### Guests

1. Open {t:machine.page.guests}. Guests stand in the groups {t:machine.recipes.workspaces}, {t:machine.recipes.services} and {t:machine.recipes.build}.
2. Below a guest's name is what runs on it and, for a workspace, whose it is. The columns {t:machine.resource.cpu}, {t:machine.resource.memory} and {t:machine.chart.network} tell what it takes now, and in Ponistra {t:docker.kind.containers} how many of its Docker containers run. The column {t:machine.backup.last} says when the guest was last copied, {t:machine.backup.failed} or {t:machine.backup.waiting}.
3. Right-clicking a guest offers {t:machine.guest.start}, {t:machine.guest.restart} and {t:machine.guest.stop}. For several guests at once long-press a guest or press it with {k:Mod}, add the others from any group and choose the action on the choice bar.

### Backups

1. Open {t:machine.page.storage} and under {t:machine.backup} press {t:machine.backup.set}.
2. Enter the {t:machine.backup.repository}, such as `sftp:backup@nas:/srv/restic`, `rest:https://…`, `s3:…` or `rclone:onedrive:backups`. For `sftp:`, copy the {t:machine.backup.sshKey} with {t:publicKey.copy} and add it to the target's `authorized_keys`.
3. If needed, change the {t:machine.backup.at} and how many copies it {t:machine.backup.keep}, enter {t:machine.backup.env} as `NAME=value` one per line, a {t:machine.backup.cacert} or {t:machine.backup.rclone}, and add {t:machine.backup.datasets} with their interval (`6h`, `2d`).
4. Press {t:machine.backup.save}. The first time, the {t:machine.backup.password} appears; keep it away from the server.
5. {t:machine.backup.run} copies everything at once. Under {t:machine.backup.coverage} is every guest and dataset with its last and next copy.
6. On a guest's page, under {t:machine.backup.exceptionEdit}, enter another snapshot schedule or how often it is copied (`6h`, `1d`, `never`). An empty field returns to its class's rule.
7. Under {t:machine.backup.copies} press {t:machine.backup.restore} and enter a free name, or open a container's or a dataset's copy and restore a single file.
8. To delete several copies at once, long-press a copy or press it with {k:Mod}, add the others, then choose {t:machine.backup.deleteCopy} on the choice bar or press {k:Delete} and confirm.

### Guest standby

1. On a guest's page, under {t:machine.standby}, press {t:machine.standby.edit}, choose the {t:machine.standby.target}, how often it is copied ({t:machine.standby.interval}, `1m` to `59m` or `1h` to `24h`) and how the copy comes up ({t:machine.standby.start}: {t:machine.standby.start.auto} or {t:machine.standby.start.manual}). {t:machine.standby.remove} stops the copies; the copy stays on the other machine as its guest.
2. The section shows when the last copy was made ({t:machine.standby.last}) and where the copy stands on the other machine ({t:machine.standby.copy}). A guest the machine keeps stopped because its copy runs or has run is marked {t:machine.standby.held}, with the reason on hover and under {t:machine.standby.heldWhy}.
3. The machine that keeps copies lists them on its Guests page under {t:machine.standby.copies}: the {t:machine.standby.source}, the {t:machine.standby.age} of the copy and the {t:machine.standby.sourceState}. An {t:machine.standby.start.auto} copy starts by itself only on the active side of the pair once its source has been silent for 30 seconds.
4. {t:machine.standby.startCopy} starts a copy by hand. It is on the machine's own page only, never through Ponistra, and is disabled, with the reason beside it, while the source still answers or the machine is fenced.

### Disks

1. Open {t:machine.page.storage}. Pools show their use, errors and last scrub, disks their SMART state, and {t:machine.filesystems} their free space.
2. Under {t:machine.pool.scrubEvery} choose {t:machine.scrub.every.monthly} or {t:machine.scrub.every.quarterly}; {t:machine.scrub.now} starts a scrub at once.

### Remote help

1. On a workstation's page open {t:machine.page.system} and under {t:computers.help} press {t:computers.help.ask}. A meeting made for it opens beside the app.
2. The person at the workstation is asked there whether you may see the screen. Meanwhile the page shows {t:computers.help.asking} and the time left; {t:computers.help.cancel} withdraws the question.
3. Once they allow it, the meeting opens on their workstation and their screen fills the stage of your meeting. {t:meeting.join} brings you back to the meeting.
4. Leaving the meeting, or pressing {t:computers.help.end}, ends the help, and the workstation stops sharing its screen.

### A server without Ponistra

1. On the server's own page open {t:machine.page.system}. Under {t:machine.ponistra.here} press {t:machine.ponistra.setUp}.
2. Enter the guest's name and the domain Ponistra will be opened at, then press {t:machine.guest.create}.
3. Once the guest runs, open the address shown and enter the code shown: you become that Ponistra's administrator.
4. Back on the server's page, press {t:machine.ponistra.enroll}. The server takes the enrolment code from that Ponistra itself, so nothing is typed.

## How it works

A guest goes into the group of the recipe that made it. A guest imported from Proxmox or restored from a copy goes among workspaces when it has an owner, among build when its class is {t:machine.class.build}, and among services otherwise.

One rule copies every guest from its first start, without adding it. How often comes from the guest's class, and a guest's exception holds for it alone. Saving the rule replaces it whole, so the {t:machine.backup.env} and the {t:machine.backup.cacert}, which the server never shows, are entered again. The backup password opens the copies even once the server is gone; an enrolled server hands it to Ponistra itself. {t:machine.backup.removeText}

A restore never overwrites: a guest comes back under a new name, stopped, a file to the same place, and what stood there gets a new name.

Remote help shows the screen only once the person at the workstation allows it there and then, and only for as long as the meeting lasts. On the workstation the meeting comes in with the camera off and the microphone on, so that you can talk, and leaves as soon as either side ends the help. Once you have left the meeting and not come back within a few seconds, the workstation ends the help itself, also when its link to Ponistra is down just then. A question nobody answers ends after two minutes. Every request is a task of the account that asked, among the workstation's tasks. On the workstation, {t:meeting.help.stop} ends the help; where the browser did not share the screen by itself, {t:meeting.help.share} asks for it again.

Another account's guest stays on the list, but only its owner opens its console and the files of its snapshots and copies.

## Limits

- {t:machine.guests.down} lists guests that start with the server and those that failed; a guest without {t:machine.guest.autostart} counts as stopped on purpose.
- Backups, guests and pools exist only on a server, not on a workstation.
- {t:machine.backup.showPassword} is only on the server's own page; in Ponistra the password is among the computer's secrets.
- A virtual machine's copy does not open as files; the whole guest is restored.
- A server enrolls in Ponistra only from its own page, not through Ponistra.
- {t:machine.ponistra.enroll} under {t:machine.ponistra.here} is refused until someone has entered the code shown and become the administrator. A guest set up by an older version of the server shows no address here; enroll it with a code from {t:computers.title} through the button at the top.
- Remote help reaches only a workstation connected to Ponistra with someone signed in on its screen.
- Reloading the meeting on the workstation ends the help; it is asked for again.

## Related

- [Computers](help:computers/computers)
