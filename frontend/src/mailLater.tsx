import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Clock, Pencil, RotateCw, Send, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { deleteJson, getJson, patchJson } from './api';
import { UNSENT, type Unsent, inBox, type Person, person, useBox } from './mailData';
import { RowOpener, Status } from './controls';
import { ConfirmDialog } from './dialogs';
import { useI18n } from './i18n';
import { dequeue, queue, queued, type Queued, subscribeKeeping, subscribeQueue } from './kept';
import { useReachable } from './live';
import { ChoiceList, type ChoiceRow, type RowAction } from './choice';
import { useChoice } from './choosing';
import { sideRow } from './styles';
import { codeText, errorMessage } from './tree';
import { WhenDialog } from './when';
import { sendQueued } from './offline';

const LATER = ['mail', 'later'];

function useLater() {
  const box = useBox();
  return useQuery({
    queryKey: [...LATER, box],
    queryFn: () => getJson<{ later: Unsent[] }>(inBox('/api/mail/later', box)),
    select: (data) => data.later,
  });
}

/** What this device wrote without the network and holds until the server is reached (D45); the
 * user's own mailbox alone. */
function useQueued(): Queued[] {
  const box = useBox();
  const [entries, setEntries] = useState<Queued[]>([]);
  useEffect(() => {
    if (box !== null) return;
    let shown = true;
    const read = () =>
      queued().then(
        (found) => shown && setEntries(found),
        (error: unknown) =>
          console.error('reading the mail written without the network failed', error),
      );
    void read();
    const leaving = [subscribeQueue(read), subscribeKeeping(read)];
    return () => {
      shown = false;
      for (const leave of leaving) leave();
    };
  }, [box]);
  return box === null ? entries : [];
}

/** The place of the messages waiting to be sent, once there are any; those that failed show. */
export function LaterLink({ here }: { here: boolean }) {
  const { t, formatNumber } = useI18n();
  const later = useLater();
  const waiting = useQueued();
  const box = useBox();
  const all = [...(later.data ?? []), ...waiting];
  if (all.length === 0) return null;
  const failed = all.filter((each) => each.failed).length;
  return (
    <Link
      to={inBox('/mail/later', box)}
      aria-current={here ? 'page' : undefined}
      className={sideRow}
    >
      <Clock size={16} aria-hidden className="shrink-0 text-muted" />
      <span className="min-w-0 flex-1 truncate">{t('mail.laterTitle')}</span>
      <span className={`text-xs ${failed ? 'font-semibold text-danger' : 'text-muted'}`}>
        {formatNumber(failed || all.length)}
      </span>
    </Link>
  );
}

function recipients(people: { to?: unknown; cc?: unknown }): Person[] {
  return [people.to, people.cc].flatMap((each) => (Array.isArray(each) ? (each as Person[]) : []));
}

/** A row of the list: a message written without the network, which leaves or is kept unsent on
 * the server once the server is reached, or one the server keeps for its moment. */
type Row = { queued: Queued; unsent?: never } | { unsent: Unsent; queued?: never };

const keyOf = (row: Row) => (row.queued ? `queued:${row.queued.key}` : `later:${row.unsent.id}`);

/** The messages waiting for their moment to leave, the soonest first; opening one takes it off
 * its moment, so that it does not leave while the user is changing it. */
export function LaterList({ onEdit }: { onEdit: (unsent: Unsent) => void }) {
  const { t, formatDate } = useI18n();
  const reachable = useReachable();
  const queryClient = useQueryClient();
  const later = useLater();
  const waiting = useQueued();
  const rows: Row[] = [
    ...waiting.map((queued) => ({ queued })),
    ...(later.data ?? []).map((unsent) => ({ unsent })),
  ];
  const choice = useChoice(rows.map(keyOf));
  const [asking, setAsking] = useState<{ when: Row[] } | { discard: Row[] } | null>(null);
  const settled = () => {
    void queryClient.invalidateQueries({ queryKey: LATER });
    void queryClient.invalidateQueries({ queryKey: UNSENT });
  };
  const moved = useMutation({
    mutationFn: ({ on, at }: { on: Unsent[]; at: Date | null }) =>
      Promise.all(
        on.map((each) =>
          patchJson<Unsent>(`/api/mail/later/${each.id}`, { at: at && at.toISOString() }),
        ),
      ),
    onSuccess: (changed) => {
      setAsking(null);
      choice.choose([]);
      if (changed.length === 1 && changed[0].send_at === null) onEdit(changed[0]);
    },
    onSettled: settled,
  });
  const discarded = useMutation({
    mutationFn: (on: Row[]) =>
      Promise.all(
        on.map((row) =>
          row.queued ? dequeue(row.queued.key) : deleteJson(`/api/mail/unsent/${row.unsent.id}`),
        ),
      ),
    onSuccess: () => choice.choose([]),
    onSettled: settled,
  });
  const again = useMutation({
    mutationFn: async (on: Queued[]) => {
      for (const entry of on) await queue({ ...entry, failed: undefined });
      await sendQueued();
    },
    onSuccess: () => choice.choose([]),
  });
  if (later.data?.length === 0 && waiting.length === 0)
    return <p className="p-4 text-sm text-muted">{t('mail.laterNone')}</p>;
  const kept = (on: Row[]) => on.flatMap((row) => (row.unsent ? [row.unsent] : []));
  const failedHere = (on: Row[]) => on.flatMap((row) => (row.queued?.failed ? [row.queued] : []));
  const actionsOf = (on: Row[]): RowAction[] => {
    const server = kept(on);
    const away = !reachable || server.length < on.length;
    return [
      {
        icon: Pencil,
        label: t('mail.laterEdit'),
        disabled: away || on.length !== 1,
        onSelect: () => moved.mutate({ on: server, at: null }),
      },
      {
        icon: Send,
        label: t('mail.laterNow'),
        disabled: away,
        onSelect: () => moved.mutate({ on: server, at: new Date() }),
      },
      {
        icon: CalendarClock,
        label: t('mail.laterMove'),
        disabled: away,
        onSelect: () => setAsking({ when: on }),
      },
      ...(failedHere(on).length > 0
        ? [
            {
              icon: RotateCw,
              label: t('mail.queuedAgain'),
              disabled: !reachable || again.isPending,
              onSelect: () => again.mutate(failedHere(on)),
            },
          ]
        : []),
      {
        icon: Trash2,
        label: t('mail.discard'),
        disabled: discarded.isPending || (!reachable && server.length > 0),
        onSelect: () => setAsking({ discard: on }),
      },
    ];
  };
  const failure = moved.error ?? discarded.error ?? again.error;
  return (
    <>
      {failure && <p className="px-2 text-sm text-danger">{errorMessage(failure, t)}</p>}
      <ChoiceList
        items={rows}
        idOf={keyOf}
        choice={choice}
        label={t('mail.laterTitle')}
        rowClass="rounded-md border-b border-line"
        actions={actionsOf}
        onRemove={(chosen) => setAsking({ discard: chosen })}
      >
        {(row, { opener }) =>
          row.queued ? (
            <QueuedRow entry={row.queued} opener={opener} />
          ) : (
            <RowOpener
              disabled={row.unsent.sending || !reachable}
              opener={opener}
              onOpen={() => moved.mutate({ on: [row.unsent], at: null })}
              className="px-2 py-2"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">
                    {[...row.unsent.to, ...row.unsent.cc].map(person).join(', ') ||
                      t('mail.noRecipients')}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    {row.unsent.sending ? (
                      <Status state="busy" label={t('mail.sending')} size={14} />
                    ) : (
                      row.unsent.send_at && formatDate(row.unsent.send_at)
                    )}
                  </span>
                </span>
                <span className="truncate text-sm">
                  {row.unsent.subject || t('mail.noSubject')}
                </span>
                {row.unsent.failed && (
                  <span className="text-sm text-danger">{codeText(row.unsent.failed, t)}</span>
                )}
              </span>
            </RowOpener>
          )
        }
      </ChoiceList>
      {asking && 'when' in asking && (
        <WhenDialog
          heading={t('mail.laterMove')}
          confirmLabel={t('mail.later')}
          pending={moved.isPending}
          error={moved.error}
          onChoose={(at) => moved.mutate({ on: kept(asking.when), at })}
          onClose={() => setAsking(null)}
        />
      )}
      {asking && 'discard' in asking && (
        <ConfirmDialog
          heading={t('mail.discardTitle')}
          confirmLabel={t('mail.discard')}
          onConfirm={() => discarded.mutate(asking.discard)}
          onClose={() => setAsking(null)}
        >
          {t('mail.discardWarning')}
        </ConfirmDialog>
      )}
    </>
  );
}

function QueuedRow({ entry, opener }: { entry: Queued; opener: ChoiceRow['opener'] }) {
  const { t, formatDate } = useI18n();
  const status = entry.failed
    ? null
    : entry.send
      ? entry.at
        ? `${t('mail.queuedWaiting')} · ${formatDate(entry.at)}`
        : t('mail.queuedWaiting')
      : t('mail.queuedUnsent');
  return (
    <div
      {...opener}
      tabIndex={0}
      className="flex w-full min-w-0 flex-col gap-0.5 px-2 py-2 text-left"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 truncate">
          {recipients(entry.message).map(person).join(', ') || t('mail.noRecipients')}
        </span>
        {status && <span className="shrink-0 text-xs text-muted">{status}</span>}
      </span>
      <span className="truncate text-sm">{entry.message.subject || t('mail.noSubject')}</span>
      {entry.failed && <span className="text-sm text-danger">{codeText(entry.failed, t)}</span>}
    </div>
  );
}
