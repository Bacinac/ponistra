import type { MessageKey } from '../i18n/hr';
import type { Point } from './points';

const engines = ['gpu', 'sm', 'compute', 'video', 'render', 'encode', 'decode'] as const;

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
