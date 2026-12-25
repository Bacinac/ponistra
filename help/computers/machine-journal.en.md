# Journal of the computer

{t:machine.journal} reads what a computer's services wrote, or a server's guest's, newest first, filtered by service, level and time.

## How to use it

### Reading the journal

1. Open {t:machine.journal}. On a server, {t:machine.journal.source} chooses the server itself or one of its guests; {t:machine.journal} on a running guest's page opens its journal directly.
2. Each entry shows its {t:machine.journal.at} to the second, its {t:machine.journal.level}, the service and process that wrote it, and its {t:machine.journal.message}. Its {t:machine.journal.level} is an icon whose tooltip names it: red for errors and worse, yellow for warnings, a grey one for the rest; the message of an error is in red, the rest faded.
3. Where the computer or the guest started anew between two entries, {t:machine.journal.boot} stands between them.
4. {t:machine.journal.older} reads the next page back, while there is one. With nothing written it says {t:machine.journal.none}

### Filtering

1. {t:machine.journal.unit} reads one service alone, or {t:machine.journal.unit.all}.
2. {t:machine.journal.priority} keeps {t:machine.journal.priority.all}, or {t:machine.journal.priority.err}, {t:machine.journal.priority.warning}, {t:machine.journal.priority.notice} or {t:machine.journal.priority.info}.
3. {t:machine.journal.since} and {t:machine.journal.until} bound the time; either may stay empty.

## How it works

The journal is the computer's own systemd journal, read where it lies, page by page, so nothing of it is copied into Ponistra. A guest's is read inside the guest through Incus, a container's directly and a virtual machine's through Incus' agent in it. A message longer than 4096 bytes ends cut with an ellipsis.

## Limits

- A guest's journal is read only while the guest runs: {t:machine.journal.stopped} A guest without journalctl, or a virtual machine whose Incus agent does not answer, says so in the server's words.
- An older Ponistra OS has no journal here; the page says: {t:machine.journal.outdated}
- A guest that has an owner refuses its journal to anyone else.

## Related

- [System of the computer](help:computers/machine-system)
- [A guest's page](help:computers/machine-guest)
