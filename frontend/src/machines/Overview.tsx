import { Link } from 'react-router';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Alerts } from './Alerts';
import {
  underway,
  useGuests,
  useHealth,
  useHistory,
  useMachine,
  useStandbys,
  type Guest,
  type History,
  type Machine,
} from './api';
import { Plot, Swatch } from './Chart';
import { statusTone } from './Guests';
import { card, Failure, HealthPill, Loaded, Pill, useFormats } from './parts';
import { Sampled } from './Pressure';
import { useSlots } from './slots';
import { Held } from './Standby';

/** The machine at a glance: what is wrong, only where something is, its load, and what should run
 * and does not. */
export function Overview() {
  const { t } = useI18n();
  const machine = useMachine();
  const history = useHistory('90m');
  const { failedContainers } = useSlots();
  return (
    <div className="flex flex-col gap-4">
      <Loaded query={machine}>
        {({ hardware, os }) => (
          <>
            <div className="flex flex-wrap gap-4 empty:hidden *:min-w-72 *:flex-1">
              <Alerts />
              <Faults />
            </div>
            <section aria-label={t('machine.page.pressure')}>
              <Sampled query={history}>
                {(points) => <Load points={points} hardware={hardware} />}
              </Sampled>
            </section>
            {os.variant === 'base' && <DownGuests />}
          </>
        )}
      </Loaded>
      {failedContainers}
    </div>
  );
}

function Faults() {
  const { t } = useI18n();
  const health = useHealth();
  if (!health.data) return <Failure error={health.error} />;
  const { state, faults, failed_units: units } = health.data;
  if (state === 'green' && faults.length === 0 && units.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.health')}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('machine.health')}</h2>
        <HealthPill state={state} />
      </div>
      {faults.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {faults.map((fault) => (
            <li key={fault.name}>
              <span className="font-medium">{fault.name}</span>
              <span className="text-muted"> · {fault.text}</span>
            </li>
          ))}
        </ul>
      )}
      {units.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <h3 className="text-muted">{t('machine.health.failedUnits')}</h3>
          <ul className="flex flex-wrap gap-1.5">
            {units.map((unit) => (
              <li key={unit}>
                <Pill tone="bad">{unit}</Pill>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

type Points = History['points'];

function Load({ points, hardware }: { points: Points; hardware: Machine['hardware'] }) {
  const format = useFormats();
  const all = (of: (values: Points[number]['values']) => number) =>
    points.map((point) => of(point.values));
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <LoadTile
        title="machine.resource.cpu"
        points={points}
        series={[
          { label: 'machine.resource.cpu', values: all(({ cpu }) => (cpu / hardware.cpus) * 100) },
        ]}
        format={format.percent}
        whole={100}
      />
      <LoadTile
        title="machine.resource.memory"
        points={points}
        series={[{ label: 'machine.resource.memory', values: all(({ memory }) => memory) }]}
        format={format.bytes}
        whole={hardware.memory}
      />
      <LoadTile
        title="machine.chart.disk"
        points={points}
        series={[
          { label: 'machine.measure.read', values: all(({ read }) => read) },
          { label: 'machine.measure.write', values: all(({ write }) => write) },
        ]}
        format={format.rate}
      />
      <LoadTile
        title="machine.chart.network"
        points={points}
        series={[
          { label: 'machine.measure.receive', values: all(({ receive }) => receive) },
          { label: 'machine.measure.send', values: all(({ send }) => send) },
        ]}
        format={format.rate}
      />
    </div>
  );
}

function LoadTile({
  title,
  points,
  series,
  format,
  whole,
}: {
  title: MessageKey;
  points: Points;
  series: { label: MessageKey; values: number[] }[];
  format: (value: number) => string;
  whole?: number;
}) {
  const { t } = useI18n();
  const named = series.map((each) => ({ ...each, label: t(each.label) }));
  const last = named.map(({ label, values }) => ({ label, value: format(values.at(-1)!) }));
  const single = last.length === 1;
  return (
    <Link
      to="pressure"
      aria-label={[
        t(title),
        ...last.map(({ label, value }) => (single ? value : `${label} ${value}`)),
      ].join(' · ')}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-line bg-raised p-3 hover:border-accent"
    >
      <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-medium">{t(title)}</span>
        <span className="flex flex-wrap gap-x-4">
          {last.map(({ label, value }, index) => (
            <span key={label} className="flex items-center gap-1.5 tabular-nums">
              {!single && (
                <>
                  <Swatch index={index} />
                  <span className="text-xs text-muted">{label}</span>
                </>
              )}
              {value}
              {single && whole !== undefined && whole !== 100 && (
                <span className="text-xs text-muted">/ {format(whole)}</span>
              )}
            </span>
          ))}
        </span>
      </span>
      <Plot
        title={t(title)}
        times={points.map((point) => new Date(point.at))}
        series={named}
        format={format}
        height={110}
        whole={whole}
      />
    </Link>
  );
}

/** Whether a guest should run and does not: one that does not start with the machine was stopped
 * on purpose, and one a restore replaced only waits to be deleted. */
function down(guest: Guest): boolean {
  if (guest.status === 'Error') return true;
  return guest.autostart && guest.status !== 'Running' && !underway(guest) && !guest.replaced_at;
}

function DownGuests() {
  const { t } = useI18n();
  const guests = useGuests();
  const standbys = useStandbys();
  if (!guests.data) return <Failure error={guests.error} />;
  const shown = guests.data.filter(down);
  if (shown.length === 0) return null;
  return (
    <section className={card} aria-label={t('machine.guests.down')}>
      <h2 className="text-base font-semibold">{t('machine.guests.down')}</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {shown.map((guest) => {
          const held = standbys.data?.find((each) => each.guest === guest.name)?.held;
          return (
            <li key={guest.name} className="flex flex-wrap items-center gap-2">
              <Link
                to={`guests/${encodeURIComponent(guest.name)}`}
                className="font-medium text-link hover:underline"
              >
                {guest.name}
              </Link>
              <Pill tone={statusTone(guest.status)}>{guest.status}</Pill>
              {held && <Held reason={held} />}
              {guest.error && <span className="text-danger">{guest.error}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
