import { CircuitBoard, Download, PackageCheck, RefreshCw, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { Deployment } from '../machines/contract';
import { Fact, Facts, Problem } from '../machines/parts';
import { useFormats } from '../machines/words';
import type { Firmware, FirmwareDevice, Updates } from '../machines/contract';
import { Page, Row, Unread } from './rows';
import { useAction, useSetting } from './seatData';
import { Button, IconButton, Status, Tip } from '../controls';

const UPDATES = ['seat', 'updates'] as const;
const FIRMWARE = ['seat', 'firmware'] as const;

function version(deployment: Deployment | null) {
  if (!deployment) return '—';
  return deployment.version || deployment.digest.replace(/^sha256:/, '').slice(0, 12);
}

export function UpdatesPage() {
  const { t } = useI18n();
  const updates = useSetting<Updates>('updates');
  const firmware = useSetting<Firmware>('firmware', 10000);
  const pending = !!firmware.data?.devices.some((device) => device.pending);
  return (
    <Page title={t('seat.page.updates')}>
      {updates.data ? (
        <UpdatesParts updates={updates.data} pending={pending} />
      ) : (
        <Unread error={updates.error} />
      )}
      {firmware.data ? (
        <FirmwareParts firmware={firmware.data} />
      ) : (
        <Headed icon={CircuitBoard} heading={t('seat.firmware')}>
          <Unread error={firmware.error} />
        </Headed>
      )}
    </Page>
  );
}

function UpdatesParts({ updates, pending }: { updates: Updates; pending: boolean }) {
  const { t } = useI18n();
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
            {running && job.action === 'check' ? (
              <Status state="busy" label={t('machine.image.check')} />
            ) : (
              <IconButton
                disabled={busy}
                onClick={() => start.mutate({ path: 'updates/check', body: {} })}
                label={t('machine.image.check')}
              >
                <RefreshCw size={16} aria-hidden />
              </IconButton>
            )}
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
        {job && <JobLine job={job} action={t(`machine.image.job.${job.action}`)} />}
        <Problem message={start.message} />
      </Headed>
      {(staged || pending) && <Restart busy={busy} />}
    </>
  );
}

/** Where the last job of a section stands. */
function JobLine({
  job,
  action,
}: {
  job: { started_at: string; finished_at: string | null; error?: string };
  action: string;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const running = !job.finished_at;
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm" role="status">
      <Status
        state={running ? 'busy' : job.error ? 'critical' : 'ok'}
        label={[
          t(running ? 'machine.job.running' : job.error ? 'machine.job.error' : 'machine.job.ok'),
          job.error,
        ]
          .filter(Boolean)
          .join(': ')}
      />
      <span>{action}</span>
      <span className="text-muted">
        {format.date(job.started_at)}
        {job.finished_at && ` – ${format.date(job.finished_at)}`}
      </span>
    </p>
  );
}

function FirmwareParts({ firmware }: { firmware: Firmware }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const check = useAction(FIRMWARE);
  const { job, devices } = firmware;
  const running = !!job && !job.finished_at;
  const busy = running || check.isPending;
  return (
    <Headed
      icon={CircuitBoard}
      heading={t('seat.firmware')}
      action={
        running && job.action === 'check' ? (
          <Status state="busy" label={t('machine.image.check')} />
        ) : (
          <IconButton
            disabled={busy}
            onClick={() => check.mutate({ path: 'firmware/check', body: {} })}
            label={t('machine.image.check')}
          >
            <RefreshCw size={16} aria-hidden />
          </IconButton>
        )
      }
    >
      {job && <JobLine job={job} action={t(`seat.firmware.job.${job.action}`)} />}
      <Problem message={check.message} />
      {devices.length ? (
        <ul className="flex flex-col gap-2">
          {devices.map((device) => (
            <FirmwareRow
              key={device.id}
              device={device}
              busy={busy}
              open={open === device.id}
              onToggle={() => setOpen((shown) => (shown === device.id ? null : device.id))}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t('seat.firmware.none')}</p>
      )}
    </Headed>
  );
}

function FirmwareRow({
  device,
  busy,
  open,
  onToggle,
}: {
  device: FirmwareDevice;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const update = useAction(FIRMWARE, () => setAsking(false));
  const install = () => update.mutate({ path: 'firmware/update', body: { device: device.id } });
  return (
    <Row
      icon={CircuitBoard}
      name={device.name}
      state={device.version}
      marks={
        device.pending ? (
          <Status state="busy" label={t('seat.firmware.pending')} />
        ) : (
          device.update && (
            <Tip text={t('seat.firmware.available')}>
              <Download aria-hidden size={16} className="text-accent" />
            </Tip>
          )
        )
      }
      open={open}
      onToggle={onToggle}
    >
      <Facts>
        {device.vendor && <Fact label="seat.firmware.vendor">{device.vendor}</Fact>}
        <Fact label="seat.firmware.installed">{device.version}</Fact>
        {device.update && (
          <Fact label="seat.firmware.available">
            {device.update.version}
            {device.update.summary && (
              <span className="text-muted"> · {device.update.summary}</span>
            )}
          </Fact>
        )}
      </Facts>
      {device.problem && <Problem message={device.problem} />}
      {device.update && !device.pending && !asking && (
        <div>
          <Button
            tone="primary"
            disabled={busy || update.isPending || !!device.problem}
            onClick={() => (device.disk_key ? setAsking(true) : install())}
          >
            <Download size={16} aria-hidden />
            {t('machine.image.update')}
          </Button>
        </div>
      )}
      {asking && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex-1 text-sm font-medium">{t('seat.firmware.diskKeyAsk')}</span>
          <Button onClick={() => setAsking(false)}>{t('tree.cancel')}</Button>
          <Button tone="danger" disabled={busy || update.isPending} onClick={install}>
            {t('machine.image.update')}
          </Button>
        </div>
      )}
      <Problem message={update.message} />
    </Row>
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
