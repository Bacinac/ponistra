import { Link } from 'react-router';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { History } from './contract';
import { Plot, Swatch } from './Chart';
import { LEAST, useFormats } from './parts';
import { Wide } from '../controls';

/** What something that runs takes at one time, `cpu` in percent of the whole it runs on. */
export interface Point {
  at: string;
  cpu: number | null;
  memory: number | null;
  /** The part of `memory` that is no file cache, where the source measures it apart: the one
   * drawn against the cap, `null` at a time nobody measured it. */
  memory_used?: number | null;
  read: number | null;
  write: number | null;
  receive: number | null;
  send: number | null;
}

/** A machine counts its processor in cores. */
export const machinePoints = (points: History['points'], cpus: number): Point[] =>
  points.map(({ at, values }) => ({
    ...values,
    at,
    cpu: (values.cpu / cpus) * 100,
    // A machine's memory is what its programs hold, drawn against all it has.
    memory_used: undefined,
  }));

/** A guest's memory is held against its cap without the file cache; an agent that says `0`
 * did not measure it, and an older one, which says nothing, leaves the memory as it was drawn. */
export const guestPoints = (points: History['points'], cores: number): Point[] =>
  machinePoints(points, cores).map((point, at) => {
    const used = points[at].values.memory_used;
    return used === undefined ? point : { ...point, memory_used: used || null };
  });

/** The load of a server, a guest, a Docker host or a container: the same four charts for each,
 * the way to more where there is more. */
export function Load({
  points,
  memory,
  to,
}: {
  points: Point[];
  /** What the memory is drawn against. */
  memory?: number;
  to?: string;
}) {
  const format = useFormats();
  const all = (of: keyof Omit<Point, 'at' | 'memory_used'>) => points.map((point) => point[of]);
  const uncached = points.at(-1)?.memory_used !== undefined;
  return (
    <div className="@container">
      <Wide className="flex snap-x gap-3 @2xl:grid @2xl:grid-cols-2 @6xl:grid-cols-4">
        <LoadTile
          title="machine.resource.cpu"
          points={points}
          to={to}
          series={[{ label: 'machine.resource.cpu', values: all('cpu') }]}
          format={format.percent}
          whole={100}
        />
        <LoadTile
          title={uncached ? 'machine.measure.memoryUsed' : 'machine.resource.memory'}
          points={points}
          to={to}
          series={[
            uncached
              ? {
                  label: 'machine.measure.memoryUsed',
                  values: points.map((point) => point.memory_used ?? null),
                }
              : { label: 'machine.resource.memory', values: all('memory') },
          ]}
          format={format.space}
          whole={memory}
          least={LEAST.space}
        />
        <LoadTile
          title="machine.chart.disk"
          points={points}
          to={to}
          series={[
            { label: 'machine.measure.read', values: all('read') },
            { label: 'machine.measure.write', values: all('write') },
          ]}
          format={format.rate}
          least={LEAST.rate}
        />
        <LoadTile
          title="machine.chart.network"
          points={points}
          to={to}
          series={[
            { label: 'machine.measure.receive', values: all('receive') },
            { label: 'machine.measure.send', values: all('send') },
          ]}
          format={format.rate}
          least={LEAST.rate}
        />
      </Wide>
    </div>
  );
}

function LoadTile({
  title,
  points,
  to,
  series,
  format,
  whole,
  least,
}: {
  title: MessageKey;
  points: Point[];
  to?: string;
  series: { label: MessageKey; values: (number | null)[] }[];
  format: (value: number) => string;
  whole?: number;
  least?: number;
}) {
  const { t } = useI18n();
  const named = series.map((each) => ({ ...each, label: t(each.label) }));
  const last = named.map(({ label, values }) => {
    const value = values.at(-1);
    return { label, value: value == null ? '—' : format(value) };
  });
  const single = last.length === 1;
  const shape =
    'flex w-5/6 min-w-0 shrink-0 snap-start flex-col gap-2 ponistra-card p-4 @2xl:w-auto';
  const inside = (
    <>
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm @6xl:flex-col @6xl:items-start">
        <span className="ponistra-section">{t(title)}</span>
        <span className="flex flex-wrap gap-x-3">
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
        least={least}
      />
    </>
  );
  if (!to) return <div className={shape}>{inside}</div>;
  return (
    <Link
      to={to}
      aria-label={[
        t(title),
        ...last.map(({ label, value }) => (single ? value : `${label} ${value}`)),
      ].join(' · ')}
      className={`${shape} hover:border-accent`}
    >
      {inside}
    </Link>
  );
}
