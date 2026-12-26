import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { deleteJson } from './api';
import { ZONE, useChanged, Doomed } from './calendarData';
import { ConfirmDialog } from './dialogs';
import { useI18n } from './i18n';

/** Deleting the events chosen in a list, asked first. */
export function useEventsDeleted() {
  const { t, language, formatNumber } = useI18n();
  const changed = useChanged();
  const [deleting, setDeleting] = useState<{ on: Doomed[]; done: () => void } | null>(null);
  const remove = useMutation({
    mutationFn: (on: Doomed[]) =>
      Promise.all(
        on.map((each) => {
          const query = new URLSearchParams({ zone: ZONE, language });
          if (each.occurrence) {
            query.set('scope', 'this');
            if (each.occurrence.recurrence_id)
              query.set('recurrence_id', each.occurrence.recurrence_id);
          }
          return deleteJson(
            `/api/calendar/events/${each.occurrence?.master ?? each.event}?${query}`,
          );
        }),
      ),
    onSettled: () => changed(),
  });
  const note = deleting?.on.some((each) => each.occurrence)
    ? t('calendar.deleteChosen')
    : deleting?.on.some((each) => each.series)
      ? t('calendar.deleteSeries')
      : '';
  const dialog = deleting && (
    <ConfirmDialog
      heading={t('calendar.deleteChosenTitle')}
      confirmLabel={t('calendar.delete')}
      onConfirm={() =>
        remove.mutate(deleting.on, {
          onSuccess: () => {
            setDeleting(null);
            deleting.done();
          },
        })
      }
      onClose={() => setDeleting(null)}
    >
      {deleting.on.length === 1 ? (
        <strong>{deleting.on[0].summary || '—'}</strong>
      ) : (
        `${t('explorer.selected')}: ${formatNumber(deleting.on.length)}.`
      )}
      {note && ` ${note}`}
    </ConfirmDialog>
  );
  return {
    ask: (on: Doomed[], done: () => void) => setDeleting({ on, done }),
    pending: remove.isPending,
    error: remove.error,
    dialog,
  };
}
