import { FileArchive, FileAudio, FileCode, FilePlay, type LucideIcon } from 'lucide-react';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useDropTarget } from './drag';
import { useI18n } from './i18n';
import { Menu } from './menu';
import { Crumb, Crumbs, TextLink } from './controls';
import { TOUCH } from './styles';
import {
  COMPANY,
  KIND_ICONS,
  kindLabel,
  kindOf,
  errorMessage,
  leaves,
  nodeHref,
  ROOT_CRUMBS,
  ROOT_LABELS,
  SHARED,
  stepTitle,
  type MoveTo,
  type Root,
  type ShownKind,
  type TreeNode,
} from './tree';

/** The router's link, or for a link's page an anchor that opens it in a tab of its own. */
export function PlaceLink({ to, ...props }: ComponentProps<typeof Link> & { to: string }) {
  if (!leaves(to)) return <Link to={to} {...props} />;
  const { replace: _replace, state: _state, ...anchor } = props;
  return <a href={to} target="_blank" rel="noopener noreferrer" {...anchor} />;
}

/** A node reached at a route not of its kind goes where it opens; a link's page replaces the
 * tab, as an address typed would. */
export function Elsewhere({ node }: { node: Pick<TreeNode, 'id' | 'kind' | 'title' | 'href'> }) {
  const href = nodeHref(node);
  useEffect(() => {
    if (leaves(href)) window.location.replace(href);
  }, [href]);
  return leaves(href) ? null : <Navigate to={href} replace />;
}

/** The look of a file PONISTRA only keeps, by the kind its extension names. */
const EXTENSION_KINDS: [LucideIcon, string[]][] = [
  [FilePlay, ['mp4', 'm4v', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'mpg', 'mpeg']],
  [FileAudio, ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'wma', 'pcm']],
  [FileArchive, ['zip', 'gz', 'tgz', 'tar', 'bz2', 'xz', '7z', 'rar', 'apk', 'jar', 'iso']],
  [
    FileCode,
    [
      'json',
      'xml',
      'yml',
      'yaml',
      'toml',
      'ini',
      'sh',
      'ps1',
      'bat',
      'py',
      'js',
      'ts',
      'sql',
      'html',
      'css',
      'md',
    ],
  ],
];

const EXTENSION_ICONS: Record<string, LucideIcon> = Object.fromEntries(
  EXTENSION_KINDS.flatMap(([icon, names]) => names.map((name) => [name, icon])),
);

export function KindIcon({
  kind,
  extension,
  decorative,
  size = 18,
}: {
  kind: ShownKind;
  extension?: string | null;
  decorative?: boolean;
  size?: number;
}) {
  const { t } = useI18n();
  const Icon =
    ((kind === 'other' || kind === 'text') && EXTENSION_ICONS[extension ?? '']) || KIND_ICONS[kind];
  const label = decorative
    ? { 'aria-hidden': true }
    : { role: 'img', 'aria-label': kindLabel(kind, extension, t) };
  return <Icon size={size} className="shrink-0 text-muted" {...label} />;
}

/** A node's look in a list: a link by its site's icon once its page is read, any other by its
 * kind. */
export function NodeIcon({
  node,
  decorative,
  size = 18,
}: {
  node: Pick<TreeNode, 'id' | 'kind' | 'media_type' | 'holds' | 'extension' | 'picture'>;
  decorative?: boolean;
  size?: number;
}) {
  const { t } = useI18n();
  const [missing, setMissing] = useState(false);
  const kind = kindOf(node);
  if (kind !== 'link' || !node.picture || missing)
    return <KindIcon kind={kind} extension={node.extension} decorative={decorative} size={size} />;
  return (
    <img
      src={`/api/nodes/${node.id}/picture?v=${node.picture}`}
      alt={decorative ? '' : kindLabel(kind, null, t)}
      onError={() => setMissing(true)}
      width={size}
      height={size}
      className="shrink-0 rounded-sm object-contain"
    />
  );
}

const LETTERS = [
  'bg-account-1/15 text-account-1',
  'bg-account-2/15 text-account-2',
  'bg-account-3/15 text-account-3',
  'bg-account-4/15 text-account-4',
  'bg-account-5/15 text-account-5',
  'bg-account-6/15 text-account-6',
  'bg-account-7/15 text-account-7',
];

/** A link's icon as a tile shows it: the one given or its site's, else the first letter of its
 * name on a colour its site keeps. */
export function LinkIcon({
  link,
  src,
}: {
  link: Pick<TreeNode, 'id' | 'title' | 'href' | 'picture'>;
  /** An image picked for the icon and not yet kept. */
  src?: string | null;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const picture = link.picture && `/api/nodes/${link.id}/picture?v=${link.picture}`;
  const shown = src ?? (picture !== failed ? picture : null);
  if (shown)
    return (
      <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface ring-1 ring-line">
        <img
          src={shown}
          alt=""
          onError={() => setFailed(shown)}
          width={28}
          height={28}
          className="object-contain"
        />
      </span>
    );
  const site = URL.parse(link.href ?? '')?.hostname ?? link.title;
  const colour =
    Array.from(site).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % LETTERS.length;
  return (
    <span
      aria-hidden
      className={`grid size-11 shrink-0 place-items-center rounded-lg text-lg font-semibold ${LETTERS[colour]}`}
    >
      {(link.title.trim()[0] ?? '·').toLocaleUpperCase('hr')}
    </span>
  );
}

export function Failure({ error }: { error: Error }) {
  const { t } = useI18n();
  return (
    <div className="flex w-full max-w-4xl flex-col items-start gap-2">
      <p className="text-danger">{errorMessage(error, t)}</p>
      <TextLink to="/documents" className={`${TOUCH} inline-flex items-center text-sm`}>
        {t('tree.backToRoot')}
      </TextLink>
    </div>
  );
}

interface Way {
  key: string;
  title: string;
  href?: string;
  folder?: string | null;
}

/** A step of the way back, which takes what is dragged onto it into its folder. */
function Step({ crumb, folds, moveTo }: { crumb: Way; folds?: boolean; moveTo?: MoveTo }) {
  const folder = crumb.folder === COMPANY || crumb.folder === SHARED ? undefined : crumb.folder;
  const drop = useDropTarget({
    id: folder,
    onNodes: moveTo && folder !== undefined ? moveTo(folder) : undefined,
  });
  return (
    <Crumb
      to={crumb.href!}
      folds={folds}
      title={crumb.title}
      {...drop.props}
      className={drop.over ? 'outline-2 -outline-offset-2 outline-focus' : undefined}
    >
      {crumb.title}
    </Crumb>
  );
}

export function Breadcrumbs({
  path,
  root = 'mine',
  after = [],
  onSelect,
  moveTo,
  compact,
  alone,
  menu,
}: {
  path: TreeNode[];
  root?: Root;
  after?: { title: string; href?: string }[];
  onSelect?: (folder: string | null) => void;
  /** Where the steps take what is dragged onto them. */
  moveTo?: MoveTo;
  compact?: boolean;
  /** Only the page's own step, where the folder tree beside it shows the way. */
  alone?: boolean;
  /** What the last step's own menu offers. */
  menu?: ReactNode;
}) {
  const { t } = useI18n();
  const way: Way[] = [
    ...(path[0]?.unplaced
      ? []
      : [{ key: 'root', title: t(ROOT_LABELS[root]), ...ROOT_CRUMBS[root] }]),
    ...path.map((node) => ({
      key: node.id,
      title: stepTitle(node, t),
      href: nodeHref(node),
      folder: node.id,
    })),
    ...after.map((crumb, index) => ({ key: `after-${index}`, ...crumb })),
  ];
  const crumbs = alone ? way.slice(-1) : way;
  return (
    <Crumbs label={t('tree.location')} compact={compact}>
      {crumbs.map((crumb, index) =>
        index === crumbs.length - 1 ? (
          menu ? (
            <Menu
              key={crumb.key}
              align="start"
              trigger={
                <Crumb current opens>
                  {crumb.title}
                </Crumb>
              }
            >
              {menu}
            </Menu>
          ) : (
            <Crumb key={crumb.key} current to={crumb.href}>
              {crumb.title}
            </Crumb>
          )
        ) : onSelect && crumb.folder !== undefined ? (
          <Crumb
            key={crumb.key}
            folds={compact}
            title={crumb.title}
            onClick={() => onSelect(crumb.folder!)}
          >
            {crumb.title}
          </Crumb>
        ) : (
          <Step key={crumb.key} crumb={crumb} folds={compact} moveTo={moveTo} />
        ),
      )}
    </Crumbs>
  );
}
