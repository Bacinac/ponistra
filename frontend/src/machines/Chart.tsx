import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Wide } from '../controls';
import { CHART_COLORS, onScreen } from '../editor/colors';
import { useI18n } from '../i18n';

interface LegendItem {
  label: string;
  color?: number;
  short?: string;
  value?: string;
  total?: string;
}

interface Series extends LegendItem {
  right?: boolean;
  /** One value per time, `null` where nobody measured it: the line breaks there. */
  values: (number | null)[];
}

export interface PlotAxis {
  format: (value: number) => string;
  whole?: number;
  least?: number;
}

function axisTop(series: Series[], axis: PlotAxis, right: boolean) {
  const values = series.filter((each) => !!each.right === right);
  return (
    Math.max(axis.whole ?? axis.least ?? 0, ...values.flatMap((each) => measured(each.values))) || 1
  );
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
      className="inline-block size-2 shrink-0 rounded-full @max-[375px]/legend:size-1.5"
      style={{ background: onScreen(CHART_COLORS[index]) }}
    />
  );
}

export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <div className="@container/legend min-w-0">
      <Wide className="flex items-center gap-1 text-xs whitespace-nowrap tabular-nums @max-[300px]/legend:gap-0.5 @max-[375px]/legend:tracking-tight @max-[340px]/legend:tracking-tighter @[340px]/legend:gap-1.5 @[375px]/legend:gap-2 @[435px]/legend:gap-4">
        {items.map(({ label, short, value, total, color }, index) => (
          <span
            key={label}
            title={label || undefined}
            className="flex shrink-0 items-center gap-0.5 @max-[300px]/legend:gap-0.25 @[375px]/legend:gap-1"
          >
            <Swatch index={color ?? index} />
            {label && (
              <span className="text-muted">
                {short ? (
                  <>
                    <span className="sr-only @[540px]/legend:not-sr-only">{label}</span>
                    <span aria-hidden className="@[540px]/legend:hidden">
                      {short}
                    </span>
                  </>
                ) : (
                  label
                )}
              </span>
            )}
            {value && (
              <span className="font-medium @max-[300px]/legend:[word-spacing:-0.15em]">
                {value}
              </span>
            )}
            {total && <span className="text-muted">/ {total}</span>}
          </span>
        ))}
      </Wide>
    </div>
  );
}

/** Series share a time axis. Each vertical scale starts at zero and includes every reading. */
export function Plot({
  title,
  times,
  series,
  format,
  height = 160,
  whole,
  least = 0,
  right,
}: PlotAxis & {
  title: string;
  times: Date[];
  series: Series[];
  height?: number;
  right?: PlotAxis;
}) {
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
  const top = axisTop(series, { format, whole, least }, false);
  const rightTop = right ? axisTop(series, right, true) : top;
  const shares = [0, 0.5, 1];
  const labels = shares.map((share) => format(top * share));
  const left = Math.max(PAD.left, 8 + Math.max(...labels.map((each) => each.length)) * CHARACTER);
  const rightLabels = right && shares.map((share) => right.format(rightTop * share));
  const margin = rightLabels
    ? 10 + Math.max(...rightLabels.map((s) => s.length)) * CHARACTER
    : PAD.right;
  const plotWidth = Math.max(width - left - margin, 1);
  const plotHeight = height - PAD.top - PAD.bottom;
  const x = (index: number) => left + (count > 1 ? (index / (count - 1)) * plotWidth : 0);
  const y = (value: number, secondary = false) =>
    PAD.top + plotHeight - (value / (secondary ? rightTop : top)) * plotHeight;
  const days = count > 1 && times[count - 1].getTime() - times[0].getTime() > 86_400_000;
  const when = (date: Date) =>
    days ? `${formatShortDay(date)} ${formatTime(date)}` : formatTime(date);
  const ticks =
    count > 2 && plotWidth >= (days ? 320 : 165)
      ? [0, Math.floor((count - 1) / 2), count - 1]
      : count > 1
        ? [0, count - 1]
        : [0];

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
              {rightLabels && (
                <text
                  x={left + plotWidth + 6}
                  y={y(top * share)}
                  dy="0.32em"
                  className="fill-muted text-xs tabular-nums"
                >
                  {rightLabels[at]}
                </text>
              )}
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
                style={{ stroke: onScreen(CHART_COLORS[each.color ?? index]) }}
                // A lone point is drawn twice, so that its round cap shows it.
                points={(values.length > 1 ? values : [values[0], values[0]])
                  .map(
                    (value, at) =>
                      `${x(from + Math.min(at, values.length - 1))},${y(value, each.right)}`,
                  )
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
                      cy={y(value, each.right)}
                      r={4}
                      strokeWidth={2}
                      className="stroke-raised"
                      style={{ fill: onScreen(CHART_COLORS[each.color ?? index]) }}
                    />
                  )
                );
              })}
            </g>
          )}
        </svg>
      )}
      {hover !== null && times[hover] && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 rounded border border-line bg-raised px-2 py-1 text-xs shadow-lg"
          style={x(hover) > width / 2 ? { right: width - x(hover) + 8 } : { left: x(hover) + 8 }}
        >
          <div className="text-muted">{when(times[hover])}</div>
          {series.map((each, index) => (
            <div key={each.label} className="flex items-center gap-1.5 tabular-nums">
              <Swatch index={each.color ?? index} />
              {series.length > 1 && <span className="text-muted">{each.label}</span>}
              <span>
                {each.values[hover] == null
                  ? '—'
                  : (each.right && right ? right.format : format)(each.values[hover])}
              </span>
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
  whole,
  right,
}: PlotAxis & {
  title: string;
  times: Date[];
  series: Series[];
  right?: PlotAxis;
}) {
  const { t } = useI18n();
  return (
    <figure className="flex min-w-0 flex-col gap-1">
      <figcaption className="flex flex-col gap-2">
        <span className="text-sm font-medium">{title}</span>
        {series.length > 1 && <Legend items={series} />}
      </figcaption>
      <Plot
        title={title}
        times={times}
        series={series}
        format={format}
        least={least}
        whole={whole}
        right={right}
      />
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
              const said = (value: number | null | undefined) =>
                value == null ? '—' : (each.right && right ? right.format : format)(value);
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
