// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import type { GPUCard } from './contract';
import { GraphicsCard } from './Graphics';

afterEach(cleanup);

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
  expect(screen.getAllByText('—').length).toBeGreaterThan(0);
});
