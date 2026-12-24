# Files of guests on computers

The containers and virtual machines on Ponistra OS computers you manage open in {t:rail.files} as folders, and their files are worked on where they are, without copying them and without signing in to the guest.

## How to use it

1. On the module bar, press {t:rail.files}.
2. In the left column, each computer you manage stands by its name.
3. Open a computer's branch; below it are the network locations at its own address, then its guests, containers and virtual machines. Below a guest stand the locations at its address and, for the workspace's owner, the workspace's projects where the workspace runs in it, then its folders. The same places stand on the {t:rail.files} page while no folder is open, under the computer's name.
4. Press a guest. It opens at the top of its file system, and a folder opens by pressing its row.

Opening, editing, new folders, uploading, downloading, renaming, moving, deleting and copying work as on a [network location](help:files/network). An item's properties also offer its owner and permissions (Unix).

### Docker in a guest

A guest with Docker is a Docker host itself, with no key and no SSH into the guest.

1. Enter a folder with a `compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml` file. Above the files stands {t:docker.stack} with its containers and their state.
2. Press {t:docker.verb.up}, or in the menu beside it choose {t:docker.verb.pull}, {t:docker.verb.restart}, {t:docker.verb.stop} or {t:docker.verb.down}, the last two asking first; a window shows what Docker Compose does.
3. A container's row menu holds {t:docker.logs}, {t:docker.shell}, {t:docker.start}, {t:docker.stop} and {t:docker.restart}.
4. At the guest's top, {t:docker.host} beside the path leads to a page with the guest's containers, images, volumes and networks, where what is unused is removed.
5. {t:docker.kind.containers} in {t:rail.computers} has a line for every guest with Docker beside the other hosts.

Any change may ask you to confirm it is you, and the computer records it among its tasks. A change made elsewhere shows on the open page by itself.

## How it works

Ponistra does not open a connection to the guest but asks the computer to open it: the computer is always connected to Ponistra and sends the guest's files over that link. So the guest needs neither SSH nor a public address, and the computer may be behind NAT.

The guest opens as its administrator (root), so everything in it can be seen and changed. That is why Ponistra offers it only to those who manage the computer in Infra. A guest with an owner, such as one person's workspace, opens for that owner alone; the computer does not open it even for its manager.

A container opens even when it is not running. A virtual machine opens only while it runs, through the Incus agent inside it.

The computer records every opening as a task with your account. The connection is kept for 2 minutes after the last request, so the next folder does not wait for a new one.

A computer's list of guests is read when you open {t:rail.files} and again after a minute. Guests still being made, or whose making failed, are not shown. A computer that is not connected shows an error below its branch, and the others keep working.

Deleting in a guest is permanent: Ponistra's trash does not keep it. The first change may ask you to [confirm it is you](help:account/confirm).

## Limits

- Only someone who manages a computer sees it in {t:rail.files}.
- A connection is placed under a computer only when it is reached without a tunnel and no other computer or guest you manage has its address. Once placed, it stays there while the guest is stopped or another one claims the address, until the connection's server changes.
- A Windows virtual machine has no Incus agent, so its files do not open.
- {t:error.guest_offline} The computer is off or has no network; try again once it is connected.
- {t:error.guest_not_running} Start it in Infra or wait until its agent is up.
- {t:error.guest_owned} Only the guest's owner opens them.
- {t:error.guest_missing} The guest was deleted or renamed meanwhile; refresh the list.
- {t:error.guest_unavailable} Incus is not running on the computer; its state shows in Infra.
- {t:error.guest_refused} The computer refused for another reason, which it records in its tasks.
- {t:error.docker_missing} The guest has no Docker.
- {t:error.docker_guest_not_running} Start the guest in Infra.
- {t:error.docker_guest_owned} Only its owner opens the Docker of a guest with an owner.
- {t:error.location_unreachable} and {t:error.location_closed} mean the link to the computer broke; try again.

## Related

- [Files on the network](help:files/network)
- [Files](help:files/manager)
