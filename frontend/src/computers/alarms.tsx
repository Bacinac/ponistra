import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { MonitorSection, TelegramSection } from '../alarms';
import { getJson } from '../api';
import { Cancel, Modal } from '../dialogs';
import { Loading } from '../frame';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useAlerts, useGuests } from '../machines/api';
import { Fault, FaultLine, Place } from '../machines/Fault';
import { MachineSlots } from '../machines/slots';
import { ServerIgnore, ServerRemedy } from '../watches/faults';
import { field, primaryButton } from '../styles';
import { WatchList } from '../watches/page';
import {
  refusalText,
  useComputer,
  useQuiet,
  useServerWatch,
  useServerWatchSaved,
  type Computer,
  type Detail,
  type Listed,
  type ServerWatch,
  type Watches,
} from './data';
import { shown } from '../machines/names';
import { machinesOf } from './order';
import { MachineScope } from './scope';

interface Problem {
  id: number;
  source: string;
  key: string;
  name: string;
  text: string;
  critical: boolean;
  url: string;
  since: string;
}

// A machine's alert as the computers' source keeps it, and a fault a server without Ponistra OS
// reported as the watches' does.
const MACHINE_ALERT = /^([^/]+)\/alert\/(.+)$/;
const SERVER_FAULT = /^(\d+)\/(([a-z]+):(.*))$/;

const check = 'flex items-center gap-2 text-sm';

function Refusal({ error }: { error: Error | null }) {
  const { t } = useI18n();
  return (
    error && (
      <p role="alert" className="text-sm text-danger">
        {refusalText(error, t)}
      </p>
    )
  );
}

/** Every alarm in one place (AL8): what is wrong now, what is watched and by whom, and where it is
 * told. A manager has what their servers tell of, the rest is an administrator's. */
export function AlarmsView({ listed }: { listed: Listed }) {
  const servers = machinesOf(listed).flatMap(({ computer, group }) =>
    computer && group === 'servers' && !computer.replaced_by ? [computer] : [],
  );
  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <Problems />
      {listed.can_add && (
        <>
          {servers.length > 0 && <Watching servers={servers} />}
          <WatchList />
        </>
      )}
      {servers.length > 0 && <Told servers={servers} />}
      {listed.can_add && (
        <>
          <TelegramSection />
          <MonitorSection />
        </>
      )}
    </div>
  );
}

function Problems() {
  const { t, language } = useI18n();
  const problems = useQuery({
    queryKey: ['health', 'problems', language],
    queryFn: () => getJson<{ problems: Problem[] }>(`/api/health/problems?language=${language}`),
  });
  return (
    <Headed heading={t('health.problems')}>
      <Refusal error={problems.error} />
      {problems.isPending && <Loading />}
      {problems.data?.problems.length === 0 && (
        <p className="text-sm text-muted">{t('health.problems.none')}</p>
      )}
      {!!problems.data?.problems.length && (
        <ul className="flex flex-col gap-2">
          {problems.data.problems.map((problem) => (
            <ProblemLine key={problem.id} problem={problem} />
          ))}
        </ul>
      )}
    </Headed>
  );
}

/** A problem in the line every fault has, with what can be done about it where its source tells
 * what it is of: a machine's alert as on the machine's pages, a server's fault as on its page. */
function ProblemLine({ problem }: { problem: Problem }) {
  const alert = problem.source === 'computers' && MACHINE_ALERT.exec(problem.key);
  if (alert)
    return (
      <MachineScope id={alert[1]}>
        <MachineAlert computer={alert[1]} id={alert[2]} problem={problem} />
      </MachineScope>
    );
  const fault = problem.source === 'watches' && SERVER_FAULT.exec(problem.key);
  if (fault) {
    const server = Number(fault[1]);
    return (
      <Plain problem={problem}>
        <ServerRemedy server={server} kind={fault[3]} name={fault[4]} />
        <ServerIgnore server={server} fault={fault[2]} ignored={false} />
      </Plain>
    );
  }
  return <Plain problem={problem} />;
}

function Plain({ problem, children }: { problem: Problem; children?: ReactNode }) {
  return (
    <FaultLine
      critical={problem.critical}
      text={`${problem.name} · ${problem.text}`}
      to={problem.url}
      since={problem.since}
    >
      {children}
    </FaultLine>
  );
}

/** A machine's alert as its pages show it, while the machine tells of it; else as told. */
function MachineAlert({
  computer,
  id,
  problem,
}: {
  computer: string;
  id: string;
  problem: Problem;
}) {
  const detail = useComputer(computer).data;
  const quiet = useQuiet(computer);
  const alert = useAlerts().data?.find((each) => each.id === id && !each.cleared_at);
  if (!detail || !alert) return <Plain problem={problem} />;
  const ignoring = {
    ignored: detail.ignored,
    set: (ignored: string[]) => quiet.mutate({ ignored }),
    pending: quiet.isPending,
    error: quiet.error,
  };
  return (
    <MachineSlots value={{ ignoring }}>
      <Place value={{ base: `/computers/${computer}` }}>
        <Fault alert={alert} of={problem.name} />
      </Place>
    </MachineSlots>
  );
}

/** Who watches whom while Ponistra cannot (AL4): a server's row, a column for each it may watch. */
function Watching({ servers }: { servers: Computer[] }) {
  const { t } = useI18n();
  return (
    <Headed heading={t('computers.watch')}>
      <div className="overflow-x-auto">
        <table className="text-left text-sm">
          <thead>
            <tr>
              <td />
              {['Ponistra', ...servers.map((each) => each.title)].map((title, at) => (
                <th key={at} scope="col" className="px-3 py-1.5 font-semibold">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {servers.map((server) => (
              <Watcher key={server.id} server={server} servers={servers} />
            ))}
          </tbody>
        </table>
      </div>
    </Headed>
  );
}

const chosen = (watch: ServerWatch): Watches => ({
  ponistra: watch.ponistra,
  computers: Object.fromEntries(
    watch.computers.filter((each) => each.on).map((each) => [each.id, each.address]),
  ),
});

/** A server's row: what it watches, each mark saved at once. Every cell keeps its two lines, so a
 * mark moves nothing. */
function Watcher({ server, servers }: { server: Computer; servers: Computer[] }) {
  const { t } = useI18n();
  const found = useServerWatch(server.id);
  const save = useServerWatchSaved(server.id);
  const [asking, setAsking] = useState<ServerWatch['computers'][number] | null>(null);
  const watch = found.data;
  const now = watch && (save.isPending ? save.variables : chosen(watch));
  const asked = now && (now.ponistra || Object.keys(now.computers).length > 0);
  const idle =
    !save.isPending && watch?.state === 'ok' && asked && watch.telegram && !watch.targets.length;
  const wrong = [
    watch?.state === 'unsupported' && t('computers.watch.unsupported'),
    (watch?.state === 'failed' || idle) && t('computers.watch.failed'),
    watch?.error && `${t('alarms.telegram.unsent')} ${watch.error}`,
    found.error && refusalText(found.error, t),
    !asking && save.error && refusalText(save.error, t),
  ].filter(Boolean);
  const at = (id: string, address: string): Watches => ({
    ...now!,
    computers: { ...now!.computers, [id]: address },
  });
  const without = (id: string): Watches => {
    const { [id]: _, ...computers } = now!.computers;
    return { ...now!, computers };
  };
  return (
    <>
      <tr className="border-t border-line align-top">
        <th scope="row" className="py-2 pr-3 font-semibold">
          {server.title}
          <span className="block h-4 text-xs font-normal text-muted">
            {watch?.state === 'offline' && t('computers.offline')}
          </span>
        </th>
        <Mark
          label={`${server.title}: Ponistra`}
          on={now?.ponistra}
          disabled={save.isPending || !(now?.ponistra || (watch?.telegram && watch.reachable))}
          change={(ponistra) => save.mutate({ ...now!, ponistra })}
          target={watch?.targets.find((each) => each.name === 'Ponistra')}
        />
        {servers.map(({ id, title }) => {
          const other = watch?.computers.find((each) => each.id === id);
          if (!other) return <td key={id} />;
          const address = now!.computers[id];
          return (
            <Mark
              key={id}
              label={`${server.title}: ${title}`}
              on={address !== undefined}
              disabled={save.isPending || (address === undefined && !watch!.telegram)}
              change={(on) => {
                if (!on) save.mutate(without(id));
                else if (other.address) save.mutate(at(id, other.address));
                else setAsking(other);
              }}
              target={watch!.targets.find((each) => each.name === other.name)}
            >
              {address !== undefined && (
                <button
                  type="button"
                  aria-label={`${server.title}: ${t('computers.watch.address')} ${title}`}
                  disabled={save.isPending}
                  onClick={() => setAsking(other)}
                  className="tabular-nums hover:underline"
                >
                  {address}
                </button>
              )}
            </Mark>
          );
        })}
      </tr>
      {wrong.length > 0 && (
        <tr>
          <td colSpan={servers.length + 2} role="alert" className="pb-2 text-danger">
            {wrong.join(' ')}
          </td>
        </tr>
      )}
      {asking && (
        <AddressDialog
          other={asking}
          error={save.error}
          pending={save.isPending}
          save={(address) =>
            save.mutate(at(asking.id, address), { onSuccess: () => setAsking(null) })
          }
          onClose={() => {
            save.reset();
            setAsking(null);
          }}
        />
      )}
    </>
  );
}

function Mark({
  label,
  on = false,
  disabled,
  change,
  target,
  children,
}: {
  label: string;
  on?: boolean;
  disabled: boolean;
  change: (on: boolean) => void;
  target: ServerWatch['targets'][number] | undefined;
  children?: ReactNode;
}) {
  const { t, formatDate } = useI18n();
  return (
    <td className="min-w-36 px-3 py-2">
      <span className="flex h-5 items-center gap-2">
        <input
          type="checkbox"
          aria-label={label}
          checked={on}
          disabled={disabled}
          onChange={(event) => change(event.target.checked)}
        />
        {children}
      </span>
      <span
        className={`block min-h-4 pl-5 text-xs ${target?.down_since ? 'text-danger' : 'text-muted'}`}
      >
        {on &&
          target &&
          (target.down_since
            ? `${t('computers.watch.down')} ${formatDate(target.down_since)}`
            : t(target.checked_at ? 'health.answers' : 'computers.watch.unchecked'))}
      </span>
    </td>
  );
}

/** Where a server finds the other one, asked for when they share no network. */
function AddressDialog({
  other,
  error,
  pending,
  save,
  onClose,
}: {
  other: ServerWatch['computers'][number];
  error: Error | null;
  pending: boolean;
  save: (address: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [address, setAddress] = useState(other.address);
  const name = `${t('computers.watch.address')} ${other.name}`;
  return (
    <Modal heading={name} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save(address.trim());
        }}
      >
        <input
          aria-label={name}
          placeholder="192.168.1.10"
          value={address}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setAddress(event.target.value)}
          className={field}
        />
        <Refusal error={error} />
        <div className="flex justify-end gap-2">
          <Cancel />
          <button
            type="submit"
            disabled={pending || !address.trim() || address.trim() === other.address}
            className={primaryButton}
          >
            {t('alarms.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** What a server's managers are told of when it goes down (AL2). */
function Told({ servers }: { servers: Computer[] }) {
  const { t } = useI18n();
  return (
    <Headed heading={t('computers.alarms.told')}>
      <div className="flex flex-wrap gap-x-12 gap-y-6">
        {servers.map((server) => (
          <MachineScope key={server.id} id={server.id}>
            <ServerTold server={server} />
          </MachineScope>
        ))}
      </div>
    </Headed>
  );
}

function ServerTold({ server }: { server: Computer }) {
  const detail = useComputer(server.id);
  return (
    <section aria-label={server.title} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{server.title}</h3>
      <Refusal error={detail.error} />
      {detail.data && <Chosen detail={detail.data} />}
    </section>
  );
}

function Chosen({ detail }: { detail: Detail }) {
  const { t } = useI18n();
  const guests = useGuests();
  const change = useQuiet(detail.id);
  const { quiet, quiet_guests: silent } = detail;
  const own = (guests.data ?? []).filter(
    (guest) => guest.autostart && !guest.replaced_at && !guest.standby_copy,
  );
  const names = [...new Set([...own.map((guest) => guest.name), ...silent])].sort();
  return (
    <>
      <label className={check}>
        <input
          type="checkbox"
          checked={!quiet}
          disabled={change.isPending}
          onChange={(event) => change.mutate({ quiet: !event.target.checked })}
        />
        {t('computers.alarms.server')}
      </label>
      {names.map((name) => (
        <label key={name} className={check}>
          <input
            type="checkbox"
            checked={!silent.includes(name)}
            disabled={change.isPending}
            onChange={(event) =>
              change.mutate({
                quiet_guests: event.target.checked
                  ? silent.filter((each) => each !== name)
                  : [...silent, name],
              })
            }
          />
          {t('computers.alarms.guest')}{' '}
          {shown(own.find((guest) => guest.name === name) ?? { name })}
        </label>
      ))}
      <Refusal error={change.error} />
    </>
  );
}
