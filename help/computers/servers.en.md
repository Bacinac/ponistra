# Servers without Ponistra OS

A Linux server without Ponistra OS reports its own state to Ponistra every minute and stands in the same list as the computers.

## How to use it

1. Open [Infrastructure](/computers) and press {t:computers.add}.
2. Under {t:watches.machine} choose {t:watches.machine.other} instead of {t:watches.machine.os}, enter {t:tree.name} and confirm.
3. On the server's page copy {t:watches.install} and run it on the server.
4. The server reports at once, and then every minute.

The menu on the server's page offers {t:watches.edit} for the name, {t:docker.pause} and {t:watches.remove}. Before removing it, also run {t:watches.uninstall} on the server; that command works after the server was removed from Ponistra too.

## How it works

The command sets up the script `/usr/local/sbin/ponistra-server`, its secret address in `/etc/ponistra-server.conf` and a systemd timer. The script sends the state to Ponistra over HTTPS, so it works behind a firewall too. Ponistra does not sign in to the server, has no rights there and does not change the script by itself; the same command sets up a new version.

The page shows the processor, memory, disks and network, the system, {t:watches.uptime}, the load, {t:watches.cores}, {t:watches.restart}, {t:watches.units}, {t:watches.arrays} (mdraid and ZFS) and Docker containers, also those of users who run Docker of their own (rootless), in a table for each user. Each has its state, processor (in percent of the whole server) and memory, with all of them under {t:watches.total}. Processor and network are the average between two reports, so after the first there are none yet. What the server does not have or cannot read says {t:computers.unsaid}. Memory that ZFS uses as its cache counts as free.

The administrators are told of:

- {t:watches.wrong.silent}: no report for 150 seconds, critical.
- {t:watches.wrong.disk}: a warning from 90 %, critical from 95 %.
- {t:watches.wrong.memory}: a warning from 90 %, critical from 95 %, once it lasts 5 minutes.
- {t:watches.wrong.array}: critical.
- {t:watches.wrong.unit}: a warning, once it lasts 2 minutes.
- {t:watches.wrong.container}: critical, once it lasts 2 minutes. A container somebody stopped or that ended in order is not a fault.
- {t:watches.wrong.unread}: a command on the server failed, a warning once it lasts 5 minutes.

A disk and the memory are in order again only 2 percentage points below the limit. While the server does not report, the faults it last reported stay.

## Limits

Only an administrator adds and sees servers. The server needs systemd, curl and root for the installation. Network disks are not shown. Ponistra neither signs in to the server nor manages it; you can manage its containers if you also set it up as a Docker host.

## Related

- [Watching addresses and jobs](help:computers/watches)
- [Infrastructure](help:computers/computers)
