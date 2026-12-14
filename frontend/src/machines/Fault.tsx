import { createContext, useContext, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '../controls';
import { useI18n } from '../i18n';
import { button } from '../styles';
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
  type Alert,
  type HardwareState,
  type Machine,
} from './api';
import { UpdatesOn } from './GuestSettings';
import { Failure, Pill, useFormats } from './parts';
import { useRestart } from './Restart';
import { useSlots, type Ignoring } from './slots';

/** The page of a machine a fault is settled on, under the machine's root, by what the alert is
 * about, with the tab of a guest's page as `?tab=`; one the machine's pages have no place for stays
 * on its overview. An agent older than `kind` sends none. */
export function placeOf({ kind, subject }: { kind?: string; subject?: string }): string {
  switch (kind) {
    case 'guest':
      return subject ? `guests/${encodeURIComponent(subject)}` : 'guests';
    case 'guest-updates':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=details` : 'guests';
    case 'standby':
    case 'backup-test':
      return subject ? `guests/${encodeURIComponent(subject)}?tab=backup` : 'guests';
    case 'backup':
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

/** One fault's line wherever a fault is shown, of a Ponistra OS machine or of a server without it:
 * how grave, what it is (the way to its place where given), since when, and `children`, what can
 * be done about it, ignoring it last. */
export function FaultLine({
  critical,
  text,
  to,
  since,
  until,
  children,
}: {
  critical: boolean;
  text: ReactNode;
  to?: string;
  since?: string | null;
  until?: string | null;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const format = useFormats();
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <Pill tone={critical && !until ? 'bad' : 'quiet'}>
        {t(critical ? 'machine.alert.critical' : 'machine.alert.warning')}
      </Pill>
      {to?.startsWith('#') ? (
        <a href={to} className="hover:underline">
          {text}
        </a>
      ) : to ? (
        <Link to={to} className="hover:underline">
          {text}
        </Link>
      ) : (
        <span className={until ? 'text-muted' : ''}>{text}</span>
      )}
      {since && (
        <span className="text-xs text-muted">
          {format.date(since)}
          {until && ` – ${format.date(until)}`}
        </span>
      )}
      {children}
    </li>
  );
}

/** One fault of a machine wherever it is shown: what it is, since when, the way to its page from
 * any other and what can be done about it; `of` names the machine where several are listed. */
export function Fault({ alert, of }: { alert: Alert; of?: string }) {
  const { language } = useI18n();
  const { base, at } = useContext(Place);
  const place = placeOf(alert);
  const raised = !alert.cleared_at;
  const said = alert.said?.[language] ?? alert.text;
  return (
    <FaultLine
      critical={alert.severity === 'critical'}
      text={of ? `${of} · ${said}` : said}
      to={raised && place !== at ? (place ? `${base}/${place}` : base) : undefined}
      since={alert.raised_at}
      until={alert.cleared_at}
    >
      {raised && <Remedy alert={alert} />}
      {raised && <Ignore alert={alert} />}
    </FaultLine>
  );
}

function Ignore({ alert }: { alert: Alert }) {
  const { t } = useI18n();
  const { ignoring } = useSlots();
  const all = useAlerts().data;
  if (!ignoring) return null;
  const ids = (all ?? [])
    .filter((each) => each.id !== alert.id && ignoredIn(ignoring, each))
    .map((each) => each.id);
  const ignored = ignoredIn(ignoring, alert);
  return (
    <>
      <Button
        disabled={ignoring.pending}
        onClick={() => ignoring.set(ignored ? ids : [...ids, alert.id])}
      >
        {t(ignored ? 'machine.alert.heed' : 'machine.alert.ignore')}
      </Button>
      <Failure error={ignoring.error} />
    </>
  );
}

function Remedy({ alert }: { alert: Alert }) {
  const machine = useMachine().data;
  switch (alert.kind) {
    case 'guest':
      return <Stopped guest={alert.subject} />;
    case 'guest-updates':
      return (
        <>
          <UpdatesOn guest={alert.subject} />
          <Unfinished guest={alert.subject} />
        </>
      );
    case 'backup':
      return alert.subject ? null : <Rule />;
    case 'backup-test':
      return <RestoreTest guest={alert.subject} />;
    case 'update':
      return machine ? <Restart machine={machine} /> : null;
    case 'disk':
      return <DiskRemedy subject={alert.subject} />;
    case 'pool':
    case 'scrub':
      return <PoolScrub pool={alert.subject} />;
    case 'carrier':
      return <PortChange port={alert.subject} />;
    default:
      return null;
  }
}

function GuestAct({ guest, action }: { guest: string; action: 'start' | 'restart' }) {
  const { t } = useI18n();
  const act = useMachineWrite((api) => api.send('POST', `${guestPath(guest)}/${action}`, {}));
  return (
    <>
      <Button disabled={act.isPending || act.isSuccess} onClick={() => act.mutate(undefined)}>
        {t(`machine.guest.${action}`)}
      </Button>
      <Failure error={act.error} />
    </>
  );
}

function Stopped({ guest }: { guest: string }) {
  const found = useGuest(guest).data;
  if (!found || found.status === 'Running' || underway(found)) return null;
  return <GuestAct guest={guest} action="start" />;
}

function Unfinished({ guest }: { guest: string }) {
  if (!useGuestUpdates(guest).data?.restart_since) return null;
  return <GuestAct guest={guest} action="restart" />;
}

function Rule() {
  const { t } = useI18n();
  const { base } = useContext(Place);
  const backup = useBackup().data;
  if (!backup) return null;
  return (
    <Link to={`${base}/backups?backup=`} className={button}>
      {t(backup.rule ? 'machine.backup.edit' : 'machine.backup.set')}
    </Link>
  );
}

function Restart({ machine }: { machine: Machine }) {
  const restart = useRestart(machine);
  return (
    <>
      {restart.button}
      {restart.said}
    </>
  );
}

function RestoreTest({ guest }: { guest: string }) {
  const { t } = useI18n();
  const test = useMachineWrite((api) => api.send('POST', '/v1/backup/test', { guest }));
  return (
    <>
      <Button disabled={test.isPending || test.isSuccess} onClick={() => test.mutate(undefined)}>
        {t('machine.backup.test.run')}
      </Button>
      <Failure error={test.error} />
    </>
  );
}

/** The network's change with the port of the alert chosen, on the machine's page of it. */
function PortChange({ port }: { port: string }) {
  const { t } = useI18n();
  const { base } = useContext(Place);
  return (
    <Link to={`${base}/network?port=${encodeURIComponent(port)}`} className={button}>
      {t('machine.network.change')}
    </Link>
  );
}

type Pools = NonNullable<HardwareState['pools']>;

function Scrub({ pool, pools }: { pool: string; pools: Pools }) {
  const { t } = useI18n();
  const scrub = useMachineWrite((api) => api.send('POST', `${poolPath(pool)}/scrub`));
  const scanning = pools.find((each) => each.name === pool)?.scrub?.state === 'scanning';
  return (
    <>
      <Button
        disabled={scrub.isPending || scrub.isSuccess || scanning}
        onClick={() => scrub.mutate(undefined)}
      >
        {pools.length > 1 ? `${t('machine.scrub.now')} ${pool}` : t('machine.scrub.now')}
      </Button>
      <Failure error={scrub.error} />
    </>
  );
}

function PoolScrub({ pool }: { pool: string }) {
  const pools = useHardware().data?.pools;
  return pools?.some((each) => each.name === pool) ? <Scrub pool={pool} pools={pools} /> : null;
}

/** A disk's alert: what its SMART says, its self-tests and a scrub of the pools it carries. The
 * alert names a disk by its serial number, one without one by its name. */
function DiskRemedy({ subject }: { subject: string }) {
  const { t } = useI18n();
  const first = useHardware();
  const testing = !!first.data?.disks.some((each) => each.smart.self_test?.state === 'running');
  const hardware = useHardware(testing).data;
  const disk = hardware?.disks.find((each) => (each.serial || each.name) === subject);
  if (!hardware || !disk) return null;
  const pools = hardware.pools ?? [];
  const carrying = pools.filter((each) => each.disks?.includes(disk.name));
  return (
    <>
      {carrying.map((each) => (
        <Scrub key={each.name} pool={each.name} pools={pools} />
      ))}
      {disk.smart.can_self_test === undefined ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {t('machine.disk.selfTest.outdated')}
        </p>
      ) : (
        disk.smart.can_self_test && <SelfTests disk={disk} />
      )}
      <DiskAbout disk={disk} />
    </>
  );
}

type Disk = HardwareState['disks'][number];

function SelfTests({ disk }: { disk: Disk }) {
  const { t } = useI18n();
  const path = diskSelfTestPath(disk.name);
  const start = useMachineWrite((api, kind: 'short' | 'long') => api.send('POST', path, { kind }));
  const stop = useMachineWrite((api) => api.send('DELETE', path));
  const running = disk.smart.self_test?.state === 'running';
  const busy = start.isPending || stop.isPending;
  return (
    <>
      {running ? (
        <Button disabled={busy} onClick={() => stop.mutate(undefined)}>
          {t('machine.disk.selfTest.stop')}
        </Button>
      ) : (
        (['short', 'long'] as const).map((kind) => (
          <Button key={kind} disabled={busy} onClick={() => start.mutate(kind)}>
            {t(`machine.disk.selfTest.${kind}`)}
          </Button>
        ))
      )}
      <Failure error={start.error ?? stop.error} />
    </>
  );
}

/** What the disk's SMART says of its health: spare and wear, each error count since it was first
 * read and since when it rises, and its last self-test. */
function DiskAbout({ disk }: { disk: Disk }) {
  const { t } = useI18n();
  const format = useFormats();
  const { smart } = disk;
  const test = smart.self_test;
  const counts = (disk.error_counts ?? []).map((each) => {
    const named = {
      media_errors: 'machine.disk.mediaErrors',
      reallocated_sectors: 'machine.disk.reallocated',
      pending_sectors: 'machine.disk.pending',
    } as const;
    return [
      `${format.number(each.value)} ${t(named[each.count])}`,
      `${t('machine.disk.since')} ${format.date(each.since)}`,
      each.rising_since &&
        t('machine.disk.rising')
          .replace('{since}', format.date(each.rising_since))
          .replace('{from}', format.number(each.rose_from ?? 0)),
      !each.rising_since &&
        each.rose_at &&
        `${t('machine.disk.rose')} ${format.date(each.rose_at)}`,
    ]
      .filter(Boolean)
      .join(' ');
  });
  const said = [
    disk.model,
    smart.available_spare !== undefined &&
      t('machine.disk.spare')
        .replace('{value}', format.percent(smart.available_spare))
        .replace('{threshold}', format.percent(smart.available_spare_threshold ?? 0)),
    smart.percent_used !== undefined &&
      `${format.percent(smart.percent_used)} ${t('machine.disk.used')}`,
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
          t('machine.disk.selfTest.ago').replace(
            '{hours}',
            format.number(Math.max(0, smart.power_on_hours - test.power_on_hours)),
          ),
      ]
        .filter(Boolean)
        .join(' '),
  ].filter(Boolean);
  return <span className="basis-full text-xs text-muted">{said.join(' · ')}</span>;
}
