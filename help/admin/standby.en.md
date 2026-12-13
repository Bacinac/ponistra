# Standby installation

A second installation on another server continuously follows the primary's database and files, so it takes over by itself when the primary's server shuts down or restarts and, where the pair has witnesses, when the primary is lost without warning; without witnesses an administrator starts it by one command in place of a primary that is lost.

## How to use it

### Setting it up

1. On the primary server, in the installation's directory, run `./ponistra pair <standby address>` with the address at which the primary server reaches the standby.
2. When asked for the pair's address, enter an unused IPv4 address of the local network both servers stand in, or leave it empty if the pair needs none. Point the ports forwarded on the router and the local proxy at this address instead of at the primary server's own.
3. When asked for the witnesses, enter the IPv4 addresses of devices of that network that answer whenever it works, such as its switches and its router, one or three of them, or leave it empty if the standby is to take over only by a person's command.
4. When asked for the pair's home, enter the address of the server the primary is to run on while both are well, as the other server reaches it, or `none`.
5. On the standby server, open an empty directory and copy the primary installation's `.env` file and `ponistra` command into it.
6. Run `sh ponistra standby <primary address>` with the address at which the standby server reaches the primary.
7. When asked where the domain points after a takeover, enter the `<id>.cfargotunnel.com` address of the standby server's Cloudflare tunnel, or leave it empty if TLS ends on the standby or you point the names yourself.
8. On the primary installation's {t:health.title} page, under {t:health.standby}, check that the standby reports and that {t:health.standby.takeover} says {t:health.standby.takeover.yes}.

### Restarting a server

1. Restart or shut down the primary's server as usual. Ponistra first passes to the other server and is away for about ten seconds.
2. Restart the other server only once the first one follows again. Until it does, the first page of [Infra](help:computers/computers) says why, and the question before a restart says {t:computers.restart.alone}
3. To pass to the other server without a shutdown, run `./ponistra handover` on the primary.
4. To change the pair's home, run `./ponistra home <address>` on the primary, or `./ponistra home none` to have none.

### Taking over after a failure

Where the pair has witnesses, the standby takes over by itself and takes writes again about 40 seconds after the primary is lost. Where it has none, or where {t:health.standby.takeover} said {t:health.standby.takeover.no}:

1. If the primary server can still be reached, stop it.
2. On the standby server, run `./ponistra promote`.
3. Point the names the command prints at the end at the standby server yourself.

### Going back

1. Once the old primary server is back and reaches the new primary, it becomes its standby by itself. Under {t:health.standby} on the new primary, {t:health.standby.rejoined} gives the moment.
2. If it holds users' writes the new primary lacks, it waits instead, and {t:health.standby.rejoin.held} stands under {t:health.standby} with the folder. Look at what it kept, then run `./ponistra standby <new primary address>` on it.
3. If it asks where the domain points after a takeover, answer for this server, as when setting up the standby.
4. Where the pair has a home, the primary goes back to it by itself. Otherwise, if you want the original roles back, run `./ponistra handover` on the new primary.

## How it works

The standby's database receives the primary's database changes continuously, within a few seconds. Every 10 seconds the standby fetches from the primary the files the database names that it does not have yet, and checks each before keeping it. Once an hour it goes through all files, moves the deleted ones aside and keeps them for 7 days, as the primary does. Beside that only a loaded Ponistra waits on the standby, serving nobody until it takes over, so nobody can sign in there. The connection between the servers goes over TLS, with a password derived from the installation's secret.

Under {t:health.standby} stand the {t:health.standby.peer}, the last moment the standby's database and files hold ({t:health.standby.database}, {t:health.standby.files}), how far each is behind ({t:health.standby.databaseLag}, {t:health.standby.filesLag}) and the {t:health.standby.missing}. If the pair has an address, the {t:health.standby.address} and whether it is {t:health.standby.addressHere} stand there too, with the {t:health.standby.witnesses} and whether the standby {t:health.standby.takeover}. When the standby does not follow, the reason stands below the heading:

- {t:health.standby.problem.no_slot}
- {t:health.standby.problem.disconnected}
- {t:health.standby.problem.replaced}
- {t:health.standby.problem.database_late} The database is more than 5 minutes behind.
- {t:health.standby.problem.slot_unreserved}
- {t:health.standby.problem.slot_lost} The primary keeps at most 16 GB of changes for a standby that does not receive them.
- {t:health.standby.problem.files_silent} The standby has not reported for more than 5 minutes.
- {t:health.standby.problem.files_failed} The reason follows.
- {t:health.standby.problem.files_late} The oldest missing file is more than 30 minutes behind.
- {t:health.standby.problem.keeper_silent}
- {t:health.standby.problem.other_release}

When the primary does not hold the pair's address, the reason stands there as well:

- {t:health.standby.problem.address_silent} It has not reported for more than 3 minutes.
- {t:health.standby.problem.address_failed} The reason follows.
- {t:health.standby.problem.address_elsewhere} The hardware address of the device follows.
- {t:health.standby.problem.address_free}

When the standby would not take over by itself though the pair has witnesses, the reason stands there too:

- {t:health.standby.takeover.takeover_silent} It has not told for more than 3 minutes.
- {t:health.standby.takeover.blind}
- {t:health.standby.takeover.no_keeper}
- {t:health.standby.takeover.other_release}
- {t:health.standby.takeover.old_pair}
- {t:health.standby.takeover.closed}

If it lasts 2 minutes, the problem {t:health.problem.address} stands among the [alarms](help:computers/alarms) too, and reaches the administrators the same way. If the standby's problem lasts 10 minutes, the problem {t:health.problem.standby} stands among the alarms, is written to the journal and reaches the administrators as a notification. For an old primary that waits, the problem is {t:health.problem.replaced}.

The pair's address is held by the primary only: it adds the address to its network interface and announces it to the local network, so the router and the other devices send to it at once. The standby and an old primary that was replaced let it go. A primary that does not hold the address takes it when the standby confirms it is the primary, or when no other device in the network answers for it, so an old primary that comes back while it cannot reach the new one leaves the address to it.

The service `ponistra-keeper` runs on both servers. As the primary's server shuts down, it first checks that the standby follows the database, has every file and runs the same version, then stops Ponistra, waits until the standby has received the last change and only then hands over, so nothing is lost. Once the server is back, it becomes the new primary's standby by itself. If the standby cannot take over, nothing is handed over and Ponistra runs again once the server is back. If the standby is lost at the very moment of the handover, the old primary stays down until the standby answers; `./ponistra promote` on it starts it all the same.

The witnesses stand in for a third server that would judge between the two. Every 2 seconds each side asks them, and sees its network while most of them answer: one of one, two of three. The standby takes over once, for 30 seconds on end, the primary's database did not answer, no device answered for the pair's address and the standby itself saw its network at every look. It does not take over if it has not seen the primary since its own start, if its database did not follow the primary when the primary was last seen, or while the primary is down on purpose for a handover, an update or a restore. A primary that for 10 seconds sees neither its network nor its standby stops taking writes and lets the pair's address go, so it has stopped well before the standby may take over. It takes writes again when the standby answers and has not taken over, or when it sees its network and no other device holds the pair's address. A primary that still reaches its standby goes on working without witnesses.

On a takeover the standby becomes the primary and holds the pair's address within a few seconds, then starts Ponistra and takes its first snapshot. If a Cloudflare token is saved under [Network](help:admin/network), it points the direct names at its own public address and the domain at its own tunnel. The off-site copy continues in the same bucket, so the old primary's snapshots stay available for a restore.

The old primary, once back, asks the standby whether it took over and, if it did, stops working. It remembers that across restarts, whether or not it can reach the new primary. While it waits, `ponistra status` on it says it was replaced, and `ponistra update` and `ponistra backup` do not run there. The `ponistra standby` command on it brings its database to the new primary's state, copying it whole when the changes since the two parted are no longer kept on either server, and makes it the new primary's standby.

The service `ponistra-keeper` on the old primary runs that command by itself once it reaches the new primary. First it reads what its database wrote after the two parted, and keeps that part of its database log, with a summary, in `volumes/keeper/dropped/<time>` of the installation. Ponistra's own bookkeeping, such as the pair's state, does not count; any other write after the parting holds the old primary back for a person, as does an old primary that did not work on the new primary's timeline ({t:health.standby.rejoin.held.unrelated}) or whose log does not read ({t:health.standby.rejoin.held.unreadable}). The new primary writes the outcome into the [journal](help:admin/journal) and shows it under {t:health.standby}: {t:health.standby.rejoined} or {t:health.standby.rejoinHeld}, the {t:health.standby.dropped}, the {t:health.standby.droppedWrites} and their {t:health.standby.droppedTables}.

The pair's home is the server the primary runs on while both are well. A primary away from home goes back to it by an ordinary handover once the standby at home has been well for 10 minutes without a break, no meeting runs, no update, handover or restore holds the pair, and no return failed in the last hour. {t:health.standby.home} names it and {t:health.standby.homeHere} whether the primary is there. Until it goes back, {t:health.standby.homeWaiting} says what for: {t:health.standby.home.waiting.standby}, {t:health.standby.home.waiting.settling} with the time, {t:health.standby.home.waiting.meeting}, {t:health.standby.home.waiting.failed} or {t:health.standby.home.waiting.held}; and a failed return stands under {t:health.standby} as {t:health.standby.home.failed} with the error. The journal gives the change of the primary the cause {t:journal.cause.home}.

## Limits

- Without witnesses, or without a pair's address, taking over after a failure of the primary is always a person's decision; the standby then takes over by itself only when the primary's server shuts down in order.
- What the primary confirmed in its last moment before a sudden failure may not have reached the standby, and is then not on the new primary.
- A primary whose server stood frozen for longer than half a minute may confirm writes for a few seconds after it runs again, before it finds that it was replaced; they are lost.
- If the standby takes over and is then lost as well, the old primary, back alone, cannot know that it was replaced and works on; what the standby took in meanwhile is lost unless the standby returns.
- An old primary holding users' writes the new primary lacks, or one that did not work on the new primary's timeline, does not become the standby by itself: `./ponistra standby <new primary address>` on it discards what only it held, and only the database log kept in `volumes/keeper/dropped` remains of it.
- The service `ponistra-keeper` needs systemd and administrator rights on the server. A handover may take up to 3 minutes, so the host of a container or virtual machine Ponistra runs in must wait that long for it to stop.
- Without witnesses, an old primary that comes back while it cannot reach the new one does not know it was replaced and keeps working. What is written to it meanwhile is lost when going back, so stop it before a takeover by hand whenever you can.
- The standby runs the same version of Ponistra as the primary: `./ponistra update` on the standby takes the one the primary's database was updated to, so update the primary first.
- Ponistra on the standby takes no snapshots until it takes over.
- The standby server must reach the primary server's database port (5432), and the primary the same port of the standby.
- The pair's address is an IPv4 address, and both servers must stand in the same local network.
- If the old primary's server still answers for the pair's address but its database cannot be reached, the new primary does not take the address: stop the old server.

## Related

- [System health](help:admin/health)
- [Off-site copy](help:admin/offsite)
- [Network](help:admin/network)
