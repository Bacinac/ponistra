import { Square, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { isMessageKey, useI18n } from '../i18n';
import { actionLabel } from './actions';
import type { Missed, Run, Running } from './runs';
import { IconButton, LinkButton, Status } from '../controls';

/** The runs of actions under way in the tab, whoever started them, a model's with Stop where the
 * user may edit, and the user's last one done or stopped, which they can take back where it
 * changed anything, with the documents it missed and what its model said. Inline, it stands
 * where it is put instead of over the page. */
export function RunBar({
  running,
  done,
  inline = false,
  onStop,
  onUndo,
  onClose,
  onOpen,
}: {
  running: readonly Running[];
  done: Run | null;
  inline?: boolean;
  onStop: ((run: string) => void) | null;
  onUndo: () => void;
  onClose: () => void;
  /** Opens what the run made. */
  onOpen?: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const [stopped, setStopped] = useState<ReadonlySet<string>>(new Set());
  if (running.length === 0 && !done) return null;
  return (
    <div
      role="status"
      className={`${inline ? 'self-center' : 'fixed bottom-4 left-1/2 z-40 -translate-x-1/2'} flex max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink shadow-lg`}
    >
      {running.map((each) => (
        <p key={each.run} className="flex items-center gap-2">
          <Status
            state="busy"
            label={each.model ? t('run.writing') : t(actionLabel(each.action))}
          />
          <span className="truncate">
            {t(actionLabel(each.action))}
            {each.of !== undefined && (
              <span className="text-muted">
                {' '}
                · {t('run.through')}: {formatNumber(each.through ?? 0)} / {formatNumber(each.of)}
              </span>
            )}
            {each.user && (
              <span className="text-muted">
                {' '}
                · {each.via ? `${each.via} ${t('run.via')} ${each.user.name}` : each.user.name}
              </span>
            )}
          </span>
          {each.model && onStop && (
            <IconButton
              label={t(stopped.has(each.run) ? 'run.stopping' : 'run.stop')}
              disabled={stopped.has(each.run)}
              onClick={() => {
                setStopped((kept) => new Set(kept).add(each.run));
                onStop(each.run);
              }}
            >
              <Square aria-hidden className="size-4" />
            </IconButton>
          )}
        </p>
      ))}
      {done && (
        <p className="flex items-center gap-3">
          <span className="truncate">
            {t(done.state === 'stopped' ? 'run.stopped' : 'run.done')}:{' '}
            {t(actionLabel(done.action))}
            {done.items && done.items.missed.length > 0 && (
              <span className="text-muted">
                {' '}
                · {t('run.missed')}: {formatNumber(done.items.missed.length)}
              </span>
            )}
          </span>
          {onOpen && (
            <LinkButton onClick={onOpen} className="shrink-0 px-2 font-medium">
              {t('run.open')}
            </LinkButton>
          )}
          {done.changed && (
            <IconButton label={t('run.undo')} onClick={onUndo}>
              <Undo2 aria-hidden className="size-4" />
            </IconButton>
          )}
          <IconButton label={t('frame.close')} onClick={onClose}>
            <X aria-hidden className="size-4" />
          </IconButton>
        </p>
      )}
      {done?.items && done.items.missed.length > 0 && (
        <ul className="max-w-prose text-muted">
          {done.items.missed.map((missed, at) => (
            <li key={at}>
              {done.action === 'file.translate'
                ? `${t('pdf.page')} ${formatNumber(Number(missed.title))}`
                : missed.title}
              : <Why missed={missed} />
            </li>
          ))}
        </ul>
      )}
      {done?.reply && <p className="max-w-prose whitespace-pre-line">{done.reply}</p>}
    </div>
  );
}

function Why({ missed }: { missed: Missed }) {
  const { t } = useI18n();
  const key = `error.${missed.error}`;
  return isMessageKey(key) ? t(key) : missed.error;
}
