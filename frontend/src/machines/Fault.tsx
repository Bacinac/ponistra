import { createContext, useContext } from 'react';
import { Link } from 'react-router';
import { Button } from '../controls';
import { useI18n } from '../i18n';
import { button } from '../styles';
import {
  guestPath,
  underway,
  useBackup,
  useGuest,
  useGuestUpdates,
  useHardware,
  useMachine,
  useMachineWrite,
  type Alert,
  type Machine,
} from './api';
import { useDiskAbout } from './Disks';
import { UpdatesOn } from './GuestSettings';
import { Failure, Pill, useFormats } from './parts';
import { useRestart } from './Restart';
import { useSlots, type Ignoring } from './slots';

/** The page of a machine a fault is settled on, under the machine's root, by what the alert is
 * about; one the machine's pages have no place for stays on its overview. An agent older than
 * `kind` sends none. */
export function placeOf({ kind, subject }: { kind?: string; subject?: string }): string {
  switch (kind) {
    case 'guest':
    case 'guest-updates':
    case 'standby':
      return subject ? `guests/${encodeURIComponent(subject)}` : 'guests';
    case 'backup':
      return 'backups';
    case 'disk':
    case 'pool':
    case 'pool-space':
    case 'pool-export':
    case 'pool-sync':
    case 'scrub':
    case 'filesystem':
    case 'replication':
      return 'storage';
    case 'restart':
    case 'update':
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

/** The machine's root and the page open under it, which the routes of a machine give. */
export const Place = createContext({ base: '', at: '' });

/** One fault wherever it is shown: what it is, since when, the way to its page from any other and
 * what can be done about it. */
export function Fault({ alert }: { alert: Alert }) {
  const { t } = useI18n();
  const format = useFormats();
  const { base, at } = useContext(Place);
  const place = placeOf(alert);
  const raised = !alert.cleared_at;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      <Pill tone={raised && alert.severity === 'critical' ? 'bad' : 'quiet'}>
        {t(`machine.alert.${alert.severity}`)}
      </Pill>
      {raised && place !== at ? (
        <Link to={`${base}/${place}`} className="hover:underline">
          {alert.text}
        </Link>
      ) : (
        <span className={raised ? '' : 'text-muted'}>{alert.text}</span>
      )}
      <span className="text-xs text-muted">
        {format.date(alert.raised_at)}
        {alert.cleared_at && ` – ${format.date(alert.cleared_at)}`}
      </span>
      {raised && <Remedy alert={alert} />}
      {raised && <Ignore alert={alert} />}
    </li>
  );
}

function Ignore({ alert }: { alert: Alert }) {
  const { t } = useI18n();
  const { ignoring } = useSlots();
  if (!ignoring) return null;
  const ids = Object.keys(ignoring.ignored);
  const ignored = ignoredIn(ignoring, alert);
  return (
    <>
      <Button
        disabled={ignoring.pending}
        onClick={() =>
          ignoring.set(ignored ? ids.filter((id) => id !== alert.id) : [...ids, alert.id])
        }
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
    case 'update':
      return machine ? <Restart machine={machine} /> : null;
    case 'disk':
      return <DiskAbout name={alert.subject} />;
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

function DiskAbout({ name }: { name: string }) {
  const about = useDiskAbout();
  const disk = useHardware().data?.disks.find((each) => each.name === name);
  if (!disk) return null;
  return <span className="basis-full text-xs text-muted">{about(disk).join(' · ')}</span>;
}
