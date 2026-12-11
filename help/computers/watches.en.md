# Watching addresses, tunnels and jobs

Ponistra regularly checks that web addresses and network services answer and how quickly, that Cloudflare tunnels hold their connections and that jobs which must report do so, and tells the administrators of an outage.

## How to use it

1. Open [Infra](/computers) and press {t:computers.alarms} in the left column.
2. Under {t:watches.title}, press {t:watches.new} and under {t:watches.kind} choose {t:watches.kind.address}, {t:watches.kind.tunnel} or {t:watches.kind.job}.
3. Enter {t:tree.name}, fill in the other fields and confirm.

### An address

In {t:watches.target} enter `https://…` or `http://…` for the web, and `tcp://name:port` for any other service. For the web set {t:watches.status} and, if you wish, {t:watches.word}. For an `https://` address with a certificate of its own turn off {t:watches.verified}. {t:watches.every} is the time between checks, {t:watches.timeout} the longest wait, and {t:watches.retries} the number of further failed checks before an outage.

{t:watches.slow} is the response time in milliseconds above which an answer is slow; with 0 speed is not judged. The address's page shows {t:watches.took} of the last check and {t:watches.usual}, by which to choose the limit.

### A tunnel

In {t:watches.tunnel} enter the tunnel's name exactly as Cloudflare has it. Ponistra looks for it with the token saved under [Network](help:admin/network), which for this also needs the permission Account: Cloudflare Tunnel: Read. {t:watches.every} is the time between checks, and {t:watches.retries} the number of further checks before a weakened tunnel is told.

### A job

{t:watches.silence} is the longest time between two reports. On the job's page copy {t:watches.address} and have the job call it when it ends, for example with `curl`. With `status=down` the job reports an error, and `msg` carries its message.

### An item in the list

A press opens the item with its list {t:watches.outages}: {t:watches.outage.began}, {t:watches.outage.lasted} ({t:watches.outage.lasts} for an outage that is not over) and {t:watches.outage.error}. The menu on its page offers {t:watches.edit}, {t:docker.pause} or {t:docker.unpause}, and {t:watches.remove}. A right click or a long press in the list offers pausing and removal, for several chosen items too.

## How it works

The items stand in the groups {t:watches.addresses}, {t:watches.tunnels} and {t:watches.jobs}, those in an outage first. The state is {t:watches.state.waiting} until the first answer or report, then {t:watches.state.up} or the reason of the outage. A paused item says {t:watches.paused}.

Ponistra's server checks the address, so it must be reachable from there, not from your browser. A redirect is followed to its end, unless the expected status is itself a redirect. The text is searched for in the first megabyte of the answer. One successful answer ends an outage.

Every check measures the time from the question to the answer, and the usual time is the median of the last 30 answers. An answer slower than the limit counts as a failed check, so a slow address is told once it has been slow several times in a row, and one answer under the limit ends that.

For a tunnel Ponistra asks Cloudflare how it stands. A tunnel without a single connection is an outage at once. A tunnel that lost some of its connections is an outage only once it has stayed so through all its retries, and the reason says how many connections it still holds. A tunnel that never connected counts as one without a connection.

A job that has never reported raises no alarm. {t:watches.heard} shows when it was last heard. After Ponistra starts, silence counts only once 15 minutes have passed, or the silence allowed where that is shorter, as reports sent while it was down were not heard.

Every outage is a critical fault and is told to all administrators. Pausing and removing end an outage without a message that it is over. The history keeps outages for 90 days, and the page shows the last 50.

## Limits

Only an administrator sets up and sees watches. The interval is at least 20 seconds, the time to answer at most 300 seconds and never longer than the interval, and the silence allowed from 1 minute to 31 days. The limit of slowness is at most 300,000 ms. Tunnels are read from Cloudflare only. An address with a user name and password is refused.

- {t:watches.error.invalid_target}
- {t:watches.error.invalid_name}
- {t:watches.error.no_token} Save one under [Network](help:admin/network).
- {t:watches.error.tunnel_not_found} Check the name in Cloudflare.
- {t:watches.error.tunnel_unread} The token lacks the permission Account: Cloudflare Tunnel: Read, or Cloudflare does not answer now.
- {t:watches.error.not_found} Somebody removed it meanwhile.

The reasons of an outage:

- {t:watches.wrong.timeout}: no answer within the time given.
- {t:watches.wrong.refused}: nothing listens on that port.
- {t:watches.wrong.name}: DNS does not know the name.
- {t:watches.wrong.certificate}: the certificate expired, is for another name or not from a known issuer.
- {t:watches.wrong.connection}: the connection failed for another reason, written beside it.
- {t:watches.wrong.status}: the status that came is written beside it.
- {t:watches.wrong.word}: the answer came, but without the text given.
- {t:watches.wrong.slow}: the answer came, but slower than the limit; the time measured stands beside it.
- {t:watches.wrong.tunnel_down}: none of the tunnel's connectors is connected.
- {t:watches.wrong.tunnel_degraded}: some connections dropped; the number left stands beside it.
- {t:watches.wrong.tunnel_missing}: Cloudflare has no tunnel of that name any more.
- {t:watches.wrong.tunnel_token}: the token under Network was removed or can no longer be opened.
- {t:watches.wrong.tunnel_unread}: Cloudflare did not answer or refused the token; the reason stands beside it.
- {t:watches.wrong.silent}: no report for longer than allowed.
- {t:watches.wrong.reported}: the job itself reported an error.

Whoever knows the address to report to can report the state of that job and nothing else. If it fell into the wrong hands, remove the job and add a new one.

## Related

- [Alarms](help:computers/alarms)
- [Servers without Ponistra OS](help:computers/servers)
- [Infra](help:computers/computers)
