import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { MonitorSection, TelegramSection } from '../alarms';
import { getJson } from '../api';
import { Loading } from '../frame';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import { useGuests } from '../machines/api';
import { StateDot } from '../machines/Line';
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
} from './data';
import { machinesOf } from './order';
import { MachineScope } from './scope';

interface Problem {
  id: number;
  name: string;
  text: string;
  critical: boolean;
  url: string;
  since: string;
}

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
  const { t, formatDate, language } = useI18n();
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
        <ul className="flex flex-col">
          {problems.data.problems.map((problem) => (
            <li key={problem.id}>
              <Link
                to={problem.url}
                className="flex items-start gap-3 rounded px-2 py-1.5 text-sm hover:bg-hover"
              >
                <span className="flex h-5 items-center">
                  <StateDot state={problem.critical ? 'bad' : 'off'} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{problem.name}</span>
                  <span className="break-words">{problem.text}</span>
                  <span className="text-xs text-muted">
                    {t(
                      problem.critical
                        ? 'computers.severity.critical'
                        : 'computers.severity.warning',
                    )}
                    {' · '}
                    {t('health.problems.since')} {formatDate(problem.since)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Headed>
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
              <td />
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

const chosen = (watch: ServerWatch) => ({
  ponistra: watch.ponistra,
  computers: Object.fromEntries(
    watch.computers.filter((each) => each.on).map((each) => [each.id, each.address]),
  ),
});

function Watcher({ server, servers }: { server: Computer; servers: Computer[] }) {
  const watch = useServerWatch(server.id);
  return (
    <tr className="border-t border-line align-top">
      <th scope="row" className="py-2 pr-3 font-semibold">
        {server.title}
      </th>
      {watch.data ? (
        <Watched
          key={JSON.stringify(chosen(watch.data))}
          server={server}
          servers={servers}
          watch={watch.data}
        />
      ) : (
        <td colSpan={servers.length + 2} className="px-3 py-2">
          {watch.error ? <Refusal error={watch.error} /> : <Loading />}
        </td>
      )}
    </tr>
  );
}

function Watched({
  server,
  servers,
  watch,
}: {
  server: Computer;
  servers: Computer[];
  watch: ServerWatch;
}) {
  const { t } = useI18n();
  const was = chosen(watch);
  const [ponistra, setPonistra] = useState(was.ponistra);
  const [computers, setComputers] = useState<Record<string, string>>(was.computers);
  const save = useServerWatchSaved(server.id);
  const changed =
    ponistra !== was.ponistra ||
    watch.computers.some((each) => computers[each.id] !== was.computers[each.id]);
  const asked = was.ponistra || Object.keys(was.computers).length > 0;
  const idle = watch.state === 'ok' && asked && watch.telegram && watch.targets.length === 0;
  const toggle = (id: string, address: string | null) =>
    setComputers(({ [id]: _, ...rest }) => (address === null ? rest : { ...rest, [id]: address }));
  return (
    <>
      <td className="px-3 py-2">
        <input
          type="checkbox"
          aria-label={`${server.title}: Ponistra`}
          checked={ponistra}
          disabled={!ponistra && (!watch.telegram || !watch.reachable)}
          onChange={(event) => setPonistra(event.target.checked)}
        />
        {was.ponistra && <Answer watch={watch} name="Ponistra" />}
      </td>
      {servers.map(({ id, title }) => {
        const other = watch.computers.find((each) => each.id === id);
        const on = id in computers;
        return (
          <td key={id} className="px-3 py-2">
            {other && (
              <>
                <input
                  type="checkbox"
                  aria-label={`${server.title}: ${title}`}
                  checked={on}
                  disabled={!on && !watch.telegram}
                  onChange={(event) => toggle(id, event.target.checked ? other.address : null)}
                />
                {other.on && <Answer watch={watch} name={other.name} />}
                {on && (
                  <input
                    aria-label={`${server.title}: ${t('computers.watch.address')} ${title}`}
                    placeholder="192.168.1.10"
                    spellCheck={false}
                    value={computers[id]}
                    onChange={(event) => toggle(id, event.target.value)}
                    className={`${field} mt-1 block w-40`}
                  />
                )}
              </>
            )}
          </td>
        );
      })}
      <td className="px-3 py-2">
        {changed && (
          <button
            type="button"
            disabled={save.isPending || Object.values(computers).some((each) => !each.trim())}
            className={primaryButton}
            onClick={() => save.mutate({ ponistra, computers })}
          >
            {t('alarms.save')}
          </button>
        )}
        <Refusal error={save.error} />
        {watch.state === 'offline' && <p className="text-muted">{t('computers.offline')}</p>}
        {watch.state === 'unsupported' && (
          <p className="text-danger">{t('computers.watch.unsupported')}</p>
        )}
        {(watch.state === 'failed' || idle) && (
          <p className="text-danger">{t('computers.watch.failed')}</p>
        )}
        {watch.error && (
          <p className="text-danger">
            {t('alarms.telegram.unsent')} {watch.error}
          </p>
        )}
      </td>
    </>
  );
}

/** How a target answers the server that watches it. */
function Answer({ watch, name }: { watch: ServerWatch; name: string }) {
  const { t, formatDate } = useI18n();
  const target = watch.targets.find((each) => each.name === name);
  if (!target) return null;
  return (
    <span className={`ml-2 ${target.down_since ? 'text-danger' : 'text-muted'}`}>
      {target.down_since
        ? `${t('computers.watch.down')} ${formatDate(target.down_since)}`
        : t(target.checked_at ? 'health.answers' : 'computers.watch.unchecked')}
    </span>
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
    (guest) => !guest.replaced_at && !guest.standby_copy && (!guest.owner || guest.autostart),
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
          {t('computers.alarms.guest')} {name}
        </label>
      ))}
      <Refusal error={change.error} />
    </>
  );
}
