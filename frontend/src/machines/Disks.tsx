import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { field, iconButton } from '../styles';
import {
  SCRUB_EVERY,
  useHardware,
  useMachineWrite,
  usePools,
  type HardwareState,
  type Pool,
  type ScrubEvery,
} from './api';
import { Failure, Loaded, Meter, Pill, table, useFormats } from './parts';

/** The machine's disks with their SMART state and, on the hypervisor, its pools with their scrub. */
export function Disks({ pools }: { pools: boolean }) {
  const hardware = useHardware();
  return (
    <Loaded query={hardware}>
      {(data) => (
        <div className="flex flex-col gap-6">
          <Unread errors={data.errors} />
          {pools && <Pools states={data.pools ?? []} />}
          <DiskTable disks={data.disks} />
        </div>
      )}
    </Loaded>
  );
}

function Unread({ errors }: { errors: string[] }) {
  const { t } = useI18n();
  if (errors.length === 0) return null;
  return (
    <section
      role="alert"
      aria-label={t('machine.hardware.unread')}
      className="flex flex-col gap-1 text-sm"
    >
      <h2 className="font-semibold text-danger">{t('machine.hardware.unread')}</h2>
      <ul className="list-inside list-disc text-danger">
        {errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
    </section>
  );
}

type PoolState = NonNullable<HardwareState['pools']>[number];

function Pools({ states }: { states: PoolState[] }) {
  const { t } = useI18n();
  const pools = usePools();
  const scrub = useMachineWrite((api, pool: string) =>
    api.send('POST', `/v1/pools/${encodeURIComponent(pool)}/scrub`),
  );
  const every = useMachineWrite((api, { pool, value }: { pool: string; value: ScrubEvery }) =>
    api.send('PUT', `/v1/pools/${encodeURIComponent(pool)}`, { scrub_every: value }),
  );
  return (
    <Headed heading={t('machine.pools')}>
      <Failure error={scrub.error} />
      <Failure error={every.error} />
      <Loaded query={pools}>
        {(data) => (
          <div className="overflow-x-auto">
            <table className={table}>
              <thead>
                <tr>
                  <th>{t('machine.pool')}</th>
                  <th className="w-1/4">{t('machine.used')}</th>
                  <th>{t('machine.pool.errors')}</th>
                  <th>{t('machine.pool.scrub')}</th>
                  <th>{t('machine.pool.scrubEvery')}</th>
                  <th>
                    <span className="sr-only">{t('machine.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((pool) => (
                  <PoolRow
                    key={pool.name}
                    pool={pool}
                    state={states.find((each) => each.name === pool.name)}
                    busy={scrub.isPending || every.isPending}
                    scrub={() => scrub.mutate(pool.name)}
                    setEvery={(value) => every.mutate({ pool: pool.name, value })}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Loaded>
    </Headed>
  );
}

function PoolRow({
  pool,
  state,
  busy,
  scrub,
  setEvery,
}: {
  pool: Pool;
  state: PoolState | undefined;
  busy: boolean;
  scrub: () => void;
  setEvery: (value: ScrubEvery) => void;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const health = state?.state ?? pool.health;
  const errors = state ? state.read_errors + state.write_errors + state.checksum_errors : 0;
  const scanning = state?.scrub?.state === 'scanning';
  return (
    <tr>
      <td>
        <span className="flex flex-wrap items-center gap-2">
          {pool.name}
          <Pill tone={health === 'ONLINE' ? 'ok' : 'bad'}>{health}</Pill>
        </span>
        <span className="block text-xs text-muted tabular-nums">
          {format.bytes(pool.free)} / {format.bytes(pool.size)} {t('machine.free')} ·{' '}
          {t('machine.pool.fragmentation')} {format.percent(pool.fragmentation)}
        </span>
      </td>
      <td>
        <Meter share={pool.capacity} label={pool.name} />
      </td>
      <td className={`tabular-nums ${errors ? 'text-danger' : ''}`}>
        {state
          ? `${format.number(state.read_errors)} / ${format.number(state.write_errors)} / ${format.number(state.checksum_errors)}`
          : '—'}
      </td>
      <td className="text-xs">
        {state?.scrub ? (
          <>
            {t(`machine.scrub.${state.scrub.state}`)}{' '}
            {format.date(state.scrub.ended_at ?? state.scrub.started_at)}
            {state.scrub.errors > 0 && (
              <span className="text-danger">
                {' '}
                · {format.number(state.scrub.errors)} {t('machine.pool.errors')}
              </span>
            )}
          </>
        ) : (
          <span className="text-muted">{t('machine.scrub.never')}</span>
        )}
      </td>
      <td>
        {state && (
          <select
            aria-label={`${t('machine.pool.scrubEvery')} · ${pool.name}`}
            value={state.scrub_every || 'monthly'}
            disabled={busy}
            onChange={(event) => setEvery(event.target.value as ScrubEvery)}
            className={field}
          >
            {SCRUB_EVERY.map((each) => (
              <option key={each} value={each}>
                {t(`machine.scrub.every.${each}`)}
              </option>
            ))}
          </select>
        )}
      </td>
      <td className="text-right">
        <button type="button" className={iconButton} disabled={busy || scanning} onClick={scrub}>
          {t('machine.scrub.now')}
        </button>
      </td>
    </tr>
  );
}

function DiskTable({ disks }: { disks: HardwareState['disks'] }) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <Headed heading={t('machine.disks')}>
      <div className="overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.disk')}</th>
              <th>{t('machine.size')}</th>
              <th>SMART</th>
              <th>{t('machine.temperature')}</th>
              <th>{t('machine.disk.wear')}</th>
            </tr>
          </thead>
          <tbody>
            {disks.map((disk) => {
              const { smart } = disk;
              const wear = [
                smart.power_on_hours !== undefined && `${format.number(smart.power_on_hours)} h`,
                smart.percent_used !== undefined &&
                  `${format.percent(smart.percent_used)} ${t('machine.disk.used')}`,
                smart.media_errors &&
                  `${format.number(smart.media_errors)} ${t('machine.disk.mediaErrors')}`,
                smart.reallocated_sectors &&
                  `${format.number(smart.reallocated_sectors)} ${t('machine.disk.reallocated')}`,
                smart.pending_sectors &&
                  `${format.number(smart.pending_sectors)} ${t('machine.disk.pending')}`,
              ].filter(Boolean);
              return (
                <tr key={disk.name}>
                  <td>
                    <span className="font-mono text-xs">{disk.name}</span>
                    <span className="block text-xs text-muted">
                      {[disk.model, disk.transport, disk.rotational ? t('machine.disk.hdd') : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td className="tabular-nums">{format.bytes(disk.size)}</td>
                  <td>
                    {smart.error ? (
                      <span className="text-xs text-danger">{smart.error}</span>
                    ) : smart.passed === null ? (
                      <Pill tone="quiet">{t('machine.smart.unknown')}</Pill>
                    ) : (
                      <Pill tone={smart.passed ? 'ok' : 'bad'}>
                        {t(smart.passed ? 'machine.smart.passed' : 'machine.smart.failed')}
                      </Pill>
                    )}
                  </td>
                  <td className="tabular-nums">
                    {smart.temperature !== undefined
                      ? `${format.number(smart.temperature)} °C`
                      : '—'}
                  </td>
                  <td className="text-xs">{wear.join(' · ') || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Headed>
  );
}
