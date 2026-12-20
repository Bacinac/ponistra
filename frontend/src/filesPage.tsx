import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  Columns2,
  EyeOff,
  Eye,
  FolderKanban,
  HardDrive,
  LayoutGrid,
  List,
  type LucideIcon,
  Plus,
  X,
} from 'lucide-react';
import { SearchField } from './searchField';
import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { postJson } from './api';
import { Cancel, Modal } from './dialogs';
import { DeskContext, FileBrowser, type Clip, type Desk, type FileSource } from './files';
import { Addressed, Frame, Loading, Missing, WindowTabs } from './frame';
import {
  BOOKMARKS,
  offerHref,
  projectName,
  ROOT_LOOKS,
  useBookmarks,
  useLayout,
  useSources,
  type Project,
} from './filesTree';
import { guestIcon, guestKey } from './filesGuests';
import { seatIcon, seatKey, seatName, seatsLabel } from './filesSeats';
import { useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { AddLocation, LocationMenu, type Preset } from './locations';
import { filesHref, LOCATION_ICONS, sourceKey, type Kind, type Location } from './locationsData';
import { rootKey, ROOTS, type Root } from './ponistraFiles';
import { button, primaryButton } from './styles';
import { conflictsOf, startTransfer, Transfers, type Conflict } from './transfers';
import {
  errorMessage,
  groupHref,
  nodeHref,
  useNode,
  type Root as TreeRoot,
  type TreeNode,
} from './tree';
import { idIn } from './address';
import { IconButton } from './controls';

/** A folder shown in a pane: the source it lies in, by key, and its path there. */
interface Pane {
  source: string;
  path: string;
}

interface Tab {
  panes: Pane[];
  focus: number;
}

export interface Tabs {
  tabs: Tab[];
  current: number;
}

const TABS = 'ponistra.files.tabs';
const LOOK = 'ponistra.files.look';

function stored<T>(key: string, fallback: T): T {
  try {
    const kept = localStorage.getItem(key);
    return kept ? (JSON.parse(kept) as T) : fallback;
  } catch {
    return fallback;
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A browser that keeps nothing opens Files with one tab, as a new one does.
  }
}

/** A line of Files with no folder open. */
interface Spot {
  href: string;
  icon: LucideIcon;
  name: string;
  /** Whether it lies under the line before it, as a guest's location or project does. */
  under?: boolean;
  /** The location it opens, whose owner changes it from its menu. */
  location?: Location;
  /** A line that opens nothing itself, as a device holding what lies under it. */
  plain?: boolean;
}

/** Files with no folder open: the column's places as a list, each machine and each device of a
 * site once with what lies on it (DT14, DT17). */
function Overview(known: ReturnType<typeof useSources>) {
  const { t } = useI18n();
  const { sources, locations, seats } = known;
  const layout = useLayout(known);
  const desktop = useContext(WindowTabs);
  const [query, setQuery] = useState('');
  const bookmarks = useBookmarks();
  const located = (location: Location, under?: boolean): Spot => ({
    href: filesHref(sourceKey(location.id)),
    icon: LOCATION_ICONS[location.kind],
    name: location.name,
    under,
    location,
  });
  const project = (each: Project, under?: boolean): Spot => ({
    href: filesHref(`workspace:${each.path}`),
    icon: FolderKanban,
    name: projectName(each),
    under,
  });
  const section = (key: string, title: string, spots: Spot[]) => {
    const items = query
      ? spots.filter((item) =>
          item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
        )
      : spots;
    return (
      items.length > 0 && (
        <section
          key={key}
          className="ponistra-card mb-4 inline-block w-full min-w-0 break-inside-avoid p-3 align-top sm:p-4"
        >
          <h2 className="ponistra-section mb-2 truncate border-b border-line px-2 pb-3">{title}</h2>
          <ul className="flex flex-col">
            {items.map(({ href, icon: Icon, name, under, location, plain }) => {
              const look = `flex items-center gap-3 rounded-xl py-1.5 pr-2 ${under ? 'pl-9' : 'pl-2'}`;
              const inside = (
                <>
                  <span className="ponistra-symbol">
                    <Icon size={18} aria-hidden />
                  </span>
                  <span className="truncate">{name}</span>
                </>
              );
              const line = plain ? (
                <div className={look}>{inside}</div>
              ) : (
                <Link to={href} className={`${look} hover:bg-hover`}>
                  {inside}
                </Link>
              );
              return (
                <li key={href}>
                  {location ? <LocationMenu location={location}>{line}</LocationMenu> : line}
                </li>
              );
            })}
          </ul>
        </section>
      )
    );
  };
  return (
    <div className="w-full max-w-5xl columns-[19rem] gap-4">
      {desktop && (
        <SearchField
          label={t('files.search')}
          value={query}
          onChange={setQuery}
          className="mb-4 block w-full max-w-sm [column-span:all]"
        />
      )}
      {section(
        'bookmarks',
        t('files.bookmarks'),
        (bookmarks.data?.bookmarks ?? []).map((kept) => ({
          href: filesHref(kept.source, kept.path),
          icon: Bookmark,
          name: kept.name,
        })),
      )}
      {section(
        'documents',
        t('rail.documents'),
        ROOTS.filter((root) => root !== 'sharing').map((root) => ({
          href: filesHref(rootKey(root)),
          icon: ROOT_LOOKS[root].icon,
          name: sources.get(rootKey(root))!.name,
        })),
      )}
      {(seats.data ?? []).map((computer) =>
        section(
          `seats:${computer.id}`,
          seatsLabel(seats.data!, computer, t),
          computer.places.map((place) => ({
            href: filesHref(seatKey(computer.id, place.place)),
            icon: seatIcon(place),
            name: seatName(place, t),
          })),
        ),
      )}
      {layout.servers.map((server) =>
        section(`computers:${server.computer.id}`, server.computer.name, [
          ...server.locations.map((each) => located(each)),
          ...server.projects.map((each) => project(each)),
          ...server.guests.flatMap(({ guest, locations: on, projects }) => [
            {
              href: filesHref(guestKey(server.computer.id, guest.name)),
              icon: guestIcon(guest),
              name: guest.name,
            },
            ...on.map((each) => located(each, true)),
            ...projects.map((each) => project(each, true)),
          ]),
        ]),
      )}
      {locations.isError && (
        <p className="text-sm text-danger">{errorMessage(locations.error, t)}</p>
      )}
      {layout.sites.map((site) =>
        section(
          site.key,
          site.name,
          site.devices.flatMap((device) => [
            { href: device.key, icon: HardDrive, name: device.name, plain: true },
            ...device.locations.map((each) => located(each, true)),
            ...device.offers.map(({ kind, device: offered }) => ({
              href: offerHref(offered, kind),
              icon: Plus,
              name: t(`locations.kind.${kind}`),
              under: true,
            })),
          ]),
        ),
      )}
      {layout.elsewhere.map((each) =>
        section(
          each.key,
          each.name,
          each.locations.map((location) => located(location)),
        ),
      )}
      {section(
        'workspace',
        t('files.workspace'),
        layout.workspace.map((each) => project(each)),
      )}
    </div>
  );
}

const CONFLICTS: { value: Conflict; label: MessageKey }[] = [
  { value: 'skip', label: 'files.conflict.skip' },
  { value: 'replace', label: 'files.conflict.replace' },
  { value: 'keep', label: 'files.conflict.keep' },
];

interface Asked {
  names: string[];
  go: (conflict: Conflict) => void;
}

/** What to do with the names a copy or a move finds already in the folder it goes into, asked
 * once for all it carries. */
function ConflictDialog({ asked, onClose }: { asked: Asked; onClose: () => void }) {
  const { t, formatNumber } = useI18n();
  const shown = asked.names.slice(0, 8);
  return (
    <Modal heading={t('files.conflict')} onClose={onClose}>
      <p className="text-sm">{`${t('files.conflictBody')} ${formatNumber(asked.names.length)}`}</p>
      <ul className="flex flex-col text-sm text-muted">
        {shown.map((name) => (
          <li key={name} className="truncate">
            {name}
          </li>
        ))}
        {asked.names.length > shown.length && <li>…</li>}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <Cancel />
        {CONFLICTS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => {
              onClose();
              asked.go(value);
            }}
            className={value === 'keep' ? primaryButton : button}
          >
            {t(label)}
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Files (D55): every source the user reaches in one tree, its folders in one or two panes and
 * in tabs, entries copied, cut, pasted and dragged within a source and between any two. */
/** The places of Ponistra's own tree by the addresses they keep. */
const PLACES: Record<string, Root> = {
  '/documents': 'mine',
  '/company': 'company',
  '/shared': 'shared',
  '/favourites': 'favourites',
  '/boards': 'boards',
};

/** The page that shows a folder of a place of its own, the notes, the links or the boards; null
 * for a folder Files shows. */
function placePage(folder: TreeNode): string | null {
  if (folder.notes) return '/notes';
  if (folder.links) return '/links';
  if (folder.boards) return '/boards';
  return null;
}

/** The folder the address names: a source and a path of it, a folder of Ponistra's tree by its
 * own address, read from where it lies; where the address is not yet the folder's own, the one
 * it is put right to. While a folder is read, the one before it stays. */
function useHere(): {
  here: Pane | null;
  pending: boolean;
  missing: boolean;
  href: string | null;
  /** Where in Ponistra's tree the folder lies, for the column and the crumbs. */
  trail: { path: TreeNode[]; root?: TreeRoot; title?: MessageKey } | null;
} {
  const { source: at, folder, group } = useParams();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const id = folder !== undefined ? idIn(folder) : group !== undefined ? idIn(group) : null;
  const placement = useNode(id);
  const before = useRef<Pane | null>(null);
  const read = id !== null ? placement.data : undefined;
  const boarded = read?.path[0]?.boards ?? false;
  const steps = read ? (boarded ? read.path.slice(1) : read.path) : [];
  const chain = steps.map((step) => step.id).join('/');
  const titles = steps.map((step) => step.title);
  const readSource = read ? rootKey(boarded ? 'boards' : read.root) : null;
  useEffect(() => {
    if (readSource) queryClient.setQueryData(['files', readSource, 'labels', chain], titles);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the titles follow the chain read
  }, [queryClient, readSource, chain]);
  const found = ((): { here: Pane | null; href: string | null } => {
    if (at) return { here: { source: at, path: params.get('path') ?? '' }, href: null };
    const place = PLACES[pathname];
    if (place)
      return {
        here: {
          source: rootKey(place === 'shared' && params.get('by') === 'me' ? 'sharing' : place),
          path: '',
        },
        href: null,
      };
    if (!read) return { here: null, href: null };
    const own = placePage(read.node);
    if (own) return { here: null, href: own };
    return {
      here: { source: readSource!, path: chain },
      href: boarded ? groupHref(read.node) : nodeHref(read.node),
    };
  })();
  if (found.here) before.current = found.here;
  const pending = id !== null && placement.isPending;
  const place = PLACES[pathname];
  const trail =
    place === 'favourites' || place === 'boards'
      ? { path: [], title: ROOT_LOOKS[place].label }
      : place
        ? { path: [], root: place as TreeRoot }
        : read && !boarded
          ? { path: read.path, root: read.root }
          : read
            ? { path: [], title: ROOT_LOOKS.boards.label }
            : null;
  return {
    trail,
    here: found.here ?? (pending ? before.current : null),
    pending,
    missing: id === null ? folder !== undefined || group !== undefined : placement.isError,
    href: found.href,
  };
}

/** The location `?add=` asks to add: one by hand (`new`), or on a device offered as
 * `<site>/<mac>/<kind>` while it is still offered. */
function useAdding(known: ReturnType<typeof useSources>): { preset?: Preset } | null {
  const [params] = useSearchParams();
  const asked = params.get('add');
  if (!asked || !known.locations.data?.adds) return null;
  if (asked === 'new') return {};
  const [site, mac, kind] = asked.split('/');
  const device = known.offers.data?.find(
    (each) =>
      String(each.site.id) === site && each.mac === mac && each.kinds.includes(kind as Kind),
  );
  return device
    ? { preset: { kind: kind as Kind, host: device.address, name: device.title || device.name } }
    : null;
}

export function FilesPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const known = useSources();
  const { sources } = known;
  const placed = useHere();
  const windowTabs = useContext(WindowTabs);
  const browserTabs = useState<Tabs>(() =>
    windowTabs ? { tabs: [], current: 0 } : stored(TABS, { tabs: [], current: 0 }),
  );
  const [tabs, setTabs] = windowTabs ?? browserTabs;
  const [look, setLook] = useState(() => stored(LOOK, { view: 'list', hidden: false }));
  const [clip, setClip] = useState<Clip | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [panelAt, setPanelAt] = useState<HTMLElement | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [dirty, setDirty] = useState(false);
  const { here } = placed;
  const file = params.get('file');
  const adding = useAdding(known);

  const tab: Tab | undefined = tabs.tabs[tabs.current];
  useEffect(() => {
    if (!here) return;
    setTabs((now) => {
      const open = now.tabs[now.current];
      if (!open) return { tabs: [{ panes: [here], focus: 0 }], current: 0 };
      const was = open.panes[open.focus];
      if (was?.source === here.source && was.path === here.path) return now;
      const panes = open.panes.map((pane, index) => (index === open.focus ? here : pane));
      return {
        ...now,
        tabs: now.tabs.map((each, index) => (index === now.current ? { ...open, panes } : each)),
      };
    });
  }, [here?.source, here?.path]);
  useEffect(() => {
    if (!windowTabs) store(TABS, tabs);
  }, [windowTabs, tabs]);
  useEffect(() => store(LOOK, look), [look]);

  const goTo = (pane: Pane, replace = false) =>
    void navigate(filesHref(pane.source, pane.path), { replace });
  const moved = (index: number, path: string, opened?: string) => {
    if (!tab) return;
    if (index === tab.focus) {
      void navigate(filesHref(tab.panes[index].source, path, opened));
      return;
    }
    setTabs((now) => ({
      ...now,
      tabs: now.tabs.map((each, number) =>
        number === now.current
          ? {
              ...each,
              panes: each.panes.map((pane, place) => (place === index ? { ...pane, path } : pane)),
            }
          : each,
      ),
    }));
  };
  const focus = (index: number) => {
    if (!tab || index === tab.focus || dirty) return;
    setTabs((now) => ({
      ...now,
      tabs: now.tabs.map((each, number) =>
        number === now.current ? { ...each, focus: index } : each,
      ),
    }));
    goTo(tab.panes[index], true);
  };
  const split = () => {
    if (!tab || !here) return;
    setTabs((now) => ({
      ...now,
      tabs: now.tabs.map((each, number) =>
        number !== now.current
          ? each
          : each.panes.length > 1
            ? { panes: [each.panes[each.focus]], focus: 0 }
            : { panes: [each.panes[0], { ...here }], focus: 0 },
      ),
    }));
  };
  const openTab = () => {
    if (!here) return;
    setTabs((now) => ({
      tabs: [...now.tabs, { panes: [{ ...here }], focus: 0 }],
      current: now.tabs.length,
    }));
  };
  const showTab = (index: number) => {
    const shown = tabs.tabs[index];
    setTabs((now) => ({ ...now, current: index }));
    goTo(shown.panes[shown.focus]);
  };
  const closeTab = (index: number) => {
    const left = tabs.tabs.filter((_, number) => number !== index);
    const current = Math.min(
      index === tabs.current ? index : tabs.current - Number(index < tabs.current),
      left.length - 1,
    );
    setTabs({ tabs: left, current: Math.max(current, 0) });
    if (index === tabs.current) {
      const next = left[current];
      if (next) goTo(next.panes[next.focus]);
      else void navigate('/files');
    }
  };

  const renaming = useMutation({
    mutationFn: async ({
      from,
      paths,
      folder,
    }: {
      from: FileSource;
      to: FileSource;
      paths: string[];
      folder: string;
    }) => {
      for (const path of paths)
        await from.rename(path, `${folder ? `${folder}/` : ''}${path.split('/').pop()}`);
    },
    onSettled: (_, __, { from, to }) =>
      Promise.all(
        [from.key, to.key].map((key) =>
          queryClient.invalidateQueries({ queryKey: ['files', key] }),
        ),
      ),
    onError: setFailure,
  });
  const kept = useBookmarks().data;
  const desk: Desk = {
    view: look.view === 'grid' ? 'grid' : 'list',
    hidden: look.hidden,
    clip,
    setClip,
    sourceOf: (key) => sources.get(key),
    put: (from, paths, to, folder, move) => {
      setFailure(null);
      const parent = (path: string) => path.replace(/\/?[^/]*$/, '');
      if (paths.every((path) => parent(path) === folder) && from.key === to.key) return;
      const tree = (source: FileSource) => source.key.split(':')[0];
      const together =
        from.key === to.key || (tree(from) === 'ponistra' && tree(to) === 'ponistra');
      if (move && together) {
        renaming.mutate({ from, to, paths, folder });
        return;
      }
      const go = (conflict: Conflict | null) =>
        startTransfer({ from, paths, to, path: folder, move, conflict }).catch(setFailure);
      conflictsOf(from, paths, to, folder)
        .then((names) => (names.length ? setAsked({ names, go }) : go(null)))
        .catch(setFailure);
    },
    bookmarkable: (source, path) =>
      !!kept &&
      !kept.full &&
      !kept.bookmarks.some((each) => each.source === source.key && each.path === path),
    bookmark: (source, path) => {
      const name = path
        ? (queryClient.getQueryData<string[]>(['files', source.key, 'labels', path])?.at(-1) ??
          path.split('/').pop()!)
        : source.name;
      postJson('/api/files/bookmarks', { source: source.key, path, name })
        .then(() => queryClient.invalidateQueries({ queryKey: BOOKMARKS }))
        .catch(setFailure);
    },
  };

  const looks = (
    <>
      <IconButton
        label={t(look.view === 'grid' ? 'files.list' : 'files.grid')}
        aria-pressed={look.view === 'grid'}
        onClick={() => setLook({ ...look, view: look.view === 'grid' ? 'list' : 'grid' })}
      >
        {look.view === 'grid' ? (
          <List size={16} aria-hidden />
        ) : (
          <LayoutGrid size={16} aria-hidden />
        )}
      </IconButton>
      <IconButton
        label={t('files.hidden')}
        aria-pressed={look.hidden}
        onClick={() => setLook({ ...look, hidden: !look.hidden })}
        className="aria-pressed:bg-selected"
      >
        {look.hidden ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
      </IconButton>
    </>
  );
  if (placed.missing) return <Missing />;
  if (!here && placed.href) return <Navigate to={placed.href} replace />;
  if (!here && placed.pending)
    return (
      <Frame title={t('rail.files')}>
        <Loading />
      </Frame>
    );
  if (!here)
    return (
      <Frame
        title={t('rail.files')}
        actions={
          <>
            {known.locations.data?.adds && (
              <button
                type="button"
                onClick={() => void navigate('/files?add=new')}
                className={button}
              >
                {t('locations.add')}
              </button>
            )}
            {looks}
          </>
        }
      >
        <Overview {...known} />
        {adding && <AddLocation preset={adding.preset} onClose={() => void navigate('/files')} />}
      </Frame>
    );
  const shown = tab ?? { panes: [here], focus: 0 };
  const panes = shown.panes.map((pane, index) => (index === shown.focus ? here : pane));
  const missing = panes.some((pane) => !sources.get(pane.source));
  if (missing && known.pending)
    return (
      <Frame title={t('rail.files')}>
        <Loading />
      </Frame>
    );
  const twin = panes.length > 1;
  return (
    <DeskContext.Provider value={desk}>
      <Addressed href={placed.href}>
        <Frame
          title={placed.trail ? placed.trail.title && t(placed.trail.title) : t('rail.files')}
          path={placed.trail?.path}
          root={placed.trail?.root}
          actions={
            <>
              {looks}
              <IconButton
                label={t('files.twin')}
                aria-pressed={twin}
                onClick={split}
                className="hidden aria-pressed:bg-selected md:inline-flex"
              >
                <Columns2 size={16} aria-hidden />
              </IconButton>
            </>
          }
          panel={<div ref={setPanelAt} className="contents" />}
        >
          <div className="flex h-full min-h-0 flex-col gap-2">
            {tabs.tabs.length > 1 || tab ? (
              <div
                role="group"
                aria-label={t('files.tabs')}
                className="flex min-w-0 items-center gap-1 overflow-x-auto"
              >
                {tabs.tabs.map((each, index) => {
                  const pane = each.panes[each.focus];
                  const source = sources.get(pane.source);
                  const name = pane.path
                    ? (queryClient
                        .getQueryData<string[]>(['files', pane.source, 'labels', pane.path])
                        ?.at(-1) ?? pane.path.split('/').pop())
                    : source?.name;
                  return (
                    <div
                      key={index}
                      className={`flex max-w-56 min-w-0 shrink-0 items-center rounded-lg text-sm ${index === tabs.current ? 'bg-selected' : ''}`}
                    >
                      <button
                        type="button"
                        aria-current={index === tabs.current || undefined}
                        onClick={() => showTab(index)}
                        className="min-w-0 truncate px-2 py-1"
                      >
                        {name ?? pane.source}
                      </button>
                      {tabs.tabs.length > 1 && (
                        <IconButton label={t('files.closeTab')} onClick={() => closeTab(index)}>
                          <X size={14} aria-hidden />
                        </IconButton>
                      )}
                    </div>
                  );
                })}
                <IconButton label={t('files.newTab')} onClick={openTab}>
                  <Plus size={16} aria-hidden />
                </IconButton>
              </div>
            ) : null}
            <div className="flex min-h-0 flex-1 gap-3">
              {panes.map((pane, index) => {
                const source = sources.get(pane.source);
                const focused = index === shown.focus;
                return (
                  <section
                    key={`${index}:${pane.source}`}
                    aria-label={source?.name ?? pane.source}
                    className={`ponistra-card flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden ${twin && focused ? 'ring-2 ring-focus' : ''}`}
                  >
                    {!source ? (
                      <p className="text-sm text-danger">{t('error.not_found')}</p>
                    ) : (
                      <FileBrowser
                        key={pane.source}
                        source={source}
                        path={pane.path}
                        file={focused ? file : null}
                        onGo={(path, opened) => moved(index, path, opened)}
                        onFocus={() => focus(index)}
                        onDirty={focused ? setDirty : undefined}
                        frame={({ actions, primary, panel, children }) => (
                          <>
                            <div className="flex items-center justify-end gap-2 px-2 pt-2 sm:px-3 sm:pt-3">
                              {actions}
                              {primary}
                            </div>
                            <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
                            {focused && panelAt && panel && createPortal(panel, panelAt)}
                          </>
                        )}
                      />
                    )}
                  </section>
                );
              })}
            </div>
            {failure && (
              <p role="alert" className="text-sm text-danger">
                {errorMessage(failure, t)}
              </p>
            )}
            <Transfers />
          </div>
          {asked && <ConflictDialog asked={asked} onClose={() => setAsked(null)} />}
          {[...new Set(panes.map((pane) => pane.source))].map((key) => (
            <Fragment key={key}>{sources.get(key)?.host}</Fragment>
          ))}
        </Frame>
      </Addressed>
    </DeskContext.Provider>
  );
}
