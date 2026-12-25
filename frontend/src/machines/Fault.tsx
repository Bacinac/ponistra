import { createContext, useContext, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Activity,
  Archive,
  ArchiveRestore,
  BatteryWarning,
  Box,
  Cable,
  Camera,
  Cog,
  Copy,
  Database,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  Network,
  Power,
  RefreshCw,
  Repeat,
  RotateCw,
  ShieldCheck,
  Square,
  TrendingUp,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { Button, Status } from '../controls';
import { useI18n } from '../i18n';
import { MenuItem, RowActions } from '../menu';
import { softButton } from '../styles';
import {
  diskSelfTestPath,
  guestPath,
  poolPath,
  underway,
  useAlerts,
  useBackup,
  useGuest,
  useGuestUpdates,
  useHardware,
  useMachine,
  useMachineWrite,
  type WordedAlert,
} from './api';
import type { AlertKind, HardwareState, Machine } from './contract';
import { useUpdatesSwitch } from './GuestSettings';
import { Failure, useFormats } from './parts';
import { useRestart } from './Restart';
import { useSlots, type Ignoring } from './slots';

/** The page of a machine a fault is settled on, under the machine's root, by what the alert is
 * about, with the tab of a guest's page as `?tab=`; one the machine's pages have no place for stays
 * on its overview. An agent older than `kind` sends none. */
export function placeOf({ kind, subject }: { kind?: AlertKind; subject?: string }): string {
  switch (kind) {
    case 'guest':
      return subject ? `guests/${encodeURIComponent(subject)}` : 'guests';
    case 'guest-updates':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=details` : 'guests';
    case 'guest-snapshots':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=storage` : 'guests';
    case 'standby':
    case 'backup-test':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=backup` : 'guests';
    case 'backup':
    case 'backup-repository':
      return 'backups';
    case 'disk':
    case 'pool':
    case 'pool-space':
    case 'pool-export':
    case 'pool-sync':
    case 'pool-filling':
    case 'scrub':
    case 'filesystem':
    case 'replication':
      return 'storage';
    case 'restart':
    case 'update':
    case 'ups':
      return 'system';
    case 'pressure':
      return 'pressure';
    case 'network':
    case 'carrier':
      return 'network';
    default:
      return '';
  }
}

/** Whether a raised alert is one its managers ignore: as long as it says what it said then. */
export const ignoredIn = (ignoring: Ignoring | undefined, alert: { id: string; text: string }) =>
  ignoring?.ignored[alert.id] === alert.text;

/** The machine's root and the page open under it, which the routes of a machine give; outside
 * them none is open, so a fault leads to its page from anywhere. */
export const Place = createContext<{ base: string; at?: string }>({ base: '', at: '' });

/** Where a line's own note stands under it: beneath its text and its actions. */
export const BELOW = 'col-span-2 col-start-2 text-xs';

/** What each kind of fault is about, drawn where the fault is listed. */
const KIND_ICONS: Record<AlertKind, LucideIcon> = {
  pressure: Gauge,
  filesystem: HardDrive,
  'pool-space': Database,
  'pool-filling': TrendingUp,
  pool: Database,
  'pool-export': Database,
  'pool-sync': Database,
  scrub: ShieldCheck,
  disk: HardDrive,
  guest: Box,
  'guest-updates': RefreshCw,
  'guest-snapshots': Camera,
  battery: BatteryWarning,
  ups: BatteryWarning,
  update: RotateCw,
  units: Cog,
  restart: Power,
  network: Network,
  carrier: Cable,
  backup: Archive,
  'backup-test': ArchiveRestore,
  'backup-repository': Archive,
  standby: Copy,
  replication: Repeat,
  fault: Wrench,
};

/** One fault's line wherever a fault is shown, of a Ponistra OS machine or of a server without it:
 * the icon of what it is about (`icon`) coloured by how grave, with its words (`text`) and when it
 * came in its tooltip; beside it the `names` it is about (the way to its place where given) and
 * the `figures` that measure it; `actions` at its end (`RowActions`), and `children` under it,
 * each standing in `BELOW`. A fault given no names shows its `text` instead. */
export function FaultLine({
  critical,
  icon,
  text,
  names,
  figures = [],
  to,
  since,
  until,
  actions,
  children,
}: {
  critical: boolean;
  icon?: LucideIcon;
  text: ReactNode;
  names?: string[];
  figures?: string[];
  to?: string;
  since?: string | null;
  until?: string | null;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const format = useFormats();
  const grave = t(critical ? 'machine.alert.critical' : 'machine.alert.warning');
  const when = since && `${format.date(since)}${until ? ` – ${format.date(until)}` : ''}`;
  const shown = names?.length ? names.join(' · ') : names ? '' : text;
  const name = !shown ? null : to?.startsWith('#') ? (
    <a href={to} className="font-medium hover:underline">
      {shown}
    </a>
  ) : to ? (
    <Link to={to} className="font-medium hover:underline">
      {shown}
    </Link>
  ) : (
    <span className={until ? 'text-muted' : 'font-medium'}>{shown}</span>
  );
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 text-sm">
      <span className="flex h-8 items-center">
        <Status
          state={critical ? 'critical' : 'warning'}
          icon={icon}
          muted={!!until}
          size={18}
          label={[typeof text === 'string' ? `${grave}: ${text}` : grave, when]
            .filter(Boolean)
            .join(' · ')}
        />
      </span>
      <span className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
        {name}
        {figures.length > 0 && (
          <span className="text-xs text-muted tabular-nums">{figures.join(' · ')}</span>
        )}
      </span>
      {actions ?? <span />}
      {children}
    </li>
  );
}

/** One fault of a machine wherever it is shown: what it is, since when, the way to its page from
 * any other and what can be done about it; `of` names the machine where several are listed. */
export function Fault({ alert, of }: { alert: WordedAlert; of?: string }) {
  const { language } = useI18n();
  const { base, at } = useContext(Place);
  const place = placeOf(alert);
  const raised = !alert.cleared_at;
  const said = alert.said?.[language] ?? alert.text;
  const brief = alert.brief?.[language];
  return (
    <FaultLine
      critical={alert.severity === 'critical'}
      icon={alert.kind && KIND_ICONS[alert.kind]}
      text={of ? `${of} · ${said}` : said}
      names={brief && (of ? [of, ...brief.names] : brief.names)}
      figures={brief?.figures}
      to={raised && place !== at ? (place ? `${base}/${place}` : base) : undefined}
      since={alert.raised_at}
      until={alert.cleared_at}
      actions={raised ? <Actions alert={alert} /> : undefined}
    >
      {raised && alert.kind === 'disk' && <DiskBelow subject={alert.subject} />}
    </FaultLine>
  );
}

/** The actions at a line's end and, under them, what went wrong with one. */
function Cell({
  main,
  items,
  errors = [],
}: {
  main?: ReactNode;
  items: ReactNode;
  errors?: (Error | null)[];
}) {
  return (
    <span className="flex flex-col items-end">
      <RowActions main={main}>{items}</RowActions>
      {errors.map((error, at) => (
        <Failure key={at} error={error} />
      ))}
    </span>
  );
}

/** Ignoring an alert, or hearing it again, as an item of its line's menu. */
function useIgnore(alert: WordedAlert): { item: ReactNode; error: Error | null } {
  const { t } = useI18n();
  const { ignoring } = useSlots();
  const all = useAlerts().data;
  if (!ignoring) return { item: null, error: null };
  const ids = (all ?? [])
    .filter((each) => each.id !== alert.id && ignoredIn(ignoring, each))
    .map((each) => each.id);
  const ignored = ignoredIn(ignoring, alert);
  return {
    item: (
      <MenuItem
        key="ignore"
        icon={ignored ? Eye : EyeOff}
        label={t(ignored ? 'machine.alert.heed' : 'machine.alert.ignore')}
        disabled={ignoring.pending}
        onSelect={() => ignoring.set(ignored ? ids : [...ids, alert.id])}
      />
    ),
    error: ignoring.error,
  };
}

function Actions({ alert }: { alert: WordedAlert }) {
  const ignore = useIgnore(alert);
  const machine = useMachine().data;
  const errors = [ignore.error];
  const at = { subject: alert.subject, ignore: ignore.item, errors };
  switch (alert.kind) {
    case 'guest':
      return <GuestStart {...at} />;
    case 'guest-updates':
      return <GuestUpdates {...at} />;
    case 'backup':
      if (!alert.subject) return <Rule {...at} />;
      break;
    case 'backup-test':
      return <RestoreTest {...at} />;
    case 'update':
      if (machine) return <Restart machine={machine} {...at} />;
      break;
    case 'disk':
      return <DiskActions {...at} />;
    case 'pool':
    case 'scrub':
      return <PoolScrub {...at} />;
    case 'carrier':
      return <PortChange {...at} />;
  }
  return <Cell items={ignore.item} errors={errors} />;
}

type At = { subject: string; ignore: ReactNode; errors: (Error | null)[] };

function GuestStart({ subject, ignore, errors }: At) {
  const { t } = useI18n();
  const found = useGuest(subject).data;
  const act = useMachineWrite((api) => api.send('POST', `${guestPath(subject)}/start`, {}));
  const stopped = !!found && found.status !== 'Running' && !underway(found);
  return (
    <Cell
      main={
        stopped && (
          <Button
            tone="soft"
            disabled={act.isPending || act.isSuccess}
            onClick={() => act.mutate(undefined)}
          >
            {t('machine.guest.start')}
          </Button>
        )
      }
      items={ignore}
      errors={[...errors, act.error]}
    />
  );
}

function GuestUpdates({ subject, ignore, errors }: At) {
  const { t } = useI18n();
  const { updates, busy, set, error } = useUpdatesSwitch(subject);
  const unfinished = !!useGuestUpdates(subject).data?.restart_since;
  const act = useMachineWrite((api) => api.send('POST', `${guestPath(subject)}/restart`, {}));
  return (
    <Cell
      main={
        updates.data?.unattended === false && (
          <Button tone="soft" disabled={busy} onClick={() => set(true)}>
            {t(busy ? 'machine.guest.updates.changing' : 'machine.guest.updates.on')}
          </Button>
        )
      }
      items={[
        unfinished && (
          <MenuItem
            key="restart"
            icon={RotateCw}
            label={t('machine.guest.restart')}
            disabled={act.isPending || act.isSuccess}
            onSelect={() => act.mutate(undefined)}
          />
        ),
        ignore,
      ]}
      errors={[...errors, error, act.error]}
    />
  );
}

function Rule({ ignore, errors }: At) {
  const { t } = useI18n();
  const { base } = useContext(Place);
  const backup = useBackup().data;
  return (
    <Cell
      main={
        backup && (
          <Link to={`${base}/backups?backup=`} className={softButton}>
            {t(backup.rule ? 'machine.backup.edit' : 'machine.backup.set')}
          </Link>
        )
      }
      items={ignore}
      errors={errors}
    />
  );
}

function Restart({ machine, ignore, errors }: At & { machine: Machine }) {
  const restart = useRestart(machine);
  return (
    <>
      <Cell items={[restart.item, ignore]} errors={errors} />
      <span className={`${BELOW} flex flex-col gap-1`}>{restart.said}</span>
    </>
  );
}

function RestoreTest({ subject, ignore, errors }: At) {
  const { t } = useI18n();
  const test = useMachineWrite((api) => api.send('POST', '/v1/backup/test', { guest: subject }));
  return (
    <Cell
      main={
        <Button
          tone="soft"
          disabled={test.isPending || test.isSuccess}
          onClick={() => test.mutate(undefined)}
        >
          {t('machine.backup.test.run')}
        </Button>
      }
      items={ignore}
      errors={[...errors, test.error]}
    />
  );
}

/** The network's change with the port of the alert chosen, on the machine's page of it. */
function PortChange({ subject, ignore, errors }: At) {
  const { t } = useI18n();
  const { base } = useContext(Place);
  return (
    <Cell
      main={
        <Link to={`${base}/network?port=${encodeURIComponent(subject)}`} className={softButton}>
          {t('machine.network.change')}
        </Link>
      }
      items={ignore}
      errors={errors}
    />
  );
}

type Pools = NonNullable<HardwareState['pools']>;

function useScrub(pool: string, pools: Pools) {
  const { t } = useI18n();
  const scrub = useMachineWrite((api) => api.send('POST', `${poolPath(pool)}/scrub`));
  const scanning = pools.find((each) => each.name === pool)?.scrub?.state === 'scanning';
  return {
    label: pools.length > 1 ? `${t('machine.scrub.now')} ${pool}` : t('machine.scrub.now'),
    disabled: scrub.isPending || scrub.isSuccess || scanning,
    run: () => scrub.mutate(undefined),
    error: scrub.error,
  };
}

function PoolScrub({ subject, ignore, errors }: At) {
  const pools = useHardware().data?.pools ?? [];
  const scrub = useScrub(subject, pools);
  const known = pools.some((each) => each.name === subject);
  return (
    <Cell
      main={
        known && (
          <Button tone="soft" disabled={scrub.disabled} onClick={scrub.run}>
            {scrub.label}
          </Button>
        )
      }
      items={ignore}
      errors={[...errors, scrub.error]}
    />
  );
}

type Disk = HardwareState['disks'][number];

/** The disk an alert names by its serial number, one without one by its name; while a self-test
 * runs, read again until it ends. */
function useAlertDisk(subject: string) {
  const first = useHardware();
  const testing = !!first.data?.disks.some((each) => each.smart.self_test?.state === 'running');
  const hardware = useHardware(testing).data;
  const disk = hardware?.disks.find((each) => (each.serial || each.name) === subject);
  return { disk, pools: hardware?.pools ?? [] };
}

/** A disk's alert: a scrub of the pool it carries, and in its menu the other pools' scrubs and
 * its self-tests. */
function DiskActions({ subject, ignore, errors }: At) {
  const { disk, pools } = useAlertDisk(subject);
  const carrying = disk ? pools.filter((each) => each.disks?.includes(disk.name)) : [];
  return (
    <DiskCell
      disk={disk}
      pools={pools}
      carrying={carrying.map((each) => each.name)}
      ignore={ignore}
      errors={errors}
    />
  );
}

function DiskCell({
  disk,
  pools,
  carrying,
  ignore,
  errors,
}: {
  disk: Disk | undefined;
  pools: Pools;
  carrying: string[];
  ignore: ReactNode;
  errors: (Error | null)[];
}) {
  const { t } = useI18n();
  const first = useScrub(carrying[0] ?? '', pools);
  const second = useScrub(carrying[1] ?? '', pools);
  const path = diskSelfTestPath(disk?.name ?? '');
  const start = useMachineWrite((api, kind: 'short' | 'long') => api.send('POST', path, { kind }));
  const stop = useMachineWrite((api) => api.send('DELETE', path));
  const running = disk?.smart.self_test?.state === 'running';
  const busy = start.isPending || stop.isPending;
  const tests = !!disk?.smart.can_self_test;
  return (
    <Cell
      main={
        carrying[0] && (
          <Button tone="soft" disabled={first.disabled} onClick={first.run}>
            {first.label}
          </Button>
        )
      }
      items={[
        carrying[1] && (
          <MenuItem
            key="scrub"
            icon={ShieldCheck}
            label={second.label}
            disabled={second.disabled}
            onSelect={second.run}
          />
        ),
        tests &&
          (running ? (
            <MenuItem
              key="stop"
              icon={Square}
              label={t('machine.disk.selfTest.stop')}
              disabled={busy}
              onSelect={() => stop.mutate(undefined)}
            />
          ) : (
            (['short', 'long'] as const).map((kind) => (
              <MenuItem
                key={kind}
                icon={Activity}
                label={t(`machine.disk.selfTest.${kind}`)}
                disabled={busy}
                onSelect={() => start.mutate(kind)}
              />
            ))
          )),
        ignore,
      ]}
      errors={[...errors, first.error, second.error, start.error ?? stop.error]}
    />
  );
}

/** Under a disk's alert wherever it stands: what its SMART says, or that its Ponistra OS cannot
 * test it. */
function DiskBelow({ subject }: { subject: string }) {
  const { t } = useI18n();
  const { disk } = useAlertDisk(subject);
  if (!disk) return null;
  return disk.smart.can_self_test === undefined ? (
    <p role="alert" className={`${BELOW} text-danger`}>
      {t('machine.disk.selfTest.outdated')}
    </p>
  ) : (
    <DiskAbout disk={disk} />
  );
}

/** What the disk's SMART says of its health: spare and wear, each error count since it was first
 * read and since when it rises, and its last self-test. */
function DiskAbout({ disk }: { disk: Disk }) {
  const { t, tCount } = useI18n();
  const format = useFormats();
  const { smart } = disk;
  const test = smart.self_test;
  const counts = (disk.error_counts ?? []).map((each) => {
    const named = {
      media_errors: 'machine.disk.mediaErrors',
      reallocated_sectors: 'machine.disk.reallocated',
      pending_sectors: 'machine.disk.pending',
    } as const;
    const now = each.rising_since
      ? t('machine.disk.rising')
          .replace('{since}', format.date(each.rising_since))
          .replace('{from}', format.number(each.rose_from ?? 0))
      : each.rose_at
        ? `${t('machine.disk.rose')} ${format.date(each.rose_at)}`
        : t('machine.disk.unchanged').replace('{since}', format.date(each.since));
    return `${tCount(named[each.count], each.value)}, ${now}`;
  });
  const said = [
    disk.model,
    smart.available_spare !== undefined &&
      t('machine.disk.spare')
        .replace('{value}', format.wholePercent(smart.available_spare))
        .replace('{threshold}', format.wholePercent(smart.available_spare_threshold ?? 0)),
    smart.percent_used !== undefined &&
      `${format.wholePercent(smart.percent_used)} ${t('machine.disk.used')}`,
    ...counts,
    test &&
      [
        test.kind
          ? `${t('machine.disk.selfTest')} ${t(`machine.disk.selfTest.kind.${test.kind}`)}:`
          : `${t('machine.disk.selfTest')}:`,
        t(`machine.disk.selfTest.state.${test.state}`),
        test.state === 'running' && test.progress !== undefined && format.percent(test.progress),
        test.state !== 'running' &&
          test.power_on_hours !== undefined &&
          smart.power_on_hours !== undefined &&
          (smart.power_on_hours > test.power_on_hours
            ? t('machine.disk.selfTest.ago').replace(
                '{hours}',
                format.number(smart.power_on_hours - test.power_on_hours),
              )
            : t('machine.disk.selfTest.lastHour')),
      ]
        .filter(Boolean)
        .join(' '),
  ].filter(Boolean);
  return <span className={`${BELOW} text-muted`}>{said.join(' · ')}</span>;
}
