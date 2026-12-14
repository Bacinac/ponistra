import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Building2,
  Folder,
  FolderKanban,
  FolderOpen,
  Globe,
  HardDrive,
  Laptop,
  LayoutDashboard,
  type LucideIcon,
  Network,
  Plus,
  RefreshCw,
  Server,
  Share2,
  Star,
  Trash2,
  Users,
  Waypoints,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { deleteJson, getJson } from './api';
import { useSession, useVisitor } from './auth';
import { hiddenName, listKey, type FileSource } from './files';
import {
  guestIcon,
  guestKey,
  guestsFailure,
  guestSource,
  GUESTS,
  useGuests,
  type Guest,
  type GuestsOf,
} from './filesGuests';
import {
  seatFailure,
  seatIcon,
  seatKey,
  seatName,
  seatsLabel,
  seatSource,
  useSeats,
} from './filesSeats';
import { TreeRow, type Rows, type TreeSource } from './frame';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { LocationMenu, locationSource } from './locations';
import {
  filesHref,
  LOCATION_ICONS,
  sourceKey,
  useLocations,
  useOffers,
  useOffersAgain,
  type Kind,
  type Location,
  type LyingDevice,
  type OfferedDevice,
  type SiteDevice,
} from './locationsData';
import { ContextMenuArea, MenuItem } from './menu';
import { ponistraSource, rootKey, ROOTS, type Root } from './ponistraFiles';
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

/** A row of the column of Files: a group of sources, a machine of the user's, a source's top, or a
 * folder of it. */
interface Place {
  key: string;
  group?: 'computer' | 'seat' | 'site' | 'device' | 'elsewhere' | 'workspace' | 'bookmarks';
  computer?: string;
  /** A site's, a device's or a group's key, as the layout has it. */
  placed?: string;
  /** A kind of connection a device offers, which a press adds. */
  offer?: true;
  /** The guest a source's top is, whose placed locations and projects stand above its folders. */
  guest?: string;
  source?: string;
  path: string;
  name: string;
  icon: LucideIcon;
  href: string;
  bookmark?: number;
}

const placeKey = (source: string, path: string) => (path ? `${source}/${path}` : source);

const locationRow = (location: Location): Place => ({
  key: sourceKey(location.id),
  source: sourceKey(location.id),
  path: '',
  name: location.name,
  icon: LOCATION_ICONS[location.kind],
  href: filesHref(sourceKey(location.id)),
});

const projectRow = (project: Project): Place => ({
  key: `workspace:${project.path}`,
  source: `workspace:${project.path}`,
  path: '',
  name: projectName(project),
  icon: FolderKanban,
  href: filesHref(`workspace:${project.path}`),
});

/** The user's bookmarks; a visitor holding a link has none. */
export function useBookmarks() {
  const visitor = useVisitor();
  return useQuery({
    queryKey: BOOKMARKS,
    queryFn: () => getJson<{ bookmarks: Kept[]; full: boolean }>('/api/files/bookmarks'),
    enabled: !visitor,
  });
}

function usePlaceRows(
  sources: Map<string, FileSource>,
  layout: Layout,
  locations: ReturnType<typeof useLocations>,
  guests: ReturnType<typeof useGuests>,
  seats: ReturnType<typeof useSeats>,
  projects: ReturnType<typeof useProjects>,
) {
  return function useRows(row: Place, enabled: boolean): Rows<Place> {
    const { t } = useI18n();
    const source = row.source ? sources.get(row.source) : undefined;
    const bookmarks = useBookmarks();
    const listing = useQuery({
      queryKey: source ? listKey(source, row.path) : ['files', 'none'],
      queryFn: () => source!.list(row.path),
      enabled: enabled && Boolean(source) && row.bookmark === undefined,
    });
    if (row.group === 'site') {
      const site = layout.sites.find((each) => each.key === row.placed);
      return {
        rows: site?.devices.map((device) => ({
          key: device.key,
          group: 'device' as const,
          placed: device.key,
          path: '',
          name: device.name,
          icon: HardDrive,
          href: '/files',
        })),
        error: null,
      };
    }
    if (row.group === 'device') {
      const device = layout.sites
        .flatMap((site) => site.devices)
        .find((each) => each.key === row.placed);
      return {
        rows: device && [
          ...device.locations.map(locationRow),
          ...device.offers.map(({ kind, device: offered }) => ({
            key: `${device.key}/${kind}`,
            offer: true as const,
            path: '',
            name: t(`locations.kind.${kind}`),
            icon: Plus,
            href: offerHref(offered, kind),
          })),
        ],
        error: null,
      };
    }
    if (row.group === 'elsewhere')
      return {
        rows: layout.elsewhere.find((each) => each.key === row.placed)?.locations.map(locationRow),
        error: locations.error,
      };
    if (row.group === 'computer') {
      const server = layout.servers.find((each) => each.computer.id === row.computer);
      const failure = server && guestsFailure(server.computer);
      const placed = server
        ? [...server.locations.map(locationRow), ...server.projects.map(projectRow)]
        : [];
      return {
        rows:
          server && (!failure || placed.length)
            ? [
                ...placed,
                ...server.guests.map(({ guest }) => ({
                  key: guestKey(server.computer.id, guest.name),
                  computer: server.computer.id,
                  guest: guest.name,
                  source: guestKey(server.computer.id, guest.name),
                  path: '',
                  name: guest.name,
                  icon: guestIcon(guest),
                  href: filesHref(guestKey(server.computer.id, guest.name)),
                })),
              ]
            : undefined,
        error: failure ?? guests.error,
      };
    }
    if (row.group === 'seat') {
      const computer = seats.data?.find((each) => each.id === row.computer);
      const failure = computer && seatFailure(computer);
      return {
        rows: failure
          ? undefined
          : computer?.places.map((place) => ({
              key: seatKey(computer.id, place.place),
              source: seatKey(computer.id, place.place),
              path: '',
              name: seatName(place, t),
              icon: seatIcon(place),
              href: filesHref(seatKey(computer.id, place.place)),
            })),
        error: failure ?? seats.error,
      };
    }
    if (row.group === 'workspace')
      return { rows: layout.workspace.map(projectRow), error: projects.error };
    if (row.group === 'bookmarks')
      return {
        rows: bookmarks.data?.bookmarks.map((kept) => ({
          key: `bookmark:${kept.id}`,
          source: kept.source,
          path: kept.path,
          name: kept.name,
          icon: Bookmark,
          href: filesHref(kept.source, kept.path),
          bookmark: kept.id,
        })),
        error: bookmarks.error,
      };
    if (row.bookmark !== undefined || row.offer) return { rows: [], error: null };
    const lying = row.guest
      ? layout.servers
          .find((each) => each.computer.id === row.computer)
          ?.guests.find((each) => each.guest.name === row.guest)
      : undefined;
    const placed = lying
      ? [...lying.locations.map(locationRow), ...lying.projects.map(projectRow)]
      : [];
    const folders = listing.data?.entries
      .filter((entry) => entry.kind === 'folder' && !hiddenName(entry))
      .map((entry) => {
        const path = row.path ? `${row.path}/${entry.name}` : entry.name;
        return {
          key: placeKey(row.source!, path),
          source: row.source,
          path,
          name: entry.label ?? entry.name,
          icon: Folder,
          href: filesHref(row.source!, path),
        };
      });
    return {
      rows: folders || placed.length ? [...placed, ...(folders ?? [])] : undefined,
      error: listing.error,
    };
  };
}

/** A row's menu on a press: a bookmark's, a location's for its owner, and a site's, which asks
 * its devices again what they take. */
function PlaceMenu({ row, children }: { row: Place; along: Set<string>; children: ReactNode }) {
  const { t } = useI18n();
  const again = useOffersAgain();
  const located = useLocations().data?.locations.find(
    (each) => row.source === sourceKey(each.id) && !row.path && row.bookmark === undefined,
  );
  if (located) return <LocationMenu location={located}>{children}</LocationMenu>;
  if (row.group === 'site')
    return (
      <ContextMenuArea
        items={
          <MenuItem icon={RefreshCw} label={t('files.refresh')} onSelect={() => void again()} />
        }
      >
        {children}
      </ContextMenuArea>
    );
  return <BookmarkMenu row={row}>{children}</BookmarkMenu>;
}

function BookmarkMenu({ row, children }: { row: Place; children: ReactNode }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: number) => deleteJson(`/api/files/bookmarks/${id}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: BOOKMARKS }),
  });
  if (row.bookmark === undefined) return children;
  return (
    <ContextMenuArea
      items={
        <MenuItem
          icon={Trash2}
          label={t('files.unbookmark')}
          onSelect={() => remove.mutate(row.bookmark!)}
        />
      }
    >
      {children}
    </ContextMenuArea>
  );
}

/** What the side column holds beyond Ponistra's own places: the bookmarks, the workstations the
 * user sits at and every machine they manage, each a tree of its folders, then what lies on no
 * machine of theirs. */
export function FilesGroups() {
  const { t } = useI18n();
  const known = useSources();
  const { sources, locations, guests, seats, projects } = known;
  const layout = useLayout(known);
  const { source: at } = useParams();
  const [params] = useSearchParams();
  const useRows = usePlaceRows(sources, layout, locations, guests, seats, projects);
  const along = useMemo(() => {
    const open = new Set<string>();
    if (!at) return open;
    open.add(at);
    for (const branch of layout.above.get(at) ?? []) open.add(branch);
    if (at.startsWith('workspace:') && !layout.above.has(at)) open.add('workspace');
    if (at.startsWith('computer:'))
      open.add(`computers:${at.slice('computer:'.length).split('/')[0]}`);
    if (at.startsWith('seat:')) open.add(`seats:${at.slice('seat:'.length).split('/')[0]}`);
    const parts = (params.get('path') ?? '').split('/').filter(Boolean);
    parts.forEach((_, index) => open.add(placeKey(at, parts.slice(0, index + 1).join('/'))));
    return open;
  }, [at, params, layout]);
  const here = at ? placeKey(at, params.get('path') ?? '') : null;
  const tree: TreeSource<Place> = {
    along,
    useRows,
    key: (row) => row.key,
    href: (row) => row.href,
    label: (row) => row.name,
    icon: (row) => row.icon,
    current: (row) =>
      row.bookmark === undefined && !row.group && here === placeKey(row.source!, row.path),
    gathers: (row) => Boolean(row.group),
    Menu: PlaceMenu,
  };
  const groups: Place[] = [
    {
      key: 'bookmarks',
      group: 'bookmarks',
      path: '',
      name: t('files.bookmarks'),
      icon: Bookmark,
      href: '/files',
    },
    ...(seats.data ?? []).map((computer) => ({
      key: `seats:${computer.id}`,
      group: 'seat' as const,
      computer: computer.id,
      path: '',
      name: seatsLabel(seats.data!, computer, t),
      icon: Laptop,
      href: '/files',
    })),
    ...layout.servers.map(({ computer }) => ({
      key: `computers:${computer.id}`,
      group: 'computer' as const,
      computer: computer.id,
      path: '',
      name: computer.name,
      icon: Server,
      href: '/files',
    })),
    ...layout.sites.map((site) => ({
      key: site.key,
      group: 'site' as const,
      placed: site.key,
      path: '',
      name: site.name,
      icon: Network,
      href: '/files',
    })),
    ...layout.elsewhere.map((each) => ({
      key: each.key,
      group: 'elsewhere' as const,
      placed: each.key,
      path: '',
      name: each.name,
      icon: each.tunnel ? Waypoints : Globe,
      href: '/files',
    })),
    ...(layout.workspace.length
      ? [
          {
            key: 'workspace',
            group: 'workspace' as const,
            path: '',
            name: t('files.workspace'),
            icon: FolderKanban,
            href: '/files',
          },
        ]
      : []),
  ];
  return groups.map((row) => <TreeRow key={row.key} source={tree} row={row} depth={0} />);
}
