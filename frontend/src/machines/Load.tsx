import { Link } from 'react-router';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { History } from './api';
import { Plot, Swatch } from './Chart';
import { LEAST, useFormats } from './parts';

/** What something that runs takes at one time, `cpu` in percent of the whole it runs on. */
export interface Point {
  at: string;
  cpu: number;
  memory: number;
  read: number;
  write: number;
  receive: number;
  send: number;
}

/** A machine counts its processor in cores. */
export const machinePoints = (points: History['points'], cpus: number): Point[] =>
  points.map(({ at, values }) => ({ ...values, at, cpu: (values.cpu / cpus) * 100 }));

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
  const all = (of: keyof Omit<Point, 'at'>) => points.map((point) => point[of]);
  return (
    <div className="@container">
      <div className="flex snap-x gap-3 overflow-x-auto @2xl:grid @2xl:grid-cols-2 @6xl:grid-cols-4">
        <LoadTile
          title="machine.resource.cpu"
          points={points}
          to={to}
          series={[{ label: 'machine.resource.cpu', values: all('cpu') }]}
          format={format.percent}
          whole={100}
        />
        <LoadTile
          title="machine.resource.memory"
          points={points}
          to={to}
          series={[{ label: 'machine.resource.memory', values: all('memory') }]}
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
      </div>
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
  series: { label: MessageKey; values: number[] }[];
  format: (value: number) => string;
  whole?: number;
  least?: number;
}) {
  const { t } = useI18n();
  const named = series.map((each) => ({ ...each, label: t(each.label) }));
  const last = named.map(({ label, values }) => ({ label, value: format(values.at(-1)!) }));
  const single = last.length === 1;
  const shape =
    'flex w-5/6 min-w-0 shrink-0 snap-start flex-col gap-2 rounded-lg border border-line bg-raised p-3 @2xl:w-auto';
  const inside = (
    <>
      <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm @6xl:flex-col @6xl:items-start">
        <span className="font-medium">{t(title)}</span>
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
