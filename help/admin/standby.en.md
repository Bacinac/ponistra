# Standby installation

A second installation on another server continuously follows the primary's database and files, so an administrator starts it in the primary's place by one command when the primary is lost.

## How to use it

### Setting it up

1. On the primary server, in the installation's directory, run `./ponistra pair <standby address>` with the address at which the primary server reaches the standby.
2. On the standby server, open an empty directory and copy the primary installation's `.env` file and `ponistra` command into it.
3. Run `sh ponistra standby <primary address>` with the address at which the standby server reaches the primary.
4. When asked where the domain points after a takeover, enter the `<id>.cfargotunnel.com` address of the standby server's Cloudflare tunnel, or leave it empty if TLS ends on the standby or you point the names yourself.
5. On the primary installation's {t:health.title} page, under {t:health.standby}, check that the standby reports.

### Taking over

1. If the primary server can still be reached, stop it.
2. On the standby server, run `./ponistra promote`.
3. Point the names the command prints at the end at the standby server yourself.

### Going back

1. Once the old primary server is available again, run `./ponistra standby <new primary address>` on it.
2. If you want the original roles back, run `./ponistra promote` on it and `./ponistra standby` with its address on the other server.

## How it works

The standby's database receives the primary's database changes continuously, within a few seconds. Every 10 seconds the standby fetches from the primary the files the database names that it does not have yet, and checks each before keeping it. Once an hour it goes through all files, moves the deleted ones aside and keeps them for 7 days, as the primary does. Nothing else runs on the standby until it takes over, so nobody can sign in there. The connection between the servers goes over TLS, with a password derived from the installation's secret.

Under {t:health.standby} stand the {t:health.standby.peer}, the last moment the standby's database and files hold ({t:health.standby.database}, {t:health.standby.files}), how far each is behind ({t:health.standby.databaseLag}, {t:health.standby.filesLag}) and the {t:health.standby.missing}. When the standby does not follow, the reason stands below the heading:

- {t:health.standby.problem.no_slot}
- {t:health.standby.problem.disconnected}
- {t:health.standby.problem.database_late} The database is more than 5 minutes behind.
- {t:health.standby.problem.slot_unreserved}
- {t:health.standby.problem.slot_lost} The primary keeps at most 16 GB of changes for a standby that does not receive them.
- {t:health.standby.problem.files_silent} The standby has not reported for more than 5 minutes.
- {t:health.standby.problem.files_failed} The reason follows.
- {t:health.standby.problem.files_late} The oldest missing file is more than 30 minutes behind.

If it lasts 10 minutes, the problem {t:health.problem.standby} stands under {t:health.problems} on the [System health](help:admin/health) page, is written to the journal and reaches the administrators as a notification.

On a takeover the standby becomes the primary, starts Ponistra and takes its first snapshot at once. If a Cloudflare token is saved under [Network](help:admin/network), it points the direct names at its own public address and the domain at its own tunnel. The off-site copy continues in the same bucket, so the old primary's snapshots stay available for a restore.

The old primary, once back, asks the standby whether it took over and, if it did, stops working. It remembers that across restarts, whether or not it can reach the new primary. The `ponistra standby` command on it brings its database to the new primary's state and makes it the new primary's standby.

## Limits

- Taking over is always a person's decision; the standby never takes over by itself.
- An old primary that comes back while it cannot reach the new one does not know it was replaced and keeps working. What is written to it meanwhile is lost when going back, so stop it before a takeover whenever you can.
- The standby runs the same version of Ponistra as the primary: `./ponistra update` on the standby takes the one the primary's database was updated to, so update the primary first.
- Ponistra on the standby takes no snapshots until it takes over.
- The standby server must reach the primary server's database port (5432), and the primary the same port of the standby.

## Related

- [System health](help:admin/health)
- [Off-site copy](help:admin/offsite)
- [Network](help:admin/network)
