import { useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, Server } from 'lucide-react';
import { getJson } from './api';
import { compact } from './address';
import type { Role } from './tree';

export type Kind = 'smb' | 'sftp';
export type Auth = 'password' | 'key';

export interface Tunnel {
  id: number;
  name: string;
}

export interface Location {
  id: string;
  name: string;
  kind: Kind;
  address: string;
  role: Role;
  owner: { id: number; name: string };
  tunnel: Tunnel | null;
  host: string;
  /** What only its owner is told. */
  port?: number;
  path?: string;
  username?: string;
  auth?: Auth;
  public_key?: string;
  jump?: string;
}

export interface Locations {
  locations: Location[];
  /** Whether the user may add one, as the installation's policy has it. */
  adds: boolean;
  /** The installation's tunnels switched on, which a location may go through. */
  tunnels: Tunnel[];
}

export interface Site {
  id: number;
  name: string;
}

/** A device of a site's network, as Files places what lies on it (DT17). */
export interface SiteDevice {
  site: Site;
  mac: string;
  name: string;
  title: string;
}

/** A device with the user's locations lying on it, by id. */
export interface LyingDevice extends SiteDevice {
  locations: string[];
}

/** A device that takes a connection of each kind given and has no location of that kind. */
export interface OfferedDevice extends SiteDevice {
  address: string;
  kinds: Kind[];
}

export const LOCATIONS = ['locations'];
export const OFFERS = ['locations', 'offers'];
export const LOCATION_ICONS = { smb: HardDrive, sftp: Server };

export const useLocations = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: LOCATIONS,
    queryFn: () => getJson<Locations>('/api/locations'),
    enabled,
  });

const offered = (again: boolean) =>
  getJson<{ devices: OfferedDevice[] }>(`/api/locations/offers${again ? '?again=1' : ''}`).then(
    ({ devices }) => devices,
  );

/** The sites' devices an administrator may connect to, asked of each device again at most every
 * ten minutes unless `useOffersAgain` asks now. */
export const useOffers = ({ enabled = true } = {}) =>
  useQuery({ queryKey: OFFERS, queryFn: () => offered(false), enabled, staleTime: 600_000 });

export function useOffersAgain() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.fetchQuery({ queryKey: OFFERS, queryFn: () => offered(true), staleTime: 0 });
}

export const asked = (path: string, more: Record<string, string> = {}) =>
  new URLSearchParams({ path, ...more }).toString();

/** The key of a location as a file source, under which its listings are cached. */
export const sourceKey = (id: string) => `location:${id}`;

/** The addresses of the places of Ponistra's own tree, each a page of Files. */
export const PONISTRA_HREFS: Record<string, string> = {
  mine: '/documents',
  company: '/company',
  shared: '/shared',
  sharing: '/shared?by=me',
  favourites: '/favourites',
  boards: '/boards',
};

/** The page of Files showing a source's folder, and a file of it opened in its place; a folder
 * of Ponistra's own tree keeps its own address. */
export const filesHref = (source: string, path = '', file?: string | null) => {
  if (source.startsWith('ponistra:')) {
    const root = source.slice('ponistra:'.length);
    const last = path.split('/').pop();
    return last ? `/${root === 'boards' ? 'boards' : 'f'}/${compact(last)}` : PONISTRA_HREFS[root];
  }
  const query = new URLSearchParams();
  if (path) query.set('path', path);
  if (file) query.set('file', file);
  const asked = query.toString();
  return `/files/${encodeURIComponent(source)}${asked ? `?${asked}` : ''}`;
};
