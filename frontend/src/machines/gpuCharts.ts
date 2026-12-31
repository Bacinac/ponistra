import type { MessageKey } from '../i18n/hr';
import type { GPUCard } from './contract';
import type { Point } from './points';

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
  series: { label: MessageKey; values: (number | null)[] }[];
  memory: boolean;
  whole?: number;
}

export function gpuCharts(points: Pick<Point, 'gpus'>[]): GPUChart[] {
  const slots = new Set(points.flatMap((point) => Object.keys(point.gpus ?? {})));
  const charts: GPUChart[] = [];
  for (const pci of [...slots].sort()) {
    const samples = points.map((point) => point.gpus?.[pci]);
    const values = (key: string) => samples.map((sample) => sample?.[key] ?? null);
    const series = engines
      .filter((key) => samples.some((sample) => sample?.[key] !== undefined))
      .map((key) => ({ label: `machine.gpu.${key}` as const, values: values(key) }));
    if (series.length)
      charts.push({ pci, title: 'machine.gpu.gpu', series, memory: false, whole: 100 });
    for (const key of ['vram', 'private_vram']) {
      if (!samples.some((sample) => sample?.[key] !== undefined)) continue;
      const title = key === 'vram' ? 'machine.gpu.memory' : 'machine.gpu.private';
      charts.push({
        pci,
        title,
        series: [{ label: title, values: values(key) }],
        memory: true,
        whole: samples.findLast((sample) => sample?.capacity !== undefined)?.capacity,
      });
    }
  }
  return charts;
}
