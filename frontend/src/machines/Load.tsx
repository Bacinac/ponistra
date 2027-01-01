import { Link } from 'react-router';
import { Headed } from '../headed';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import { Legend, Plot, type PlotAxis } from './Chart';
import { seriesName } from './gpuCharts';
import { LEAST, type Point } from './points';
import { useChartFormats } from './words';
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
  const format = useChartFormats();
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

export const chartCard =
  '@container/card ponistra-card p-4 @max-[380px]:px-2 @max-[310px]:px-1 @max-[430px]/card:[&_h2]:text-sm @max-[350px]/card:[&_h2]:text-xs @max-[315px]/card:[&_h2]:tracking-tighter';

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
  const named = series.map((each) => ({ ...each, ...seriesName(each.label, t) }));
  const single = named.length === 1;
  const last = named.map(({ label, short, color, values, right: secondary }) => {
    const value = values.at(-1);
    const print = secondary && right ? right.format : format;
    return {
      label: single && !model ? '' : label,
      short,
      color,
      value: value == null ? '—' : print(value),
      total: single && whole !== undefined && whole !== 100 ? format(whole) : undefined,
    };
  });
  const shape = model ? chartCard : chartCard + ' w-5/6 shrink-0 snap-start @2xl:w-auto';
  const inside = (
    <Headed heading={heading} singleLine>
      <Legend items={last} />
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
    </Headed>
  );
  if (!to) return <div className={shape}>{inside}</div>;
  return (
    <Link
      to={to}
      aria-label={[
        heading,
        ...last.map(({ label, value }) => (label ? `${label} ${value}` : value)),
      ].join(' · ')}
      className={`${shape} hover:border-accent`}
    >
      {inside}
    </Link>
  );
}
