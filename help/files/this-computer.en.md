# Files of this computer

On a workstation with Ponistra OS, {t:rail.files} also show the computer's own files: its home folder, its downloads and its USB drives, with ejecting a drive.

## How to use it

1. On the computer itself, turn on {t:seat.files.allow} (the computer's settings, {t:seat.files.remote}).
2. In Ponistra, press {t:rail.files} on the module bar.
3. In the left column, open {t:files.thisComputer}; below it are {t:files.seat.home}, {t:files.seat.downloads} and each USB drive under its name. The same stands on the {t:rail.files} page while no folder is open.
4. Press a place. A folder opens by pressing its row.
5. Before pulling out a USB drive, open it and press {t:files.eject}. Once the drive is ejected, {t:files.seat.home} opens and the drive can be pulled out.

Opening, editing, new folders, uploading, downloading, renaming, moving, deleting and copying work as on a [network location](help:files/network). Copying and moving between the computer, network locations and Ponistra's folders goes through a [transfer](help:files/manager).

## How it works

Ponistra does not open a connection to the computer but asks it to open one: the computer is always connected to Ponistra and sends its files over that link. So the computer needs neither SSH nor a public address, and it may be behind NAT.

Only the person signed in on the computer's screen sees the files, one of the people the computer's manager lists under {t:computers.persons} in Infrastructure. The computer opens them for that account alone, and only while {t:seat.files.allow} is turned on at the computer itself. The computer's manager does not see them. The permission is each person's own: the next person who signs in on the screen starts without it.

The files open as the computer's screen user, with its permissions. Only the home folder and the mounted USB drives are seen; the computer opens nothing else of its system.

The permission is checked on every request. Once it is turned off at the computer, Ponistra refuses the next request and closes the open connection.

The computer mounts a USB drive as soon as it is plugged in. A drive that is not mounted, such as after a card reader's medium was ejected, is mounted when you open it. {t:files.eject} unmounts every partition of the drive and powers it off, so it can be pulled out safely.

The list of places is read when you open {t:rail.files} and again after 10 seconds, so a new drive shows once the list is read again. The computer records every opening as a task. The connection is kept for 2 minutes after the last request.

Deleting on the computer is permanent: Ponistra's trash does not keep it. The first change may ask you to [confirm it is you](help:account/confirm).

## Limits

- {t:files.thisComputer} lists only the workstations with Ponistra OS you are signed in on right now. A workstation someone else or nobody is signed in on, or one that is not connected, is not listed. Signed in on several, each stands under its own name.
- {t:error.seat_files_off} The permission is turned on only at the computer, never from Ponistra.
- {t:error.seat_offline} The computer is off or has no network; try again once it is connected.
- {t:error.seat_not_person} Someone else is signed in on the computer's screen.
- {t:error.seat_nobody} Sign in on the computer's screen first.
- {t:error.seat_unavailable} The computer cannot read its drives right now; try again.
- {t:error.seat_volume_missing} The drive was pulled out; refresh the list.
- {t:error.seat_volume_busy}
- {t:error.not_a_volume}
- {t:error.seat_refused} The computer records the reason in its tasks.
- {t:error.location_unreachable} and {t:error.location_closed} mean the link to the computer broke; try again.

## Related

- [Files](help:files/manager)
- [Files on the network](help:files/network)
- [Files of guests on computers](help:files/guests)
