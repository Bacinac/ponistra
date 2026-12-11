import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { Headed, Unfold } from '../headed';
import { useI18n } from '../i18n';
import { ContextMenuArea, MenuItem } from '../menu';
import { useMenuPress } from '../press';
import {
  poolPath,
  SCRUB_EVERY,
  useHardware,
  useMachineWrite,
  usePools,
  useRenamed,
  type HardwareState,
  type Pool,
  type ScrubEvery,
} from './api';
import { shown } from './names';
import { Rename } from './Rename';
import { amount, Failure, Loaded, Pill, Space, SpaceHead, table, useFormats } from './parts';
import { Button, Select } from '../controls';

type Disk = HardwareState['disks'][number];
type PoolState = NonNullable<HardwareState['pools']>[number];

/** The machine's disks with their SMART state; on the hypervisor under the pool each carries,
 * those in no pool after them. */
export function Disks({ base }: { base: boolean }) {
  const hardware = useHardware();
  return (
    <Loaded query={hardware}>
      {(data) => (
        <div className="flex flex-col gap-6">
          <Unread errors={data.errors} />
          {base ? <Pools hardware={data} /> : <DiskTable disks={data.disks} />}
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

function DiskTable({ disks }: { disks: Disk[] }) {
  const { t } = useI18n();
  return (
    <Headed heading={t('machine.disks')}>
      <div className="overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.data.name')}</th>
              <th className="text-right!">{t('machine.size')}</th>
              <th>{t('machine.state')}</th>
            </tr>
          </thead>
          <tbody>
            {disks.map((disk) => (
              <DiskRow key={disk.name} disk={disk} />
            ))}
          </tbody>
        </table>
      </div>
    </Headed>
  );
}

function Pools({ hardware }: { hardware: HardwareState }) {
  const { t } = useI18n();
  const pools = usePools();
  const states = hardware.pools ?? [];
  const pooled = new Set(states.flatMap((each) => each.disks ?? []));
  return (
    <Headed heading={t('machine.disks')}>
      <Failure error={pools.data ? null : pools.error} />
      <div className="overflow-x-auto">
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.data.name')}</th>
              <th className="text-right!">{t('machine.size')}</th>
              <SpaceHead />
              <th>{t('machine.state')}</th>
            </tr>
          </thead>
          <tbody>
            {pools.data?.map((pool) => {
              const state = states.find((each) => each.name === pool.name);
              return (
                <PoolRows
                  key={pool.name}
                  pool={pool}
                  state={state}
                  disks={hardware.disks.filter((disk) => state?.disks?.includes(disk.name))}
                />
              );
            })}
            {hardware.disks
              .filter((disk) => !pooled.has(disk.name))
              .map((disk) => (
                <DiskRow key={disk.name} disk={disk} spaced />
              ))}
          </tbody>
        </table>
      </div>
    </Headed>
  );
}

function PoolRows({
  pool,
  state,
  disks,
}: {
  pool: Pool;
  state: PoolState | undefined;
  disks: Disk[];
}) {
  const { t } = useI18n();
  const format = useFormats();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const renamed = useRenamed(poolPath(pool.name));
  const press = useMenuPress();
  const health = state?.state ?? pool.health;
  const errors = state
    ? state.read_errors + state.write_errors + state.checksum_errors + (state.scrub?.errors ?? 0)
    : 0;
  return (
    <>
      <ContextMenuArea
        items={
          <MenuItem
            icon={Pencil}
            label={t('computers.rename')}
            onSelect={() => setRenaming(true)}
          />
        }
      >
        <tr {...press}>
          <td className="whitespace-nowrap">
            <Unfold open={open} onToggle={() => setOpen(!open)}>
              {shown(pool)}
            </Unfold>
            {renaming && (
              <Rename
                title={pool.title ?? ''}
                name={pool.name}
                renamed={renamed}
                onClose={() => setRenaming(false)}
              />
            )}
          </td>
          <td className={amount}>{format.gigabytes(pool.size)}</td>
          <Space label={shown(pool)} used={pool.allocated} free={pool.free} />
          <td>
            <span className="flex flex-wrap items-center gap-2">
              <Pill tone={health === 'ONLINE' ? 'ok' : 'bad'}>{health}</Pill>
              {errors > 0 && (
                <span className="text-xs text-danger">
                  {format.number(errors)} {t('machine.pool.errors')}
                </span>
              )}
            </span>
          </td>
        </tr>
      </ContextMenuArea>
      {open && disks.map((disk) => <DiskRow key={disk.name} disk={disk} spaced nested />)}
      {open && (
        <tr>
          <td colSpan={6} className="pl-4">
            <Upkeep pool={pool} state={state} />
          </td>
        </tr>
      )}
    </>
  );
}

/** A pool's scrub, the last, how often and one now, with what its errors are. */
function Upkeep({ pool, state }: { pool: Pool; state: PoolState | undefined }) {
  const { t } = useI18n();
  const format = useFormats();
  const path = poolPath(pool.name);
  const scrub = useMachineWrite((api) => api.send('POST', `${path}/scrub`));
  const every = useMachineWrite((api, value: ScrubEvery) =>
    api.send('PUT', path, { scrub_every: value }),
  );
  const busy = scrub.isPending || every.isPending;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
        <span>
          <span className="text-muted">{t('machine.name.technical')}</span>{' '}
          <span className="font-mono">{pool.name}</span>
        </span>
        <span>
          <span className="text-muted">{t('machine.pool.scrub')}</span>{' '}
          {state?.scrub
            ? `${t(`machine.scrub.${state.scrub.state}`)} ${format.date(state.scrub.ended_at ?? state.scrub.started_at)}`
            : t('machine.scrub.never')}
          {!!state?.scrub?.errors && (
            <span className="text-danger">
              {' '}
              · {format.number(state.scrub.errors)} {t('machine.pool.errors')}
            </span>
          )}
        </span>
        {state && (
          <span>
            <span className="text-muted">{t('machine.pool.errorsHeading')}</span>{' '}
            <span className="tabular-nums">
              {[state.read_errors, state.write_errors, state.checksum_errors]
                .map(format.number)
                .join(' / ')}
            </span>
          </span>
        )}
        <span>
          <span className="text-muted">{t('machine.pool.fragmentation')}</span>{' '}
          {format.percent(pool.fragmentation)}
        </span>
        {state && (
          <label className="flex items-center gap-2">
            <span className="text-muted">{t('machine.pool.scrubEvery')}</span>
            <Select
              value={state.scrub_every || 'monthly'}
              disabled={busy}
              onChange={(event) => every.mutate(event.target.value as ScrubEvery)}
              className="w-auto"
            >
              {SCRUB_EVERY.map((each) => (
                <option key={each} value={each}>
                  {t(`machine.scrub.every.${each}`)}
                </option>
              ))}
            </Select>
          </label>
        )}
        <Button
          disabled={busy || state?.scrub?.state === 'scanning'}
          onClick={() => scrub.mutate(undefined)}
        >
          {t('machine.scrub.now')}
        </Button>
      </div>
      <Failure error={scrub.error ?? every.error} />
    </div>
  );
}

/** What a disk is, in the words its row and its fault share. */
export function useDiskAbout() {
  const { t } = useI18n();
  const format = useFormats();
  return ({ model, transport, rotational, smart }: Disk) =>
    [
      model,
      transport,
      rotational && t('machine.disk.hdd'),
      smart.temperature !== undefined && format.celsius(smart.temperature),
      smart.power_on_hours !== undefined && `${format.number(smart.power_on_hours)} h`,
      smart.percent_used !== undefined &&
        `${format.percent(smart.percent_used)} ${t('machine.disk.used')}`,
    ].filter(Boolean);
}

function DiskRow({ disk, spaced, nested }: { disk: Disk; spaced?: boolean; nested?: boolean }) {
  const { t } = useI18n();
  const format = useFormats();
  const { smart } = disk;
  const about = useDiskAbout()(disk);
  const faults = [
    smart.media_errors && `${format.number(smart.media_errors)} ${t('machine.disk.mediaErrors')}`,
    smart.reallocated_sectors &&
      `${format.number(smart.reallocated_sectors)} ${t('machine.disk.reallocated')}`,
    smart.pending_sectors && `${format.number(smart.pending_sectors)} ${t('machine.disk.pending')}`,
  ].filter(Boolean);
  return (
    <tr>
      <td className={`min-w-56 ${nested ? 'pl-4' : ''}`}>
        <span className="font-mono text-xs">{disk.name}</span>
        <span className="block text-xs text-muted">{about.join(' · ')}</span>
      </td>
      <td className={amount}>{format.gigabytes(disk.size)}</td>
      {spaced && <td colSpan={3} />}
      <td>
        <span className="flex flex-wrap items-center gap-2">
          {smart.error ? (
            <span className="text-muted" title={smart.error}>
              —
            </span>
          ) : smart.passed === null ? (
            <Pill tone="quiet">{t('machine.smart.unknown')}</Pill>
          ) : (
            <Pill tone={smart.passed ? 'ok' : 'bad'}>
              {t(smart.passed ? 'machine.smart.passed' : 'machine.smart.failed')}
            </Pill>
          )}
          {faults.length > 0 && <span className="text-xs text-danger">{faults.join(' · ')}</span>}
        </span>
      </td>
    </tr>
  );
}
