import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BackLink, Segmented } from '../controls';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import {
  MachineError,
  SPANS,
  useHistory,
  usePressure,
  useResources,
  type History,
  type PressureNow,
  type Resource,
  type Resources,
  type Span,
  type Values,
} from './api';
import { Chart } from './Chart';
import { Outdated } from './Resources';
import { card, Fact, Facts, Loaded, Meter, Pill, table, useFormats, LEAST } from './parts';

/** The machine's load in full, opened from the charts of Overview. */
export function Pressure() {
  const { t } = useI18n();
  const now = usePressure();
  const resources = useResources();
  return (
    <div className="flex flex-col gap-6">
      <BackLink to=".." relative="path">
        {t('machine.page.overview')}
      </BackLink>
      {gathering(now.error) ? (
        <p className="text-sm text-muted">{t('machine.pressure.gathering')}</p>
      ) : (
        <Loaded query={now}>{(data) => <Now now={data} />}</Loaded>
      )}
      <Loaded query={resources}>{(data) => <ResourcesPart resources={data} />}</Loaded>
      <PressureHistory />
    </div>
  );
}

const gathering = (error: Error | null) => error instanceof MachineError && error.status === 503;

/** The samples of a span, once the machine has gathered any. */
export function Sampled({
  query,
  children,
}: {
  query: UseQueryResult<History, Error>;
  children: (points: History['points']) => ReactNode;
}) {
  const { t } = useI18n();
  if (gathering(query.error) || query.data?.points.length === 0)
    return <p className="text-sm text-muted">{t('machine.pressure.gathering')}</p>;
  return <Loaded query={query}>{(data) => children(data.points)}</Loaded>;
}

function Now({ now }: { now: PressureNow }) {
  const { t } = useI18n();
  const format = useFormats();
  const { machine } = now;
  return (
    <>
      <section className={card} aria-label={t('machine.pressure.causes')}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t('machine.pressure.causes')}</h2>
          <span className="text-xs text-muted">{format.date(now.at)}</span>
        </div>
        {now.causes.length === 0 ? (
          <p className="text-sm text-muted">{t('machine.pressure.calm')}</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {now.causes.map((cause) => (
              <li key={cause.resource} className="flex flex-wrap items-center gap-2">
                <Pill tone={cause.level === 'congested' ? 'bad' : 'quiet'}>
                  {t(`machine.pressure.${cause.level}`)}
                </Pill>
                <span className="font-medium">{t(`machine.resource.${cause.resource}`)}</span>
                <span className="tabular-nums text-muted">{format.percent(cause.wait)}</span>
                <span>{cause.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Headed heading={t('machine.pressure.lastMinute')}>
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 text-sm">
          {(
            [
              ['machine.measure.cpu', `${format.number(machine.cpu)} ${t('machine.cores')}`],
              ['machine.measure.memory', format.space(machine.memory)],
              ...(machine.memory_used
                ? ([['machine.measure.memoryUsed', format.space(machine.memory_used)]] as const)
                : []),
              ['machine.measure.read', format.rate(machine.read)],
              ['machine.measure.write', format.rate(machine.write)],
              ['machine.measure.receive', format.rate(machine.receive)],
              ['machine.measure.send', format.rate(machine.send)],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded border border-line px-3 py-2">
              <dt className="text-xs text-muted">{t(label)}</dt>
              <dd className="text-base font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Headed>
      {now.guests.length > 0 && (
        <Headed heading={t('machine.pressure.guests')}>
          {now.guests.some((guest) => guest.cores === undefined) && <Outdated />}
          {machine.memory_used === undefined && <Outdated memory />}
          <div className="overflow-x-auto">
            <table className={table}>
              <thead>
                <tr>
                  <th>{t('machine.guest')}</th>
                  <th>{t('machine.resource.cpu')}</th>
                  <th>{t('machine.resource.memory')}</th>
                  <th>{t('machine.share.disk')}</th>
                  <th>{t('machine.share.network')}</th>
                  <th>{t('machine.limits')}</th>
                </tr>
              </thead>
              <tbody>
                {now.guests.map((guest) => (
                  <tr key={guest.name}>
                    <td>
                      {guest.name}
                      <span className="ml-2 text-xs text-muted">{guest.kind}</span>
                    </td>
                    <td className="tabular-nums">
                      {format.percent(guest.share.cpu)}
                      <span className="block text-xs text-muted">
                        {format.number(guest.values.cpu)} {t('machine.cores')}
                      </span>
                    </td>
                    <td className="tabular-nums">
                      {format.percent(guest.share.memory)}
                      <span className="block text-xs text-muted">
                        {format.space(guest.values.memory)}
                        {!!guest.values.memory_used &&
                          ` · ${t('machine.guest.uncached')} ${format.space(guest.values.memory_used)}`}
                      </span>
                    </td>
                    <td className="tabular-nums">{format.percent(guest.share.disk)}</td>
                    <td className="tabular-nums">{format.percent(guest.share.network)}</td>
                    <td className="text-xs text-muted">
                      {guest.cores !== undefined && typeof guest.memory_limit === 'number'
                        ? `${format.number(guest.cores)} ${t('machine.cores')} · ${format.space(guest.memory_limit)}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Headed>
      )}
    </>
  );
}

const STALLS: { resource: Resource; kind: 'some' | 'full'; label: MessageKey }[] = [
  { resource: 'cpu', kind: 'some', label: 'machine.psi.cpu.some' },
  { resource: 'memory', kind: 'some', label: 'machine.psi.memory.some' },
  { resource: 'memory', kind: 'full', label: 'machine.psi.memory.full' },
  { resource: 'io', kind: 'some', label: 'machine.psi.io.some' },
  { resource: 'io', kind: 'full', label: 'machine.psi.io.full' },
];

function ResourcesPart({ resources }: { resources: Resources }) {
  const { t } = useI18n();
  const format = useFormats();
  const { memory } = resources;
  const used = memory.total - memory.available;
  const swapUsed = memory.swap_total - memory.swap_free;
  return (
    <Headed heading={t('machine.resources')}>
      <Facts>
        <Fact label="machine.load">
          {resources.load.map((each) => format.number(each)).join(' · ')}
        </Fact>
        <Fact label="machine.memory">
          <Meter share={(used / memory.total) * 100} label={t('machine.memory')} />
          <span className="text-xs text-muted">
            {format.space(used)} / {format.space(memory.total)}
          </span>
        </Fact>
        {memory.swap_total > 0 && (
          <Fact label="machine.swap">
            <Meter share={(swapUsed / memory.swap_total) * 100} label={t('machine.swap')} />
            <span className="text-xs text-muted">
              {format.space(swapUsed)} / {format.space(memory.swap_total)}
            </span>
          </Fact>
        )}
      </Facts>
      <table className={table}>
        <thead>
          <tr>
            <th>{t('machine.pressure.now')}</th>
            <th>10 s</th>
            <th>60 s</th>
            <th>300 s</th>
          </tr>
        </thead>
        <tbody>
          {STALLS.map(({ resource, kind, label }) => {
            const stall = resources.pressure[resource]?.[kind];
            if (!stall) return null;
            return (
              <tr key={label}>
                <td>{t(label)}</td>
                <td className="tabular-nums">{format.percent(stall.avg10)}</td>
                <td className="tabular-nums">{format.percent(stall.avg60)}</td>
                <td className="tabular-nums">{format.percent(stall.avg300)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Headed>
  );
}

type Measure = keyof Values;

const CHARTS: {
  title: MessageKey;
  measures: { key: Measure; label: MessageKey }[];
  unit: 'cores' | 'percent' | 'space' | 'rate';
}[] = [
  {
    title: 'machine.measure.cpu',
    measures: [{ key: 'cpu', label: 'machine.measure.cpu' }],
    unit: 'cores',
  },
  {
    title: 'machine.chart.waiting',
    measures: [
      { key: 'cpu_wait', label: 'machine.resource.cpu' },
      { key: 'memory_wait', label: 'machine.resource.memory' },
      { key: 'io_wait', label: 'machine.resource.io' },
    ],
    unit: 'percent',
  },
  {
    title: 'machine.chart.stalled',
    measures: [
      { key: 'memory_stall', label: 'machine.resource.memory' },
      { key: 'io_stall', label: 'machine.resource.io' },
    ],
    unit: 'percent',
  },
  {
    title: 'machine.measure.memory',
    measures: [
      { key: 'memory', label: 'machine.measure.memory' },
      { key: 'memory_used', label: 'machine.measure.memoryUsed' },
    ],
    unit: 'space',
  },
  {
    title: 'machine.chart.disk',
    measures: [
      { key: 'read', label: 'machine.measure.read' },
      { key: 'write', label: 'machine.measure.write' },
    ],
    unit: 'rate',
  },
  {
    title: 'machine.chart.network',
    measures: [
      { key: 'receive', label: 'machine.measure.receive' },
      { key: 'send', label: 'machine.measure.send' },
    ],
    unit: 'rate',
  },
];

/** The machine's values, or one guest's, over a span chosen above the charts. */
export function PressureHistory({ guest }: { guest?: string }) {
  const { t } = useI18n();
  const format = useFormats();
  const [span, setSpan] = useState<Span>('90m');
  const history = useHistory(span, guest);
  const units = {
    cores: (value: number) => format.number(value),
    percent: format.percent,
    space: format.space,
    rate: format.rate,
  };
  return (
    <Headed
      heading={t('machine.pressure.history')}
      action={
        <Segmented
          label={t('machine.pressure.span')}
          value={span}
          options={SPANS.map((each) => [each, t(`machine.span.${each}`)] as const)}
          onChange={setSpan}
        />
      }
    >
      <Sampled query={history}>
        {(points) => {
          // An older agent's points carry no memory without the cache: its line is left out.
          const old = points.at(-1)?.values.memory_used === undefined;
          return (
            <>
              {old && <Outdated memory />}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {CHARTS.map((chart) => (
                  <Chart
                    key={chart.title}
                    title={t(chart.title)}
                    times={points.map((point) => new Date(point.at))}
                    series={chart.measures
                      .filter((measure) => !old || measure.key !== 'memory_used')
                      .map((measure) => ({
                        label: t(measure.label),
                        values: points.map((point) =>
                          measure.key === 'memory_used'
                            ? point.values.memory_used || null
                            : point.values[measure.key],
                        ),
                      }))}
                    format={units[chart.unit]}
                    least={LEAST[chart.unit as keyof typeof LEAST]}
                  />
                ))}
              </div>
            </>
          );
        }}
      </Sampled>
    </Headed>
  );
}
