import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  FolderOpen,
  LayoutDashboard,
  type LucideIcon,
  Share2,
  Star,
  Users,
} from 'lucide-react';
import { useMemo } from 'react';
import { getJson } from './api';
import { useSession, useVisitor } from './auth';
import { type FileSource } from './files';
import { guestKey, guestSource, GUESTS, useGuests, type Guest, type GuestsOf } from './filesGuests';
import { seatSource, useSeats } from './filesSeats';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { locationSource } from './fileSources';
import {
  sourceKey,
  useLocations,
  useOffers,
  type Kind,
  type Location,
  type LyingDevice,
  type OfferedDevice,
  type SiteDevice,
} from './locationsData';
import { rootKey, ROOTS, type Root } from './ponistraFilesData';
import { ponistraSource } from './ponistraSource';
import { workspaceSource } from './workspaceFiles';

export const BOOKMARKS = ['bookmarks'];

export interface Kept {
  id: number;
  source: string;
  path: string;
  name: string;
}

export const ROOT_LOOKS: Record<Root, { icon: LucideIcon; label: MessageKey }> = {
  mine: { icon: FolderOpen, label: 'tree.root' },
  company: { icon: Building2, label: 'tree.company' },
  shared: { icon: Users, label: 'tree.shared' },
  sharing: { icon: Share2, label: 'tree.sharedByMe' },
  favourites: { icon: Star, label: 'favourites.title' },
  boards: { icon: LayoutDashboard, label: 'boards.title' },
};

export interface Project {
  name: string | null;
  path: string;
}

/** The projects of the code workspace, for its owner alone. */
export function useProjects(enabled: boolean) {
  return useQuery({
    queryKey: ['workspace', 'projects', 'folders'],
    queryFn: () =>
      getJson<{ projects: Project[] }>('/api/workspace/projects').then(({ projects }) =>
        projects.map(({ name, path }) => ({ name, path })),
      ),
    enabled,
    staleTime: 60_000,
  });
}

export const projectName = (project: Project) =>
  project.name ?? project.path.split('/').pop() ?? '';

/** Every source the user reaches, by key: Ponistra's own places, the network's locations, the
 * guests of the machines they manage, the places of the workstations they are the user of and,
 * for its owner, the workspace's projects. */
export function useSources() {
  const { t } = useI18n();
  const owner = Boolean(useSession().data?.user?.workspace);
  const visitor = useVisitor();
  const locations = useLocations({ enabled: !visitor });
  const guests = useGuests({ enabled: !visitor });
  const devices = useLyingDevices({ enabled: !visitor });
  const offers = useOffers({ enabled: Boolean(locations.data?.adds) });
  const seats = useSeats({ enabled: !visitor });
  const projects = useProjects(owner);
  const sources = useMemo(() => {
    const all = new Map<string, FileSource>();
    for (const root of ROOTS)
      all.set(rootKey(root), ponistraSource(root, t(ROOT_LOOKS[root].label), t));
    for (const location of locations.data?.locations ?? []) {
      const source = locationSource(location);
      all.set(source.key, source);
    }
    for (const computer of guests.data ?? [])
      for (const guest of computer.guests) {
        const source = guestSource(computer, guest);
        all.set(source.key, source);
      }
    for (const computer of seats.data ?? [])
      for (const place of computer.places) {
        const source = seatSource(computer, place, t);
        all.set(source.key, source);
      }
    for (const project of projects.data ?? []) {
      const source = workspaceSource(project.path, projectName(project));
      all.set(source.key, source);
    }
    return all;
  }, [t, locations.data, guests.data, seats.data, projects.data]);
  return {
    sources,
    owner,
    locations,
    guests,
    devices,
    offers,
    seats,
    projects,
    pending:
      (!visitor && (locations.isPending || guests.isPending || seats.isPending)) ||
      (owner && projects.isPending),
  };
}

/** A device of a site's network in Files: the user's locations lying on it, and for an
 * administrator the kinds of connection it takes where it has none of that kind (DT17). */
export interface DeviceAt {
  key: string;
  name: string;
  locations: Location[];
  offers: { kind: Kind; device: OfferedDevice }[];
}

/** Where each place stands in Files (DT14, DT17): every machine the user manages once, with the
 * locations at its address and the workspace's projects under it or under the guest they lie
 * on; a location on no machine under the site's device it lies on, else under its tunnel or the
 * server it names; the workspace's projects on no machine under Workspace. */
export interface Layout {
  servers: {
    computer: GuestsOf;
    locations: Location[];
    projects: Project[];
    guests: { guest: Guest; locations: Location[]; projects: Project[] }[];
  }[];
  sites: { key: string; name: string; devices: DeviceAt[] }[];
  /** The locations lying on nothing known, by the tunnel they go through or the server. */
  elsewhere: { key: string; name: string; tunnel: boolean; locations: Location[] }[];
  workspace: Project[];
  /** The tree's branches above each source placed in it, by the source's key. */
  above: Map<string, string[]>;
}

export const deviceKey = (device: SiteDevice) => `device:${device.site.id}/${device.mac}`;

/** The address of Files that opens the dialog adding a location of the kind on the device. */
export const offerHref = (device: SiteDevice, kind: Kind) =>
  `/files?${new URLSearchParams({ add: `${device.site.id}/${device.mac}/${kind}` }).toString()}`;

export function layoutOf(
  locations: Location[],
  machines: GuestsOf[],
  devices: LyingDevice[],
  offers: OfferedDevice[],
  projects: Project[],
  owner: boolean,
): Layout {
  const byId = new Map(locations.map((location) => [location.id, location]));
  const placed = new Set<string>();
  const above = new Map<string, string[]>();
  let workspaceAt = false;
  const at = (ids: string[], workspace: boolean | undefined, branches: string[]) => {
    const found = ids.flatMap((id) => byId.get(id) ?? []);
    for (const location of found) {
      placed.add(location.id);
      above.set(sourceKey(location.id), branches);
    }
    const shown = owner && workspace ? projects : [];
    if (shown.length) workspaceAt = true;
    for (const project of shown) above.set(`workspace:${project.path}`, branches);
    return { locations: found, projects: shown };
  };
  const servers = machines.map((computer) => {
    const branch = `computers:${computer.id}`;
    return {
      computer,
      ...at(computer.locations, computer.workspace, [branch]),
      guests: computer.guests.map((guest) => ({
        guest,
        ...at(guest.locations, guest.workspace, [branch, guestKey(computer.id, guest.name)]),
      })),
    };
  });
  const sites = new Map<number, Layout['sites'][number]>();
  const device = (each: SiteDevice) => {
    const site =
      sites.get(each.site.id) ??
      sites
        .set(each.site.id, { key: `site:${each.site.id}`, name: each.site.name, devices: [] })
        .get(each.site.id)!;
    const key = deviceKey(each);
    let found = site.devices.find((shown) => shown.key === key);
    if (!found) {
      found = { key, name: each.title || each.name, locations: [], offers: [] };
      site.devices.push(found);
    }
    return { site, found };
  };
  for (const each of devices) {
    const { site, found } = device(each);
    found.locations.push(...at(each.locations, false, [site.key, found.key]).locations);
  }
  for (const each of offers) {
    const { found } = device(each);
    found.offers.push(...each.kinds.map((kind) => ({ kind, device: each })));
  }
  const elsewhere = new Map<string, Layout['elsewhere'][number]>();
  for (const location of locations) {
    if (placed.has(location.id)) continue;
    const key = location.tunnel ? `tunnel:${location.tunnel.id}` : `server:${location.host}`;
    const group = elsewhere.get(key) ?? {
      key,
      name: location.tunnel?.name ?? location.host,
      tunnel: Boolean(location.tunnel),
      locations: [],
    };
    elsewhere.set(key, group);
    group.locations.push(location);
    above.set(sourceKey(location.id), [key]);
  }
  return {
    servers,
    sites: [...sites.values()],
    elsewhere: [...elsewhere.values()].sort((one, other) => one.name.localeCompare(other.name)),
    workspace: owner && !workspaceAt ? projects : [],
    above,
  };
}

/** The sites' devices with the user's locations lying on them, as `/api/guests` places them. */
export const useLyingDevices = ({ enabled = true } = {}) =>
  useQuery({
    queryKey: GUESTS,
    queryFn: () => getJson<{ computers: GuestsOf[]; devices?: LyingDevice[] }>('/api/guests'),
    select: (data) => data.devices ?? [],
    enabled,
    staleTime: 60_000,
  });

export function useLayout({
  locations,
  guests,
  devices,
  offers,
  projects,
  owner,
}: ReturnType<typeof useSources>): Layout {
  return useMemo(
    () =>
      layoutOf(
        locations.data?.locations ?? [],
        guests.data ?? [],
        devices.data ?? [],
        offers.data ?? [],
        projects.data ?? [],
        owner,
      ),
    [locations.data, guests.data, devices.data, offers.data, projects.data, owner],
  );
}

/** The user's bookmarks; a visitor holding a link has none. */
export function useBookmarks() {
  const visitor = useVisitor();
  return useQuery({
    queryKey: BOOKMARKS,
    queryFn: () => getJson<{ bookmarks: Kept[]; full: boolean }>('/api/files/bookmarks'),
    enabled: !visitor,
  });
}
