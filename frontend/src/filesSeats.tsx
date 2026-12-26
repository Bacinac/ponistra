import { useQuery } from '@tanstack/react-query';
import { Download, HardDrive, House, Usb, type LucideIcon } from 'lucide-react';
import { ApiError, getJson } from './api';
import { Eject } from './filesEject';
import type { FileSource } from './files';
import type { MessageKey } from './i18n/hr';
import { servedSource } from './fileSources';

type Translate = (key: MessageKey) => string;

/** A place of a workstation: its home, its downloads or a USB volume on it. */
export interface SeatPlace {
  place: string;
  kind: 'home' | 'downloads' | 'usb';
  label?: string;
  size?: number | null;
  mounted?: boolean;
}

/** A workstation the user is the user of, with its places, or why it listed none. */
export interface SeatOf {
  id: string;
  name: string;
  places: SeatPlace[];
  error?: string;
}

export const SEATS = ['seats'];

export const useSeats = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: SEATS,
    queryFn: () => getJson<{ computers: SeatOf[] }>('/api/seats'),
    select: (data) => data.computers,
    enabled,
    // A stick put in shows the next time Files looks; nothing tells Ponistra it came.
    staleTime: 10_000,
  });

export const seatKey = (computer: string, place: string) => `seat:${computer}/${place}`;

const ICONS: Record<SeatPlace['kind'], LucideIcon> = {
  home: House,
  downloads: Download,
  usb: Usb,
};

export const seatIcon = (place: SeatPlace): LucideIcon =>
  place.kind === 'usb' && !place.mounted ? HardDrive : ICONS[place.kind];

export const seatName = (place: SeatPlace, t: Translate) =>
  place.kind === 'usb' ? (place.label ?? place.place) : t(`files.seat.${place.kind}`);

/** Why a workstation listed no places, as the tree shows a failure. */
export const seatFailure = (computer: SeatOf) =>
  computer.error ? new ApiError('/api/seats', 403, computer.error) : null;

/** The group a workstation stands under: this computer, or its name where the user has more. */
export const seatsLabel = (computers: SeatOf[], computer: SeatOf, t: Translate) =>
  computers.length === 1 ? t('files.thisComputer') : computer.name;

/** A place's files, the machine's own under its user there. */
export function seatSource(computer: SeatOf, place: SeatPlace, t: Translate): FileSource {
  const at = `/api/seats/${computer.id}/${place.place}`;
  return {
    ...servedSource(seatKey(computer.id, place.place), seatName(place, t), at, {
      writable: true,
      unix: false,
    }),
    ...(place.kind === 'usb'
      ? { aside: () => <Eject computer={computer.id} place={place.place} /> }
      : {}),
  };
}
