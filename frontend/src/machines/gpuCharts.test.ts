import { expect, test } from 'vitest';
import { gpuCharts } from './gpuCharts';

test('charts separate slots, preserve zero and leave gaps in partial history', () => {
  expect(gpuCharts([{}])).toEqual([]);
  const charts = gpuCharts([
    {},
    {
      gpus: {
        b: { gpu: 11, vram: 4, capacity: 8 },
        a: { compute: 0, video: 10, render: 1, private_vram: 2 },
      },
    },
    { gpus: { a: { video: 12 } } },
  ]);
  expect(charts.map((chart) => [chart.pci, chart.title])).toEqual([
    ['a', 'machine.gpu.gpu'],
    ['a', 'machine.gpu.private'],
    ['b', 'machine.gpu.gpu'],
    ['b', 'machine.gpu.memory'],
  ]);
  expect(charts[0].series.map((line) => line.values)).toEqual([
    [null, 0, null],
    [null, 10, 12],
    [null, 1, null],
  ]);
  expect(charts[3].whole).toBe(8);
});
