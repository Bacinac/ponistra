import { useState, type ReactNode } from 'react';
import { TextLink, Wide } from '../controls';
import { CHART_COLORS, onScreen } from '../editor/colors';
import { Headed, Unfold } from '../headed';
import { useI18n } from '../i18n';
import { Legend } from './Chart';
import type { GPUCard } from './contract';
import { engines, gpuAxes, gpuCharts, gpuNames, seriesName } from './gpuCharts';
import { chartCard, LoadTile } from './Load';
import { LEAST, type Point } from './points';
import { useChartFormats, useFormats } from './words';

export function Graphics({
  points = [],
  cards = [],
  guest,
  to,
}: {
  points?: Pick<Point, 'at' | 'gpus'>[];
  cards?: GPUCard[];
  guest?: string;
  to?: string;
}) {
  const format = useChartFormats();
  const charts = gpuCharts(points);
  return Array.from(gpuNames(points, cards), ([pci, model]) => {
    const card = cards.find((item) => item.pci === pci);
    const history = charts.find((chart) => chart.pci === pci);
    if (!history && guest && !card?.consumers.some((row) => row.guest === guest)) return null;
    return (
      <div key={pci} className="@container min-w-0">
        <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
          {history && (
            <LoadTile
              title={history.title}
              model={model}
              points={points}
              to={to}
              series={history.series}
              {...gpuAxes(history, format)}
            />
          )}
          {card && <GraphicsCard card={card} model={model} guest={guest} />}
        </div>
      </div>
    );
  });
}

interface Group {
  id: string;
  label: ReactNode;
  values: Record<string, number>;
  summary?: boolean;
}

export function GraphicsCard({
  card,
  model = card.model ?? 'GPU',
  guest,
}: {
  card: GPUCard;
  model?: string;
  guest?: string;
}) {
  const { t, formatTime } = useI18n();
  const { date } = useFormats();
  const format = useChartFormats();
  const [expanded, setExpanded] = useState<string[]>([]);
  const rows = card.consumers.filter((row) => guest === undefined || row.guest === guest);
  const groups: Group[] = [];
  for (const row of rows) {
    if (row.pid || (guest === undefined && row.guest && row.container)) continue;
    const id = JSON.stringify([row.guest, row.container, row.shared]);
    const title =
      row.name ||
      row.container.slice(0, 12) ||
      row.guest ||
      (row.shared ? t('machine.gpu.shared') : t('machine.gpu.host'));
    if (guest === undefined && row.guest) {
      groups.push({
        id,
        label: <TextLink to={`guests/${encodeURIComponent(row.guest)}`}>{row.guest}</TextLink>,
        values: row.values,
      });
      continue;
    }
    const children = rows.filter(
      (item) =>
        item.pid &&
        item.guest === row.guest &&
        item.container === row.container &&
        item.shared === row.shared,
    );
    const open = expanded.includes(id);
    const toggle = () =>
      setExpanded(open ? expanded.filter((key) => key !== id) : [...expanded, id]);
    groups.push({
      id,
      label: children.length ? (
        <Unfold open={open} onToggle={toggle}>
          {title}
        </Unfold>
      ) : (
        title
      ),
      values: row.values,
    });
    if (open)
      for (const item of children) {
        groups.push({
          id: id + item.pid,
          label: (
            <span className="text-muted">
              {item.process} · {item.pid}
            </span>
          ),
          values: item.values,
        });
      }
  }
  if (guest === undefined) {
    if (card.observed)
      groups.push({
        id: 'observed',
        label: t('machine.gpu.observed'),
        values: card.observed,
        summary: true,
      });
    if (card.total)
      groups.push({
        id: 'total',
        label: t('machine.gpu.total'),
        values: card.total,
        summary: true,
      });
  }
  const metrics = [...engines, 'vram'] as const;
  const columns = metrics.filter((key) => groups.some(({ values }) => values[key] !== undefined));
  if (!columns.length) return null;
  const memory = columns.includes('vram');
  const percent = columns.some((key) => key !== 'vram');
  const maxBytes = Math.max(
    card.total?.capacity ?? LEAST.space,
    ...groups.map(({ values }) => values.vram ?? 0),
  );
  const maxPercent = Math.max(
    100,
    ...groups.flatMap(({ values }) => engines.map((key) => values[key] ?? 0)),
  );
  const memoryLabel = card.observed !== undefined ? 'machine.gpu.private' : 'machine.gpu.memory';
  const legend = columns.map((key) => ({
    ...seriesName(key === 'vram' ? memoryLabel : `machine.gpu.${key}`, t),
    value: key === 'vram' ? 'GB' : '%',
  }));
  const labels = legend.map(({ label, value }) => label + ' ' + value);
  const heading = model + ' · ' + t('machine.gpu.consumer');
  return (
    <div className={chartCard}>
      <Headed
        singleLine
        heading={heading}
        action={
          <time
            dateTime={card.at}
            title={date(card.at)}
            className="shrink-0 text-xs text-muted @max-[360px]/card:sr-only"
          >
            <span className="hidden @[540px]/card:inline">{date(card.at)}</span>
            <span className="@[540px]/card:hidden">{formatTime(new Date(card.at))}</span>
          </time>
        }
      >
        <Legend items={legend} />
        <div className="flex items-start gap-2 text-xs tabular-nums">
          {percent && <Axis top={maxPercent} format={format.percent} />}
          <Wide className="flex min-w-0 flex-1 pt-12">
            {groups.map(({ id, label, values, summary }, group) => (
              <div
                key={id}
                className="flex flex-1 flex-col items-center gap-2"
                style={{ minWidth: Math.max(84, columns.length * 16 + 8) }}
              >
                <div
                  className={`relative flex h-36 w-full items-end justify-center border-y border-line px-1 ${summary && !groups[group - 1]?.summary ? 'border-l' : ''}`}
                >
                  <div className="absolute inset-x-0 top-1/2 border-t border-line" />
                  {columns.map((key, index) => {
                    const value = values[key];
                    const text =
                      value === undefined
                        ? '—'
                        : key === 'vram'
                          ? format.gb(value)
                          : format.number(value);
                    const description = labels[index] + ' · ' + text;
                    return (
                      <div
                        key={key}
                        className="@container/bar relative flex h-full max-w-14 flex-1 items-end justify-center"
                        title={description}
                      >
                        <div
                          className="relative w-2/3 max-w-8 rounded-t-sm"
                          style={{
                            background: onScreen(CHART_COLORS[legend[index].color ?? index]),
                            height:
                              ((value ?? 0) / (key === 'vram' ? maxBytes : maxPercent)) * 100 + '%',
                          }}
                        >
                          <span className="absolute bottom-full left-1/2 mb-0.5 -translate-x-1/2 rotate-180 whitespace-nowrap [writing-mode:vertical-rl] @[44px]/bar:rotate-0 @[44px]/bar:[writing-mode:horizontal-tb]">
                            <span className="sr-only">{labels[index]} </span>
                            {text}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div
                  className={`max-w-full px-1 text-center wrap-anywhere ${summary ? 'font-medium' : ''}`}
                >
                  {label}
                </div>
              </div>
            ))}
          </Wide>
          {memory && <Axis top={maxBytes} format={format.space} />}
        </div>
      </Headed>
    </div>
  );
}

function Axis({ top, format }: { top: number; format: (value: number) => string }) {
  return (
    <div className="mt-12 flex h-36 flex-col justify-between whitespace-nowrap text-muted">
      {[1, 0.5, 0].map((share) => (
        <span className="flex h-0 items-center" key={share}>
          {format(top * share)}
        </span>
      ))}
    </div>
  );
}
