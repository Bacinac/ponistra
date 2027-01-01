import type { I18n } from '../i18n';
import type { MessageKey } from '../i18n/hr';
import type { GPUCard } from './contract';
import { LEAST, type Point } from './points';
import type { useChartFormats } from './words';

export const engines = ['gpu', 'sm', 'compute', 'video', 'render', 'encode', 'decode'] as const;

const gpuLegend: Partial<Record<MessageKey, { color: number; short?: MessageKey }>> = {
  'machine.gpu.compute': { color: 0, short: 'machine.gpu.computeShort' },
  'machine.gpu.video': { color: 1 },
  'machine.gpu.render': { color: 2, short: 'machine.gpu.renderShort' },
  'machine.gpu.memory': { color: 3, short: 'machine.gpu.memoryShort' },
  'machine.gpu.private': { color: 3, short: 'machine.gpu.privateShort' },
  'machine.gpu.gpu': { color: 4 },
  'machine.gpu.sm': { color: 5 },
  'machine.gpu.encode': { color: 6, short: 'machine.gpu.encodeShort' },
  'machine.gpu.decode': { color: 7, short: 'machine.gpu.decodeShort' },
};

export function seriesName(key: MessageKey, t: I18n['t']) {
  const item = gpuLegend[key];
  return { label: t(key), short: item?.short && t(item.short), color: item?.color };
}

export function gpuNames(points: Pick<Point, 'gpus'>[], cards: GPUCard[] = []) {
  const slots = new Set(points.flatMap((point) => Object.keys(point.gpus ?? {})));
  for (const card of cards) slots.add(card.pci);
  const sorted = [...slots].sort();
  const models = sorted.map((pci) => cards.find((card) => card.pci === pci)?.model || 'GPU');
  const counts = new Map<string, number>();
  return new Map(
    sorted.map((pci, i) => {
      const model = models[i];
      const index = (counts.get(model) ?? 0) + 1;
      counts.set(model, index);
      const duplicate = models.indexOf(model) !== models.lastIndexOf(model);
      return [pci, duplicate ? model + ' ' + index : model];
    }),
  );
}

interface GPUChart {
  pci: string;
  title: MessageKey;
  series: { label: MessageKey; values: (number | null)[]; right?: boolean }[];
  load: boolean;
  capacity?: number;
}

export function gpuAxes(chart: GPUChart, format: ReturnType<typeof useChartFormats>) {
  const memory = { format: format.space, whole: chart.capacity, least: LEAST.space };
  if (!chart.load) return memory;
  return {
    format: format.percent,
    whole: 100,
    right: chart.series.some((line) => line.right) ? memory : undefined,
  };
}

export function gpuCharts(points: Pick<Point, 'gpus'>[]): GPUChart[] {
  const slots = new Set(points.flatMap((point) => Object.keys(point.gpus ?? {})));
  const charts: GPUChart[] = [];
  for (const pci of [...slots].sort()) {
    const samples = points.map((point) => point.gpus?.[pci]);
    const values = (key: string) => samples.map((sample) => sample?.[key] ?? null);
    const series: GPUChart['series'] = engines
      .filter((key) => samples.some((sample) => sample?.[key] !== undefined))
      .map((key) => ({ label: `machine.gpu.${key}` as const, values: values(key) }));
    const load = series.length > 0;
    for (const key of ['vram', 'private_vram']) {
      if (!samples.some((sample) => sample?.[key] !== undefined)) continue;
      const label = key === 'vram' ? 'machine.gpu.memory' : 'machine.gpu.private';
      series.push({ label, values: values(key), right: load });
    }
    if (!series.length) continue;
    const title = load
      ? series.some((line) => line.right)
        ? 'machine.gpu.loadMemory'
        : 'machine.page.pressure'
      : series[0].label;
    charts.push({
      pci,
      title,
      series,
      load,
      capacity: samples.findLast((sample) => sample?.capacity !== undefined)?.capacity,
    });
  }
  return charts;
}
