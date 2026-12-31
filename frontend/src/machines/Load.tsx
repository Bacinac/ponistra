import { Link } from 'react-router';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Plot, Swatch, type PlotAxis } from './Chart';
import { LEAST, type Point } from './points';
import { useFormats } from './words';
import { Wide } from '../controls';

/** The load of a server, a guest, a Docker host or a container: the same charts for each,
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
  const all = (of: keyof Omit<Point, 'at' | 'memory_used' | 'gpus'>) =>
    points.map((point) => point[of]);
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

export function LoadTile({
  title,
  model,
  points,
  to,
  series,
  format,
  whole,
  least,
  right,
}: PlotAxis & {
  title: MessageKey;
  model?: string;
  points: Pick<Point, 'at'>[];
  to?: string;
  series: { label: MessageKey; values: (number | null)[]; right?: boolean }[];
  right?: PlotAxis;
}) {
  const { t } = useI18n();
  const heading = model ? model + ' · ' + t(title) : t(title);
  const named = series.map((each) => ({ ...each, label: t(each.label) }));
  const last = named.map(({ label, values, right: secondary }) => {
    const value = values.at(-1);
    const print = secondary && right ? right.format : format;
    return { label, value: value == null ? '—' : print(value) };
  });
  const single = last.length === 1;
  const shape =
    'flex min-w-0 flex-col gap-2 ponistra-card p-4 ' +
    (model ? '' : 'w-5/6 shrink-0 snap-start @2xl:w-auto');
  const legend = (
    <span className="flex flex-wrap gap-x-3 text-sm">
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
  );
  const plot = (
    <Plot
      title={heading}
      times={points.map((point) => new Date(point.at))}
      series={named}
      format={format}
      height={model ? 210 : 110}
      right={right}
      whole={whole}
      least={least}
    />
  );
  const inside = model ? (
    <Headed heading={heading}>
      {legend}
      {plot}
    </Headed>
  ) : (
    <>
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm @6xl:flex-col @6xl:items-start">
        <span className="ponistra-section">{heading}</span>
        {legend}
      </span>
      {plot}
    </>
  );
  if (!to) return <div className={shape}>{inside}</div>;
  return (
    <Link
      to={to}
      aria-label={[
        heading,
        ...last.map(({ label, value }) => (single ? value : `${label} ${value}`)),
      ].join(' · ')}
      className={`${shape} hover:border-accent`}
    >
      {inside}
    </Link>
  );
}
