import { expect, test } from 'vitest';
import { gpuCharts, gpuNames } from './gpuCharts';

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

test('card names are stable across discovery order and repeated models', () => {
  const card = { at: '', model: 'Tesla P100', consumers: [] };
  const cards = [
    { ...card, pci: 'b' },
    { ...card, pci: 'a' },
  ];
  expect([...gpuNames([{ gpus: { b: { gpu: 0 } } }], cards)]).toEqual([
    ['a', 'Tesla P100 1'],
    ['b', 'Tesla P100 2'],
  ]);
  expect([...gpuNames([{ gpus: { x: {}, y: {} } }])]).toEqual([
    ['x', 'GPU 1'],
    ['y', 'GPU 2'],
  ]);
});
