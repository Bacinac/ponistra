import { ArrowRight, X } from 'lucide-react';
import { useState } from 'react';
import { deleteJson } from './api';
import { formatSize } from './explorer';
import { useI18n } from './i18n';
import { codeText } from './tree';
import { IconButton, Status, type State } from './controls';
import { begun, UNDER_WAY, useEnded, useTransfers, type Transfer } from './transfersData';

function Shown({ transfer, onDismiss }: { transfer: Transfer; onDismiss: () => void }) {
  const { t, formatNumber, formatAmount } = useI18n();
  const progress = transfer.answer && 'files' in transfer.answer ? transfer.answer : null;
  const going = UNDER_WAY.has(transfer.state);
  const share = progress
    ? progress.of_bytes
      ? progress.bytes / progress.of_bytes
      : progress.of_files
        ? progress.files / progress.of_files
        : 0
    : 0;
  const counted = (
    key: 'transfers.items' | 'transfers.files' | 'transfers.skipped',
    count: number,
  ) => t(key).replace('{count}', formatNumber(count));
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line px-3 py-2 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <Status {...stateOf(transfer, t)} />
        <span className="shrink-0 font-medium">
          {t(transfer.move ? 'transfers.move' : 'transfers.copy')}
        </span>
        <span className="truncate">{counted('transfers.items', transfer.paths)}</span>
        <span className="flex min-w-0 items-center gap-1 text-muted">
          <span className="truncate">{transfer.from_name}</span>
          <ArrowRight aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{transfer.to_name}</span>
        </span>
        <div className="flex-1" />
        {going && transfer.cancellable && (
          <IconButton
            label={t('tree.cancel')}
            onClick={() => void deleteJson(`/api/jobs/${transfer.id}`)}
          >
            <X size={14} aria-hidden />
          </IconButton>
        )}
        {!going && (
          <IconButton label={t('transfers.dismiss')} onClick={onDismiss}>
            <X size={14} aria-hidden />
          </IconButton>
        )}
      </div>
      {going && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(share * 100)}
          className="h-1.5 overflow-hidden rounded bg-line"
        >
          <div className="h-full bg-accent" style={{ width: `${share * 100}%` }} />
        </div>
      )}
      {progress && (
        <p className="truncate text-muted">
          {formatNumber(progress.files)} / {counted('transfers.files', progress.of_files)}
          {progress.of_bytes > 0 &&
            ` · ${formatSize(progress.bytes, formatAmount)} / ${formatSize(progress.of_bytes, formatAmount)}`}
          {progress.skipped > 0 && ` · ${counted('transfers.skipped', progress.skipped)}`}
          {going && progress.at && ` · ${progress.at}`}
        </p>
      )}
    </li>
  );
}

function stateOf(
  transfer: Transfer,
  t: ReturnType<typeof useI18n>['t'],
): { state: State; label: string } {
  switch (transfer.state) {
    case 'waiting':
      return { state: 'busy', label: t('job.waiting') };
    case 'running':
      return { state: 'busy', label: t('job.running') };
    case 'done':
      return { state: 'ok', label: t('transfers.done') };
    case 'cancelled':
      return { state: 'stopped', label: t('transfers.cancelled') };
    case 'failed':
      return { state: 'critical', label: codeText(transfer.error ?? 'unexpected', t) };
  }
}

/** The queue of transfers: those under way with how far they have come, and those ended
 * lately until they are put away. */
export function Transfers() {
  const { t } = useI18n();
  const found = useTransfers();
  const transfers = found.data?.transfers ?? [];
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  useEnded(transfers);
  const shown = transfers.filter(
    (each) => (begun.has(each.id) || UNDER_WAY.has(each.state)) && !dismissed.has(each.id),
  );
  if (shown.length === 0) return null;
  return (
    <section aria-label={t('transfers.title')} className="flex flex-col gap-1">
      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {shown.map((each) => (
          <Shown
            key={each.id}
            transfer={each}
            onDismiss={() => setDismissed((now) => new Set(now).add(each.id))}
          />
        ))}
      </ul>
    </section>
  );
}
