import { useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router';
import type { ChoiceRow } from '../choice';
import { Loading } from '../frame';
import { Folded, Headed } from '../headed';
import { isMessageKey, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { TabLinks } from '../controls';
import { stateWord } from '../machines/Disks';
import { Line, SpaceTile, StateDot, Tile } from '../machines/Line';
import { Load } from '../machines/Load';
import { amount, Fact, Facts, Pill, Space, SpaceHead, table, useFormats } from '../machines/parts';
import { FilesystemTable } from '../machines/Storage';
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
  type ServerFault,
} from './data';
import { Listening, ServerActions } from './commands';
import { ServerFaults } from './faults';
import { NameField, RenameDialog, Submit } from './form';
import { Copied, Outages, WatchHead } from './parts';

export { useServers } from './data';

export const hrefOf = (server: Server) => `/computers/servers/${server.id}`;

export const serverDot = (server: Server) =>
  dotOf(server) === 'on' && server.faults.some((each) => each.severity === 'critical')
    ? 'bad'
    : dotOf(server);

/** What of a server cannot wait, each a line of `Cards`' list of those; `fault` is what can be
 * done about and ignored, none while the server is down. */
export function useServerUrgent() {
  const said = useSaid();
  return (
    server: Server,
  ): {
    key: string;
    name: string;
    to: string;
    server: number;
    said: string;
    critical: boolean;
    since: string | null;
    fault: ServerFault | null;
  }[] => {
    if (server.paused) return [];
    const line = { name: server.name, to: hrefOf(server), server: server.id };
    if (server.state === 'down')
      return [
        {
          ...line,
          key: `server-${server.id}`,
          said: said(server.error, server.detail),
          critical: true,
          since: server.since,
          fault: null,
        },
      ];
    return server.faults.map((each) => ({
      ...line,
      key: `server-${server.id}-${each.key}`,
      said: said(each.kind, each.detail, each.name),
      critical: each.severity === 'critical',
      since: each.since,
      fault: each,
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
    <div className="ponistra-card">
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
  const { disk, counts } = report;
  return (
    <>
      <Tile
        to={to}
        label={t('machine.resource.cpu')}
        share={report.cpu}
        value={report.cpu === null ? null : format.share(report.cpu)}
      />
      <Tile
        to={to}
        label={t('machine.resource.memory')}
        share={
          report.memory_used != null && report.memory_total && report.memory_total > 0
            ? (100 * report.memory_used) / report.memory_total
            : null
        }
        value={
          report.memory_used == null || report.memory_total === null
            ? null
            : format.takenOf(report.memory_used, report.memory_total)
        }
      />
      <SpaceTile
        to={to}
        label={t('computers.disk')}
        space={
          disk && disk.used !== null && disk.size !== null
            ? { name: disk.name, used: disk.used, size: disk.size }
            : null
        }
        bad={disk?.full}
      />
      <Tile
        to={to}
        label={t('machine.chart.network')}
        value={report.network === null ? null : format.mbps(report.network)}
      />
      <Tile
        to={to}
        label={t('docker.kind.containers')}
        value={counts ? `${formatNumber(counts.running)} / ${formatNumber(counts.total)}` : null}
        bad={!!counts && counts.failed > 0}
      />
      <Tile label={t('machine.guests')} value={null} />
      <Tile label={t('computers.backup')} value={null} />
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

/** The pages of a server without Ponistra OS: those of a Ponistra OS machine it has the like of. */
const SERVER_PAGES: { path: string; label: MessageKey; docker?: boolean }[] = [
  { path: '', label: 'machine.page.overview' },
  { path: 'containers', label: 'docker.kind.containers', docker: true },
  { path: 'storage', label: 'machine.page.storage' },
  { path: 'system', label: 'machine.page.system' },
];

function Shown({ server }: { server: Opened<Server> }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const { report } = server;
  const unsaid = <p className="text-sm text-muted">{t('computers.unsaid')}</p>;
  return (
    <div className="flex flex-col gap-4">
      <WatchHead watch={server} back="/computers" onEdit={() => setEditing(true)} />
      <TabLinks
        label={t('machine.pages')}
        // Absolute: under the `servers/:id/*` splat a relative link resolves against the open tab.
        links={SERVER_PAGES.filter((page) => !page.docker || report?.counts).map((page) => ({
          to: `/computers/servers/${server.id}${page.path && `/${page.path}`}`,
          end: page.path === '',
          label: t(page.label),
        }))}
      />
      <Routes>
        <Route index element={<Overview server={server} />} />
        <Route
          path="containers"
          element={
            report?.dockers.length
              ? report.dockers.map((each) => <Containers key={each.user} docker={each} />)
              : unsaid
          }
        />
        <Route path="storage" element={report ? <Storage report={report} /> : unsaid} />
        <Route path="system" element={<System server={server} />} />
      </Routes>
      {editing && <RenameDialog watch={server} onClose={() => setEditing(false)} />}
    </div>
  );
}

/** The server at a glance as a Ponistra OS machine's: what is wrong, then its load. */
function Overview({ server }: { server: Opened<Server> }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <Listening server={server} />
      <ServerFaults server={server} />
      {server.points && server.points.length > 0 && (
        <section aria-label={t('machine.page.pressure')}>
          <Load points={server.points} memory={server.report?.memory_total ?? undefined} />
        </section>
      )}
    </div>
  );
}

/** Its pools and disk arrays, then its file systems, as a Ponistra OS machine's Storage. */
function Storage({ report }: { report: Report }) {
  const { t } = useI18n();
  const format = useFormats();
  const parts = [
    ...(report.pools ?? []).map((each) => ({
      ...each,
      used: each.used ?? null,
      size: each.size ?? null,
    })),
    ...(report.arrays ?? []).map((each) => ({ ...each, used: null, size: null })),
  ];
  return (
    <div className="flex flex-col gap-6">
      {parts.length > 0 && (
        <Headed heading={t('machine.disks')}>
          <div className="overflow-x-auto">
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
                {parts.map((each) => {
                  const { used, size } = each;
                  return (
                    <tr key={each.name}>
                      <td className="font-medium">{each.name}</td>
                      {used != null && size != null ? (
                        <>
                          <td className={amount}>{format.gb(size)}</td>
                          <Space label={each.name} used={used} free={size - used} />
                        </>
                      ) : (
                        <td colSpan={4} />
                      )}
                      <td>
                        <Pill tone={each.ok ? 'ok' : 'bad'}>{stateWord(each.state, t)}</Pill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Headed>
      )}
      <FilesystemTable
        filesystems={(report.disks ?? []).flatMap((each) =>
          each.used == null || each.size == null
            ? []
            : [{ path: each.name, size: each.size, avail: each.size - each.used }],
        )}
      />
    </div>
  );
}

function System({ server }: { server: Opened<Server> }) {
  const { t, formatDate, formatNumber } = useI18n();
  const format = useFormats();
  const { report } = server;
  const unsaid = t('computers.unsaid');
  return (
    <div className="flex flex-col gap-6">
      {report && (
        <Facts>
          <Fact label="watches.heard">
            {server.heard_at ? formatDate(server.heard_at) : t('watches.never')}
          </Fact>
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
        </Facts>
      )}
      <Commands server={server} />
      <Outages outages={server.outages} />
    </div>
  );
}

type Held = Docker['containers'][number];

/** A container that ended and is no fault, which waits apart from those that work. */
const stopped = (container: Held) =>
  !container.failed && ['exited', 'created'].includes(container.state);

/** The containers of one Docker: those that run or failed, a row each with what it takes, and
 * apart from them those that were stopped or ended their work. */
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
  const server = Number(useParams().id);
  // A container as the server's commands and the links of its faults name it.
  const named = (each: Held) => (docker.user ? `${docker.user}/${each.name}` : each.name);
  const working = docker.containers.filter((each) => !stopped(each));
  const ended = docker.containers.filter(stopped);
  const row = (each: Held, measured: boolean) => {
    const state = `docker.state.${each.state}`;
    return (
      <tr key={each.name} id={`container-${named(each)}`}>
        <td className="break-all">{each.name}</td>
        <td className={each.failed ? 'text-danger' : 'text-muted'}>
          {isMessageKey(state) ? t(state) : each.state}
        </td>
        {measured && taken(each)}
        <td>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ServerActions
              server={server}
              of="container"
              name={named(each)}
              actions={
                ['running', 'restarting', 'unhealthy', 'paused'].includes(each.state)
                  ? ['restart', 'stop', 'logs']
                  : ['start', 'logs']
              }
            />
          </div>
        </td>
      </tr>
    );
  };
  return (
    <Headed heading={heading}>
      <div className="flex flex-col gap-3">
        <table aria-label={heading} className={table}>
          <thead>
            <tr>
              <th>{t('tree.name')}</th>
              <th>{t('machine.state')}</th>
              <th className="text-right!">{t('machine.resource.cpu')}</th>
              <th className="text-right!">{t('machine.resource.memory')}</th>
              <th>
                <span className="sr-only">{t('tree.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>{working.map((each) => row(each, true))}</tbody>
          <tfoot>
            <tr className="font-medium">
              <td>{t('watches.total')}</td>
              <td>{`${formatNumber(docker.running)} / ${formatNumber(docker.total)}`}</td>
              {taken(docker)}
              <td />
            </tr>
          </tfoot>
        </table>
        {ended.length > 0 && (
          <Folded heading={t('docker.stoppedOnes')} note={formatNumber(ended.length)}>
            <table aria-label={t('docker.stoppedOnes')} className={table}>
              <tbody>{ended.map((each) => row(each, false))}</tbody>
            </table>
          </Folded>
        )}
      </div>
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
