import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useCallback, useRef, useState, type FormEvent } from 'react';
import { getJson, patchJson, postJson } from './api';
import { boardPage } from './boardData';
import { Cancel, ConfirmDialog, Modal, Picker } from './dialogs';
import { Loading, Panel } from './frame';
import { useI18n } from './i18n';
import { useChanges } from './live';
import { ContextMenuArea, MenuItem } from './menu';
import { useMenuPress } from './press';
import { covers, errorMessage, TREE, useTreeChange, type Role, type TreeNode } from './tree';
import type { Version } from './versions';
import { Button, OptionButton } from './controls';

/** A version of a board (D36): who wrote it, and through which outside agent. */
interface BoardVersion extends Version {
  agent: string;
}

/** A board as it is, or the page one of its versions kept; a new page shows as soon as it is
 * written, and the page hears when what the board keeps changed, to read it again. */
export function BoardView({
  node,
  version,
  className,
}: {
  node: Pick<TreeNode, 'id' | 'title' | 'updated_at'>;
  version?: string | null;
  className: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const told = useCallback((areas: string[]) => {
    if (areas.includes('boards') || areas.includes('*'))
      frame.current?.contentWindow?.postMessage({ ponistra: 'changed' }, window.location.origin);
  }, []);
  useChanges(told);
  return (
    <iframe
      ref={frame}
      key={`${node.updated_at}:${version ?? ''}`}
      src={boardPage(node.id, version)}
      title={node.title}
      className={className}
    />
  );
}

export function BoardVersionsPanel({
  node,
  role,
  version,
  onVersion,
  onClose,
}: {
  node: TreeNode;
  role: Role;
  version: string | null;
  onVersion: (version: string | null) => void;
  onClose: () => void;
}) {
  const { t, formatDate, formatNumber } = useI18n();
  const versions = useQuery({
    queryKey: [...TREE, 'versions', node.id],
    queryFn: () => getJson<{ versions: BoardVersion[] }>(`/api/nodes/${node.id}/versions`),
  });
  const restore = useTreeChange((chosen: BoardVersion) =>
    postJson<BoardVersion>(`/api/file-versions/${chosen.id}/restore`),
  );
  const press = useMenuPress();
  const [restoring, setRestoring] = useState<BoardVersion | null>(null);
  const writable = covers(role, 'edit');
  const name = (each: BoardVersion) =>
    each.restored_from === null
      ? `${t('version.number')} ${formatNumber(each.number)}`
      : `${t('version.restoredFrom')} ${formatNumber(each.restored_from)}`;
  const details = (each: BoardVersion) =>
    [formatDate(each.created_at), ...each.editors.map((editor) => editor.name), each.agent]
      .filter(Boolean)
      .join(' · ');

  return (
    <Panel title={t('version.list')} onClose={onClose}>
      {versions.isPending ? (
        <Loading />
      ) : versions.isError ? (
        <p className="text-sm text-danger">{errorMessage(versions.error, t)}</p>
      ) : versions.data.versions.length === 0 ? (
        <p className="text-sm text-muted">{t('board.versionsEmpty')}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {versions.data.versions.map((each, index) => {
            const current = index === 0;
            return (
              <li key={each.id}>
                <ContextMenuArea
                  items={
                    <MenuItem
                      icon={RotateCcw}
                      label={t('version.restore')}
                      disabled={!writable || current}
                      onSelect={() => setRestoring(each)}
                    />
                  }
                >
                  <OptionButton
                    {...press}
                    aria-pressed={current ? version === null : version === each.id}
                    onClick={() => onVersion(current ? null : each.id)}
                    className="select-none [-webkit-touch-callout:none]"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm">
                        {name(each)}
                        {current && <span className="text-muted"> · {t('board.current')}</span>}
                      </span>
                      <span className="text-xs text-muted">{details(each)}</span>
                    </span>
                  </OptionButton>
                </ContextMenuArea>
              </li>
            );
          })}
        </ul>
      )}
      {restore.error && <p className="text-sm text-danger">{errorMessage(restore.error, t)}</p>}
      {restoring && (
        <ConfirmDialog
          heading={t('board.restoreTitle')}
          confirmLabel={t('version.restore')}
          onConfirm={() => restore.mutate(restoring, { onSuccess: () => onVersion(null) })}
          onClose={() => setRestoring(null)}
        >
          <strong>{name(restoring)}</strong> ({details(restoring)}). {t('board.restoreWarning')}
        </ConfirmDialog>
      )}
    </Panel>
  );
}

interface WorkspaceProject {
  name: string | null;
  path: string;
}

export function AgentFolderDialog({
  node,
  sending,
  onChosen,
  onClose,
}: {
  node: Pick<TreeNode, 'id' | 'agent_folder'>;
  sending: boolean;
  onChosen: (folder: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const projects = useQuery({
    queryKey: ['workspace', 'projects'],
    queryFn: () => getJson<{ projects: WorkspaceProject[] }>('/api/workspace/projects'),
    retry: false,
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const save = useTreeChange((folder: string) =>
    patchJson(`/api/nodes/${node.id}`, { agent_folder: folder }),
  );
  const listed = projects.data?.projects ?? [];
  const folder = chosen ?? node.agent_folder ?? listed[0]?.path ?? '';
  const options = listed.map(
    (project) => [project.path, project.name ?? t('workspace.general')] as const,
  );
  if (node.agent_folder && !listed.some((project) => project.path === node.agent_folder))
    options.unshift([node.agent_folder, node.agent_folder] as const);

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(folder, { onSuccess: () => onChosen(folder) });
  }

  return (
    <Modal heading={t('board.agentFolderTitle')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {projects.isPending ? (
          <Loading />
        ) : projects.isError ? (
          <p className="text-sm text-danger">{errorMessage(projects.error, t)}</p>
        ) : (
          <Picker
            label={t('board.agentProject')}
            value={folder}
            options={options}
            onChange={setChosen}
          />
        )}
        {save.isError && <p className="text-sm text-danger">{errorMessage(save.error, t)}</p>}
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" disabled={!folder || save.isPending} tone="primary">
            {sending ? t('board.agent') : t('tree.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
