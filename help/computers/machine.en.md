# The server's page

A server with Ponistra OS has the same page at its address on the local network and in {t:rail.computers}: its guests by kind, their copies, its disks and its link to Ponistra.

## How to use it

### Signing in

1. Open the server's address. Once it is in Ponistra, press {t:machine.signIn.ponistra}: Ponistra signs in the server's managers without asking again.
2. While Ponistra cannot be reached, press {t:machine.signIn.local} and sign in with the server's own account, such as admin.
3. The header shows the account beside {t:machine.via.ponistra} or {t:machine.via.local}. When a session through Ponistra ends, the page goes back through Ponistra by itself.

### State at a glance

1. {t:machine.page.overview} shows {t:machine.alerts} and faults only while there are any, the processor, memory, disks and network over the last 90 minutes, {t:machine.allotted} and {t:machine.guests.down}.
2. Press a chart for the load in full: what slows the server, each guest's share, waiting and the history up to 30 days.
3. {t:machine.page.system} holds what the server is and its updates, beside them {t:machine.temperatures} and its link to Ponistra, then the {t:machine.tasks} and the alerts already cleared. Temperatures are those of the processor and each disk, with a chart of the last day where the server's version keeps one; {t:machine.sensors} lists each sensor. {t:machine.tasks.all} shows more than the latest ten.
4. {t:machine.restart} is there too. The confirmation names the server: {t:machine.restart.text} On the server Ponistra runs on, while the standby installation cannot take over, it also says {t:computers.restart.alone} Once confirmed, the page says: {t:machine.restart.started}

### Guests

1. Open {t:machine.page.guests}. Guests stand in the groups {t:machine.recipes.workspaces}, {t:machine.recipes.apps}, {t:machine.recipes.services} and {t:machine.recipes.build}.
2. Below a guest's name is what runs on it and, for a workspace, whose it is. The state of a guest someone stopped is yellow. The column {t:machine.addresses} shows the first two addresses the guest is reached at, without those of Docker's networks; the others show on hover. The column {t:machine.resource.cpu} tells how busy the guest's own cores are, and after the slash how many it has and, when it is pinned, which (`4 cores (0-3)`); {t:machine.resource.memory} what it uses of its cap; {t:machine.chart.network} what it sends and receives now; and in Ponistra {t:docker.kind.containers} how many of its Docker containers run. The column {t:machine.backup.last} says when the guest was last copied, {t:machine.backup.failed} or {t:machine.backup.waiting}.
3. At the end of a guest's row, and on right-clicking it, are {t:machine.guest.start}, or {t:machine.guest.restart} and {t:machine.guest.stop} while it runs. For several guests at once long-press a guest or press it with {k:Mod}, add the others from any group and choose the action on the choice bar.
4. On a guest's page, {t:machine.guest.settings} sets the {t:machine.resource.cpu} and {t:machine.resource.memory}, {t:machine.guest.group}, {t:machine.guest.autostart} and {t:machine.guest.description}. The processor has {t:machine.resources.cores}, or {t:machine.resources.set} such as `0-3` or `0,2,4-5` instead, its {t:machine.resources.guarantee} (the cores it gets when every guest wants all it can) and its {t:machine.resources.cap} (the most it may use, empty for none), in cores with decimals. Memory is in GB, in steps of 0.5 GB: its {t:machine.resources.cap}, and for a container its {t:machine.resources.guarantee}, which the kernel leaves it even when memory runs short; a virtual machine's memory is all guaranteed, and {t:machine.resources.hotplug} says how far it may grow while it runs (0 for not at all). A container gets all of it while it runs, but never less memory than it holds now; a virtual machine that runs grows its memory up to {t:machine.resources.hotplug} and gives it back slowly, and what it cannot take while it runs the server names, after which the button is {t:machine.guest.saveRestart}.
   A guest's description says what does not change on the guest by itself, under four headings, each on its own line: Purpose (what the guest is for and its part beside other guests), Application (its name), Data (the folder in the guest and the machine's folder it comes from), Release (how a new version reaches the guest). The public address and whatever Ponistra shows live, addresses, network, processors, memory, containers and dates, stay out of it. The description is plain text of at most 2000 characters; a guest made from a recipe shows none until one is written.
5. Under {t:machine.guest.details}, {t:machine.guest.updates} is switched with {t:machine.guest.updates.on} and {t:machine.guest.updates.off}; the first also stands beside the alert of a guest without them. It can take a few minutes. The guest must run and use apt.

### Backups

1. Open {t:machine.backup} and press {t:machine.backup.set}.
2. Choose the {t:machine.backup.to} and fill in its fields:
   - {t:machine.backup.to.onedrive} and {t:machine.backup.to.gdrive}: press {t:machine.backup.signIn.onedrive} or {t:machine.backup.signIn.gdrive}; after the sign-in you are back on the rule. On the server's own page, or when an administrator has not connected Ponistra to that provider, paste an {t:machine.backup.rclone} instead.
   - {t:machine.backup.to.r2}, {t:machine.backup.to.b2} and {t:machine.backup.to.s3}: the {t:machine.backup.bucket}, {t:machine.backup.accessKey} and {t:machine.backup.secretKey}.
   - {t:machine.backup.to.hetzner} and {t:machine.backup.to.sftp}: copy the {t:machine.backup.sshKey} with {t:publicKey.copy} and add it to the target's `authorized_keys`. A {t:machine.backup.folder} starting with `/` is the server's, any other the account's.
   - {t:machine.backup.to.rest}: its {t:machine.backup.address}, and the {t:machine.backup.cacert} if it is its own.
   - {t:machine.backup.to.disk}: a disk plugged into the server.
   - {t:machine.backup.to.other}: the {t:machine.backup.repository} as restic writes it, with {t:machine.backup.env} as `NAME=value` one per line.
3. If needed, change the {t:machine.backup.at} and how many copies it {t:machine.backup.keep}.
4. Press {t:machine.backup.save}. The first time, the {t:machine.backup.password} appears; keep it away from the server.
5. {t:machine.backup.run} copies everything at once. Under {t:machine.backup.coverage} is every guest and dataset with its last and next copy. {t:machine.backup.datasetAdd} adds a dataset with its interval; {t:machine.backup.exclude} leaves out what lies below it. Right-click a row and choose {t:machine.backup.coveredEdit} or {t:machine.backup.datasetRemove}; a long press, or a press with {k:Mod}, chooses several guests or several datasets to change together.
6. In a guest's {t:machine.backup.coveredEdit}, or on its page under {t:machine.backup.exceptionEdit}, enter another snapshot schedule or how often it is copied (`6h`, `1d`, `never`). An empty field returns to its class's rule.
7. Under {t:machine.backup.copies} press {t:machine.backup.restore} and enter a free name, or open a container's or a dataset's copy and restore a single file.
8. To delete several copies at once, long-press a copy or press it with {k:Mod}, add the others, then choose {t:machine.backup.deleteCopy} on the choice bar or press {k:Delete} and confirm.

### Guest standby

1. On a guest's page, under {t:machine.standby}, press {t:machine.standby.edit}, choose the {t:machine.standby.target}, how often it is copied ({t:machine.standby.interval}, `1m` to `59m` or `1h` to `24h`) and how the copy comes up ({t:machine.standby.start}: {t:machine.standby.start.auto} or {t:machine.standby.start.manual}). {t:machine.standby.remove} stops the copies; the copy stays on the other machine as its guest.
2. The section shows when the last copy was made ({t:machine.standby.last}) and where the copy stands on the other machine ({t:machine.standby.copy}). A guest the machine keeps stopped because its copy runs or has run is marked {t:machine.standby.held}, with the reason on hover and under {t:machine.standby.heldWhy}.
3. The machine that keeps copies lists them on its Guests page under {t:machine.standby.copies}: the {t:machine.standby.source}, the {t:machine.standby.age} of the copy and the {t:machine.standby.sourceState}. An {t:machine.standby.start.auto} copy starts by itself only on the active side of the pair once its source has been silent for 30 seconds.
4. {t:machine.standby.startCopy} starts a copy by hand. It is on the machine's own page only, never through Ponistra, and is disabled, with the reason beside it, while the source still answers or the machine is fenced.

### Disks

1. Open {t:machine.page.storage}. Under {t:machine.data} is the server's data by the names every server has, Apps, Personal, Media, Work and Backup, each with how full its space is, its last copy and its {t:machine.data.replica}; press a name to see the datasets mounted at `/mnt/<name>` and below it, each with its own. Datasets mounted elsewhere are under {t:machine.data.other}. Under {t:machine.disks} are the pools with their use and errors; press a pool to see the disks that carry it, with their SMART state, and its {t:machine.pool.scrub}. A disk in no pool has a row of its own, as every disk does on a server that is not updated yet. {t:machine.filesystems} show their free space.
2. In an opened pool, under {t:machine.pool.scrubEvery}, choose {t:machine.scrub.every.monthly} or {t:machine.scrub.every.quarterly}; {t:machine.scrub.now} starts a scrub at once.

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

A guest goes into the group of the recipe that made it, unless another {t:machine.guest.group} is chosen in its settings. A guest imported from Proxmox or restored from a copy goes among workspaces when it has an owner, among build when its class is {t:machine.class.build}, and among services otherwise.

One rule copies every guest from its first start, without adding it. How often comes from the guest's class, and a guest's exception holds for it alone. The server never shows its keys; while the rule stays with the same repository, fields left empty keep them, and another repository asks for its own. An older server would lose them, so {t:machine.backup.edit} waits there until it is updated. A drive's sign-in is kept on the server, so copying does not depend on Ponistra. In Google Drive the server sees only the files it made itself. The backup password opens the copies even once the server is gone; an enrolled server hands it to Ponistra itself. {t:machine.backup.removeText}

A restore never overwrites: a guest comes back under a new name, stopped, a file to the same place, and what stood there gets a new name.

Remote help shows the screen only once the person at the workstation allows it there and then, and only for as long as the meeting lasts. On the workstation the meeting comes in with the camera off and the microphone on, so that you can talk, and leaves as soon as either side ends the help. Once you have left the meeting and not come back within a few seconds, the workstation ends the help itself, also when its link to Ponistra is down just then. A question nobody answers ends after two minutes. Every request is a task of the account that asked, among the workstation's tasks. On the workstation, {t:meeting.help.stop} ends the help; where the browser did not share the screen by itself, {t:meeting.help.share} asks for it again.

Another account's guest stays on the list, but only its owner opens its console and the files of its snapshots and copies.

## Limits

- The server does not restart while an update, a transfer, a backup or a restore runs, a guest is being made or imported, or a network change waits to be confirmed; the page gives the reason instead. An older version answers: {t:machine.restart.unsupported}
- On a server whose Ponistra OS is older than this page, guests stay listed, and where their processors and memory would be the page says: {t:machine.resources.outdated}
- The guarantees of the guests that run or start with the server may not pass what it has, and the server refuses such a change; the caps may, and {t:machine.allotted} then says {t:machine.allotted.over}.
- {t:machine.guests.down} lists guests that start with the server and those that failed; a guest without {t:machine.guest.autostart} counts as stopped on purpose.
- Backups, guests and pools exist only on a server, not on a workstation.
- {t:machine.backup.showPassword} is only on the server's own page; in Ponistra the password is among the computer's secrets.
- If the sign-in to a drive is refused: {t:computers.error.cloud_no_drive} {t:computers.error.cloud_signed_out}
- A virtual machine's copy does not open as files; the whole guest is restored.
- A server enrolls in Ponistra only from its own page, not through Ponistra.
- {t:machine.ponistra.enroll} under {t:machine.ponistra.here} is refused until someone has entered the code shown and become the administrator. A guest set up by an older version of the server shows no address here; enroll it with a code from {t:computers.title} through the button at the top.
- Remote help reaches only a workstation connected to Ponistra with someone signed in on its screen.
- Reloading the meeting on the workstation ends the help; it is asked for again.

## Related

- [Infra](help:computers/computers)
