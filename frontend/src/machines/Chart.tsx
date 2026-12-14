import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { CHART_COLORS, onScreen } from '../editor/colors';
import { useI18n } from '../i18n';

export interface Series {
  label: string;
  /** One value per time, `null` where nobody measured it: the line breaks there. */
  values: (number | null)[];
}

const measured = (values: (number | null)[]) =>
  values.filter((value): value is number => value !== null);

/** The stretches of a series that were measured, each with where it starts. */
function runs(values: (number | null)[]): { from: number; values: number[] }[] {
  const all: { from: number; values: number[] }[] = [];
  values.forEach((value, at) => {
    if (value === null) return;
    if (at > 0 && values[at - 1] !== null) all.at(-1)!.values.push(value);
    else all.push({ from: at, values: [value] });
  });
  return all;
}

const PAD = { top: 8, right: 8, bottom: 22, left: 76 };
// What one character of the axis's text-xs tabular figures takes, so a long value fits left of it.
const CHARACTER = 7;

/** A series' colour beside its name. */
export function Swatch({ index }: { index: number }) {
  return (
    <span
      aria-hidden
      className="inline-block h-0.5 w-3 shrink-0 rounded-full"
      style={{ background: onScreen(CHART_COLORS[index]) }}
    />
  );
}

/** The lines of a measure over time: one per series in the chart palette's order, one axis from
 * zero to `whole`, or to the highest value but no lower than `least` where the measure has no
 * whole, and a crosshair with every series' value under the pointer. */
export function Plot({
  title,
  times,
  series,
  format,
  height = 160,
  whole,
  least = 0,
}: {
  title: string;
  times: Date[];
  series: Series[];
  format: (value: number) => string;
  height?: number;
  whole?: number;
  least?: number;
}) {
  const said = (value: number | null) => (value === null ? '—' : format(value));
  const { formatTime, formatShortDay } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = box.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  const count = times.length;
  const top = Math.max(whole ?? least, ...series.flatMap((each) => measured(each.values))) || 1;
  const shares = [0, 0.5, 1];
  const labels = shares.map((share) => format(top * share));
  const left = Math.max(PAD.left, 8 + Math.max(...labels.map((each) => each.length)) * CHARACTER);
  const plotWidth = Math.max(width - left - PAD.right, 1);
  const plotHeight = height - PAD.top - PAD.bottom;
  const x = (index: number) => left + (count > 1 ? (index / (count - 1)) * plotWidth : 0);
  const y = (value: number) => PAD.top + plotHeight - (value / top) * plotHeight;
  const days = count > 1 && times[count - 1].getTime() - times[0].getTime() > 86_400_000;
  const when = (date: Date) =>
    days ? `${formatShortDay(date)} ${formatTime(date)}` : formatTime(date);
  const ticks = count > 1 ? [0, Math.floor((count - 1) / 2), count - 1] : [0];

  const pointed = (event: PointerEvent<SVGSVGElement>) => {
    const from = event.clientX - event.currentTarget.getBoundingClientRect().left - left;
    const index = Math.round((from / plotWidth) * (count - 1));
    setHover(count ? Math.max(0, Math.min(count - 1, index)) : null);
  };

  return (
    <div ref={box} className="relative">
      {width > 0 && count > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={title}
          className="block touch-pan-y select-none"
          onPointerMove={pointed}
          onPointerDown={pointed}
          onPointerLeave={() => setHover(null)}
        >
          {shares.map((share, at) => (
            <g key={share}>
              <line
                x1={left}
                x2={left + plotWidth}
                y1={y(top * share)}
                y2={y(top * share)}
                className="stroke-line"
                strokeWidth={1}
              />
              <text
                x={left - 6}
                y={y(top * share)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted text-xs tabular-nums"
              >
                {labels[at]}
              </text>
            </g>
          ))}
          {ticks.map((index, at) => (
            <text
              key={index}
              x={x(index)}
              y={height - 6}
              textAnchor={at === 0 ? 'start' : at === ticks.length - 1 ? 'end' : 'middle'}
              className="fill-muted text-xs tabular-nums"
            >
              {when(times[index])}
            </text>
          ))}
          {series.map((each, index) =>
            runs(each.values).map(({ from, values }) => (
              <polyline
                key={`${each.label} ${from}`}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                style={{ stroke: onScreen(CHART_COLORS[index]) }}
                // A lone point is drawn twice, so that its round cap shows it.
                points={(values.length > 1 ? values : [values[0], values[0]])
                  .map((value, at) => `${x(from + Math.min(at, values.length - 1))},${y(value)}`)
                  .join(' ')}
              />
            )),
          )}
          {hover !== null && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.top}
                y2={PAD.top + plotHeight}
                className="stroke-muted"
                strokeWidth={1}
              />
              {series.map((each, index) => {
                const value = each.values[hover];
                return (
                  value !== null && (
                    <circle
                      key={each.label}
                      cx={x(hover)}
                      cy={y(value)}
                      r={4}
                      strokeWidth={2}
                      className="stroke-raised"
                      style={{ fill: onScreen(CHART_COLORS[index]) }}
                    />
                  )
                );
              })}
            </g>
          )}
        </svg>
      )}
      {hover !== null && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 rounded border border-line bg-raised px-2 py-1 text-xs shadow-lg"
          style={x(hover) > width / 2 ? { right: width - x(hover) + 8 } : { left: x(hover) + 8 }}
        >
          <div className="text-muted">{when(times[hover])}</div>
          {series.map((each, index) => (
            <div key={each.label} className="flex items-center gap-1.5 tabular-nums">
              <span
                aria-hidden
                className="inline-block size-2 rounded-full"
                style={{ background: onScreen(CHART_COLORS[index]) }}
              />
              {series.length > 1 && <span className="text-muted">{each.label}</span>}
              <span>{said(each.values[hover])}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A measure over time with its legend and its series' extremes as a table. */
export function Chart({
  title,
  times,
  series,
  format,
  least,
}: {
  title: string;
  times: Date[];
  series: Series[];
  format: (value: number) => string;
  least?: number;
}) {
  const { t } = useI18n();
  const said = (value: number | null | undefined) => (value == null ? '—' : format(value));
  return (
    <figure className="flex min-w-0 flex-col gap-1">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-sm font-medium">{title}</span>
        {series.length > 1 &&
          series.map((each, index) => (
            <span key={each.label} className="flex items-center gap-1.5 text-xs text-muted">
              <Swatch index={index} />
              {each.label}
            </span>
          ))}
      </figcaption>
      <Plot title={title} times={times} series={series} format={format} least={least} />
      <details className="text-xs">
        <summary className="text-muted">{t('machine.chart.table')}</summary>
        <table className="mt-1 tabular-nums [&_td]:pr-4 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted">
          <thead>
            <tr>
              <th />
              <th>{t('machine.chart.lowest')}</th>
              <th>{t('machine.chart.average')}</th>
              <th>{t('machine.chart.highest')}</th>
              <th>{t('machine.chart.last')}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((each) => {
              const known = measured(each.values);
              const some = known.length > 0;
              return (
                <tr key={each.label}>
                  <th scope="row">{each.label}</th>
                  <td>{said(some ? Math.min(...known) : null)}</td>
                  <td>
                    {said(
                      some ? known.reduce((sum, value) => sum + value, 0) / known.length : null,
                    )}
                  </td>
                  <td>{said(some ? Math.max(...known) : null)}</td>
                  <td>{said(each.values.at(-1))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const SPARK = { width: 100, height: 28 };

/** A measure's recent course beside its value, without axes: from zero to `top`, or to the
 * highest value where the measure has no whole. */
export function Sparkline({
  values,
  label,
  top = Math.max(...values, 0) || 1,
}: {
  values: number[];
  label: string;
  top?: number;
}) {
  const { width, height } = SPARK;
  const points = values.map((value, index) => {
    const x = values.length > 1 ? (index / (values.length - 1)) * width : 0;
    return `${x},${height - 1 - (Math.min(value, top) / top) * (height - 2)}`;
  });
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className="block h-5 w-full"
    >
      {points.length > 1 && (
        <polyline
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ stroke: onScreen(CHART_COLORS[0]) }}
          points={points.join(' ')}
        />
      )}
    </svg>
  );
}
