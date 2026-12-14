# Docker hosts

Docker on a server the installation reaches over SSH: stacks from folders with a compose file are run in Files, and the host's containers, images, volumes and networks in Infra.

## How to use it

### New host

1. In [Files](/files) add the server as an [SFTP location](help:documents/locations), if it is not one yet.
2. Open {t:rail.computers}, choose {t:docker.kind.containers} in the left column and under {t:docker.hosts} press {t:docker.hostNew}.
3. Choose the location and press {t:docker.hostAdd}.
4. Open {t:docker.hostKeys} and in the host's row press {t:docker.copyAuthorized} and add the copied line to `~/.ssh/authorized_keys` of that location's account on the server. The account must be in the `docker` group.
5. In the row's menu choose {t:docker.hostOpen}; once the page shows the Docker version, the host works.

The message {t:docker.noCandidates} means you own no SFTP location that is not a host already.

### A stack in Files

1. In [Files](/files) open the host's location under the device, tunnel or server it lies on and go into the stack's folder, a folder with a `compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml` file.
2. Above the files stands {t:docker.stack} with its containers and their state, or {t:docker.stackDown} while the stack is not running.
3. Press {t:docker.verb.up} to start the stack, or in the menu beside it choose {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} or {t:docker.verb.down}. The last two ask first. A window writes out what Docker Compose does and how it ended. A button stays greyed out while it would change nothing: {t:docker.verb.up} while every container runs as the compose file and its `.env` say, {t:docker.verb.restart} and {t:docker.verb.stop} while none runs, {t:docker.verb.down} while nothing is left. Where the host cannot tell whether {t:docker.verb.up} would change anything, a guest says {t:docker.changeUnknownGuest} and a server {t:docker.changeUnknownKey} The button then stays available.
4. You edit the compose file like any other text file: open it with a double click, and apply the change with {t:docker.verb.up}.
5. At the root of the location the {t:docker.host} button leads to the host's page.

### All hosts

{t:docker.kind.containers} in the left column of [Infra](/computers) has a line for every Docker host you reach: the locations an administrator made hosts and the running guests with Docker on the computers you manage. The line shows the host's CPU, memory, disk, network and containers (running / all), and leads to the guest's page, or for a location to the host's page. Hosts with a failure come first, and one that does not answer says why. A guest someone stopped has a yellow mark and {t:docker.hostStopped}; it is not a failure and raises no alarm. One that went down by itself is.

Failed are the containers that keep restarting, are dead or {t:docker.state.unhealthy}, or ended with an error. One that did its work and ended, or that somebody stopped, is not a failure.

### The host's page

1. Open it by the host's line, or with the {t:docker.host} button in Files. At the top are charts of CPU, memory, disk and network over the last day.
2. {t:docker.kind.containers} has a line for each stack, those outside any under {t:docker.noStack}, with what its containers take now: {t:machine.resource.cpu} in %, {t:machine.resource.memory} in GB and {t:machine.chart.network} in MB/s, the units in the columns' heads. A small square stands for each container and leads to its page. Below a stack only its failed containers show; press the stack's name for all of them. A right click or a long press on a stack's or a container's line offers {t:computers.rename}: Ponistra keeps the name of your choice, and Docker's own stays as it is and stands in the stack's line below the name.
3. The buttons in a stack's line are {t:docker.verb.up}, {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} and {t:docker.verb.down}. Before the stack stops a window says: {t:docker.warning.stop} Before it is taken down: {t:docker.warning.down} {t:docker.verb.up} asks only when it would also remove containers, and names them. The buttons stay greyed out as in Files.
4. The buttons in a container's line are {t:docker.logs}, {t:docker.shell}, {t:docker.restart} and {t:docker.stop} or {t:docker.start}; {t:docker.restart} is greyed out while the container is stopped.
5. {t:docker.kind.images}, {t:docker.kind.volumes} and {t:docker.kind.networks} are folded into {t:docker.notInUse} and {t:docker.inUse}, with their number and, for images, size. You remove a single unused item with {t:docker.remove}.
6. The buttons below the list remove everything unused at once: {t:docker.prune.containers}, {t:docker.prune.images}, {t:docker.prune.builder}, {t:docker.prune.volumes} and {t:docker.prune.networks}. Each stays greyed out while there is nothing for it to remove. After you confirm, a line at the top says how much was removed and how much space was freed.

### A container's page

1. Press the container's name. Beside its name is its state, and the buttons {t:docker.shell}, {t:docker.start}, {t:docker.restart} and {t:docker.stop}, as on a guest's page; the menu beside them holds {t:docker.pause} or {t:docker.unpause}, {t:docker.kill} and {t:docker.remove}. {t:docker.kill} ends it at once, without letting it finish its work, and asks first. Only a stopped container can be removed. {t:computers.rename} is here too, in that menu and on a right click or a long press on the name; Docker's own name stands under {t:machine.guest.details} as {t:machine.name.technical}.
2. The charts show what it took over the last day.
3. {t:docker.logs} shows the last 500 lines of its log and adds new ones while it is open.
4. {t:machine.guest.details} tells its {t:docker.image}, {t:docker.restarts}, {t:docker.restartPolicy}, {t:docker.health} and, for one that ended, the {t:docker.exitCode}.
5. {t:docker.kind.networks} has its addresses and {t:docker.ports}, for a guest's container first the guest's address and port as below, {t:docker.kind.volumes} what it has mounted, and {t:docker.labels} its labels.
6. {t:docker.environment} lists the names of its variables. {t:docker.showValues} shows their values, passwords among them, after a [fresh confirmation](help:account/confirm).

### On a computer's pages

The list of guests has the column {t:docker.kind.containers}, a guest's page opens with its stacks, and the computer's first page shows {t:docker.failed} while there are any. A container is reached through its guest: beside each container of a guest stand the guest's address and each port Docker opens there, a link that opens it, and the name under which [Site networks](help:computers/sites) publishes it, or {t:docker.notPublished} for a port that is open without one. Below the stacks {t:docker.held} leads to the guest's Docker page. On a container's page and a host's page, `?tab=` in the address opens a tab by its name, such as `?tab=logs`.

### A guest's Docker on a computer

A running guest with Docker on a Ponistra OS computer is a Docker host without being added, whatever it was made from or imported from: it is not added here and needs no key. Its folders in Files show the stack just as a host's location does, and {t:docker.host} at its top leads to the host's page. Whoever manages the computer sees it, not only an administrator; more in [Files of guests on computers](help:files/guests).

### Removing a host

1. Under {t:docker.hosts}, in the host row's menu, choose {t:docker.hostRemove} and confirm.
2. On the server delete the line from `authorized_keys`.

## How it works

The installation makes a key of its own, ed25519, for each host and keeps it sealed with the installation's secret key; the location's key for files stays separate. The line for `authorized_keys` carries a forced command: with that key the server runs only `docker system dial-stdio`, through which the installation talks to Docker's API, and `docker compose` with one of the five stack actions in the given folder. To any other command the page answers {t:error.docker_command_refused} with what the server said. Docker on a host is worth as much as root on it, so only administrators see and change it.

The connection takes the same way as the location's files: the same server, the server key the location remembered, the jump host and the [VPN tunnel](help:admin/tunnels) if the location uses one. The location's owner adds the host; an administrator the location is shared with for editing manages it, and one who may only read it sees its state and logs.

{t:docker.verb.up} runs `docker compose up -d --remove-orphans`, so the containers the compose file dropped are removed. A stack made from compose files Docker Compose would not find in its folder by itself has only {t:docker.verb.start}, {t:docker.verb.restart} and {t:docker.verb.stop}, done container by container. Every change on a host asks for a [fresh confirmation](help:account/confirm) if the last one is not recent.

The installation follows Docker's events on every host, so the stack, the lists and the states on open pages refresh by themselves when a container starts or stops, also when someone does it outside Ponistra. When a host cannot be reached, it tries again, first after five seconds, then ever more rarely, up to five minutes. A guest found without Docker more than five minutes after its start is asked again only once it starts anew, or once you open its Docker page or its stack in Files. What the containers take is read every minute, whether or not a page is open. The course of the last day is kept in the installation's memory alone, so it starts anew when Ponistra restarts or updates. CPU is a share of the whole host everywhere. A host reached both over SSH and as a computer's guest is shown once, as the guest. Which Docker belongs to which guest is remembered, so a host over SSH raises no alarm of its own while its guest is stopped or after the guest is removed.

The installation reaches a guest's Docker not over SSH but through the computer's link: the computer runs `docker system dial-stdio` and `docker compose` with the same five actions in the guest, as your account, and records every change among its tasks. It follows the events there too, through an account that manages the computer, and for a guest with an owner only through the owner's. A guest that has just started is followed within half a minute.

Removing a host deletes only its key in the installation; the location, its files and everything on the server stay.

## Limits

- Only an SFTP location can be a Docker host ({t:error.docker_needs_sftp}), and only once ({t:error.docker_host_exists}).
- The forced command does not allow `build` nor the other commands of Docker Compose; images are built elsewhere and pulled with {t:docker.verb.pull}.
- A container that ended with code 137 or 143 counts as stopped, not failed, as that is how Docker stops one; one that ended with 137 because it ran out of memory is a failure.
- The shell works only in a running container; it uses `bash` if the container has it, else `sh`.
- {t:docker.prune.volumes} deletes named volumes no container uses too, with their data; a stack taken down with {t:docker.verb.down} is left without them.
- {t:error.docker_denied} means the account is not in the group: add the account to the `docker` group on the server and sign in with it again.
- {t:error.docker_missing} and {t:error.docker_compose_missing} mean Docker Engine with its Compose plugin has to be installed on the server.
- {t:error.docker_down} means Docker's service is not running on the server; below every message stands what Docker itself said.
- {t:error.docker_stack_missing} means the folder was removed or renamed meanwhile.
- {t:error.docker_conflict} means a container still uses the item; stop or remove it first.
- {t:error.docker_guest_not_running} means the guest is not running or its agent does not answer; start it in Infra.
- {t:error.docker_guest_owned} means the guest has an owner, the only one the computer opens its Docker to.
- {t:error.docker_secret_lost} means the installation's secret key was changed; remove the host, add it again and replace the line in `authorized_keys`.

## Related

- [Locations](help:documents/locations)
- [Network in Files](help:files/network)
- [VPN tunnels](help:admin/tunnels)
- [Network](help:admin/network)
- [Files of guests on computers](help:files/guests)
