# Recovery

When a Ponistra OS computer cannot be reached through its page or Ponistra, its screen, SSH and its disk's recovery key bring it back.

## How to use it

### Reading the screen

1. Look at the computer's screen. The first console, tty1, shows the status instead of a login: what the computer is, the addresses it is reached at and what is wrong, redrawn by itself.
2. On another console, {k:Alt-F2} for one, the login prompt shows the system's name, the computer's name, its page and `Alt+F1 Status`. {k:Alt-F1} goes back to the status.

### When the disk asks for its key

1. A start that asks for the disk's key means the TPM no longer releases it, as after a firmware update or Secure Boot keys put back.
2. In Ponistra open {t:rail.computers}, the computer, and under {t:computers.secret.recovery_key} open the key.
3. Type it at the computer: 20 digits, with or without the dashes.
4. Or, with no one at the computer, unlock it over SSH from a computer whose key the server was installed with: `ssh -p 2222 root@<address>` and type the key when asked.
5. The computer seals the disk to the TPM again on that start, so the next start needs no key.

### A local account

1. Sign in to the computer over SSH as root with the administrator's key.
2. `ponistra-agent account set <name>` sets the password of a local account of the page, adding it when it is new.
3. `ponistra-agent account list` lists them, `ponistra-agent account delete <name>` deletes one.

### Going back to the previous image

1. On the computer's page open {t:machine.page.system} and under {t:machine.image} press {t:machine.image.rollback}.
2. Restart the computer.

## How it works

A server has no screen layer and asks nothing at its console, so a fault never leaves it waiting for someone at it: it reaches the network, SSH and its page, and reports the fault on tty1, in its alerts and to Ponistra.

A hardware watchdog restarts a computer whose kernel freezes. After a start that the previous one did not end cleanly (a watchdog reset, a kernel panic, a shutdown that hung or a power cut), the computer raises a warning with the time and the last thing the previous start recorded. It clears a day later.

A new image that fails its health checks three times is replaced by the previous one by itself. The recovery key lives in Ponistra only: the computer hands it over right after its enrolment and keeps no copy. Every opening of it is recorded.

## Limits

- The SSH unlock answers only on port 2222 and only to the keys the server was installed with; a workstation without one is unlocked at its screen.
- A new password or a deleted account ends that account's sessions at once.
- A computer that left Ponistra keeps its key there until its manager deletes the computer in Ponistra.

## Related

- [Updates of Ponistra OS](help:computers/updates)
- [Infra](help:computers/computers)
- [Ponistra OS](help:computers/ponistra-os)
