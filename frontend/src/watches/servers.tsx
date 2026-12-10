import { useState } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router';
import type { ChoiceRow } from '../choice';
import { Loading } from '../frame';
import { Headed } from '../headed';
import { isMessageKey, useI18n } from '../i18n';
import { Line, Measure, StateDot, Tile } from '../machines/Line';
import { Fact, Facts, Meter, table, useFormats } from '../machines/parts';
import { sideRow } from '../styles';
import {
  dotOf,
  lasting,
  useMade,
  useSaid,
  useStateWords,
  useWatch,
  watchError,
  type Docker,
  type Opened,
  type Report,
  type Server,
} from './data';
import { NameField, RenameDialog, Submit } from './form';
import { Copied, Outages, WatchHead } from './parts';

export { useServers } from './data';

const hrefOf = (server: Server) => `/computers/servers/${server.id}`;

const serverDot = (server: Server) =>
  dotOf(server) === 'on' && server.faults.some((each) => each.severity === 'critical')
    ? 'bad'
    : dotOf(server);

/** What of a server cannot wait, each a line of `Cards`' list of those. */
export function useServerUrgent() {
  const said = useSaid();
  return (server: Server) => {
    if (server.paused) return [];
    const line = { name: server.name, to: hrefOf(server) };
    if (server.state === 'down')
      return [{ ...line, key: `server-${server.id}`, said: said(server.error, server.detail) }];
    return server.faults.map((each) => ({
      ...line,
      key: `server-${server.id}-${each.key}`,
      said: said(each.kind, each.detail, each.name),
    }));
  };
}

/** A server without Ponistra OS in the left list of computers. */
export function ServerSide({ server, opener }: { server: Server; opener: ChoiceRow['opener'] }) {
  return (
    <NavLink {...opener} to={hrefOf(server)} className={`${sideRow} flex-1`}>
      <StateDot state={serverDot(server)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{server.name}</span>
        <span className="truncate text-xs font-normal text-muted">{server.report?.system}</span>
      </span>
    </NavLink>
  );
}

/** A server without Ponistra OS in the line a computer has. */
export function ServerLine({ server }: { server: Server }) {
  const { formatDate } = useI18n();
  const words = useStateWords();
  const { t } = useI18n();
  const { report } = server;
  return (
    <div className="rounded-lg border border-line bg-raised">
      <Line
        label={server.name}
        state={serverDot(server)}
        title={
          <h2 className="truncate font-semibold">
            <Link to={hrefOf(server)} className="hover:underline">
              {server.name}
            </Link>
          </h2>
        }
        detail={report?.system}
      >
        {report && server.state === 'up' ? (
          <Measures report={report} to={hrefOf(server)} />
        ) : (
          <p className="col-span-full text-sm text-muted">
            {words(server)}
            {server.heard_at && ` · ${t('computers.seen')} ${formatDate(server.heard_at)}`}
          </p>
        )}
      </Line>
    </div>
  );
}

function Measures({ report, to }: { report: Report; to?: string }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const share = (value: number | null) => (value === null ? null : format.percent(value));
  const { disk, history, counts } = report;
  return (
    <>
      <Measure
        to={to}
        label={t('machine.resource.cpu')}
        value={share(report.cpu)}
        values={history.cpu}
        top={100}
      />
      <Measure
        to={to}
        label={t('machine.resource.memory')}
        value={share(report.memory)}
        values={history.memory}
        top={100}
      />
      <Tile
        to={to}
        label={t('computers.disk')}
        value={disk && format.percent(disk.share)}
        bad={disk?.full}
      >
        {disk && <span className="truncate text-xs text-muted">{disk.name}</span>}
      </Tile>
      <Measure
        to={to}
        label={t('machine.chart.network')}
        value={report.network === null ? null : format.rate(report.network)}
        values={history.network}
      />
      {counts && (
        <Tile
          to={to}
          label={t('docker.kind.containers')}
          value={`${formatNumber(counts.running)} / ${formatNumber(counts.total)}`}
          bad={counts.failed > 0}
        />
      )}
    </>
  );
}

export function ServerView() {
  const { t } = useI18n();
  const { id } = useParams();
  const server = useWatch(id!);
  if (server.error) {
    return (
      <p role="alert" className="text-sm text-danger">
        {watchError(server.error, t)}
      </p>
    );
  }
  if (!server.data) return <Loading />;
  return server.data.kind === 'server' ? <Shown server={server.data as Opened<Server>} /> : null;
}

function Shown({ server }: { server: Opened<Server> }) {
  const { t, formatDate } = useI18n();
  const said = useSaid();
  const [editing, setEditing] = useState(false);
  const { report } = server;
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <WatchHead watch={server} back="/computers" onEdit={() => setEditing(true)} />
      {server.faults.length > 0 && (
        <section
          aria-label={t('computers.urgent')}
          className="rounded-lg border border-danger bg-raised px-4 py-2 text-sm"
        >
          <ul className="flex flex-col gap-1">
            {server.faults.map((each) => (
              <li key={each.key}>
                {said(each.kind, each.detail, each.name)}
                <span className="text-muted">
                  {` · ${t('watches.since')} ${formatDate(each.since)}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {report && <Reported report={report} heard={server.heard_at} />}
      <Commands server={server} />
      <Outages outages={server.outages} />
      {editing && <RenameDialog watch={server} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Reported({ report, heard }: { report: Report; heard: string | null }) {
  const { t, formatDate, formatNumber } = useI18n();
  const format = useFormats();
  const unsaid = t('computers.unsaid');
  const disks = [...(report.disks ?? []), ...(report.pools ?? [])];
  const arrays = [...(report.arrays ?? []), ...(report.pools ?? [])];
  return (
    <>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-5">
        <Measures report={report} />
      </div>
      <Facts>
        <Fact label="watches.heard">{heard ? formatDate(heard) : t('watches.never')}</Fact>
        <Fact label="machine.os">
          {[report.system, report.host].filter(Boolean).join(' · ') || unsaid}
        </Fact>
        <Fact label="machine.kernel">{report.kernel ?? unsaid}</Fact>
        <Fact label="watches.uptime">
          {report.uptime === null ? unsaid : lasting(report.uptime)}
        </Fact>
        <Fact label="machine.load">
          {report.load?.map((each) => formatNumber(each)).join(' · ') ?? unsaid}
        </Fact>
        <Fact label="watches.cores">{report.cores ?? unsaid}</Fact>
        <Fact label="machine.resource.memory">
          {report.memory_total === null ? unsaid : format.space(report.memory_total)}
        </Fact>
        <Fact label="watches.restart">
          {report.restart === null ? unsaid : t(report.restart ? 'watches.yes' : 'watches.no')}
        </Fact>
        <Fact label="watches.units">
          {report.units === null ? unsaid : report.units.join(', ') || t('watches.units.none')}
        </Fact>
        {arrays.length > 0 && (
          <Fact label="watches.arrays">
            {arrays.map((each) => `${each.name} ${each.state}`).join(' · ')}
          </Fact>
        )}
      </Facts>
      <Headed heading={t('machine.resource.io')}>
        {disks.length === 0 && <p className="text-sm text-muted">{unsaid}</p>}
        <ul className="flex flex-col gap-2 text-sm">
          {disks.map(
            (each) =>
              each.share !== null && (
                <li key={each.name} className="grid grid-cols-2 items-center gap-4">
                  <span className="truncate">{each.name}</span>
                  <Meter share={each.share} label={each.name} />
                </li>
              ),
          )}
        </ul>
      </Headed>
      {report.dockers.map((each) => (
        <Containers key={each.user} docker={each} />
      ))}
    </>
  );
}

function Containers({ docker }: { docker: Docker }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const taken = ({ cpu, memory }: Pick<Docker, 'cpu' | 'memory'>) => (
    <>
      <td className="text-right">{cpu === null ? '' : format.percent(cpu)}</td>
      <td className="text-right">{memory === null ? '' : format.space(memory)}</td>
    </>
  );
  const heading = [t('docker.kind.containers'), docker.user].filter(Boolean).join(' · ');
  return (
    <Headed heading={heading}>
      <table aria-label={heading} className={table}>
        <thead>
          <tr>
            <th>{t('tree.name')}</th>
            <th>{t('machine.state')}</th>
            <th className="text-right!">{t('machine.resource.cpu')}</th>
            <th className="text-right!">{t('machine.resource.memory')}</th>
          </tr>
        </thead>
        <tbody>
          {docker.containers.map((each) => {
            const state = `docker.state.${each.state}`;
            return (
              <tr key={each.name}>
                <td className="break-all">{each.name}</td>
                <td className={each.failed ? 'text-danger' : 'text-muted'}>
                  {isMessageKey(state) ? t(state) : each.state}
                </td>
                {taken(each)}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td>{t('watches.total')}</td>
            <td>{`${formatNumber(docker.running)} / ${formatNumber(docker.total)}`}</td>
            {taken(docker)}
          </tr>
        </tfoot>
      </table>
    </Headed>
  );
}

function Commands({ server }: { server: Opened<Server> }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      {server.address && (
        <Copied
          label={t('watches.install')}
          text={`curl -fsS ${server.address}/install | sudo sh`}
        />
      )}
      {server.heard_at && (
        <Copied label={t('watches.uninstall')} text="sudo ponistra-server remove" />
      )}
    </div>
  );
}

/** The form of a new server without Ponistra OS; made, its page gives the command to run there. */
export function NewServer({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const made = useMade();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        made.mutate(
          { kind: 'server', name },
          {
            onSuccess: (server) => {
              onClose();
              void navigate(`/computers/servers/${server.id}`);
            },
          },
        );
      }}
    >
      <NameField value={name} change={setName} />
      <Submit failure={made.error} disabled={made.isPending || !name.trim()} added />
    </form>
  );
}
