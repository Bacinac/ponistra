import { useQuery } from '@tanstack/react-query';
import { Box, Monitor, type LucideIcon } from 'lucide-react';
import { ApiError, getJson } from './api';
import { ContainersAside } from './containers/aside';
import { guestHost } from './containers/data';
import type { FileSource } from './files';
import { servedSource } from './fileSources';

export interface Guest {
  name: string;
  /** lxc for a container, vm for a virtual machine. */
  kind: string;
  status: string;
  /** The user's locations that stand at the guest's address. */
  locations: string[];
  /** Whether the workspace runs in it, told its owner alone. */
  workspace?: boolean;
}

/** A machine the user manages, with the guests it offers them, or why it listed none. */
export interface GuestsOf {
  id: string;
  name: string;
  guests: Guest[];
  /** The user's locations that stand at the machine's own address. */
  locations: string[];
  workspace?: boolean;
  error?: string;
}

export const GUESTS = ['guests'];

export const useGuests = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: GUESTS,
    queryFn: () => getJson<{ computers: GuestsOf[] }>('/api/guests'),
    select: (data) => data.computers,
    enabled,
    staleTime: 60_000,
  });

export const guestKey = (computer: string, guest: string) => `computer:${computer}/${guest}`;

export const guestIcon = (guest: Guest): LucideIcon => (guest.kind === 'vm' ? Monitor : Box);

/** Why a machine listed no guests, as the tree shows a failure. */
export const guestsFailure = (computer: GuestsOf) =>
  computer.error ? new ApiError('/api/guests', 503, computer.error) : null;

/** A guest's files, root's in the guest, from its top; in one that has Docker the folders show
 * their stacks beside them, as a Docker host's do (DT9). */
export function guestSource(computer: GuestsOf, guest: Guest): FileSource {
  const source = servedSource(
    guestKey(computer.id, guest.name),
    guest.name,
    `/api/guests/${computer.id}/${encodeURIComponent(guest.name)}`,
    { writable: true, unix: true },
  );
  const host = guestHost(computer.id, guest.name);
  return {
    ...source,
    aside: (path, listedAt) => <ContainersAside host={host} path={path} listedAt={listedAt} />,
  };
}
