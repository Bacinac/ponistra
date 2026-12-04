# Installation

One installation is one organisation. It runs as a Docker Compose stack in a
directory of its own, which holds everything the installation is: `compose.yaml`,
`.env` with its secrets, the `ponistra` command and `volumes/` with the database,
the files and the snapshots.

## Requirements

- Linux with a current Docker Engine and the Compose v2 plugin.
- 4 cores and 6 GB of memory; imports, OCR and printing of large files are the
  peaks. The images take about 4 GB; documents, files and snapshots come on top.
- A domain that leads to the server, and port 443 (and 80) reachable from where
  people work, or a proxy or tunnel in front that ends TLS itself.

## Install

```bash
mkdir ponistra && cd ponistra
docker run --rm ghcr.io/bacinac/ponistra > ponistra && sh ponistra install
```

The release image prints its own `ponistra` command, which installs exactly
that release; `ghcr.io/bacinac/ponistra:<version>` pins one. `install` asks:

| Question | Answer | Ahead in the environment |
|---|---|---|
| Domain Ponistra is opened on | `office.example.com` | `PONISTRA_DOMAIN` |
| Where TLS ends | `here`: Caddy fetches and renews the certificate on port 443; `front`: a proxy or tunnel in front ends it and reaches Ponistra on port 80 | `PONISTRA_TLS` |
| Who gets the code workspace | an e-mail, or empty for none (below) | `PONISTRA_WORKSPACE` |
| Where the code workspace runs | `here`, or the `https://` address of one run elsewhere (below) | `PONISTRA_WORKSPACE_URL` |
| May its agent run Docker on this host | `no`, or `yes`, which is root on the host | `PONISTRA_WORKSPACE_DOCKER` |

It writes `.env` with every secret generated, prepares `volumes/`, starts the
stack and waits until the release answers. At the end it prints a one-time code
of sixteen characters, which stays in `.env` as `PONISTRA_SETUP_CODE`: open
`https://<domain>/`, enter the code and create the first administrator, who
then invites everyone else.

An unattended install answers every question ahead:

```bash
PONISTRA_DOMAIN=office.example.com PONISTRA_TLS=front PONISTRA_WORKSPACE=none sh ponistra install
```

`PONISTRA_HTTP_PORT` and `PONISTRA_HTTPS_PORT` in `.env` move the ports Caddy
listens on, for a server where something else holds 80 and 443. `PONISTRA_HOOK_PORT`
moves the one on 127.0.0.1 alone where LiveKit tells the backend of its rooms
(7883).

## Meetings

Meetings carry sound and video over LiveKit, which runs on the host's own
network. Inside the local network nothing more is needed. From outside,
forward to the server:

| Port | For |
|---|---|
| UDP 7882 | media, the usual way |
| TCP 7881 | media where UDP is blocked |

Without these ports nothing from outside reaches the meeting: a relay
elsewhere does not stand in for them, as LiveKit has to be reached itself.
**Administration → Network** shows whether the public address answers on
them, and the health page warns the administrators when it stops.

For networks that let out neither, Ponistra runs a relay (TURN): point a name of
its own straight at the server (not through a proxy or tunnel), forward TCP 443
and UDP 3478 to the server and run `ponistra relay <that name>`. Caddy keeps
the relay's certificate as well. Where Cloudflare keeps that name and the
public address changes, a token of its zone (Zone: Read, DNS: Edit) entered
on **Administration → Network** keeps the record pointing at it.

## VPN tunnels

**Administration → Network** keeps WireGuard and SoftEther tunnels into other
networks, held by the service `tunnel`; the backend reaches what stands behind
them through that service's SOCKS5 port and routes nothing itself. WireGuard
runs inside the service and needs nothing from the host.

SoftEther needs the kernel's TUN device (character 10:200). The service makes
`/dev/net/tun` in its own container, the only one granted that device and
`NET_ADMIN`, `NET_RAW` and `MKNOD`; on a plain Linux host or VM nothing more is
needed. A Proxmox LXC has to let the device through, in
`/etc/pve/lxc/<id>.conf`, followed by a restart of the container:

```
lxc.cgroup2.devices.allow: c 10:200 rwm
lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file 0 0
```

Without it a SoftEther tunnel says the host gives no `/dev/net/tun`, and
WireGuard tunnels keep working.

## Mail, sign-in and AI

Everything else is set in the application, by an administrator, and kept in
the database: each user adds their own mail accounts, a mailbox at Google or
Microsoft signs in through the organisation's own OAuth client entered on
**Settings**, an outside
identity provider (OIDC or SAML) and a directory (LDAP or SCIM) are set up
there too, and the AI actions need the organisation's own Claude API key. Each
user agrees to the AI actions before the first one runs.

## The code workspace

One user of the installation, its owner, can have a code workspace: VS Code in
the browser and the **Projects** page, where Claude Code chats run in the
workspace and are followed and answered from Ponistra, the phone included.
`install` asks for it; `./ponistra workspace` adds it later. Without an answer
ahead it asks who gets it, where it runs and, when it runs here, whether its
agent may run Docker on the host.

### Here

The workspace is the stack's service `workspace` (`COMPOSE_PROFILES=workspace`
in `.env`), its home `volumes/workspace`, mounted inside at the same path as on
the host, so that whatever the agent mounts into a container of its own is found
there. It is reached only through Ponistra, at `/code/`, after the owner
confirms who they are, and every snapshot takes its home with it. It holds at
most 4 GB of memory.

On its first start the workspace installs the Claude Code extension from Open
VSX into its home: the image does not carry it, as it comes under Anthropic's
own terms. The owner then signs in once, with a Claude subscription or a
Console account:

1. Open **Projects** in Ponistra: on a computer in the rail, on a phone from the
   account menu.
2. Open the terminal of **General**.
3. Type `claude auth login`, open the address it prints, sign in and paste the
   code you are given back into the terminal.

The chats, the editor's Claude panel and the terminal share that sign-in. The
workspace reaches out to the internet: Open VSX for extensions, Anthropic for
the agent, and wherever its Git remotes are.

With Docker for the agent (`yes`), `COMPOSE_FILE` in `.env` lays
`compose.docker.yaml` over `compose.yaml`, which gives the workspace the host's
Docker socket. That is root on the host, and also what lets **Projects** restart
the workspace with its button, so without Docker the button is not shown.

### Elsewhere

The workspace can run on a machine of the owner's, for example one with more
memory or the owner's own files, from the release's image
`ghcr.io/bacinac/ponistra-workspace:<version>` behind a door of its own at an
`https://` address. The installation reaches its projects there with a token,
and the workspace tells the installation of every change with the same one.

1. Make a token, for example `openssl rand -hex 32`.
2. In Ponistra open **Administration**, **App sign-in** and add a **New
   application**: the redirect URI `https://code.example.com/oauth2/callback`,
   for **Administrators** if the owner is one. Keep its client ID and secret.
3. On the machine, in a directory of its own, put the owner's e-mail in a file
   `owner`, the token and the door's secrets in `.env` (`openssl rand -hex 16`
   for the cookie's), and this `compose.yaml`:

```yaml
services:
  door:
    image: quay.io/oauth2-proxy/oauth2-proxy:v7.15.6
    environment:
      OAUTH2_PROXY_PROVIDER: oidc
      OAUTH2_PROXY_OIDC_ISSUER_URL: https://office.example.com/api/identity
      OAUTH2_PROXY_CLIENT_ID: ${DOOR_CLIENT_ID:?set in .env}
      OAUTH2_PROXY_CLIENT_SECRET: ${DOOR_CLIENT_SECRET:?set in .env}
      OAUTH2_PROXY_COOKIE_SECRET: ${DOOR_COOKIE_SECRET:?set in .env}
      OAUTH2_PROXY_REDIRECT_URL: https://code.example.com/oauth2/callback
      OAUTH2_PROXY_UPSTREAMS: http://workspace:8080,http://workspace:8081/ponistra/,http://workspace:8081/panel/
      # The installation's own requests, which the workspace checks against the token itself.
      OAUTH2_PROXY_SKIP_AUTH_ROUTES: ^/ponistra/
      OAUTH2_PROXY_AUTHENTICATED_EMAILS_FILE: /owner
      OAUTH2_PROXY_HTTP_ADDRESS: 0.0.0.0:4180
      OAUTH2_PROXY_SKIP_PROVIDER_BUTTON: "true"
      OAUTH2_PROXY_CODE_CHALLENGE_METHOD: S256
      OAUTH2_PROXY_COOKIE_SECURE: "true"
      OAUTH2_PROXY_COOKIE_EXPIRE: 168h
      OAUTH2_PROXY_COOKIE_CSRF_PER_REQUEST: "true"
      OAUTH2_PROXY_SESSION_COOKIE_MINIMAL: "true"
    volumes:
      - ./owner:/owner:ro
    ports:
      - "4180:4180"
    restart: unless-stopped
  workspace:
    image: ghcr.io/bacinac/ponistra-workspace:<version>
    init: true
    user: "1000:1000"
    environment:
      HOME: /home/owner
      PONISTRA_PUBLIC_URL: https://office.example.com
      PONISTRA_WORKSPACE_TOKEN: ${PONISTRA_WORKSPACE_TOKEN:?set in .env}
    volumes:
      - ./home:/home/owner
    read_only: true
    tmpfs:
      - /tmp
    restart: unless-stopped
```

4. `mkdir home && sudo chown 1000:1000 home`, then `docker compose up -d`, and
   lead `https://code.example.com` to port 4180 through the proxy or tunnel that
   ends its TLS.
5. In the installation's directory, `./ponistra workspace` with the owner's
   e-mail, the address and the token.

The owner signs in to Claude Code as above. A workspace elsewhere has no
**Projects** restart button: it is restarted where it runs, and updated by
changing `<version>` to the installation's.

## Backup and restore

Every night the installation takes a snapshot of the database, the files, `.env`
and the code workspace into `volumes/backup`, encrypted with `RESTIC_PASSWORD`.
Between snapshots the database's log and the files are kept every fifteen
minutes, so the installation can go back to any moment of the last seven days.
Snapshots are kept daily for a week, weekly for a month and monthly for a year.

```bash
./ponistra backup                       # a snapshot now
./ponistra backups                      # the snapshots kept
./ponistra restore                      # as far forward as the log reaches
./ponistra restore "2026-11-13 09:30"   # a moment of the last seven days
./ponistra restore <snapshot>           # as one snapshot left it
```

Snapshots on the same disk do not survive the loss of the server. On
**System health**, set up the off-site copy to an S3-compatible bucket
(Cloudflare R2, Backblaze B2, AWS S3 and the like): it gives a recovery kit
once, which belongs away from the server. On a new server, in an empty
directory with the `ponistra` command of any release:

```bash
./ponistra recover <kit>
```

brings back the installation as the copy left it; then point the domain at the
new server.

## Standby

A standby is a second installation on another server that follows this one
continuously, the database within seconds and the files within a minute, and
takes over by one command when this one is lost. Its Postgres is a hot standby
streaming this one's log through a replication slot; its follower fetches every
file the replicated database names. Nothing runs there but those two until it is
promoted, and promoting it is always a person's decision.

The standby reaches the primary's Postgres, published on port 5432
(`PONISTRA_POSTGRES_PORT` in `.env` moves it), and the primary reaches the
standby's at the same port to ask whether it was promoted. Both connections are
TLS, with a password derived from the installation's secret and bound to the
channel; allow the port only from the other server all the same.

On the primary, with the address its standby is reached at from there:

```bash
./ponistra pair 10.0.0.7
```

It asks for the pair's address: an unused IPv4 address of the local network
both servers stand in, which whichever of them is the primary holds, or empty
for none (`PONISTRA_ADDRESS=` ahead answers it). Point what in that network
leads to the installation, the router's forwarded ports and a local proxy's
origin, at this address rather than at either server's own.

On the standby, in an empty directory holding a copy of the primary's `.env`
and its `ponistra` command, with the address the primary is reached at from
there:

```bash
sh ponistra standby 10.0.0.6
```

It asks what the domain points at once the standby takes over: the
`<id>.cfargotunnel.com` of a Cloudflare tunnel of the standby's own, or empty
where TLS ends on the standby or the names are pointed by hand
(`PONISTRA_FRONT=` ahead answers it). The standby's tunnel routes the same
domain to `http://localhost:80`, but its DNS record is left to the primary's
until a promotion takes it. The command installs the release the primary's
database runs, copies the database, starts Postgres and the follower and waits
until the log streams.

**System health** on the primary shows **Standby installation**: its address,
the last moment its database and its files hold and how far each is behind,
and the pair's address and whether this installation holds it.
A standby disconnected, more than five minutes behind on the database or thirty
on the files is reported as a problem after ten minutes, as a failed snapshot
is. The primary keeps up to 16 GB of log for a standby that does not receive
it; one further behind has to be set up again with `ponistra standby`.

`./ponistra update` on the standby takes the release the primary's database was
migrated to, so update the primary first. A release on a newer major version of
Postgres makes the standby copy the database again. `./ponistra pair none` on
the primary lets the standby go.

### The pair's address

The service `address` (`compose.standby.yaml`) runs on both servers in the
host's network, with `NET_ADMIN` and `NET_RAW` only. It holds the pair's
address on the interface of its network while its installation is the primary:
its database not in recovery and not replaced (the fence below). It adds the
address over netlink and announces it with gratuitous ARP, so the router's and
the other devices' caches follow at once; the standby and a replaced primary
let it go, as does the service when it stops. A primary that does not hold the
address takes it when its peer vouches for it, or when no other device answers
an ARP probe for it: an old primary back while it cannot reach the new one
finds the address answered and leaves it, and **System health** says which
hardware address holds it. Only IPv4, and both servers in one broadcast domain.

### Promotion

On the standby:

```bash
./ponistra promote
```

promotes its database, starts the release on it and takes its first snapshot.
The pair's address follows within about two seconds of the command, before
Ponistra itself has started.
With a Cloudflare token under **Network**, it points the direct names at its
own public address and the domain at its `PONISTRA_FRONT`; it prints any name
left to point by hand. The off-site copy continues in the bucket's current
generation, whose snapshots of the old primary stay restorable.

The old primary, once it is back, asks its peer, finds it was promoted past
it and stops serving; it remembers that through later restarts, reachable peer
or not. One that comes back while it cannot reach the new primary cannot know,
and serves whoever still reaches it: stop the old primary before you promote,
where you can, since what is written to it then is lost at failback.

### Failback

On the old primary, with the address of the new one:

```bash
./ponistra standby 10.0.0.7
```

rewinds its database onto the new primary's with `pg_rewind`, taking the log
it has already archived from `volumes/wal`, or copies it anew where that cannot
be done, and makes it the new primary's standby. To have
the original roles back, promote it in turn and run `ponistra standby` on the
other.

## Update

```bash
./ponistra update              # the newest release
./ponistra update <version>    # a given one
```

An update takes a snapshot first, stops the old release and starts the new one.
If the new one does not start, the old release comes back with the database as
the snapshot left it, and the new one's log stays in `update-<version>.log`.
Each release updates to itself, so a jump over many releases is one command.
Going back to an older release is a restore, not an update.

A release on a newer major version of Postgres upgrades the database with
`pg_upgrade` into a cluster beside the old one, which it leaves as it was, and
needs as much free disk as the database takes. Once the new release has started
on it, it takes a snapshot and removes the old cluster. If the upgrade or the
start fails, the update stops with the reason in `update-<version>.log` and the
old release runs again on the old cluster.

## Everyday commands

```bash
./ponistra status              # each service and the version that answers
./ponistra access <email>      # a new password for someone locked out, printed once
./ponistra pair <address>      # let a standby follow this installation (Standby)
./ponistra promote             # on a standby: take over as the primary
docker compose logs -f backend
docker compose down            # stops the stack; the data stays
```

Never add `-v` to `docker compose down`, and never delete `volumes/`: that is
the installation.
