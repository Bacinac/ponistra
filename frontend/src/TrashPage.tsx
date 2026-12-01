import { Lock, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { postJson } from './api';
import { ActionButtons, ChoiceList, useChoice, type RowAction } from './choice';
import { ConfirmDialog } from './dialogs';
import { Frame, Loading } from './frame';
import { useI18n } from './i18n';
import { errorMessage, Failure, NodeIcon, useTrash, useTreeChange, type TreeNode } from './tree';

type Trashed = TreeNode & { role: string; kept: 'held' | 'retained' | null };

const purgeable = (node: Trashed) => node.role === 'own' && !node.kept;

export function TrashPage() {
  const { t, formatDate, formatNumber } = useI18n();
  const trash = useTrash();
  const items = trash.data?.items ?? [];
  const choice = useChoice(items.map((node) => node.id));
  const restore = useTreeChange((nodes: Trashed[]) =>
    postJson('/api/trash/restore', { nodes: nodes.map((node) => node.id) }),
  );
  const purge = useTreeChange((nodes: Trashed[]) =>
    postJson('/api/trash/purge', { nodes: nodes.map((node) => node.id) }),
  );
  const [doomed, setDoomed] = useState<Trashed[] | null>(null);
  const failure = restore.error ?? purge.error;
  const done = { onSuccess: () => choice.choose([]) };

  const actionsOf = (nodes: Trashed[]): RowAction[] => [
    {
      icon: RotateCcw,
      label: t('trash.restore'),
      disabled: restore.isPending,
      onSelect: () => restore.mutate(nodes, done),
    },
    {
      icon: Trash2,
      label: t('trash.purge'),
      disabled: purge.isPending || !nodes.every(purgeable),
      onSelect: () => setDoomed(nodes),
    },
  ];

  return (
    <Frame title={t('trash.title')}>
      {trash.isPending ? (
        <Loading />
      ) : trash.isError ? (
        <Failure error={trash.error} />
      ) : (
        <section className="flex w-full max-w-4xl flex-col gap-4">
          {items.length === 0 ? (
            <p className="text-muted">{t('trash.empty')}</p>
          ) : (
            <ChoiceList
              items={items}
              idOf={(node) => node.id}
              choice={choice}
              label={t('trash.title')}
              rowClass="gap-3 border-b border-line px-3 py-1.5"
              actions={actionsOf}
              onRemove={(chosen) => {
                if (chosen.every(purgeable)) setDoomed(chosen);
              }}
            >
              {(node, row) => (
                <>
                  <button
                    type="button"
                    {...row.opener}
                    className="flex min-w-0 flex-1 items-center gap-3 py-0.5 text-left"
                  >
                    <NodeIcon node={node} />
                    <span className="min-w-0 flex-1 truncate">{node.title}</span>
                    {node.kept && (
                      <Lock
                        size={14}
                        role="img"
                        aria-label={t(`retention.kept.${node.kept}`)}
                        className="shrink-0 text-muted"
                      >
                        <title>{t(`retention.kept.${node.kept}`)}</title>
                      </Lock>
                    )}
                    <span className="hidden text-sm text-muted sm:block">
                      {formatDate(node.trashed_at!)}
                    </span>
                  </button>
                  {!row.choosing && <ActionButtons actions={actionsOf([node])} />}
                </>
              )}
            </ChoiceList>
          )}
          {failure && <p className="text-sm text-danger">{errorMessage(failure, t)}</p>}
          {doomed && (
            <ConfirmDialog
              heading={t('trash.purgeTitle')}
              confirmLabel={t('trash.purge')}
              onConfirm={() => purge.mutate(doomed, done)}
              onClose={() => setDoomed(null)}
            >
              {doomed.length === 1 ? (
                <>
                  <strong>{doomed[0].title}</strong> {t('trash.purgeWarning')}
                </>
              ) : (
                `${t('explorer.selected')}: ${formatNumber(doomed.length)}. ${t('trash.purgeChosen')}`
              )}
            </ConfirmDialog>
          )}
        </section>
      )}
    </Frame>
  );
}
