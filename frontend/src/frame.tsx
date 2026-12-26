import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { type UseQueryResult } from '@tanstack/react-query';
import {
  ArrowLeft,
  FolderTree as FilesIcon,
  Building2,
  ChevronRight,
  Folder,
  FolderInput,
  Folders,
  Globe,
  Info,
  Languages,
  LogOut,
  Menu as MenuIcon,
  Pencil,
  ServerCog,
  Settings,
  FolderKanban,
  MonitorCog,
  LayoutDashboard,
  StickyNote,
  SunMoon,
  Video,
  Trash2,
  Users,
  Vault,
  X,
  type LucideIcon,
  Star,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  Suspense,
  type ComponentType,
  type CSSProperties,
  type Dispatch,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, NavLink, useLocation, useNavigate } from 'react-router';
import { AboutDialog, VersionButton } from './about';
import { HelpButton } from './helpKey';
import { useHelpKey } from './helpOpen';
import { ApiError, patchJson } from './api';
import { dayOf, linkOf, nextOf, untilText, useNow, useWindow } from './calendarData';
import { useLogout, useSession, useVisitor } from './auth';
import { Brand, BrandIcon } from './Brand';
import { endDrag, refuseStrayFiles, startDrag, useDropTarget } from './drag';
import { LANGUAGE_NAMES, LANGUAGES, useI18n } from './i18n';
import type { MessageKey } from './i18n/hr';
import { Launches, LaunchesElsewhere } from './launch';
import { closeOpened, signInToSave } from './launchData';
import { useFollowed } from './followed';
import { useLive, waitingIn } from './live';
import { JoinLink } from './meeting';
import { MoveDialog, NameDialog } from './dialogs';
import { ActionsMenu, ContextMenuArea, MenuChoices, MenuItem, MenuSub } from './menu';
import { plainClick, useMenuPress } from './press';
import { useNoteShortcut } from './notesData';
import { initials } from './people';
import { CurrentPalette, ProvidePalette, type Palette } from './palette';
import { useKeeper } from './offline';
import { SearchBox, type PageFilter } from './searchParts';
import { VoiceButton } from './voice';
import { useGoToProjects } from './workspace';
import { useHasComputers } from './computers/data';
import { desktopPaths, useDesktop, useDesktopPins, WindowTabs } from './desktop';
import type { Tabs } from './filesPage';
import { MODULES, type Module } from './modules';
import { openLinks } from './linksWindow';
import { lazily } from './lazily';
import { PLACES } from './places';
import { FOLDERS, useWide, useWidth, WIDE, type Column } from './split';
import { Splitter } from './splitter';
import {
  choosePageTheme,
  chooseTheme,
  PAGE_THEMES,
  type Page,
  usePageTheme,
  THEMES,
  useTheme,
} from './theme';
import { Button, IconButton, Segmented } from './controls';
import { button, menu, menuItem, overlay, primaryButton, sideRow, TOUCH_SQUARE } from './styles';
import {
  covers,
  errorMessage,
  groupHref,
  nodeHref,
  useCompany,
  useFolder,
  useMove,
  useShared,
  useToTrash,
  type ListedNode,
  type MoveTo,
  type Role,
  ROOT_LABELS,
  type Root,
  type TreeNode,
  useBoards,
} from './tree';
import { Breadcrumbs, Failure } from './treeParts';
import { useTitle } from './title';
import { UploadContext, useUploading, useUploads, type Picked } from './upload';
import { useAccounts } from './mailData';

type Expansion = [Record<string, boolean>, Dispatch<SetStateAction<Record<string, boolean>>>];

/** The separator beside the side column, wherever that column stands. */
export const SIDE_SEPARATOR =
  'w-2 [&>span]:bg-line hover:[&>span]:bg-control active:[&>span]:bg-accent';
const PANEL: Column = { name: 'panel', initial: 320, min: 256, max: 640 };

const ExpansionContext = createContext<Expansion | null>(null);

function DropLink({
  to,
  end,
  current,
  folder,
  fixed,
  onNodes,
  onFiles,
  expanded,
  onClick,
  className = '',
  children,
}: DropInto & {
  to: string;
  end?: boolean;
  /** Whether the page shows this row, where its address alone does not say. */
  current?: boolean;
  /** Whether the rows below it show, where it has any. */
  expanded?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  className?: string;
  children: ReactNode;
}) {
  const drop = useDropTarget({ id: folder, onNodes, onFiles });
  const props = {
    ...drop.props,
    draggable: !!folder && !!onNodes && !fixed,
    onDragStart: folder ? (event: DragEvent) => startDrag(event, [folder]) : undefined,
    onDragEnd: endDrag,
    'aria-expanded': expanded,
    onClick,
    className: `${sideRow} ${className} ${drop.over ? 'outline-2 -outline-offset-2 outline-focus' : ''}`,
  };
  if (current === undefined) {
    return (
      <NavLink to={to} end={end} {...props}>
        {children}
      </NavLink>
    );
  }
  return (
    <Link to={to} aria-current={current ? 'page' : undefined} {...props}>
      {children}
    </Link>
  );
}

/** What puts the files dropped onto a folder into it, and shows the folder they go into. */
type UploadTo = (folder: string | null, href: string) => (picked: Promise<Picked[]>) => void;

function useUploadTo(): UploadTo {
  const uploads = useUploads();
  const navigate = useNavigate();
  return (folder, href) => (picked) => {
    uploads.start(picked, folder);
    void navigate(href);
  };
}

/** What a row of the tree takes when something is dropped onto it, and the node it drags. */
interface DropInto {
  folder?: string;
  /** A company folder, which stays where the administrator laid it out. */
  fixed?: boolean;
  onNodes?: (ids: string[]) => void;
  onFiles?: (picked: Promise<Picked[]>) => void;
}

export interface Rows<T> {
  rows: T[] | undefined;
  error: Error | null;
}

/** One kind of branch of the tree: the rows below a row, where each leads, what it takes and the
 * menu it opens. Every source draws through the same rows. */
export interface TreeSource<T> {
  /** The branches kept open because the page shows something in them, by key. */
  along: Set<string>;
  /** The rows below a row, read once it is opened. */
  useRows: (row: T, enabled: boolean) => Rows<T>;
  key: (row: T) => string;
  href: (row: T) => string;
  label: (row: T) => string;
  icon: (row: T) => LucideIcon;
  current?: (row: T) => boolean;
  /** A row with no page of its own, which a press opens and closes in place. */
  gathers?: (row: T) => boolean;
  drop?: (row: T) => DropInto;
  Menu?: ComponentType<{ row: T; along: Set<string>; children: ReactNode }>;
}

function TreeRows<T>({
  source,
  found,
  depth,
}: {
  source: TreeSource<T>;
  found: Rows<T>;
  depth: number;
}) {
  const { t } = useI18n();
  if (found.error) {
    return (
      <p style={{ paddingLeft: `${depth * 0.75}rem` }} className="px-2 py-1 text-sm text-danger">
        {errorMessage(found.error, t)}
      </p>
    );
  }
  return found.rows?.map((row) => (
    <TreeRow key={source.key(row)} source={source} row={row} depth={depth} />
  ));
}

/** A row of the tree, with the rows below it once it is opened: a press goes to what the row
 * leads to and opens it, a press on the row the page already shows closes or opens it in place.
 * A row known to hold none has nothing to open. */
export function TreeRow<T>({
  source,
  row,
  depth,
  count = 0,
}: {
  source: TreeSource<T>;
  row: T;
  depth: number;
  /** What waits in the row, counted at its end. */
  count?: number;
}) {
  const { formatNumber } = useI18n();
  const [open, setOpen] = useContext(ExpansionContext)!;
  const key = source.key(row);
  const expanded = open[key] ?? source.along.has(key);
  const found = source.useRows(row, expanded);
  const empty = found.rows?.length === 0;
  const pressed = (event: MouseEvent<HTMLAnchorElement>) => {
    if (empty || !plainClick(event)) return;
    const here =
      source.gathers?.(row) || event.currentTarget.getAttribute('aria-current') === 'page';
    if (here) event.preventDefault();
    setOpen((state) => ({ ...state, [key]: !here || !expanded }));
  };
  const press = useMenuPress();
  const { Menu } = source;
  const Icon = source.icon(row);
  const line = (
    <div
      {...(Menu ? press : {})}
      style={{ paddingLeft: `${depth * 0.75}rem` }}
      className={`flex items-center ${Menu ? 'select-none [-webkit-touch-callout:none]' : ''}`}
    >
      <DropLink
        to={source.href(row)}
        expanded={empty ? undefined : expanded}
        onClick={pressed}
        end
        current={source.current?.(row)}
        {...source.drop?.(row)}
        className="flex-1"
      >
        {/* oxlint-disable-next-line react/static-components -- every source's icon() returns a module-level lucide icon, none is made during render */}
        <Icon size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate">{source.label(row)}</span>
        {count > 0 && <span className="text-xs tabular-nums">{formatNumber(count)}</span>}
      </DropLink>
    </div>
  );
  return (
    <>
      {Menu ? (
        <Menu row={row} along={source.along}>
          {line}
        </Menu>
      ) : (
        line
      )}
      {expanded && <TreeRows source={source} found={found} depth={depth + 1} />}
    </>
  );
}

function foldersOf(listing: UseQueryResult<{ children: ListedNode[] }>): Rows<ListedNode> {
  return {
    rows: listing.data?.children.filter(
      (node) => node.kind === 'folder' && !node.notes && !node.links && !node.boards,
    ),
    error: listing.error,
  };
}

function useFolderRows(folder: ListedNode, enabled: boolean): Rows<ListedNode> {
  return foldersOf(useFolder(folder.id, { enabled }));
}

function FolderMenu({
  row: folder,
  along,
  away = '/documents',
  children,
}: {
  row: ListedNode;
  along: Set<string>;
  /** Where the page goes when the folder it shows leaves for the trash. */
  away?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const toTrash = useToTrash();
  const [renaming, setRenaming] = useState(false);
  const fixed = !covers(folder.role, 'edit') || folder.company;
  return (
    <>
      <ContextMenuArea
        items={
          <>
            <MenuItem
              icon={Pencil}
              label={t('tree.rename')}
              disabled={fixed}
              onSelect={() => setRenaming(true)}
            />
            <MenuItem
              icon={Trash2}
              label={t('tree.toTrash')}
              disabled={fixed || toTrash.isPending}
              onSelect={() =>
                toTrash.mutate([folder.id], {
                  onSuccess: () => {
                    if (along.has(folder.id)) void navigate(away);
                  },
                })
              }
            />
          </>
        }
      >
        {children}
      </ContextMenuArea>
      {renaming && (
        <NameDialog
          heading={t('tree.rename')}
          submitLabel={t('tree.save')}
          held={folder.title}
          onSubmit={(renamed) => patchJson(`/api/nodes/${folder.id}`, { title: renamed })}
          onDone={() => setRenaming(false)}
          onClose={() => setRenaming(false)}
        />
      )}
    </>
  );
}

/** Documents' folders, opened along the folders the page shows. */
function folderSource(
  path: TreeNode[],
  moveTo: MoveTo,
  uploadTo: UploadTo,
): TreeSource<ListedNode> {
  return {
    along: new Set(path.map((node) => node.id)),
    useRows: useFolderRows,
    key: (folder) => folder.id,
    href: nodeHref,
    label: (folder) => folder.title,
    icon: () => Folder,
    drop: (folder) => {
      const editable = covers(folder.role, 'edit');
      return {
        folder: folder.id,
        fixed: folder.company,
        onNodes: editable ? moveTo(folder.id) : undefined,
        onFiles: editable ? uploadTo(folder.id, nodeHref(folder)) : undefined,
      };
    },
    Menu: FolderMenu,
  };
}

function BoardGroupMenu(props: { row: ListedNode; along: Set<string>; children: ReactNode }) {
  if (props.row.boards) return props.children;
  return <FolderMenu {...props} away="/boards" />;
}

/** The user's folder of boards, whose folders are its groups (D47): the folders' tree, leading to
 * the page of boards and of each group, a board dropped onto a group filed in it. */
function boardSource(
  folders: TreeSource<ListedNode>,
  moveTo: MoveTo,
  title: string,
): TreeSource<ListedNode> {
  return {
    ...folders,
    href: (node) => (node.boards ? '/boards' : groupHref(node)),
    label: (node) => (node.boards ? title : node.title),
    icon: (node) => (node.boards ? LayoutDashboard : Folder),
    drop: (node) =>
      node.boards
        ? { onNodes: moveTo(node.id) }
        : { folder: node.id, fixed: true, onNodes: moveTo(node.id) },
    Menu: BoardGroupMenu,
  };
}

function BoardsBranch({ source }: { source: TreeSource<ListedNode> }) {
  const { t, formatNumber } = useI18n();
  const listing = useFolder(null);
  const written = useBoards().data?.written ?? 0;
  const place = listing.data?.children.find((node) => node.boards);
  const boardsShown = useLocation().pathname === '/boards';
  if (listing.isPending) return null;
  if (place) {
    const along = boardsShown ? new Set([...source.along, place.id]) : source.along;
    return <TreeRow source={{ ...source, along }} row={place} depth={0} count={written} />;
  }
  return (
    <NavLink to="/boards" end className={sideRow}>
      <LayoutDashboard size={16} aria-hidden className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate">{t('boards.title')}</span>
      {written > 0 && <span className="text-xs tabular-nums">{formatNumber(written)}</span>}
    </NavLink>
  );
}

/** My documents, Company and Shared: the roots of the documents' tree, each with its
 * folders below it. */
interface Place {
  place: Root;
}

type PlaceRow = Place | ListedNode;

const isPlace = (row: PlaceRow): row is Place => 'place' in row;

const PLACE_HREFS: Record<Root, string> = {
  mine: '/documents',
  company: '/company',
  shared: '/shared',
};

const PLACE_ICONS: Record<Root, LucideIcon> = { mine: Folders, company: Building2, shared: Users };

function usePlaceRows(row: PlaceRow, enabled: boolean): Rows<PlaceRow> {
  const place = isPlace(row) ? row.place : null;
  const folder = useFolder(isPlace(row) ? null : row.id, {
    enabled: enabled && (place === null || place === 'mine'),
  });
  const company = useCompany({ enabled: enabled && place === 'company' });
  const shared = useShared(false, { enabled: enabled && place === 'shared' });
  return foldersOf(place === 'company' ? company : place === 'shared' ? shared : folder);
}

function PlaceMenu({
  row,
  along,
  children,
}: {
  row: PlaceRow;
  along: Set<string>;
  children: ReactNode;
}) {
  if (isPlace(row)) return children;
  return (
    <FolderMenu row={row} along={along}>
      {children}
    </FolderMenu>
  );
}

/** The roots open along the page: the one the folder shown lies in, or the root shown itself. */
function placesAlong(
  along: Set<string>,
  path: TreeNode[],
  root: Root | undefined,
  pathname: string,
): Set<string> {
  const shown = new Set(along);
  const top = path[0];
  if (top && !top.notes && !top.links && !top.boards) shown.add(`place:${root ?? 'mine'}`);
  for (const [place, href] of Object.entries(PLACE_HREFS)) {
    if (pathname === href) shown.add(`place:${place}`);
  }
  return shown;
}

/** A root the page opened stays open after it, as one the user opened does: the folder a page
 * goes to is still loading when the page leaves the root, and the root's folders would blink. */
function useOpenedPlaces(along: Set<string>) {
  const [, setOpen] = useContext(ExpansionContext)!;
  const opened = [...along].filter((key) => key.startsWith('place:')).join(' ');
  useEffect(() => {
    if (!opened) return;
    setOpen((state) => {
      const fresh = opened.split(' ').filter((key) => state[key] === undefined);
      return fresh.length
        ? { ...state, ...Object.fromEntries(fresh.map((key) => [key, true])) }
        : state;
    });
  }, [opened, setOpen]);
}

function placeSource(
  folders: TreeSource<ListedNode>,
  along: Set<string>,
  moveTo: MoveTo,
  uploadTo: UploadTo,
  t: (key: MessageKey) => string,
): TreeSource<PlaceRow> {
  return {
    along,
    useRows: usePlaceRows,
    key: (row) => (isPlace(row) ? `place:${row.place}` : folders.key(row)),
    href: (row) => (isPlace(row) ? PLACE_HREFS[row.place] : folders.href(row)),
    label: (row) => (isPlace(row) ? t(ROOT_LABELS[row.place]) : folders.label(row)),
    icon: (row) => (isPlace(row) ? PLACE_ICONS[row.place] : Folder),
    drop: (row) => {
      if (!isPlace(row)) return folders.drop!(row);
      if (row.place !== 'mine') return {};
      return { onNodes: moveTo(null), onFiles: uploadTo(null, PLACE_HREFS.mine) };
    },
    Menu: PlaceMenu,
  };
}

function CompanyRoot({ source }: { source: TreeSource<PlaceRow> }) {
  if (!useCompany().data?.children.length) return null;
  return <TreeRow source={source} row={{ place: 'company' }} depth={0} />;
}

const COLLECTIONS: { to: string; end: boolean; icon: LucideIcon; label: MessageKey }[] = [
  { to: '/notes', end: true, icon: StickyNote, label: 'notes.title' },
  { to: '/links', end: true, icon: Globe, label: 'links.title' },
  { to: '/boards', end: true, icon: LayoutDashboard, label: 'boards.title' },
  { to: '/vault', end: false, icon: Vault, label: 'vault.title' },
];

const FilesGroups = lazily(() => import('./filesGroups'), 'FilesGroups');

const FAVOURITES = { to: '/favourites', icon: Star, label: 'favourites.title' } as const;
const COMPANY = { to: '/company', icon: Building2, label: 'tree.company' } as const;

const PHONE_PLACES: { to: string; icon: LucideIcon; label: MessageKey }[] = [
  { to: '/shared', icon: Users, label: 'tree.shared' },
  ...COLLECTIONS,
  { to: '/trash', icon: Trash2, label: 'trash.title' },
];

function FolderTree({
  path,
  root,
  moveTo,
  moving,
}: {
  path: TreeNode[];
  root?: Root;
  moveTo: MoveTo;
  moving: Error | null;
}) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const pins = useDesktopPins();
  const toTrash = useToTrash();
  const uploadTo = useUploadTo();
  const folders = folderSource(path, moveTo, uploadTo);
  const along = placesAlong(folders.along, path, root, pathname);
  useOpenedPlaces(along);
  const places = placeSource(folders, along, moveTo, uploadTo, t);
  const boards = boardSource(folders, moveTo, t('boards.title'));
  const failure = moving ?? toTrash.error;
  const failed = failure && <p className="px-2 text-sm text-danger">{errorMessage(failure, t)}</p>;
  if (useVisitor()) {
    return (
      <nav aria-label={t('frame.folders')} className="flex flex-col gap-0.5">
        <TreeRow source={places} row={{ place: 'shared' }} depth={0} />
        {failed}
      </nav>
    );
  }
  return (
    <nav aria-label={t('frame.folders')} className="flex flex-col gap-0.5">
      <NavLink to={FAVOURITES.to} end className={sideRow}>
        <Star size={16} aria-hidden className="shrink-0 text-muted" />
        {t(FAVOURITES.label)}
      </NavLink>
      <TreeRow source={places} row={{ place: 'mine' }} depth={0} />
      <CompanyRoot source={places} />
      <TreeRow source={places} row={{ place: 'shared' }} depth={0} />
      <Suspense fallback={null}>
        <FilesGroups />
      </Suspense>
      <div className="my-2 h-px bg-line" />
      {COLLECTIONS.filter(({ to }) => to !== '/links' || !pins.includes('links')).map(
        ({ to, end, icon: Icon, label }) =>
          to === '/boards' ? (
            <BoardsBranch key={to} source={boards} />
          ) : (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={sideRow}
              onClick={
                to === '/links' ? (event) => openLinks() && event.preventDefault() : undefined
              }
            >
              <Icon size={16} aria-hidden className="shrink-0 text-muted" />
              {t(label)}
            </NavLink>
          ),
      )}
      <div className="my-2 h-px bg-line" />
      <DropLink to="/trash" onNodes={(ids) => toTrash.mutate(ids)}>
        <Trash2 size={16} aria-hidden className="shrink-0 text-muted" />
        {t('trash.title')}
      </DropLink>
      {failed}
    </nav>
  );
}

/** The places on a phone's page of documents, where the column they stand in is out of sight. */
export function PhonePlaces() {
  const { t } = useI18n();
  const company = Boolean(useCompany().data?.children.length);
  const written = useBoards().data?.written ?? 0;
  const [shared, ...rest] = PHONE_PLACES;
  const places = [FAVOURITES, ...(company ? [COMPANY] : []), shared, ...rest];
  return (
    <nav aria-label={t('frame.places')} className="grid grid-cols-3 gap-2 md:hidden">
      {places.map(({ to, icon: Icon, label }) => (
        <Link key={to} to={to} className={`${button} min-w-0 flex-col justify-center`}>
          <span className="relative">
            <Icon size={20} aria-hidden className="shrink-0 text-muted" />
            {to === '/boards' && <CountBadge count={written} label="boards.written" />}
          </span>
          <span className="max-w-full truncate">{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}

/** The theme of a page that opens in a window of its own: Ponistra's, or light or dark. */
function PageThemeMenu({ page, icon }: { page: Page; icon: LucideIcon }) {
  const { t } = useI18n();
  const theme = usePageTheme(page);
  return (
    <MenuSub icon={icon} label={t(`frame.theme.${page}`)}>
      <MenuChoices
        value={theme}
        choices={PAGE_THEMES.map((value) => ({ value, label: t(`frame.theme.${value}`) }))}
        onChange={(value) => choosePageTheme(page, value)}
      />
    </MenuSub>
  );
}

/** The rail's modules as a menu behind the mark, where a window a file is read alone in has no
    rail; each leads to the main window. */
function ModulesMenu() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const owner = Boolean(useSession().data?.user?.workspace);
  const goToProjects = useGoToProjects();
  const computers = useHasComputers();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={t('rail.label')} className="shrink-0 rounded-lg">
          <BrandIcon />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menu}>
          {MODULES.map(({ id, icon: Icon, to }) => (
            <DropdownMenu.Item key={id} className={menuItem} onSelect={() => navigate(to)}>
              <Icon size={16} aria-hidden className="text-muted" />
              {t(`rail.${id}`)}
            </DropdownMenu.Item>
          ))}
          {owner && (
            <DropdownMenu.Item className={menuItem} onSelect={goToProjects}>
              <FolderKanban size={16} aria-hidden className="text-muted" />
              {t('rail.projects')}
            </DropdownMenu.Item>
          )}
          {computers && (
            <DropdownMenu.Item className={menuItem} onSelect={() => navigate('/computers')}>
              <MonitorCog size={16} aria-hidden className="text-muted" />
              {t('rail.computers')}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu() {
  const { language, setLanguage, t } = useI18n();
  const theme = useTheme();
  const navigate = useNavigate();
  const user = useSession().data?.user;
  const logout = useLogout();
  const [about, setAbout] = useState(false);
  if (!user) return null;
  const name = user.name || t('log.outsider');

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`${t('frame.account')} ${initials(name)}`}
          className={`${TOUCH_SQUARE} flex shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-on-accent`}
        >
          {initials(name)}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={menu}>
          <DropdownMenu.Label className="max-w-64 truncate px-3 py-1.5 text-sm font-semibold">
            {name}
          </DropdownMenu.Label>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <MenuSub icon={Languages} label={t('frame.language')}>
            <MenuChoices
              value={language}
              choices={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
              onChange={setLanguage}
            />
          </MenuSub>
          <MenuSub icon={SunMoon} label={t('frame.theme')}>
            <MenuChoices
              value={theme}
              choices={THEMES.map((value) => ({ value, label: t(`frame.theme.${value}`) }))}
              onChange={chooseTheme}
            />
          </MenuSub>
          {user.workspace && <PageThemeMenu page="projects" icon={FolderKanban} />}
          <PageThemeMenu page="meetings" icon={Video} />
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          {!user.visitor && (
            <DropdownMenu.Item className={menuItem} onSelect={() => navigate('/settings')}>
              <Settings size={16} aria-hidden className="text-muted" />
              {t('settings.title')}
            </DropdownMenu.Item>
          )}
          {user.is_admin && (
            <DropdownMenu.Item className={menuItem} onSelect={() => navigate('/admin')}>
              <ServerCog size={16} aria-hidden className="text-muted" />
              {t('admin.title')}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item className={menuItem} onSelect={() => logout.mutate()}>
            <LogOut size={16} aria-hidden className="text-muted" />
            {t('auth.signOut')}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={menuItem} onSelect={() => setAbout(true)}>
            <Info size={16} aria-hidden className="text-muted" />
            {t('about.title')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
      {about && <AboutDialog onClose={() => setAbout(false)} />}
    </DropdownMenu.Root>
  );
}

function Drawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-2 overflow-y-auto border-r border-line bg-panel p-2 text-ink"
        >
          <Dialog.Title className="px-2 py-1 font-semibold">Ponistra</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Panel({
  title,
  column = PANEL,
  onClose,
  children,
}: {
  title: string;
  column?: Column;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [width, setWidth] = useWidth(column);
  return (
    <>
      <Splitter
        column={column}
        width={width}
        onWidth={setWidth}
        from="right"
        className="hidden w-2 md:flex"
      />
      <aside
        aria-label={title}
        style={{ '--panel': `${width}px` } as CSSProperties}
        className="fixed inset-0 z-30 flex flex-col bg-panel md:static md:z-auto md:w-(--panel) md:max-w-[50%] md:shrink-0 md:overflow-hidden md:rounded-2xl md:bg-surface md:shadow-sm"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
          <h2 className="flex-1 font-semibold">{title}</h2>
          <IconButton label={t('frame.close')} onClick={onClose}>
            <X size={16} />
          </IconButton>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">{children}</div>
      </aside>
    </>
  );
}

export function Lobby({ children }: { children: ReactNode }) {
  const { language, setLanguage, t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col items-center gap-6 bg-surface px-4 py-12 text-ink">
      <h1>
        <Brand />
      </h1>
      {children}
      <Segmented
        label={t('frame.language')}
        value={language}
        options={LANGUAGES.map((code) => [code, code.toUpperCase()] as const)}
        onChange={setLanguage}
      />
    </div>
  );
}

export function Loading() {
  const { t } = useI18n();
  return <p className="text-muted">{t('tree.loading')}</p>;
}

export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) {
    return (
      <Frame>
        <Loading />
      </Frame>
    );
  }
  if (query.isError) {
    return (
      <Frame>
        <Failure error={query.error} />
      </Frame>
    );
  }
  return children(query.data);
}

/** A page is found by the id in its address; any other part that has gone stale is put right,
 * once the page shows what the address names (`href` null until then). */
export function Addressed({ href, children }: { href: string | null; children: ReactNode }) {
  const { pathname, search } = useLocation();
  // The page stays mounted while its address is put right: a rename seen live before its own
  // answer would otherwise mount the page anew and lose what its open dialog waits for.
  return (
    <>
      {children}
      {href !== null && pathname !== href && <Navigate to={`${href}${search}`} replace />}
    </>
  );
}

export function Missing() {
  const { pathname } = useLocation();
  return (
    <Frame>
      <Failure error={new ApiError(pathname, 404, undefined)} />
    </Frame>
  );
}

interface Chrome {
  filter?: PageFilter;
  searchable: boolean;
  /** Whether the page's own side column, a document's tabs and headings, has moved the folders
      of the documents into the drawer. A module's own panel, as Mail's, takes their place. */
  sided: boolean;
  /** Whether the drawer holds anything: the page's own side column or the folders of the documents. */
  drawn: boolean;
  here: Pick<TreeNode, 'id' | 'title'> | undefined;
}

interface Slots {
  crumbs: HTMLElement | null;
  /** Whether the page's path stands whole in a row of its own, below the header's controls. */
  below: boolean;
  actions: HTMLElement | null;
  side: HTMLElement | null;
  panel: HTMLElement | null;
  drawer: HTMLElement | null;
  report: (chrome: Chrome) => void;
  /** A window a file opened from the computer is read in, without the app's rail and folders. */
  alone: boolean;
}

const SlotsContext = createContext<Slots | null>(null);

/**
 * Whether the path is wider than the room beside the header's other controls, on a wide
 * screen; it then stands whole in a row of its own below them. Its width is taken from an
 * untruncated copy, and the room is counted from the other controls rather than read off the
 * path's own box, which changes with the answer, so the path does not jump between the two.
 */
function useOverflowing(
  head: HTMLElement | null,
  beside: HTMLElement | null,
  under: HTMLElement | null,
): boolean {
  const [overflowing, setOverflowing] = useState(false);
  useLayoutEffect(() => {
    if (!head || !beside || !under) return;
    const wide = window.matchMedia(WIDE);
    const measure = () => {
      const trail = beside.firstElementChild ?? under.firstElementChild;
      if (!wide.matches || !(trail instanceof HTMLElement)) return setOverflowing(false);
      const copy = trail.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.style.cssText = 'position:absolute;visibility:hidden;width:max-content;flex-wrap:nowrap';
      head.append(copy);
      const natural = copy.offsetWidth;
      copy.remove();
      changes.takeRecords();
      const style = getComputedStyle(head);
      const gap = parseFloat(style.columnGap) || 0;
      let room = head.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      for (const child of head.children)
        if (child !== beside && child instanceof HTMLElement && child.offsetWidth > 0)
          room -= child.offsetWidth + gap;
      setOverflowing(natural > room);
    };
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      sizes.observe(head);
      for (const child of head.children) sizes.observe(child);
      measure();
    };
    const changes = new MutationObserver(watch);
    const seen = { childList: true, subtree: true, characterData: true };
    changes.observe(head, seen);
    changes.observe(under, seen);
    wide.addEventListener('change', measure);
    watch();
    return () => {
      wide.removeEventListener('change', measure);
      changes.disconnect();
      sizes.disconnect();
    };
  }, [head, beside, under]);
  return overflowing;
}

function same(a: Chrome, b: Chrome): boolean {
  return (
    a.filter?.[0] === b.filter?.[0] &&
    a.filter?.[1] === b.filter?.[1] &&
    a.searchable === b.searchable &&
    a.sided === b.sided &&
    a.drawn === b.drawn &&
    a.here?.id === b.here?.id &&
    a.here?.title === b.here?.title
  );
}

/** The settings of the installation keep their addresses; the settings column lists them. */
const INSTALLATION_PATHS = [
  '/admin',
  '/users',
  '/resources',
  '/workdays',
  '/meetings',
  '/ai',
  '/providers',
  '/applications',
  '/retention',
  '/journal',
  '/health',
];

function moduleAt(pathname: string): Module | null {
  if (pathname === '/' || pathname === '/tasks') return 'today';
  if (pathname === '/calendar' || pathname.startsWith('/calendar/')) return 'calendar';
  if (pathname === '/mail' || pathname.startsWith('/mail/')) return 'mail';
  if (pathname === '/chat' || pathname.startsWith('/chat/')) return 'chat';
  if (pathname === '/contacts' || pathname.startsWith('/contacts/')) return 'chat';
  if (pathname === '/settings' || pathname.startsWith('/settings/')) return null;
  if (pathname === '/help' || pathname.startsWith('/help/')) return null;
  if (pathname === '/workspace') return null;
  if (pathname === '/computers' || pathname.startsWith('/computers/')) return null;
  if (pathname === '/files' || pathname.startsWith('/files/')) return 'files';
  return INSTALLATION_PATHS.includes(pathname) ? null : 'files';
}

/** The module a place within it goes up to, as Contacts to Chat; none for a module's own pages. */
function upOf(pathname: string): Module | null {
  const within = PLACES.some(
    (place) =>
      !MODULES.some((module) => module.id === place.id) &&
      (pathname === place.to || pathname.startsWith(`${place.to}/`)),
  );
  return within ? moduleAt(pathname) : null;
}

const railItem =
  'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs text-muted md:w-[84px] md:flex-none md:px-0.5';

/** What waits, counted at the corner of an icon. */
function CountBadge({ count, label }: { count: number; label: MessageKey }) {
  const { t, formatNumber } = useI18n();
  if (count <= 0) return null;
  return (
    <span
      aria-label={t(label)}
      className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-xs font-semibold leading-4 text-on-accent tabular-nums"
    >
      {formatNumber(count)}
    </span>
  );
}

function RailItem({
  to,
  icon: Icon,
  label,
  current,
  count,
  className,
  onClick,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  current: boolean;
  count?: [number, MessageKey];
  className: string;
  onClick?: (event: MouseEvent) => void;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      className={`ponistra-destination ${railItem} ${className}`}
      title={label}
    >
      <span className="relative">
        <Icon size={20} aria-hidden />
        {count && <CountBadge count={count[0]} label={count[1]} />}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}

/** What waits: new mail in the accounts' inboxes and the others' messages in the conversations,
    known once both have come. */
function useWaiting() {
  const accounts = useAccounts();
  const live = useLive();
  return {
    mail: accounts.data?.accounts.reduce((sum, account) => sum + account.unseen, 0) ?? 0,
    chat: live.conversations.reduce((sum, each) => sum + waitingIn(each), 0),
    known: Boolean(accounts.data) && live.at > 0,
  };
}

/** All that waits unread, counted on the installed app's icon; while the app is closed the
    service worker counts it from what is pushed. */
function useAppBadge() {
  const { mail, chat, known } = useWaiting();
  const total = mail + chat;
  useEffect(() => {
    if (!known || !('setAppBadge' in navigator)) return;
    void (total > 0 ? navigator.setAppBadge(total) : navigator.clearAppBadge());
  }, [known, total]);
}

/** The suite's modules: a column at the left, a bar of their groups along the bottom of a phone.
    A group leads back to the module of it last open. */
function Rail({ className }: { className: string }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const here = moduleAt(pathname);
  const pins = useDesktopPins();
  const { mail, chat } = useWaiting();
  const owner = Boolean(useSession().data?.user?.workspace);
  const goToProjects = useGoToProjects();
  const computers = useHasComputers();
  const counts: Partial<Record<Module, [number, MessageKey]>> = {
    mail: [mail, 'mail.waiting'],
    chat: [chat, 'chat.unread'],
  };
  return (
    <nav
      aria-label={t('rail.label')}
      className={`ponistra-rail shrink-0 justify-around border-t border-line p-1 md:w-[96px] md:gap-1 md:flex-col md:items-center md:justify-start md:border-t-0 md:px-0 md:pt-0 md:pb-3 ${className}`}
    >
      <NavLink
        to="/"
        title={t('rail.today')}
        className="relative mb-3 hidden h-12 shrink-0 items-center justify-center self-stretch md:flex"
      >
        <BrandIcon />
      </NavLink>
      {MODULES.filter(({ id }) => id === 'today' || !pins.includes(id)).map(({ id, icon, to }) => (
        <RailItem
          key={id}
          to={to}
          icon={icon}
          label={t(`rail.${id}`)}
          current={id === here}
          count={counts[id]}
          className={id === 'calendar' ? 'hidden md:flex' : 'flex'}
        />
      ))}
      {owner && !pins.includes('projects') && (
        <RailItem
          to="/workspace"
          icon={FolderKanban}
          label={t('rail.projects')}
          current={pathname === '/workspace'}
          className="flex"
          onClick={(event) => {
            event.preventDefault();
            goToProjects();
          }}
        />
      )}
      {computers && !pins.includes('computers') && (
        <RailItem
          to="/computers"
          icon={MonitorCog}
          label={t('rail.computers')}
          current={pathname === '/computers' || pathname.startsWith('/computers/')}
          className="flex"
        />
      )}
      <div className="mt-auto hidden flex-col items-center gap-2 md:flex">
        <NextUp />
      </div>
    </nav>
  );
}

/** The next meeting, in sight at the foot of the rail with its link (D17). */
function NextUp() {
  const { t, language, formatTime } = useI18n();
  const now = useNow();
  const today = dayOf(now);
  const shown = useWindow(today, today);
  const next = shown.data ? nextOf(shown.data.events, now) : undefined;
  if (!next) return null;
  const link = linkOf(next);
  const started = new Date(next.start).getTime() <= now.getTime();
  return (
    <div className="flex w-[76px] flex-col items-center gap-1 rounded-xl bg-raised p-2 text-center text-xs">
      <Link
        to={`/calendar/day/${today}`}
        title={next.summary}
        className="flex w-full flex-col items-center rounded hover:bg-hover"
      >
        <span className="text-muted">{t('today.next')}</span>
        <span className="font-semibold">{formatTime(new Date(next.start))}</span>
        <span className="w-full truncate text-muted">
          {started ? t('today.now') : untilText(language, next.start, now)}
        </span>
      </Link>
      {link && (
        <JoinLink link={link} compact className={`${primaryButton} w-full justify-center px-0`} />
      )}
    </div>
  );
}

/** What only a member of the installation is watched for: the note's key and what waits unread. */
function Member() {
  useNoteShortcut();
  useAppBadge();
  return null;
}

function PaletteProvider({ children }: { children: ReactNode }) {
  const [palette, setPalette] = useState<Palette | null>(null);
  const provide = useCallback((next: Palette | null) => setPalette(() => next), []);
  return (
    <ProvidePalette value={provide}>
      <CurrentPalette value={palette}>{children}</CurrentPalette>
    </ProvidePalette>
  );
}

function UploadProvider({ children }: { children: ReactNode }) {
  return <UploadContext value={useUploading()}>{children}</UploadContext>;
}

function DesktopTabs({ children }: { children: ReactNode }) {
  const tabs = useState<Tabs>({ tabs: [], current: 0 });
  return <WindowTabs value={tabs}>{children}</WindowTabs>;
}

/** The header, folder column and drawer every page shares. They stay mounted while pages come
    and go, so what is typed into the search box survives a page that is still loading. The page
    itself never scrolls, only the panes in it: an absolute element deep in a scrolled list, whose
    pane is not positioned, is placed against the shell and clipped there instead of lengthening
    the page. */
export function Shell({ children, alone = false }: { children: ReactNode; alone?: boolean }) {
  const { t } = useI18n();
  const visitor = useVisitor();
  const wide = useWide();
  useHelpKey();
  useFollowed();
  useKeeper();
  const { key, pathname } = useLocation();
  const desktop = useDesktop();
  const focused = !visitor && desktop && desktop !== 'main' ? desktop : null;
  const columnless = focused === 'links';
  const home = focused ? desktopPaths[focused] : '/';
  const activeModule = MODULES.find(({ id }) => id === focused);
  const WindowIcon =
    focused === 'links'
      ? Globe
      : focused === 'projects'
        ? FolderKanban
        : focused === 'computers'
          ? MonitorCog
          : (activeModule?.icon ?? FilesIcon);
  const windowTitle = t(
    focused === 'links' ? 'links.title' : focused ? `rail.${focused}` : 'rail.today',
  );
  const navigate = useNavigate();
  const userId = useSession().data?.user?.id;

  const expansion = useState<Record<string, boolean>>({});
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const [chrome, setChrome] = useState<Chrome>({
    searchable: true,
    sided: false,
    drawn: true,
    here: undefined,
  });
  const [head, setHead] = useState<HTMLElement | null>(null);
  const [beside, setBeside] = useState<HTMLElement | null>(null);
  const [under, setUnder] = useState<HTMLElement | null>(null);
  const whole = useOverflowing(head, beside, under);
  const crumbs = whole || !wide ? under : beside;
  const below = crumbs === under;
  const [results, setResults] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [side, setSide] = useState<HTMLElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [drawer, setDrawer] = useState<HTMLElement | null>(null);
  const [folders, setFolders, foldersStyle] = useWidth(FOLDERS);
  const report = useCallback(
    (next: Chrome) => setChrome((now) => (same(now, next) ? now : next)),
    [],
  );
  const slots = useMemo(
    () => ({ crumbs, below, actions, side, panel, drawer, report, alone }),
    [crumbs, below, actions, side, panel, drawer, report, alone],
  );

  const controls = (
    <div
      ref={setActions}
      className="flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden @max-[32rem]/toolbar:gap-1"
    />
  );
  const lower = (
    <div className="flex items-center gap-2 px-3 has-[>:not(:empty)]:pb-2">
      <div ref={setUnder} className="min-w-0 flex-1 empty:hidden" />
      {!wide && controls}
    </div>
  );
  if (alone) {
    return (
      <ExpansionContext value={expansion}>
        <PaletteProvider>
          <UploadProvider>
            {!visitor && <LaunchesElsewhere />}
            {!visitor && <Member />}
            <SlotsContext value={slots}>
              <div
                onDragOver={refuseStrayFiles}
                className="relative flex h-dvh flex-col overflow-clip bg-panel text-ink"
              >
                <div className="@container/toolbar shrink-0 border-b border-line md:border-b-0">
                  <header
                    ref={setHead}
                    className="relative flex items-center gap-2 px-2 @max-[32rem]/toolbar:gap-1"
                  >
                    {visitor ? <BrandIcon /> : <ModulesMenu />}
                    {chrome.drawn && (
                      <IconButton
                        label={t('frame.folders')}
                        onClick={() => setDrawerAt(key)}
                        className="md:hidden"
                      >
                        <MenuIcon size={18} />
                      </IconButton>
                    )}
                    <div ref={setBeside} className="ponistra-crumbs h-12 min-w-0 flex-1" />
                    {wide && controls}
                    <HelpButton />
                    <UserMenu />
                    <IconButton
                      label={t('device.close')}
                      onClick={visitor ? () => void closeOpened() : () => window.close()}
                      className="shrink-0"
                    >
                      <X size={18} aria-hidden />
                    </IconButton>
                  </header>
                  {lower}
                </div>
                <div className="flex min-h-0 flex-1">
                  <div
                    style={foldersStyle}
                    className="hidden w-(--folders) max-w-[30%] shrink-0 flex-col md:flex"
                  >
                    <div ref={setSide} className="min-h-0 flex-1 overflow-y-auto px-2 pt-4 pb-2" />
                  </div>
                  <Splitter
                    column={FOLDERS}
                    width={folders}
                    onWidth={setFolders}
                    className={`hidden md:flex ${SIDE_SEPARATOR}`}
                  />
                  <div className="flex min-h-0 min-w-0 flex-1 md:pr-2 md:pb-2">
                    <main className="min-w-0 flex-1 overflow-y-auto bg-surface p-4 md:rounded-2xl md:shadow-sm">
                      {children}
                    </main>
                    <div ref={setPanel} className="contents" />
                  </div>
                </div>
                <Drawer open={drawerAt === key} onClose={() => setDrawerAt(null)}>
                  <div ref={setDrawer} className="contents" />
                </Drawer>
              </div>
            </SlotsContext>
          </UploadProvider>
        </PaletteProvider>
      </ExpansionContext>
    );
  }

  return (
    <ExpansionContext value={expansion}>
      <PaletteProvider>
        <UploadProvider>
          {!visitor && <Launches />}
          {!visitor && <Member />}
          <SlotsContext value={slots}>
            <div
              onDragOver={refuseStrayFiles}
              className="ponistra-shell relative flex h-dvh flex-col overflow-clip bg-panel text-ink md:flex-row"
            >
              {!visitor && !focused && (
                <Rail
                  className={`order-last md:order-first md:flex ${chrome.sided ? 'hidden' : 'flex'}`}
                />
              )}
              {!columnless && (
                <div
                  style={foldersStyle}
                  className="hidden w-(--folders) max-w-[30%] shrink-0 flex-col md:flex"
                >
                  {focused ? (
                    <Link
                      to={home}
                      className="flex h-12 shrink-0 items-center gap-2 px-4 font-semibold hover:bg-hover"
                    >
                      <WindowIcon size={18} aria-hidden className="text-accent" />
                      {windowTitle}
                    </Link>
                  ) : (
                    <div className="ponistra-wordmark flex h-12 min-w-0 shrink-0 items-center px-4">
                      <span className="truncate text-lg font-semibold tracking-tight">
                        Ponistra
                      </span>
                    </div>
                  )}
                  <div ref={setSide} className="min-h-0 flex-1 overflow-y-auto px-2 pt-4 pb-2" />
                  <div className="shrink-0 px-4 pb-3">
                    <VersionButton />
                  </div>
                </div>
              )}
              {!columnless && (
                <Splitter
                  column={FOLDERS}
                  width={folders}
                  onWidth={setFolders}
                  className={`hidden md:flex ${SIDE_SEPARATOR}`}
                />
              )}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <div className="@container/toolbar shrink-0 border-b border-line md:border-b-0">
                  <header
                    ref={setHead}
                    className="relative flex items-center gap-2 px-2 @max-[32rem]/toolbar:gap-1"
                  >
                    {desktop &&
                      !visitor &&
                      (focused ? pathname !== home : moduleAt(pathname) === 'files') && (
                        <IconButton
                          label={t('frame.back')}
                          onClick={() => {
                            if (
                              history.state?.idx ||
                              (history.state?.idx == null && key !== 'default')
                            )
                              void navigate(-1);
                            else void navigate(home, { replace: true });
                          }}
                        >
                          <ArrowLeft size={18} aria-hidden />
                        </IconButton>
                      )}
                    <NavLink
                      to={home}
                      title={windowTitle}
                      className={`${TOUCH_SQUARE} grid shrink-0 place-items-center rounded-lg md:hidden`}
                    >
                      {focused ? (
                        <WindowIcon size={18} aria-hidden className="text-accent" />
                      ) : (
                        <BrandIcon />
                      )}
                    </NavLink>
                    {chrome.drawn && (
                      <IconButton
                        label={t('frame.folders')}
                        onClick={() => setDrawerAt(key)}
                        className={chrome.sided ? undefined : 'md:hidden'}
                      >
                        <MenuIcon size={18} />
                      </IconButton>
                    )}
                    <div ref={setBeside} className="ponistra-crumbs h-12 min-w-0 flex-1" />
                    {wide && controls}
                    {chrome.searchable && !visitor && (
                      <SearchBox results={results} filter={chrome.filter} here={chrome.here} />
                    )}
                    {!visitor && !focused && <VoiceButton />}
                    <HelpButton />
                    <UserMenu />
                  </header>
                  {lower}
                </div>
                <div className="flex min-h-0 flex-1 md:pr-2 md:pb-2">
                  <main className="ponistra-pane min-w-0 flex-1 overflow-y-auto bg-surface p-4 md:rounded-2xl md:shadow-sm">
                    {desktop && !visitor ? (
                      <DesktopTabs key={userId}>{children}</DesktopTabs>
                    ) : (
                      children
                    )}
                  </main>
                  <div ref={setPanel} className="contents" />
                </div>
                <div ref={setResults} className="shrink-0 empty:hidden" />
              </div>
              <Drawer open={drawerAt === key} onClose={() => setDrawerAt(null)}>
                <div ref={setDrawer} className="contents" />
              </Drawer>
            </div>
          </SlotsContext>
        </UploadProvider>
      </PaletteProvider>
    </ExpansionContext>
  );
}

/** The one button a page leads with, at the right of its header beside the account on every
    page: what the page makes. Its label stays for a screen reader on a phone. */
export function PrimaryAction({
  icon: Icon,
  label,
  onClick,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button onClick={onClick} disabled={disabled} tone="primary">
      <Icon size={16} aria-hidden />
      <span className="sr-only @min-[32rem]/toolbar:not-sr-only">{label}</span>
    </Button>
  );
}

/** What saves a document or file opened from the computer into a folder, the one thing saving
 * means for it: its content is kept as it changes. */
export function SaveInto({ node, role }: { node: TreeNode; role: Role }) {
  const { t } = useI18n();
  const visitor = useVisitor();
  const [choosing, setChoosing] = useState(false);
  if (!node.unplaced) return null;
  return (
    <>
      <PrimaryAction
        icon={FolderInput}
        label={t('tree.saveInto')}
        disabled={!visitor && !covers(role, 'own')}
        onClick={() => (visitor ? void signInToSave() : setChoosing(true))}
      />
      {choosing && <MoveDialog nodes={[{ ...node, role }]} onClose={() => setChoosing(false)} />}
    </>
  );
}

/** A page's part of the shell: its title or path, actions, side column and panel. The header
    reads the same on every page: the page's other buttons, then its primary action, then its
    menu of the rest, then the account. */
export function Frame({
  path,
  root,
  after,
  menu,
  title,
  actions,
  primary,
  more,
  side,
  panel,
  filter,
  searchable = true,
  folders = true,
  children,
}: {
  path?: TreeNode[];
  root?: Root;
  after?: { title: string; href?: string }[];
  menu?: ReactNode;
  title?: string;
  actions?: ReactNode;
  primary?: ReactNode;
  /** The items of the page's menu of further actions. */
  more?: ReactNode;
  side?: ReactNode;
  panel?: ReactNode;
  filter?: PageFilter;
  searchable?: boolean;
  /** Whether the folders of the documents are at hand: in the side column, or the drawer. */
  folders?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const slots = useContext(SlotsContext)!;
  const { report } = slots;
  const up = upOf(useLocation().pathname);
  const wide = useWide();
  const sided = Boolean(side) && folders;
  const drawn = Boolean(side) || (folders && !slots.alone);
  const here = path?.findLast((node) => node.kind === 'folder');
  useLayoutEffect(
    () => report({ filter, searchable, sided, drawn, here }),
    [report, filter, searchable, sided, drawn, here],
  );
  const name = title ?? path?.at(-1)?.title;
  useTitle(name);

  const move = useMove();
  const moveTo: MoveTo = (parent) => (ids) => move.mutate({ ids, parent });
  const tree = folders && !slots.alone && (
    <FolderTree path={path ?? []} root={root} moveTo={moveTo} moving={move.error} />
  );
  const trail = (compact: boolean) =>
    title ? (
      <div
        className={`flex min-w-0 items-center gap-1 ${compact ? '-m-1 overflow-hidden p-1 whitespace-nowrap' : 'flex-wrap'}`}
      >
        {up && (
          <>
            <Link
              to={MODULES.find((module) => module.id === up)!.to}
              title={t(`rail.${up}`)}
              className={`py-2 text-muted hover:text-ink sm:py-1 ${compact ? 'hidden min-w-10 shrink-100 truncate sm:inline' : ''}`}
            >
              {t(`rail.${up}`)}
            </Link>
            <ChevronRight
              size={14}
              aria-hidden
              className={`shrink-0 text-muted ${compact ? 'hidden sm:block' : ''}`}
            />
          </>
        )}
        <h1 className={`font-semibold ${compact ? 'truncate' : 'min-w-0 break-words'}`}>{title}</h1>
      </div>
    ) : (
      path && (
        <Breadcrumbs
          compact={compact}
          alone={(wide && folders && !side) || slots.alone}
          path={path}
          root={root}
          after={after}
          menu={menu}
          moveTo={moveTo}
        />
      )
    );
  const into = (slot: HTMLElement | null, content: ReactNode) =>
    slot && createPortal(content, slot);
  return (
    <>
      {into(slots.crumbs, trail(!slots.below))}
      {into(
        slots.actions,
        <>
          {actions}
          {primary}
          {more && <ActionsMenu>{more}</ActionsMenu>}
        </>,
      )}
      {into(slots.side, side ?? tree)}
      {into(slots.panel, panel)}
      {into(
        slots.drawer,
        <>
          {side && (
            <div className={`md:hidden ${tree ? 'border-b border-line pb-2' : ''}`}>{side}</div>
          )}
          {tree}
        </>,
      )}
      {children}
    </>
  );
}
