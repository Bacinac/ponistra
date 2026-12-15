# Alarms

One page holds every fault that lasts, what Ponistra watches and where it tells of it.

## How to use it

1. Open [Infra](/computers) and press {t:computers.alarms} in the left column.
2. Under {t:health.problems}, read what is not working and since when. A press on a fault opens the place it arose in. Beside an alert of a computer or a fault of a server stand the same actions as on its own page, {t:machine.alert.ignore} in {t:tree.actions} (⋯) among them: an ignored fault leaves the list and is no longer told until it says something else.
3. Under {t:computers.alarms.told}, turn off {t:computers.alarms.server} beside a server, or {t:computers.alarms.guest} with the guest's name, for what you want no notification of. A guest with {t:machine.guest.autostart} turned off is stopped on purpose: it is no fault and is not listed. It holds for every manager and is saved at once.

Only an administrator sees and sets the rest of the page.

### Servers that watch

In the table {t:computers.watch} each server has its row, and the columns are Ponistra and the servers it can watch. Mark what it watches and confirm it is you; a mark is saved at once. Ponistra finds the other server's address itself when both are in one network, and asks for it otherwise in the window {t:computers.watch.address}. A press on the address beside a mark opens the same window. Telegram has to be turned on first.

### Addresses and jobs

{t:watches.title} are the web addresses and network services Ponistra checks, the Cloudflare tunnels whose state it reads and the jobs that must report to it. {t:watches.new} adds one.

### Telegram

To get faults on a phone, press {t:health.offsite.set} under {t:alarms.telegram} and turn on {t:alarms.telegram.send}. Type the {t:alarms.telegram.token}, which BotFather gives in Telegram, and the {t:alarms.telegram.chat} (a number, with a minus for a group, or a channel's public name with @), press {t:alarms.save} and confirm it is you. Then press {t:alarms.telegram.test}; the page says {t:alarms.telegram.sent} once Telegram took it.

### The outside monitor

To hear when Ponistra itself stops, type the {t:alarms.monitor.url} under {t:alarms.monitor}: the address of a check from a service such as healthchecks.io, expected every minute. An empty field stops the calls.

## How it works

The faults are those of the installation itself, of computers and guests, containers, addresses, jobs and servers without Ponistra OS. Those of level {t:computers.severity.critical} come first. You see the ones you are notified of: a manager those of their computers, an administrator the others too. A fault that is over leaves the list by itself.

A server that watches checks its targets every minute and tells of a fault itself, straight to Telegram, after 5 minutes without an answer, also while Ponistra is down. Ponistra sends it the targets and the Telegram setting when it connects and after every change. Each target says {t:health.answers}, {t:computers.watch.down} with the time, or {t:computers.watch.unchecked}.

### Telegram and the outside monitor

Only critical faults go to Telegram: their start, a reminder every 12 hours and their end. Of the installation's own problems, the disk, the backups and their repository, the archiving, the off-site copy and the standby installation with the pair's address are critical. So are a Ponistra OS server that cannot be reached, a guest or a container that is down, the computers' critical alerts and a printer of a site's network that has not answered for five minutes. A message holds the name of what is faulty and what is wrong with it, nothing from documents, mail or conversations. Beside {t:alarms.on} stands the chat the messages go to; at first it is {t:alarms.off}. The token is kept encrypted and never shown again but for its last four characters. A message Telegram does not take is tried again every minute, for a day at most, and the problem {t:health.problem.telegram} is told to the browsers.

Ponistra calls the outside monitor's address every minute only while it really checks for faults. When it stops, or the checking alone does, the call stays out and the outside service tells you. The page shows {t:alarms.monitor.called} with its time, and {t:alarms.monitor.waiting} before the first one.

## Limits

- While the server is down it does not check itself either: only the {t:alarms.monitor}, or another Ponistra OS server that watches Ponistra, tells of a server that is off.
- {t:alarms.telegram.unsent} Telegram's reason follows. When the chat is not found, send the bot a message first or add it to the group.
- {t:alarms.telegram.lost} Type it again.
- {t:alarms.monitor.failed} The reason follows; the address must begin with https://.

## Related

- [Infra](help:computers/computers)
- [Notifications](help:account/notifications)
