import { Download, PackageCheck, RefreshCw, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Deployment } from '../machines/api';
import { Fact, Facts, Pill, Problem, useFormats } from '../machines/parts';
import type { Updates } from './api';
import { Page, Unread, useAction, useSetting } from './rows';
import { Button } from '../controls';

const UPDATES = ['seat', 'updates'] as const;

function version(deployment: Deployment | null) {
  if (!deployment) return '—';
  return deployment.version || deployment.digest.replace(/^sha256:/, '').slice(0, 12);
}

export function UpdatesPage() {
  const { t } = useI18n();
  const updates = useSetting<Updates>('updates');
  return (
    <Page title={t('seat.page.updates')}>
      {updates.data ? <UpdatesParts updates={updates.data} /> : <Unread error={updates.error} />}
    </Page>
  );
}

function UpdatesParts({ updates }: { updates: Updates }) {
  const { t } = useI18n();
  const format = useFormats();
  const start = useAction(UPDATES);
  const { job, booted, staged, available } = updates;
  const running = !!job && !job.finished_at;
  const newer = !!available && available.digest !== (staged ?? booted)?.digest;
  const busy = running || start.isPending;
  return (
    <>
      <Headed
        icon={PackageCheck}
        heading={t('seat.updates.image')}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy}
              onClick={() => start.mutate({ path: 'updates/check', body: {} })}
            >
              <RefreshCw
                size={16}
                aria-hidden
                className={running && job.action === 'check' ? 'animate-spin' : ''}
              />
              {t('machine.image.check')}
            </Button>
            {newer && (
              <Button
                tone="primary"
                disabled={busy}
                onClick={() => start.mutate({ path: 'updates/stage', body: {} })}
              >
                <Download size={16} aria-hidden />
                {t('machine.image.update')}
              </Button>
            )}
          </div>
        }
      >
        <Facts>
          <Fact label="machine.image.booted">{version(booted)}</Fact>
          <Fact label="machine.image.staged">{version(staged)}</Fact>
          <Fact label="machine.image.available">{version(available)}</Fact>
          <Fact label="machine.channel">
            {updates.channel === 'stable' || updates.channel === 'test'
              ? t(`machine.channel.${updates.channel}`)
              : t('machine.channel.pinned')}
          </Fact>
        </Facts>
        {job && (
          <p className="flex flex-wrap items-center gap-2 text-sm" role="status">
            <Pill tone={job.error ? 'bad' : running ? 'quiet' : 'ok'}>
              {t(
                running
                  ? 'machine.job.running'
                  : job.error
                    ? 'machine.job.error'
                    : 'machine.job.ok',
              )}
            </Pill>
            <span>{t(`machine.image.job.${job.action}`)}</span>
            <span className="text-muted">
              {format.date(job.started_at)}
              {job.finished_at && ` – ${format.date(job.finished_at)}`}
            </span>
            {job.error && <span className="text-danger">{job.error}</span>}
          </p>
        )}
        <Problem message={start.message} />
      </Headed>
      {staged && <Restart busy={busy} />}
    </>
  );
}

/** The machine never restarts by itself: an update staged waits for the person at it. */
function Restart({ busy }: { busy: boolean }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const restart = useAction(UPDATES);
  return (
    <Headed
      icon={RotateCcw}
      heading={t('seat.updates.restart')}
      action={
        !asking && (
          <Button tone="primary" disabled={busy} onClick={() => setAsking(true)}>
            {t('seat.updates.restartNow')}
          </Button>
        )
      }
    >
      {asking && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 text-sm font-medium">{t('seat.updates.restartAsk')}</span>
          <Button onClick={() => setAsking(false)}>{t('tree.cancel')}</Button>
          <Button
            tone="danger"
            disabled={busy || restart.isPending || restart.isSuccess}
            onClick={() => restart.mutate({ path: 'restart', body: {} })}
          >
            {t(restart.isSuccess ? 'seat.updates.restarting' : 'seat.updates.restartNow')}
          </Button>
        </div>
      )}
      <Problem message={restart.message} />
    </Headed>
  );
}
