import type { MessageKey } from '../i18n/hr';
import type { GPUCard } from './contract';
import { LEAST, type Point } from './points';
import type { useFormats } from './words';

export const engines = ['gpu', 'sm', 'compute', 'video', 'render', 'encode', 'decode'] as const;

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

export function gpuAxes(chart: GPUChart, format: ReturnType<typeof useFormats>) {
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
