# Servers without Ponistra OS

A Linux server without Ponistra OS reports its own state to Ponistra every minute and stands in the same list as the computers.

## How to use it

1. Open [Infra](/computers) and press {t:computers.add}.
2. Under {t:watches.machine} choose {t:watches.machine.other} instead of {t:watches.machine.os} and press {t:watches.install}.
3. Copy the command and run it on the server as root. It holds a one-time code that is valid for seven days and enrols one server.
4. The server joins under its hostname, reports at once, and then every minute.

On the {t:machine.page.system} tab, a server that still reports with the script `ponistra-server` offers {t:watches.replace}: run that command on the same server and its page keeps everything it has shown so far.

The menu on the server's page offers {t:watches.edit} for the name, {t:docker.pause} and {t:watches.remove}. Before removing it, also run {t:watches.uninstall} on the server; that command works after the server was removed from Ponistra too.

When the report includes GPU readings, chart titles start with the model when available. The line chart shows load and memory over time. The grouped bars show usage by consumer. Read activity in percent on the left axis and memory in GB on the right. When the card reports its capacity, read it at the top of the right axis. Expand a container to see its processes. {t:machine.gpu.gpu} measures whole-card activity. {t:machine.gpu.sm} measures NVIDIA streaming multiprocessor activity. {t:machine.gpu.encode} and {t:machine.gpu.decode} show video engine activity. Hover over a bar, tap it or focus it with the keyboard to see its value. A dash means no reading. A process using two cards appears on both. The reporting script does not collect GPU data.

## How it works

A server added before the agent reports with a script, which its page still gives under {t:watches.install}. That command sets up the script `/usr/local/sbin/ponistra-server`, its secret address in `/etc/ponistra-server.conf`, a systemd timer and the service `ponistra-server-listen`. The script sends the state to Ponistra over HTTPS, and the service waits at the same address for a command, so both work behind a firewall too: only the server opens a connection. The server runs only {t:docker.start}, {t:docker.stop}, {t:docker.restart} and {t:docker.logs} of a container and {t:docker.restart} and {t:docker.logs} of a service, checks each name before it runs it and sends back how it ended. Ponistra does not sign in to the server and does not change the script by itself; the same command sets up a new version. A server whose script is older than commands says so loudly on its page and offers none until the install command is run there again.
The command installs Ponistra's agent (`ponistra-agent` in server mode) as a systemd service. Ponistra serves the install script itself and names the agent's program in it by the digest of its published image for x86_64 and aarch64; the script takes the program from the registry and checks each piece against its digest before running it. Ponistra serves the script only for an agent that keeps a server's script until its report is confirmed (0.2.236 or later); while an older one is published, the command says so and installs nothing. A server with the agent sends the same report through its computer's link and takes the same commands through it, so it has the same page. For a server that still has the script, the agent names the script's secret address: by it Ponistra knows the same server, reads the agent's reports into the record the server already has, with its charts, outages and ignored faults, and only then confirms to the agent that it may remove the script. While the server is paused Ponistra reads no report, hands the record over to no one and confirms nothing, so the script stays. Once it has confirmed, the script's address takes no more reports, so the server never reports twice. While the agent's link is down the page says so loudly and offers no commands. {t:watches.uninstall} is then the agent's command.

The server's page has the tabs of a Ponistra OS computer that it has the like of, under the same head:

- {t:machine.page.overview}: its alerts, then the processor, memory, disks (read and written) and network of the last 90 minutes in the same four charts.
- {t:docker.kind.containers}, only where the server runs Docker: its containers, also those of users who run Docker of their own (rootless), in a table for each user. The table holds those that run or failed; those stopped or ended in order wait apart below it under {t:docker.stoppedOnes}. A row ends in {t:docker.restart} for a container that runs, with {t:docker.stop} and {t:docker.logs} in {t:tree.actions} (⋯), and in {t:docker.start} for one that does not, with {t:docker.logs} in ⋯; the server does them within seconds and the log opens in a window. Each has its state, processor (in percent of the whole server) and memory, with all of them under {t:watches.total}.
- {t:machine.page.storage}: its ZFS pools and mdraid arrays with their state, and its file systems, in GB with a bar of how full.
- {t:machine.page.system}: the system, {t:watches.uptime}, the load, {t:watches.cores}, {t:watches.restart}, {t:watches.units}, the install and uninstall commands and the outages.

Processor, disks and network are the average between two reports, so after the first there are none yet. A server whose script is older than the one Ponistra installs draws no disks and says loudly on its page to run the install command again. What the server does not have or cannot read says {t:computers.unsaid}. Memory that ZFS uses as its cache counts as free.

The administrators are told of:

- {t:watches.wrong.silent}: no report for 150 seconds, critical.
- {t:watches.wrong.disk}: a warning from 90 %, critical from 95 %.
- {t:watches.wrong.memory}: a warning from 90 %, critical from 95 %, once it lasts 5 minutes.
- {t:watches.wrong.array}: critical.
- {t:watches.wrong.unit}: a warning, once it lasts 2 minutes.
- {t:watches.wrong.container}: critical, once it lasts 2 minutes. A container somebody stopped or that ended in order is not a fault, nor is one without a restart policy that was run by hand or by `docker compose run` and ended, whatever its exit code.
- {t:watches.wrong.unread}: a command on the server failed, a warning once it lasts 5 minutes.

A disk and the memory are in order again only 2 percentage points below the limit. While the server does not report, the faults it last reported stay.

The faults stand under {t:machine.alerts} on {t:machine.page.overview} in the same shape as a Ponistra OS computer's alerts. A container's fault leads to its row on {t:docker.kind.containers} and offers {t:docker.start} at the end of the line, with {t:docker.restart} and {t:docker.logs} in {t:tree.actions} (⋯); a failed service offers {t:docker.restart}, with {t:docker.logs} in ⋯. {t:machine.alert.ignore} is in the ⋯ of each: an ignored fault is not told any more, waits folded under {t:machine.alerts.ignored} and is heard again once it says something else (another state, or another severity of a disk or the memory) or clears and arises anew.

## Limits

Only an administrator adds and sees servers. The server needs systemd, curl, tar, gzip, sha256sum and root for the installation, and reaches ghcr.io during it. Network disks are not shown. Ponistra does not sign in to the server: it acts on its containers and services only through the commands above, and on nothing else there.

## Related

- [Watching addresses and jobs](help:computers/watches)
- [Infra](help:computers/computers)
