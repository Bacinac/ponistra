import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { pageOf, useEverywhere, type HostLine } from '../containers/data';
import { Failing, failing } from '../containers/guest';
import { ContainersTile, DockerLine, ServerLines } from '../containers/line';
import { type Language, useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { Alert } from '../machines/api';
import { Fault, FaultLine, Place, placeOf } from '../machines/Fault';
import { Line, Measure, SpaceTile, Tile } from '../machines/Line';
import { card, Pill, useFormats } from '../machines/parts';
import { MachineSlots } from '../machines/slots';
import { ServerIgnore, ServerRemedy } from '../watches/faults';
import { ServerLine, useServers, useServerUrgent } from '../watches/servers';
import {
  refusalText,
  useQuiet,
  useSummary,
  type Cause,
  type Computer,
  type Listed,
  type Summary,
} from './data';
import { hostsOf, machinesOf } from './order';
import { MachineScope } from './scope';
import { workstation } from './taskbar';

const CHANNELS: Record<string, MessageKey> = {
  stable: 'computers.channel.stable',
  test: 'computers.channel.test',
};
const SEVERITIES = ['critical', 'warning', 'info'] as const;

/** The alerts that last and are not ignored, the gravest first. */
export function raised(computer: Computer) {
  return computer.alerts
    .filter((alert) => !alert.cleared_at && computer.ignored[alert.id] !== alert.text)
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}

export function replacedBy(name: string, t: (key: MessageKey) => string) {
  return t('computers.replacedBy').replace('{name}', name);
}

/** The system a computer runs, as a server with another Linux names its own: the version and the
 * channel it follows, or the record that replaced it. */
export function described(computer: Computer, t: (key: MessageKey) => string) {
  if (computer.replaced_by) return replacedBy(computer.replaced_by, t);
  const image = computer.facts.image;
  const channel = image?.channel;
  return [
    ['Ponistra OS', image?.booted?.version].filter(Boolean).join(' '),
    channel && CHANNELS[channel] ? t(CHANNELS[channel]) : channel,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Congestion({ causes }: { causes: Cause[] | null | undefined }) {
  const { t } = useI18n();
  if (!causes?.length) return null;
  const congested = causes.some((cause) => cause.level === 'congested');
  return (
    <span title={causes.map((cause) => cause.text).join('\n')}>
      <Pill tone={congested ? 'bad' : 'quiet'}>
        {t(congested ? 'machine.pressure.congested' : 'machine.pressure.busy')}
      </Pill>
    </span>
  );
}

/** A computer's state in one line, as its summary says it. */
export function StatusSaid({ status }: { status: Summary['status'] }) {
  const { t, formatNumber } = useI18n();
  if (status.length === 0) return <span>{t('computers.status.well')}</span>;
  return (
    <span className="text-danger">
      {status
        .map((each) =>
          t(`computers.status.${each.part}`).replace('{count}', formatNumber(each.count)),
        )
        .join(' · ')}
    </span>
  );
}

/** A workstation that is off is at rest, and so is a record whose machine was installed anew or
 * left; a server that is off is not. */
const resting = (computer: Computer) =>
  Boolean(computer.replaced_by || computer.left_at) || workstation(computer);

interface Urgency {
  key: string;
  name: ReactNode;
  to?: string;
  said: ReactNode;
  critical: boolean;
  since?: string | null;
  children?: ReactNode;
}

/** What of a computer cannot wait and its alerts do not tell, each in a line of its own that opens
 * where it is settled: a server off, why Ponistra would go down with it, and guests another
 * machine runs or that are held stopped. */
function urgent(computer: Computer, summary: Summary | undefined, t: (key: MessageKey) => string) {
  if (computer.replaced_by || computer.left_at) return [];
  const href = `/computers/${computer.id}`;
  const found: Omit<Urgency, 'key' | 'name'>[] = [];
  if (!computer.connected && !resting(computer))
    found.push({ to: href, said: t('computers.offline'), critical: true, since: computer.seen_at });
  if (summary?.alone)
    found.push({
      to: '/health',
      said: t(`health.standby.problem.${summary.alone}`),
      critical: true,
    });
  const { away = [], leads = [], held = [] } = summary?.copies ?? {};
  const guests = (label: MessageKey, names: string[]) =>
    names.length &&
    found.push({ to: `${href}/guests`, said: `${t(label)} ${names.join(', ')}`, critical: false });
  guests(
    'computers.copies.ledAway',
    away.map((each) => `${each.guest} → ${each.target}`),
  );
  guests('computers.copies.leads', leads);
  guests(
    'machine.standby.held',
    held.map((each) => `${each.guest} (${each.why})`),
  );
  return found.map((each, index) => ({
    ...each,
    key: `${computer.id}-${index}`,
    name: computer.title,
  }));
}

/** A linked machine's alerts in the line they have on its own pages, each with what can be done
 * about it and ignoring it. */
function MachineFaults({ computer, alerts }: { computer: Computer; alerts: Alert[] }) {
  const quiet = useQuiet(computer.id);
  const ignoring = {
    ignored: computer.ignored,
    set: (ignored: string[]) => quiet.mutate({ ignored }),
    pending: quiet.isPending,
    error: quiet.error,
  };
  return (
    <MachineScope id={computer.id}>
      <MachineSlots value={{ ignoring }}>
        <Place value={{ base: `/computers/${computer.id}` }}>
          {alerts.map((alert) => (
            <Fault key={alert.id} alert={alert} of={computer.title} />
          ))}
        </Place>
      </MachineSlots>
    </MachineScope>
  );
}

/** The alerts of a machine off its link, as it last told them, with nothing to do about them
 * until it answers. */
function alertsOff(computer: Computer, language: Language): Urgency[] {
  const href = `/computers/${computer.id}`;
  return raised(computer)
    .flatMap(asRaised)
    .map((alert) => ({
      key: `${computer.id}-${alert.id}`,
      name: computer.title,
      to: `${href}/${placeOf(alert)}`.replace(/\/$/, ''),
      said: alert.said?.[language] ?? alert.text,
      critical: alert.severity === 'critical',
      since: alert.raised_at,
    }));
}

/** A raised alert as the machine's pages take it; an older agent's names no kind nor subject. */
const asRaised = ({ severity, kind = '', subject = '', ...alert }: Computer['alerts'][number]) =>
  severity === 'info' ? [] : [{ ...alert, kind, subject, severity, cleared_at: undefined }];

function Urgent({ computers, found }: { computers: Computer[]; found: Urgency[] }) {
  const { t } = useI18n();
  const linked = computers.flatMap((computer) => {
    const alerts = computer.connected ? raised(computer).flatMap(asRaised) : [];
    return alerts.length ? [{ computer, alerts }] : [];
  });
  if (linked.length === 0 && found.length === 0) return null;
  return (
    <section aria-label={t('computers.urgent')} className={card}>
      <ul className="flex flex-col gap-2">
        {linked.map(({ computer, alerts }) => (
          <MachineFaults key={computer.id} computer={computer} alerts={alerts} />
        ))}
        {found.map(({ key, name, said, ...each }) => (
          <FaultLine
            key={key}
            text={
              <>
                {name} · {said}
              </>
            }
            {...each}
          />
        ))}
      </ul>
    </section>
  );
}

/** Every computer the person manages and every Docker host and server without Ponistra OS, a line
 * each in the left column's order, below what cannot wait. */
export function Cards({ listed }: { listed: Listed }) {
  const { t, language } = useI18n();
  const summaries = useSummary(listed.computers.some((computer) => computer.connected));
  const everywhere = useEverywhere();
  const hosts = everywhere.data?.hosts ?? [];
  const servers = useServers();
  const serverUrgent = useServerUrgent();
  const summaryOf = (computer: Computer) =>
    computer.connected ? summaries.data?.[computer.id] : undefined;
  const current = listed.computers.filter((computer) => !computer.replaced_by && !computer.left_at);
  const found: Urgency[] = [
    ...current.flatMap((computer) => [
      ...(computer.connected ? [] : alertsOff(computer, language)),
      ...urgent(computer, summaryOf(computer), t),
    ]),
    ...hosts.filter(failing).map((host) => ({
      key: host.host,
      name: (
        <Link to={pageOf(host.host)} className="hover:underline">
          {host.name}
        </Link>
      ),
      said: <Failing host={host} />,
      critical: true,
    })),
    ...(servers.data ?? []).flatMap(serverUrgent).map(({ server, fault, ...each }) => ({
      ...each,
      children: fault && (
        <>
          <ServerRemedy server={server} kind={fault.kind} name={fault.name} />
          <ServerIgnore server={server} fault={fault.key} ignored={false} />
        </>
      ),
    })),
  ];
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
      <Urgent computers={current} found={found} />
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
  const { t, formatDate } = useI18n();
  const href = `/computers/${computer.id}`;
  return (
    <div className="rounded-lg border border-line bg-raised">
      <Line
        label={computer.title}
        state={computer.connected ? 'on' : resting(computer) ? 'off' : 'bad'}
        title={
          <>
            <h2 className="truncate font-semibold">
              <Link to={href} className="hover:underline">
                {computer.title}
              </Link>
            </h2>
            <Congestion causes={summary?.causes} />
          </>
        }
        detail={
          <>
            {summary && (
              <span className="block truncate">
                <StatusSaid status={summary.status} />
              </span>
            )}
            <span className="block truncate">{described(computer, t)}</span>
          </>
        }
      >
        {!computer.connected ? (
          <p className="col-span-full text-sm text-muted">
            {computer.seen_at
              ? `${t('computers.offline')} · ${t('computers.seen')} ${formatDate(computer.seen_at)}`
              : t('computers.offline')}
          </p>
        ) : summary ? (
          <Measured computer={computer} summary={summary} hosts={hosts} href={href} />
        ) : (
          <p className="col-span-full text-sm text-muted">{t('computers.loading')}</p>
        )}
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
  const { history, disk, guests, backup } = summary;
  const load = `${href}/pressure`;
  const share = (value: number | null) => (value === null ? null : format.percent(value));
  return (
    <>
      <Measure
        to={load}
        label={t('machine.resource.cpu')}
        value={share(summary.cpu)}
        values={history.cpu}
        top={100}
      />
      <Measure
        to={load}
        label={t('machine.resource.memory')}
        value={summary.memory && format.taken(summary.memory.used, summary.memory.total)}
        values={history.memory}
        top={100}
      />
      <SpaceTile to={`${href}/storage`} label={t('computers.disk')} space={disk} bad={disk?.full} />
      <Measure
        to={load}
        label={t('machine.chart.network')}
        value={summary.network === null ? null : format.rate(summary.network)}
        values={history.network}
      />
      {hosts.length > 0 ? (
        <ContainersTile to={`${href}/guests`} hosts={hosts} />
      ) : (
        <span className="hidden @min-[54rem]:block" />
      )}
      {!workstation(computer) && (
        <>
          <Tile
            to={`${href}/guests`}
            label={t('machine.guests')}
            value={guests && `${formatNumber(guests.running)} / ${formatNumber(guests.total)}`}
          />
          <Tile
            to={`${href}/backups`}
            label={t('computers.backup')}
            value={
              backup &&
              (backup.last
                ? format.age(backup.last)
                : t(backup.set ? 'computers.backup.none' : 'computers.backup.unset'))
            }
            bad={Boolean(backup?.failed)}
          />
        </>
      )}
    </>
  );
}
