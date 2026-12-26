import { FlaskConical, Gauge } from 'lucide-react';
import { Link } from 'react-router';
import { useEverywhere, type HostLine } from '../containers/data';
import { ContainersTile, DockerLine, ServerLines } from '../containers/line';
import { useI18n } from '../i18n';
import { FaultCount, Line, SpaceTile, Tile } from '../machines/Line';
import { useFormats } from '../machines/words';
import { Status, Tip } from '../controls';
import { ServerLine } from '../watches/servers';
import { useServers } from '../watches/data';
import {
  refusalText,
  useSummary,
  type Cause,
  type Computer,
  type Listed,
  type Summary,
  workstation,
} from './data';
import { Infrastructure } from './infrastructure';
import { CHANNELS, described, useComputerFaults, useComputerSaid } from './said';
import { hostsOf, machinesOf } from './order';

/** A computer that follows the test channel, beside its name. */
export function Testing({ computer }: { computer: Computer }) {
  const { t } = useI18n();
  if (computer.facts.image?.channel !== 'test') return null;
  return (
    <Tip text={t(CHANNELS.test)} className="text-muted">
      <FlaskConical size={14} aria-hidden />
    </Tip>
  );
}

export function Congestion({ causes }: { causes: Cause[] | null | undefined }) {
  const { t } = useI18n();
  if (!causes?.length) return null;
  const congested = causes.some((cause) => cause.level === 'congested');
  return (
    <Status
      state={congested ? 'critical' : 'warning'}
      icon={Gauge}
      label={[
        t(congested ? 'machine.pressure.congested' : 'machine.pressure.busy'),
        ...causes.map((cause) => cause.text),
      ].join(' · ')}
    />
  );
}

/** Every computer the person manages and every Docker host and server without Ponistra OS, a line
 * each in the left column's order. */
export function Cards({ listed }: { listed: Listed }) {
  const { t } = useI18n();
  const summaries = useSummary(listed.computers.some((computer) => computer.connected));
  const everywhere = useEverywhere();
  const hosts = everywhere.data?.hosts ?? [];
  const servers = useServers();
  const summaryOf = (computer: Computer) =>
    computer.connected ? summaries.data?.[computer.id] : undefined;
  const machines = machinesOf(listed, servers.data);
  const lines = [
    ...machines.filter((each) => each.group === 'servers'),
    ...hostsOf(
      listed,
      hosts.filter((host) => !host.computer),
    ).map((host) => ({ host })),
    ...machines.filter((each) => each.group === 'workstations'),
  ];
  return (
    <div className="flex flex-col gap-3">
      {summaries.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(summaries.error, t)}
        </p>
      )}
      {everywhere.error && (
        <p role="alert" className="text-sm text-danger">
          {refusalText(everywhere.error, t)}
        </p>
      )}
      {lines.length > 0 && (
        <Infrastructure canAdd={listed.can_add} machines={machines} hosts={hosts} />
      )}
      {lines.length === 0 && !everywhere.isPending && !servers.isLoading && (
        <p className="text-sm text-muted">{t('computers.none')}</p>
      )}
      {lines.length > 0 && (
        <ServerLines>
          {lines.map((line) =>
            'host' in line ? (
              <li key={line.host.host}>
                <DockerLine host={line.host} />
              </li>
            ) : line.server ? (
              <li key={line.server.id}>
                <ServerLine server={line.server} />
              </li>
            ) : (
              <li key={line.computer.id}>
                <ComputerLine
                  computer={line.computer}
                  summary={summaryOf(line.computer)}
                  hosts={hosts.filter((host) => host.computer === line.computer.id)}
                />
              </li>
            ),
          )}
        </ServerLines>
      )}
    </div>
  );
}

function ComputerLine({
  computer,
  summary,
  hosts,
}: {
  computer: Computer;
  summary: Summary | undefined;
  hosts: HostLine[];
}) {
  const { t } = useI18n();
  const stateOf = useComputerSaid();
  const faultsOf = useComputerFaults();
  const href = `/computers/${computer.id}`;
  return (
    <div className="ponistra-card">
      <Line
        label={computer.title}
        state={stateOf(computer)}
        title={
          <>
            <h2 className="truncate font-semibold">
              <Link to={href} className="hover:underline">
                {computer.title}
              </Link>
            </h2>
            <Testing computer={computer} />
            <Congestion causes={summary?.causes} />
            <FaultCount faults={faultsOf(computer, summary, hosts)} to={href} />
          </>
        }
        detail={described(computer, t)}
      >
        {computer.connected &&
          (summary ? (
            <Measured computer={computer} summary={summary} hosts={hosts} href={href} />
          ) : (
            <Status state="busy" label={t('computers.loading')} />
          ))}
      </Line>
    </div>
  );
}

function Measured({
  computer,
  summary,
  hosts,
  href,
}: {
  computer: Computer;
  summary: Summary;
  hosts: HostLine[];
  href: string;
}) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const { disk, guests, backup } = summary;
  const load = `${href}/pressure`;
  const server = !workstation(computer);
  return (
    <>
      <Tile
        to={load}
        label={t('machine.resource.cpu')}
        share={summary.cpu}
        value={summary.cpu === null ? null : format.share(summary.cpu)}
      />
      <Tile
        to={load}
        label={t('machine.resource.memory')}
        share={
          summary.memory && summary.memory.total > 0
            ? (100 * summary.memory.used) / summary.memory.total
            : null
        }
        value={summary.memory && format.takenOf(summary.memory.used, summary.memory.total)}
      />
      <SpaceTile to={`${href}/storage`} label={t('computers.disk')} space={disk} bad={disk?.full} />
      <Tile
        to={load}
        label={t('machine.chart.network')}
        value={summary.network === null ? null : format.mbps(summary.network)}
      />
      {hosts.length > 0 ? (
        <ContainersTile to={`${href}/guests`} hosts={hosts} />
      ) : (
        <Tile label={t('docker.kind.containers')} value={null} />
      )}
      <Tile
        to={server ? `${href}/guests` : undefined}
        label={t('machine.guests')}
        value={
          server && guests
            ? `${formatNumber(guests.running)} / ${formatNumber(guests.total)}`
            : null
        }
        bad={Boolean(guests?.down)}
      />
      <Tile
        to={server ? `${href}/backups` : undefined}
        label={t('computers.backup')}
        value={
          server && backup
            ? backup.last
              ? format.age(backup.last)
              : t(backup.set ? 'computers.backup.none' : 'computers.backup.unset')
            : null
        }
        bad={Boolean(backup?.failed)}
      />
    </>
  );
}
