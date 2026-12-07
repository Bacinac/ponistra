import { Circle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { hostError, hostHref, useEverywhere, type HostContainers } from '../containers/data';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Sparkline } from '../machines/Chart';
import { Pill, useFormats } from '../machines/parts';
import {
  refusalText,
  useSummary,
  type Cause,
  type Computer,
  type Copies,
  type Listed,
  type Summary,
} from './data';
import { workstation } from './taskbar';

const ROLES: Record<string, MessageKey> = {
  server: 'computers.install.role.server',
  workstation: 'computers.install.role.workstation',
};
const VARIANT_ROLES: Record<string, string> = { base: 'server', desktop: 'workstation' };
const CHANNELS: Record<string, MessageKey> = {
  stable: 'computers.channel.stable',
  test: 'computers.channel.test',
};
const SEVERITIES = ['critical', 'warning', 'info'] as const;

/** The alerts that last, the gravest first. */
export function raised(computer: Computer) {
  return computer.alerts
    .filter((alert) => !alert.cleared_at)
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}

export function replacedBy(name: string, t: (key: MessageKey) => string) {
  return t('computers.replacedBy').replace('{name}', name);
}

/** What sets one computer apart in the list: its role, the version it runs and the channel it
 * follows, or the record that replaced it. */
export function described(computer: Computer, t: (key: MessageKey) => string) {
  if (computer.replaced_by) return replacedBy(computer.replaced_by, t);
  const image = computer.facts.image;
  const role = image?.role || VARIANT_ROLES[computer.facts.machine?.os?.variant ?? ''];
  const channel = image?.channel;
  return [
    role && ROLES[role] ? t(ROLES[role]) : role,
    image?.booted?.version,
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

/** Whether something of the computer needs its manager. */
function troubled(computer: Computer, summary: Summary | undefined, hosts: HostContainers[]) {
  if (computer.replaced_by || computer.left_at) return false;
  if (raised(computer).some((alert) => alert.severity !== 'info')) return true;
  if (!computer.connected) return !resting(computer);
  const copies = summary?.copies;
  return Boolean(
    summary?.causes?.some((cause) => cause.level === 'congested') ||
    summary?.disk?.full ||
    summary?.backup?.failed ||
    copies?.away.length ||
    copies?.leads.length ||
    copies?.held.length ||
    hosts.some(failing),
  );
}

const failing = (host: HostContainers) => !host.counts || host.counts.failed > 0;

/** Every computer the person manages and every Docker host without Ponistra OS, a card each:
 * those with a problem first, those off and at rest last. */
export function Cards({ listed }: { listed: Listed }) {
  const { t } = useI18n();
  const summaries = useSummary(listed.computers.some((computer) => computer.connected));
  const everywhere = useEverywhere();
  const hosts = everywhere.data?.hosts ?? [];
  const cards = [
    ...listed.computers.map((computer) => {
      const summary = computer.connected ? summaries.data?.[computer.id] : undefined;
      const guests = hosts.filter((host) => host.computer === computer.id);
      return {
        key: computer.id,
        rank: troubled(computer, summary, guests) ? 0 : computer.connected ? 1 : 2,
        card: <ComputerCard computer={computer} summary={summary} hosts={guests} />,
      };
    }),
    ...hosts
      .filter((host) => !host.computer)
      .map((host) => ({
        key: host.host,
        rank: failing(host) ? 0 : 1,
        card: <HostCard host={host} />,
      })),
  ].sort((a, b) => a.rank - b.rank);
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
      {cards.length === 0 && !everywhere.isPending && (
        <p className="text-sm text-muted">{t('computers.none')}</p>
      )}
      <ul className="flex flex-col gap-3">
        {cards.map(({ key, card }) => (
          <li key={key}>{card}</li>
        ))}
      </ul>
    </div>
  );
}

const card = 'flex flex-col gap-2 rounded-lg border border-line bg-raised px-4 py-3';
const tiles = 'grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 xl:grid-cols-7';

function ComputerCard({
  computer,
  summary,
  hosts,
}: {
  computer: Computer;
  summary: Summary | undefined;
  hosts: HostContainers[];
}) {
  const { t, formatDate } = useI18n();
  const alerts = raised(computer);
  const href = `/computers/${computer.id}`;
  return (
    <article aria-label={computer.name} className={card}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Circle
          size={8}
          aria-hidden
          className={`shrink-0 ${computer.connected ? 'fill-accent text-accent' : 'text-muted'}`}
        />
        <h2 className="font-semibold">
          <Link to={href} className="hover:underline">
            {computer.name}
          </Link>
        </h2>
        <span className="text-sm text-muted">{described(computer, t)}</span>
        {!computer.connected && (
          <span className={`text-sm ${resting(computer) ? 'text-muted' : 'text-danger'}`}>
            {computer.seen_at
              ? `${t('computers.offline')} · ${t('computers.seen')} ${formatDate(computer.seen_at)}`
              : t('computers.offline')}
          </span>
        )}
        <Congestion causes={summary?.causes} />
        {alerts.length > 0 && (
          <Link
            to={href}
            title={alerts.map((alert) => alert.text).join('\n')}
            className="flex min-w-0 items-center gap-2 text-sm hover:underline"
          >
            <Pill tone={alerts[0].severity === 'critical' ? 'bad' : 'quiet'}>
              {t(`computers.severity.${alerts[0].severity}`)}
            </Pill>
            <span className="truncate">{alerts[0].text}</span>
            {alerts.length > 1 && <span className="shrink-0">+{alerts.length - 1}</span>}
          </Link>
        )}
      </div>
      {computer.connected &&
        (summary ? (
          <Measured computer={computer} summary={summary} hosts={hosts} href={href} />
        ) : (
          <p className="text-sm text-muted">{t('computers.loading')}</p>
        ))}
    </article>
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
  hosts: HostContainers[];
  href: string;
}) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  const { history, disk, guests, backup } = summary;
  const load = `${href}/pressure`;
  const course = (label: string, values: number[] | null, top?: number) =>
    values && <Sparkline values={values} label={`${label}, ${t('computers.course')}`} top={top} />;
  return (
    <>
      <div className={tiles}>
        <Tile
          to={load}
          label={t('machine.resource.cpu')}
          value={summary.cpu === null ? null : format.percent(summary.cpu)}
        >
          {course(t('machine.resource.cpu'), history.cpu, 100)}
        </Tile>
        <Tile
          to={load}
          label={t('machine.resource.memory')}
          value={summary.memory === null ? null : format.percent(summary.memory)}
        >
          {course(t('machine.resource.memory'), history.memory, 100)}
        </Tile>
        <Tile
          to={`${href}/storage`}
          label={t('computers.disk')}
          value={disk && format.percent(disk.share)}
          bad={disk?.full}
        >
          {disk && <span className="truncate text-xs text-muted">{disk.name}</span>}
        </Tile>
        <Tile
          to={load}
          label={t('machine.chart.network')}
          value={summary.network === null ? null : format.rate(summary.network)}
        >
          {course(t('machine.chart.network'), history.network)}
        </Tile>
        {!workstation(computer) && (
          <Tile
            to={`${href}/guests`}
            label={t('machine.guests')}
            value={guests && `${formatNumber(guests.running)} / ${formatNumber(guests.total)}`}
          />
        )}
        {!workstation(computer) && (
          <Tile
            to={`${href}/storage`}
            label={t('computers.backup')}
            value={
              backup &&
              (backup.last
                ? format.age(backup.last)
                : t(backup.set ? 'computers.backup.none' : 'computers.backup.unset'))
            }
          >
            <Failed count={backup?.failed} />
          </Tile>
        )}
        {hosts.length > 0 && <Containers to={`${href}/guests`} hosts={hosts} />}
      </div>
      {!workstation(computer) && <CopyLine copies={summary.copies} />}
    </>
  );
}

/** A Docker host without Ponistra OS: all Ponistra knows of it are its containers. */
function HostCard({ host }: { host: HostContainers }) {
  const { t } = useI18n();
  const href = hostHref(host.host);
  return (
    <article aria-label={host.name} className={card}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Circle
          size={8}
          aria-hidden
          className={`shrink-0 ${host.counts ? 'fill-accent text-accent' : 'text-muted'}`}
        />
        <h2 className="font-semibold">
          <Link to={href} className="hover:underline">
            {host.name}
          </Link>
        </h2>
        <span className="text-sm text-muted">Docker</span>
      </div>
      {host.counts ? (
        <div className={tiles}>
          <Containers to={href} hosts={[host]} />
        </div>
      ) : (
        <p className="text-sm whitespace-pre-wrap text-danger">{hostError(host, t)}</p>
      )}
    </article>
  );
}

/** The containers of the hosts together; a host that gave none leaves the sum unknown. */
function Containers({ to, hosts }: { to: string; hosts: HostContainers[] }) {
  const { t, formatNumber } = useI18n();
  const sum = (of: 'running' | 'total' | 'failed') =>
    hosts.reduce((all, host) => all + (host.counts?.[of] ?? 0), 0);
  const known = hosts.every((host) => host.counts);
  return (
    <Tile
      to={to}
      label={t('docker.kind.containers')}
      value={known ? `${formatNumber(sum('running'))} / ${formatNumber(sum('total'))}` : null}
    >
      <Failed count={sum('failed')} />
    </Tile>
  );
}

function Failed({ count }: { count: number | undefined }) {
  const { t, formatNumber } = useI18n();
  if (!count) return null;
  return (
    <span className="text-xs text-danger">
      {t('computers.failed')} {formatNumber(count)}
    </span>
  );
}

/** One measure and the way to its detail; a null value is one the machine did not say. */
function Tile({
  to,
  label,
  value,
  bad,
  children,
}: {
  to: string;
  label: string;
  value: string | null;
  bad?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Link to={to} className="-mx-2 flex min-w-0 flex-col rounded px-2 py-1 hover:bg-hover">
      <span className="text-xs text-muted">{label}</span>
      <span
        className={`truncate tabular-nums ${value === null ? 'text-sm text-muted' : bad ? 'text-danger' : ''}`}
      >
        {value ?? t('computers.unsaid')}
      </span>
      {children}
    </Link>
  );
}

/** What a computer's guest copies say: how old its stalest copy is, which of its guests are led by
 * another machine (the copy runs or ran) or by this one (it runs a copy), and those held stopped. */
function CopyLine({ copies }: { copies: Copies | null }) {
  const { t, formatNumber } = useI18n();
  const format = useFormats();
  if (!copies) {
    return (
      <p className="text-xs text-muted">
        {t('computers.copies')} {t('computers.unsaid')}
      </p>
    );
  }
  if (copies.standby === 0 && copies.kept === 0) return null;
  return (
    <p className="flex flex-wrap gap-x-4 text-xs text-muted">
      {copies.standby > 0 && (
        <span>
          {t('computers.copies.last')} {format.age(copies.last)}
        </span>
      )}
      {copies.kept > 0 && (
        <span>
          {t('computers.copies.kept')} {formatNumber(copies.kept)}
        </span>
      )}
      {copies.away.length > 0 && (
        <span className="text-danger">
          {t('computers.copies.ledAway')}{' '}
          {copies.away.map((each) => `${each.guest} → ${each.target}`).join(', ')}
        </span>
      )}
      {copies.leads.length > 0 && (
        <span className="text-danger">
          {t('computers.copies.leads')} {copies.leads.join(', ')}
        </span>
      )}
      {copies.held.length > 0 && (
        <span className="text-danger" title={copies.held.map((each) => each.why).join('\n')}>
          {t('machine.standby.held')} {copies.held.map((each) => each.guest).join(', ')}
        </span>
      )}
    </p>
  );
}
