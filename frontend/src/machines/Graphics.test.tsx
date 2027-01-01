// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import type { GPUCard } from './contract';
import { Graphics, GraphicsCard } from './Graphics';
import type { Point } from './points';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = {
  guest: 'baba',
  container: '',
  name: '',
  shared: false,
  pid: 0,
  process: '',
  values: { compute: 14, video: 9, render: 0, vram: 3e9 },
};
const detector = { ...base, container: 'abc', name: 'baba-detector' };
const card: GPUCard = {
  pci: '0000:03:00.0',
  at: '2026-12-30T08:00:00Z',
  total: { compute: 21 },
  observed: { compute: 28 },
  consumers: [
    base,
    detector,
    { ...detector, pid: 42, process: 'python' },
    { ...base, guest: 'media' },
  ],
};

function show(guest?: string, sample = card) {
  render(
    <I18nProvider unchosen="en">
      <MemoryRouter>
        <GraphicsCard card={sample} guest={guest} />
      </MemoryRouter>
    </I18nProvider>,
  );
}

test('the card lists each guest once and keeps physical totals separate', () => {
  show();
  expect(screen.getByRole('link', { name: 'baba' }).getAttribute('href')).toBe('/guests/baba');
  expect(screen.getByText('media')).toBeTruthy();
  expect(screen.getByText('Whole card')).toBeTruthy();
  expect(screen.getByText('Observed clients')).toBeTruthy();
  expect(screen.queryByText('baba-detector')).toBeNull();
});
test('a guest exposes only its own containers and expands a container into processes', () => {
  show('baba');
  expect(screen.queryByText('media')).toBeNull();
  expect(screen.queryByText('Whole card')).toBeNull();
  expect(screen.queryByText(/python/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'baba-detector' }));
  expect(screen.getByText('python · 42')).toBeTruthy();
});
test('direct Docker consumers on a Linux server expand without guest links', () => {
  const local = { ...detector, guest: '', values: { vram: 3e9 } };
  show(undefined, {
    pci: card.pci,
    at: card.at,
    model: 'Tesla P100',
    total: { gpu: 34, capacity: 16e9 },
    consumers: [local, { ...local, pid: 13, process: 'llama-server', values: { sm: 0 } }],
  });
  expect(screen.getByText(/Tesla P100/)).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: local.name }));
  expect(screen.getByText('llama-server · 13')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'llama-server · 13 · GPU —' })).toBeTruthy();
});

test('a bar gives its consumer and reading only on demand, even at zero', () => {
  show();
  const reading = 'baba · Compute 14 %';
  const bar = screen.getByRole('img', { name: reading });
  expect(bar.textContent).toBe('');
  expect(screen.queryByText(reading)).toBeNull();
  fireEvent.pointerOver(bar);
  expect(screen.getByText(reading)).toBeTruthy();
  fireEvent.pointerOut(bar);
  expect(screen.queryByText(reading)).toBeNull();
  const idle = 'baba · Render 0 %';
  const target = screen.getByRole('img', { name: idle });
  fireEvent.focus(target);
  expect(screen.getByText(idle)).toBeTruthy();
  fireEvent.blur(target);
  expect(screen.queryByText(idle)).toBeNull();
});

test('a long GPU name keeps capacity on the axis and compact readings distinguish idle from tiny loads', () => {
  const model = 'NVIDIA GeForce RTX 3060';
  const total = { gpu: 0, encode: 0.02, decode: 12.36, vram: 1048576, capacity: 12884901888 };
  show(undefined, { ...card, model, total, observed: undefined, consumers: [] });
  const heading = screen.getByRole('heading', { name: model + ' · Usage by consumer' });
  expect(heading.textContent).toBe(model + ' · Usage by consumer');
  expect(screen.getByText('12.88 GB')).toBeTruthy();
  for (const reading of ['GPU 0 %', 'Encode <0.1 %', 'Decode 12.4 %', 'GPU memory <0.01 GB']) {
    expect(screen.getByRole('img', { name: 'Whole card · ' + reading })).toBeTruthy();
  }
});

test('each model has one combined history and one consumer chart, even when idle', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const integrated = {
    pci: '0000:00:02.0',
    at: card.at,
    model: 'Intel UHD Graphics 630',
    total: { video: 0, render: 0 },
    observed: { vram: 0 },
    consumers: [],
  };
  const arc = { ...card, model: 'Intel Arc A380', observed: { compute: 14, vram: 3e9 } };
  const points: Pick<Point, 'at' | 'gpus'>[] = [
    {
      at: card.at,
      gpus: {
        [arc.pci]: { compute: 14, private_vram: 3e9 },
        [integrated.pci]: { video: 0, render: 0, private_vram: 0 },
      },
    },
  ];
  render(
    <I18nProvider unchosen="en">
      <MemoryRouter>
        <Graphics cards={[arc, integrated]} points={points} to="pressure" />
      </MemoryRouter>
    </I18nProvider>,
  );
  for (const sample of [integrated, arc]) {
    expect(screen.getByText(sample.model + ' · Load and memory')).toBeTruthy();
    expect(
      screen.getByRole('region', { name: sample.model + ' · Usage by consumer' }),
    ).toBeTruthy();
  }
  expect(screen.getAllByRole('link', { name: /Load and memory/ })).toHaveLength(2);
  expect(
    screen.getByRole('link', { name: /Intel UHD Graphics 630 .*Private GPU memory ≥ 0\.00 GB/ }),
  ).toBeTruthy();
  expect(
    screen.getByRole('link', { name: /Intel Arc A380 .*Private GPU memory ≥ 3\.00 GB/ }),
  ).toBeTruthy();
  expect(screen.queryByText(/0000:/)).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getAllByText('Mem. ≥')).toHaveLength(4);
  expect(screen.getAllByTitle('Private GPU memory ≥')).toHaveLength(4);
  expect(screen.getAllByRole('img', { name: /Private GPU memory ≥ 0\.00 GB$/ })).toHaveLength(1);
  expect(screen.getAllByRole('img', { name: /Private GPU memory ≥ —$/ })).toHaveLength(2);
  expect(screen.getAllByRole('img', { name: /Compute 14 %$/ })).toHaveLength(3);
  expect(screen.getByRole('img', { name: 'Whole card · Video 0 %' })).toBeTruthy();
});
