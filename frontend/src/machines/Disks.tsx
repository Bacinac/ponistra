import { Pencil, Replace } from 'lucide-react';
import { useState, type FormEvent, type HTMLAttributes, type ReactNode } from 'react';
import { Cancel, Labelled, Modal } from '../dialogs';
import { Headed, Unfold } from '../headed';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { ContextMenuArea, MenuItem } from '../menu';
import { useMenuPress } from '../press';
import {
  poolPath,
  SCRUB_EVERY,
  useHardware,
  useMachineWrite,
  usePoolHistory,
  usePools,
  useRenamed,
  usePoolState,
} from './api';
import type { HardwareState, Pool, PoolDevice, PoolState, ScrubEvery } from './contract';
import { shown } from './names';
import { Plot } from './Chart';
import { Rename } from './Rename';
import {
  amount,
  Failure,
  Fact,
  Facts,
  Loaded,
  Meter,
  Problem,
  Space,
  SpaceHead,
  table,
  useFormats,
} from './parts';
import { Button, Check, Select, Status, Wide } from '../controls';

type Disk = HardwareState['disks'][number];
// The machine's own pool, a partition of the disk it runs from, which moves with that disk.
const SYSTEM_POOL = 'ponistra';

// Within this many days of being full a pool says so on its row, as its alert does.
const SOON = 30;
const DAY = 86_400_000;

/** A pool's or a device's ZFS state in the page's language; a state Ponistra does not know yet
 * stands as ZFS said it. */
export const stateWord = (state: string, t: (key: MessageKey) => string) => {
  const key = `machine.pool.state.${state}`;
  return isMessageKey(key) ? t(key) : state;
};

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
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.data.name')}</th>
              <th className="text-right!">{t('machine.size')} GB</th>
              <th>{t('machine.state')}</th>
            </tr>
          </thead>
          <tbody>
            {disks.map((disk) => (
              <DiskRow key={disk.name} disk={disk} />
            ))}
          </tbody>
        </table>
      </Wide>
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
      <Wide>
        <table className={table}>
          <thead>
            <tr>
              <th>{t('machine.data.name')}</th>
              <th className="text-right!">{t('machine.size')} GB</th>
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
                  all={hardware.disks}
                  spare={hardware.disks.filter((disk) => !pooled.has(disk.name))}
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
      </Wide>
    </Headed>
  );
}

/** A pool's row and, opened, its devices and upkeep, read again now and while it resilvers. */
function PoolRows({
  pool,
  state: heard,
  all,
  spare,
}: {
  pool: Pool;
  state: PoolState | undefined;
  all: Disk[];
  /** The disks in no pool, which may take a device's place. */
  spare: Disk[];
}) {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const renamed = useRenamed(poolPath(pool.name));
  const press = useMenuPress();
  const live = usePoolState(pool.name, open && !!heard?.devices);
  const state = live.data ?? heard;
  const locked = pool.name === SYSTEM_POOL || state?.resilver?.state === 'scanning';
  const health = state?.state ?? pool.health;
  const errors = state
    ? state.read_errors + state.write_errors + state.checksum_errors + (state.scrub?.errors ?? 0)
    : 0;
  const soon = !!pool.full_at && Date.parse(pool.full_at) - Date.now() < SOON * DAY;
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
          <td className={amount}>{format.gb(pool.size)}</td>
          <Space label={shown(pool)} used={pool.allocated} free={pool.free} />
          <td>
            <Status
              state={health !== 'ONLINE' || errors > 0 ? 'critical' : soon ? 'warning' : 'ok'}
              label={[
                stateWord(health, t),
                errors > 0 && tCount('machine.pool.errors', errors),
                soon && `${t('machine.pool.fullAt')} ${format.date(pool.full_at)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          </td>
        </tr>
      </ContextMenuArea>
      {open &&
        (state?.devices
          ? state.devices.map((device) => (
              <DeviceRow
                key={device.guid}
                pool={pool.name}
                device={device}
                disk={all.find((disk) => disk.name === device.disk)}
                spare={spare}
                locked={locked}
              />
            ))
          : all
              .filter((disk) => state?.disks?.includes(disk.name))
              .map((disk) => <DiskRow key={disk.name} disk={disk} spaced nested />))}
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
  const { t, tCount } = useI18n();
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
              · {tCount('machine.pool.errors', state.scrub.errors)}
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
          {format.wholePercent(pool.fragmentation)}
        </span>
        {state?.resilver && (
          <span className="flex items-center gap-2">
            <span className="text-muted">{t('machine.pool.resilver')}</span>
            {state.resilver.state === 'scanning' ? (
              <span className="w-40">
                <Meter
                  kind="progress"
                  label={t('machine.pool.resilver')}
                  share={
                    state.resilver.to_examine
                      ? ((state.resilver.issued ?? 0) / state.resilver.to_examine) * 100
                      : 0
                  }
                />
              </span>
            ) : (
              `${t(`machine.scrub.${state.resilver.state}`)} ${format.date(state.resilver.ended_at ?? state.resilver.started_at)}`
            )}
          </span>
        )}
        {pool.full_at !== undefined && (
          <span>
            <span className="text-muted">{t('machine.pool.filling')}</span>{' '}
            {pool.full_at
              ? `${t('machine.pool.fullAt')} ${format.date(pool.full_at)}`
              : t('machine.pool.notFilling')}
          </span>
        )}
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
          disabled={
            busy || state?.scrub?.state === 'scanning' || state?.resilver?.state === 'scanning'
          }
          onClick={() => scrub.mutate(undefined)}
        >
          {t('machine.scrub.now')}
        </Button>
      </div>
      <Failure error={scrub.error ?? every.error} />
      {pool.full_at === undefined || (state && !state.devices) ? (
        <p role="alert" className="text-sm text-danger">
          {t('machine.pool.outdated')}
        </p>
      ) : (
        <Filling pool={pool} />
      )}
    </div>
  );
}

/** How the pool filled, a point a day. */
function Filling({ pool }: { pool: Pool }) {
  const { t } = useI18n();
  const format = useFormats();
  const history = usePoolHistory(pool.name);
  const points = history.data?.find((each) => each.name === pool.name)?.points ?? [];
  if (history.error) return <Failure error={history.error} />;
  if (points.length < 2) return null;
  return (
    <Plot
      title={t('machine.pool.filling')}
      times={points.map(({ at }) => new Date(at))}
      series={[{ label: t('machine.pool.used'), values: points.map(({ allocated }) => allocated) }]}
      format={format.space}
      whole={pool.size}
    />
  );
}

/** What a disk is, in the words its row and its fault share. */
function useDiskAbout() {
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
        `${format.wholePercent(smart.percent_used)} ${t('machine.disk.used')}`,
    ].filter(Boolean);
}

function DiskRow({
  disk,
  spaced,
  nested,
  row,
  after,
}: {
  disk: Disk;
  spaced?: boolean;
  nested?: boolean;
  row?: HTMLAttributes<HTMLTableRowElement>;
  /** What the row says after the disk's own state: its place in a pool. */
  after?: ReactNode;
}) {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const { smart } = disk;
  const about = useDiskAbout()(disk);
  const faults = [
    smart.media_errors && tCount('machine.disk.mediaErrors', smart.media_errors),
    smart.reallocated_sectors && tCount('machine.disk.reallocated', smart.reallocated_sectors),
    smart.pending_sectors && tCount('machine.disk.pending', smart.pending_sectors),
  ].filter(Boolean);
  return (
    <tr {...row}>
      <td className={`min-w-56 ${nested ? 'pl-4' : ''}`}>
        <span className="font-mono text-xs">{disk.name}</span>
        <span className="block text-xs text-muted">{about.join(' · ')}</span>
      </td>
      <td className={amount}>{format.gb(disk.size)}</td>
      {spaced && <td colSpan={3} />}
      <td>
        <span className="flex flex-wrap items-center gap-2">
          {smart.error ? (
            <Status state="off" label={smart.error} />
          ) : (
            <Status
              state={
                smart.passed === false
                  ? 'critical'
                  : faults.length > 0
                    ? 'warning'
                    : smart.passed
                      ? 'ok'
                      : 'off'
              }
              label={[
                t(
                  smart.passed === null
                    ? 'machine.smart.unknown'
                    : smart.passed
                      ? 'machine.smart.passed'
                      : 'machine.smart.failed',
                ),
                ...faults,
              ].join(' · ')}
            />
          )}
          {after}
        </span>
      </td>
    </tr>
  );
}

/** A device of a pool: its disk's row, or the device alone while its disk is missing, with its
 * state in the pool and the replacing of its disk. */
function DeviceRow({
  pool,
  device,
  disk,
  spare,
  locked,
}: {
  pool: string;
  device: PoolDevice;
  disk: Disk | undefined;
  spare: Disk[];
  locked: boolean;
}) {
  const { t, tCount } = useI18n();
  const press = useMenuPress();
  const [replacing, setReplacing] = useState(false);
  const can = !locked && !device.replacing;
  const errors = device.read_errors + device.write_errors + device.checksum_errors;
  const after = (
    <>
      {(device.state !== 'ONLINE' || errors > 0) && (
        <Status
          state="critical"
          label={[
            device.state !== 'ONLINE' && stateWord(device.state, t),
            errors > 0 && tCount('machine.pool.errors', errors),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      )}
      {device.replacing && <Status state="busy" label={t('machine.pool.replacing')} />}
      {device.state !== 'ONLINE' && can && (
        <Button onClick={() => setReplacing(true)}>{t('machine.pool.replace')}</Button>
      )}
      {replacing && (
        <ReplaceDisk
          pool={pool}
          device={device}
          old={disk}
          spare={spare}
          onClose={() => setReplacing(false)}
        />
      )}
    </>
  );
  return (
    <ContextMenuArea
      items={
        <MenuItem
          icon={Replace}
          label={t('machine.pool.replace')}
          disabled={!can}
          onSelect={() => setReplacing(true)}
        />
      }
    >
      {disk ? (
        <DiskRow disk={disk} spaced nested row={press} after={after} />
      ) : (
        <tr {...press}>
          <td className="min-w-56 pl-4">
            <span className="font-mono text-xs">{device.name}</span>
            <span className="block text-xs text-muted">{device.vdev}</span>
          </td>
          <td />
          <td colSpan={3} />
          <td>
            <span className="flex flex-wrap items-center gap-2">{after}</span>
          </td>
        </tr>
      )}
    </ContextMenuArea>
  );
}

/** Puts a disk in no pool in a device's place; the pool resilvers onto it. */
function ReplaceDisk({
  pool,
  device,
  old,
  spare,
  onClose,
}: {
  pool: string;
  device: PoolDevice;
  old: Disk | undefined;
  spare: Disk[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const about = useDiskAbout();
  const fits = (disk: Disk) => !old || disk.size >= old.size;
  const [disk, setDisk] = useState(spare.find(fits)?.name ?? '');
  const [wipe, setWipe] = useState(false);
  const replace = useMachineWrite((api, body: { device: string; disk: string; wipe: boolean }) =>
    api.send('POST', `${poolPath(pool)}/replace`, body),
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    replace.mutate({ device: device.name, disk, wipe }, { onSuccess: onClose });
  };
  return (
    <Modal heading={t('machine.pool.replace')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Facts>
          <Fact label="machine.pool.replaced">
            <span className="font-mono text-xs">{old?.name ?? device.name}</span>
            {old && <span className="block text-xs text-muted">{about(old).join(' · ')}</span>}
          </Fact>
        </Facts>
        {disk ? (
          <Labelled label={t('machine.pool.newDisk')}>
            {(id) => (
              <Select id={id} value={disk} onChange={(event) => setDisk(event.target.value)}>
                {spare.map((each) => (
                  <option key={each.name} value={each.name} disabled={!fits(each)}>
                    {[each.name, format.space(each.size), each.model].join(' · ')}
                  </option>
                ))}
              </Select>
            )}
          </Labelled>
        ) : (
          <Problem message={t('machine.pool.noSpare')} />
        )}
        <Check label={t('machine.pool.wipe')} checked={wipe} disabled={!disk} onChange={setWipe} />
        <Problem message={replace.error?.message ?? null} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <Button type="submit" tone="primary" disabled={replace.isPending || !disk}>
            {t('machine.pool.replace')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
