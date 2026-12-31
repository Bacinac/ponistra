# Ponistra OS

Ponistra OS is the operating system of an office's servers and of the computers people work at, and the ground the office's Ponistra stands on. Every computer with it is run from {t:rail.computers}.

## How to use it

### Editions

- A server carries Ponistra and the office's other guests: Windows and Linux workspaces, apps and services. It holds the office's data on its disks, copies it away and has no screen of its own.
- A workstation is a desktop, laptop or touch screen that opens Ponistra for the person signed in at it, with a taskbar of other apps, its files in Ponistra, printing and screen sharing. It holds nothing of its own: the content lives in Ponistra.

### Getting a computer

1. Install the computer from the Ponistra OS installer stick, which asks which edition to install, or answers it from the stick's settings and asks nothing.
2. The computer joins Ponistra with a one-time code and then stands in {t:rail.computers}.
3. Its page opens from {t:rail.computers} or at `https://` followed by the computer's name, also while Ponistra cannot be reached.

### The installer's form

The form asks only what the stick's `install.conf` did not answer; answers given on the stick are already used.

- Purpose: a server has no screen and is managed from another device; a workstation shows Ponistra on the whole screen for the people of the office.
- Address of the office's Ponistra: asked only for a workstation, which opens it at every start, for example `https://ponistra.example.com`.
- Password of the account admin: signs in to the computer's own page, `https://` followed by the computer's name, when Ponistra cannot be reached.
- Disk for Ponistra OS: each disk shows its model, serial, size, what it holds and its free space. Erase the disk wipes everything on it; Install into its free space keeps what the disk holds.
- Network: a static address is written as `192.0.2.20/24 gateway 192.0.2.1 dns 1.1.1.1`.
- Administrator SSH key: asked only for a server; it logs in as root and unlocks the disk over SSH when the TPM refuses. One key per line, or an address such as `https://github.com/<name>.keys`. Without a key the disk is unlocked only at the computer's screen.
- Disk password: asked only when the computer has no TPM 2.0 to keep the disk key. The disk then asks for it at every start, on its screen, or on a server also over SSH on port 2222 with the administrator key. If it is lost, the recovery key opens the disk. A TPM can be turned on in the firmware settings (TPM, Intel PTT or AMD fTPM) before installing.
- Recovery key: shown once at the end, with a button to copy it. Write it down or photograph it and keep it away from the computer: it opens the disk when the TPM does not. The computer keeps it, readable only by its administrator, until it joins Ponistra, which then keeps it for the computer's manager.
- Power off and Restart end the installation: remove the stick before starting a powered off computer again; a restart starts it from its disk.

## How it works

### Always reachable

A server waits for nothing but its system disk when it starts, and a stuck one restarts by itself. A failure is reported loudly, as an alert or a heartbeat that falls silent, never as a computer waiting at a prompt.

### Updated whole, rolled back whole

A new system is prepared in the background and applied at the next restart, which you choose. A start that fails its check goes back to the previous system by itself. The channel {t:machine.channel.stable} takes systems at least 7 days old, {t:machine.channel.test} the newest that passed their start test.

### Encrypted

The disk is encrypted and opened by the computer's security chip at the start; Secure Boot checks what starts. The disk's recovery key is held in Ponistra.

### Data copied away

A server keeps snapshots of its data and copies its guests and data to a backup repository of your choice, and a guest can keep a warm copy on another server that takes over when the first falls silent and gives the guest back by itself once that server has settled, never while a meeting runs.

Each week a server starts a guest's latest copy as a temporary guest, checks that it comes up and removes it, so a copy that would not restore is known before it is needed.

### Power cuts

A server on a UPS stops its guests in time when the battery runs low, then has the UPS switch its power off and on again once the power is back, so the server and its guests start again by themselves.

### Run from Ponistra

A computer keeps one outgoing link to Ponistra, so it works behind a router with no address of its own. Ponistra's accounts sign in to it, and Ponistra decides who may do what.

### A site's network

A server can be a site's router, with its addresses, names, VLANs, internet connection, published services and a second router that takes over, all written once in Ponistra.

### Without Ponistra

Each Ponistra OS image includes the computer's own page and the workstation sign-in screen built from the same revision of Ponistra. Both update with the operating system. The page opened from {t:rail.computers} updates with Ponistra.

Without Ponistra a server keeps working on what it last had, guests, backups and the site's network, and its page signs in with a local account. A workstation keeps its settings and the taskbar it last had.

## Limits

- Ponistra OS is not offered without Ponistra.
- It is not a full desktop with an app store: a workstation opens Ponistra, a browser and the shortcuts on its taskbar, which the office sets and each person may arrange.
- A server runs no Docker or graphics of its own; Docker runs inside a guest.

## Related

- [Infra](help:computers/computers)
- [A computer's page](help:computers/machine)
- [The workstation](help:computers/workstation)
