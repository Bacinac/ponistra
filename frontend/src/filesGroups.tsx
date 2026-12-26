import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Folder,
  FolderKanban,
  Globe,
  HardDrive,
  Laptop,
  type LucideIcon,
  Network,
  Plus,
  RefreshCw,
  Server,
  Trash2,
  Waypoints,
} from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { deleteJson } from './api';
import { type FileSource } from './files';
import { hiddenName, listKey } from './filesData';
import { guestIcon, guestKey, guestsFailure, useGuests } from './filesGuests';
import { seatFailure, seatIcon, seatKey, seatName, seatsLabel, useSeats } from './filesSeats';
import { TreeRow, type Rows, type TreeSource } from './frame';
import { useI18n } from './i18n';
import { LocationMenu } from './locations';
import {
  filesHref,
  LOCATION_ICONS,
  sourceKey,
  useLocations,
  useOffersAgain,
  type Location,
} from './locationsData';
import { ContextMenuArea, MenuItem } from './menu';
import {
  BOOKMARKS,
  offerHref,
  projectName,
  useBookmarks,
  useLayout,
  useProjects,
  useSources,
  type Layout,
  type Project,
} from './filesTree';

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
