import { useQueryClient } from '@tanstack/react-query';
import {
  Combine,
  Copy,
  FileText,
  Globe,
  LayoutDashboard,
  Lock,
  Pencil,
  ScanLine,
  Share2,
  Star,
  TableProperties,
  Trash2,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { patchJson, postJson } from './api';
import { useVisitor } from './auth';
import { CopyDialog, LinkDialog, NameDialog } from './dialogs';
import { useAi } from './editor/runs';
import { FavouriteItem } from './favourites';
import { useFavouriteMarks, errorMessage, covers, kindOf, nodeHref, type TreeNode } from './tree';
import { PhonePlaces } from './frame';
import { useWide } from './split';
import { GatherDialog } from './gather';
import { useFollowedRun, type Gathering } from './followedRun';
import { useI18n } from './i18n';
import { formatSize } from './explorer';
import { lazily } from './lazily';
import { filesHref, PONISTRA_HREFS } from './locationsData';
import { useReachable } from './live';
import { MenuItem, MenuSeparator } from './menu';
import { KeepItem } from './keepItem';
import { useUploads } from './upload';
import { IconButton, Segmented } from './controls';

import {
  above,
  editable,
  folderKept,
  idOf,
  nodesOf,
  rootKey,
  savedOf,
  type Held,
} from './ponistraFilesData';
const JoinDialog = lazy(() => import('./pdf/Join'));
const ScanDialog = lazily(() => import('./scan'), 'ScanDialog');

/** What an upload into a place is doing and what it could not import, as Ponistra imports. */
function Uploading() {
  const { t, formatNumber, formatAmount } = useI18n();
  const upload = useUploads();
  const named = (each: { name: string; error: Error }[]) =>
    each.map(({ name, error }) => `${name} (${errorMessage(error, t)})`).join(', ');
  return (
    <>
      {upload.pending && (
        <p className="text-sm text-muted" role="status">
          {upload.progress
            ? `${t('upload.progress')} ${formatNumber(upload.progress.done)} / ${formatNumber(upload.progress.total)} · ${formatSize(upload.progress.sent, formatAmount)} / ${formatSize(upload.progress.size, formatAmount)}`
            : t('file.uploading')}
        </p>
      )}
      {upload.unimported.length > 0 && (
        <p className="text-sm text-danger">
          {t('upload.unimported')} {named(upload.unimported)}
        </p>
      )}
      {upload.failed.length > 0 && (
        <p className="text-sm text-danger">
          {t('upload.failed')} {named(upload.failed)}
        </p>
      )}
    </>
  );
}

export function Host({ held }: { held: Held }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const dialog = useSyncExternalStore(held.desk.subscribe, held.desk.get);
  const [gathering, setGathering] = useState<Gathering | null>(null);
  const followed = useFollowedRun(gathering, () => setGathering(null), true);
  const close = () => held.desk.open(null);
  const settled = () => queryClient.invalidateQueries({ queryKey: ['files', rootKey(held.root)] });
  useEffect(() => () => held.desk.open(null), [held]);
  useEffect(() => {
    if (params.get('create') !== 'document' || held.root !== 'mine') return;
    held.desk.open({ type: 'document', parent: null, title: params.get('title') ?? '' });
    setParams(
      (now) => {
        now.delete('create');
        now.delete('title');
        return now;
      },
      { replace: true },
    );
  }, [params, setParams, held]);
  return (
    <>
      {followed.bar && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-10 flex flex-col items-center gap-2 *:pointer-events-auto">
          {followed.bar}
        </div>
      )}
      {followed.failure && <p className="text-sm text-danger">{followed.failure.message}</p>}
      <Uploading />
      {dialog?.type === 'document' && (
        <NameDialog
          heading={t('tree.newDocument')}
          submitLabel={t('tree.create')}
          initial={dialog.title}
          onSubmit={(title) =>
            postJson<TreeNode>('/api/nodes', { kind: 'document', title, parent: dialog.parent })
          }
          onDone={(node) => {
            close();
            void navigate(nodeHref(node));
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'link' && (
        <LinkDialog
          heading={t('create.link')}
          submitLabel={t('tree.create')}
          onSubmit={(given) =>
            postJson<TreeNode>('/api/nodes', {
              kind: 'link',
              parent: dialog.parent,
              ...given,
            }).then(settled)
          }
          onClose={close}
        />
      )}
      {dialog?.type === 'editLink' && (
        <LinkDialog
          heading={t('tree.editLink')}
          submitLabel={t('tree.save')}
          link={dialog.node}
          onSubmit={(given) => patchJson(`/api/nodes/${dialog.node.id}`, given).then(settled)}
          onClose={close}
        />
      )}
      {dialog?.type === 'copy' && <CopyDialog node={dialog.node} onDone={close} onClose={close} />}
      {dialog?.type === 'group' && (
        <NameDialog
          heading={t('boards.group')}
          submitLabel={t('tree.move')}
          onSubmit={(group) => postJson('/api/nodes/boards', { node: dialog.node.id, group })}
          onDone={() => {
            close();
            void settled();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'rename' && (
        <NameDialog
          heading={t('tree.rename')}
          submitLabel={t('tree.save')}
          held={dialog.node.title}
          onSubmit={(title) => patchJson(`/api/nodes/${dialog.node.id}`, { title })}
          onDone={() => {
            close();
            void settled();
          }}
          onClose={close}
        />
      )}
      {dialog?.type === 'gather' && (
        <GatherDialog
          nodes={dialog.nodes}
          name={dialog.name}
          onStarted={setGathering}
          onClose={close}
        />
      )}
      {dialog?.type === 'join' && (
        <Suspense fallback={null}>
          <JoinDialog
            files={dialog.nodes}
            onDone={(joined) => navigate(nodeHref(joined))}
            onClose={close}
          />
        </Suspense>
      )}
      {dialog?.type === 'scan' && (
        <Suspense fallback={null}>
          <ScanDialog
            parent={dialog.parent}
            onDone={(scanned) => navigate(nodeHref(scanned))}
            onClose={close}
          />
        </Suspense>
      )}
    </>
  );
}

export function Create({ held, path }: { held: Held; path: string }) {
  const { t } = useI18n();
  const parent = idOf(path) || null;
  const folder = held.folders.get(path);
  const disabled =
    held.root === 'boards' ||
    !(path ? folder && covers(folder.role, 'edit') : held.root === 'mine');
  return (
    <>
      <MenuItem
        icon={FileText}
        label={t('tree.newDocument')}
        disabled={disabled}
        onSelect={() => held.desk.open({ type: 'document', parent })}
      />
      <MenuItem
        icon={Globe}
        label={t('create.link')}
        disabled={disabled}
        onSelect={() => held.desk.open({ type: 'link', parent })}
      />
      <MenuItem
        icon={ScanLine}
        label={t('create.scan')}
        disabled={disabled}
        onSelect={() => held.desk.open({ type: 'scan', parent })}
      />
    </>
  );
}

/** Two files or more chosen are joined from the bar of the chosen, as from their menu. */
export function Join({ held, paths }: { held: Held; paths: string[] }) {
  const { t } = useI18n();
  const nodes = nodesOf(held, paths);
  if (nodes.length < 2 || !nodes.every((node) => kindOf(node) === 'file')) return null;
  const inside = folderKept(held, above(paths[0])) || nodes.some((node) => node.kept);
  return (
    <IconButton
      label={t('join.make')}
      title={inside ? t('confined.hint') : t('join.make')}
      disabled={inside}
      onClick={() => held.desk.open({ type: 'join', nodes })}
    >
      <Combine size={16} aria-hidden />
    </IconButton>
  );
}

export function More({ held, paths, done }: { held: Held; paths: string[]; done: () => void }) {
  const { t } = useI18n();
  const visitor = useVisitor();
  const reachable = useReachable();
  const ai = useAi();
  const marks = useFavouriteMarks();
  const [, setParams] = useSearchParams();
  const nodes = nodesOf(held, paths);
  if (!nodes.length) return null;
  const [single] = nodes.length === 1 ? nodes : [];
  const changeable = editable(nodes) && reachable;
  const inside = folderKept(held, above(paths[0])) || nodes.some((node) => node.kept);
  const files = nodes.length > 1 && nodes.every((node) => kindOf(node) === 'file');
  const folder = held.folders.get(above(paths[0]))?.node;
  return (
    <>
      {single?.kind === 'link' && (
        <MenuItem
          icon={Pencil}
          label={t('tree.editLink')}
          disabled={!changeable}
          onSelect={() => held.desk.open({ type: 'editLink', node: single })}
        />
      )}
      {single?.kind === 'document' && (
        <MenuItem
          icon={Copy}
          label={t('copy.make')}
          disabled={inside}
          hint={inside ? t('confined.hint') : undefined}
          onSelect={() => held.desk.open({ type: 'copy', node: single })}
        />
      )}
      {files && (
        <MenuItem
          icon={Combine}
          label={t('join.make')}
          disabled={inside}
          hint={inside ? t('confined.hint') : undefined}
          onSelect={() => held.desk.open({ type: 'join', nodes })}
        />
      )}
      <MenuItem
        icon={TableProperties}
        label={t('action.nodesExtract.ask')}
        disabled={
          !ai.data || inside || nodes.every((node) => savedOf(node) && kindOf(node) !== 'file')
        }
        hint={ai.data === false ? t('ai.off') : inside ? t('confined.hint') : undefined}
        onSelect={() => {
          held.desk.open({
            type: 'gather',
            nodes,
            name: single ? single.title : (folder?.title ?? null),
          });
          done();
        }}
      />
      {single && kindOf(single) === 'board' && (
        <MenuItem
          icon={LayoutDashboard}
          label={t('boards.group')}
          disabled={!changeable}
          onSelect={() => held.desk.open({ type: 'group', node: single })}
        />
      )}
      {single && !visitor && (
        <MenuItem
          icon={Share2}
          label={t('access.share')}
          onSelect={() => setParams({ panel: 'access', node: single.id })}
        />
      )}
      <FavouriteItem nodes={nodes} marks={marks} />
      <KeepItem nodes={nodes} confined={inside} />
    </>
  );
}

/** A group of boards is renamed or trashed from its own menu, as no list shows it. */
export function GroupItems({ held, path }: { held: Held; path: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const reachable = useReachable();
  const folder = held.folders.get(path);
  if (!folder?.node) return null;
  const node = folder.node;
  const changeable = reachable && covers(folder.role, 'edit');
  return (
    <>
      <MenuSeparator />
      <MenuItem
        icon={Pencil}
        label={t('tree.rename')}
        disabled={!changeable}
        onSelect={() => held.desk.open({ type: 'rename', node })}
      />
      <MenuItem
        icon={Trash2}
        label={t('tree.toTrash')}
        disabled={!changeable}
        onSelect={() =>
          void postJson('/api/nodes/trash', { nodes: [node.id] }).then(() =>
            navigate(filesHref(rootKey(held.root), above(path)), { replace: true }),
          )
        }
      />
    </>
  );
}

/** A heading of the boards' list is its group, renamed or trashed from its own menu. */
export function HeadingItems({ held, heading }: { held: Held; heading: string }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const reachable = useReachable();
  const group = held.groups.get(heading);
  if (!group) return null;
  return (
    <>
      <MenuItem
        icon={Pencil}
        label={t('tree.rename')}
        disabled={!reachable}
        onSelect={() => held.desk.open({ type: 'rename', node: group })}
      />
      <MenuItem
        icon={Trash2}
        label={t('tree.toTrash')}
        disabled={!reachable}
        onSelect={() =>
          void postJson('/api/nodes/trash', { nodes: [group.id] }).then(() =>
            queryClient.invalidateQueries({ queryKey: ['files', rootKey(held.root)] }),
          )
        }
      />
    </>
  );
}

export function Marks({ held, path }: { held: Held; path: string }) {
  const { t } = useI18n();
  const { ids } = useFavouriteMarks();
  const node = held.nodes.get(idOf(path));
  return (
    <>
      {ids.has(idOf(path)) && (
        <Star
          size={14}
          role="img"
          aria-label={t('favourites.title')}
          className="shrink-0 fill-current text-accent"
        />
      )}
      {node?.confined && (
        <Lock
          size={14}
          role="img"
          aria-label={t('confined.label')}
          className="shrink-0 text-muted"
        />
      )}
    </>
  );
}

export function ShareFolder({ held, path }: { held: Held; path: string }) {
  const { t } = useI18n();
  const visitor = useVisitor();
  const [params, setParams] = useSearchParams();
  const folder = held.folders.get(path)?.node;
  if (!folder || visitor) return null;
  const shown = params.get('panel') === 'access' && params.get('node') === folder.id;
  return (
    <IconButton
      label={t('access.share')}
      aria-pressed={shown}
      onClick={() => setParams(shown ? {} : { panel: 'access', node: folder.id })}
    >
      <Share2 size={16} aria-hidden />
    </IconButton>
  );
}

export function SharedToggle({ root }: { root: 'shared' | 'sharing' }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <Segmented
      label={t('tree.shared')}
      value={root}
      options={[
        ['shared', t('tree.sharedWithMe')],
        ['sharing', t('tree.sharedByMe')],
      ]}
      onChange={(each) => void navigate(PONISTRA_HREFS[each], { replace: true })}
      className="self-start"
    />
  );
}

export function Places() {
  return useWide() ? null : <PhonePlaces />;
}
