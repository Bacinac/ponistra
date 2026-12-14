import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { hostHref, useEverywhere, type HostLine } from '../containers/data';
import { Failing, failing } from '../containers/guest';
import { ContainersTile, DockerLine, ServerLines } from '../containers/line';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { placeOf } from '../machines/Fault';
import { Line, Measure, Tile } from '../machines/Line';
import { Pill, useFormats } from '../machines/parts';
import { ServerLine, useServers, useServerUrgent } from '../watches/servers';
import {
  refusalText,
  useSummary,
  type Cause,
  type Computer,
  type Listed,
  type Summary,
} from './data';
import { hostsOf, machinesOf } from './order';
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

/** A workstation that is off is at rest, and so is a record whose machine was installed anew or
 * left; a server that is off is not. */
const resting = (computer: Computer) =>
  Boolean(computer.replaced_by || computer.left_at) || workstation(computer);

interface Urgency {
  key: string;
  name: string;
  to: string;
  said: ReactNode;
}

/** What of a computer cannot wait, each in a line of its own that opens where it is settled:
 * alerts, a server off, what slows it down, a full disk, failed backups, and guests that do not
 * run where they should. */
function urgent(computer: Computer, summary: Summary | undefined, t: (key: MessageKey) => string) {
  if (computer.replaced_by || computer.left_at) return [];
  const href = `/computers/${computer.id}`;
  const found: { to: string; said: string }[] = raised(computer)
    .filter((alert) => alert.severity !== 'info')
    .map((alert) => ({ to: `${href}/${placeOf(alert)}`.replace(/\/$/, ''), said: alert.text }));
  if (!computer.connected && !resting(computer))
    found.push({ to: href, said: t('computers.offline') });
  for (const cause of summary?.causes ?? [])
    if (cause.level === 'congested') found.push({ to: `${href}/pressure`, said: cause.text });
  if (summary?.disk?.full)
    found.push({
      to: `${href}/storage`,
      said: `${t('computers.disk')} ${summary.disk.name}: ${Math.round(summary.disk.share)} %`,
    });
  if (summary?.backup?.failed)
    found.push({
      to: `${href}/backups`,
      said: `${t('computers.backup')}: ${t('computers.failed')} ${summary.backup.failed}`,
    });
  if (summary?.alone)
    found.push({ to: '/health', said: t(`health.standby.problem.${summary.alone}`) });
  const { away = [], leads = [], held = [] } = summary?.copies ?? {};
  const guests = (label: MessageKey, names: string[]) =>
    names.length && found.push({ to: `${href}/guests`, said: `${t(label)} ${names.join(', ')}` });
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

function Urgent({ found }: { found: Urgency[] }) {
  const { t } = useI18n();
  if (found.length === 0) return null;
  return (
    <section
      aria-label={t('computers.urgent')}
      className="rounded-lg border border-danger bg-raised px-4 py-2 text-sm"
    >
      <ul className="flex flex-col gap-1">
        {found.map((each) => (
          <li
            key={each.key}
            className="relative -mx-2 flex gap-x-3 rounded px-2 hover:bg-hover max-sm:flex-col"
          >
            {/* The whole line opens the fault; links within what is said stay above it. */}
            <Link
              to={each.to}
              className="w-32 shrink-0 truncate font-semibold after:absolute after:inset-0"
            >
              {each.name}
            </Link>
            <span className="min-w-0 [&_a]:relative">{each.said}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every computer the person manages and every Docker host and server without Ponistra OS, a line
 * each in the left column's order, below what cannot wait. */
export function Cards({ listed }: { listed: Listed }) {
  const { t } = useI18n();
  const summaries = useSummary(listed.computers.some((computer) => computer.connected));
  const everywhere = useEverywhere();
  const hosts = everywhere.data?.hosts ?? [];
  const servers = useServers();
  const serverUrgent = useServerUrgent();
  const summaryOf = (computer: Computer) =>
    computer.connected ? summaries.data?.[computer.id] : undefined;
  const found: Urgency[] = [
    ...listed.computers.flatMap((computer) => urgent(computer, summaryOf(computer), t)),
    ...hosts.filter(failing).map((host) => ({
      key: host.host,
      name: host.name,
      to: hostHref(host.host),
      said: <Failing host={host} />,
    })),
    ...(servers.data ?? []).flatMap(serverUrgent),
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
      <Urgent found={found} />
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
        detail={described(computer, t)}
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
        value={share(summary.memory)}
        values={history.memory}
        top={100}
      />
      <Tile
        to={`${href}/storage`}
        label={t('computers.disk')}
        value={disk && format.percent(disk.share)}
        bad={disk?.full}
      >
        {disk && <span className="truncate text-xs text-muted">{disk.name}</span>}
      </Tile>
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
