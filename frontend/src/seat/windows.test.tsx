// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { serve } from '../testing';
import { SEAT_ROUTES } from './routes';

const LAYOUTS = [
  {
    name: 'halves',
    regions: [
      { x: 0, y: 0, width: 50, height: 100 },
      { x: 50, y: 0, width: 50, height: 100 },
    ],
  },
  {
    name: 'thirds',
    regions: [
      { x: 0, y: 0, width: 33, height: 100 },
      { x: 33, y: 0, width: 34, height: 100 },
      { x: 67, y: 0, width: 33, height: 100 },
    ],
  },
];

test('the windows page saves the layout and the workspaces and lists the keys', async () => {
  localStorage.clear();
  const updates: unknown[] = [];
  const windows = {
    layout: 'halves',
    desktops: 1,
    layouts: LAYOUTS,
    shortcuts: [
      { action: 'snapLeft', keys: ['Super', 'Left'] },
      { action: 'region', keys: ['Super', 'Alt', '1'], through: '2' },
    ],
  };
  serve({
    'GET /v1/seat/person': () => ({ mode: 'local', person: null }),
    'GET /v1/seat/network': () => ({
      cause: 'ok',
      ponistra: 'https://ponistra.example.org',
      interfaces: [],
      checked_at: '2026-12-20T18:00:00Z',
    }),
    'GET /v1/seat/locale': () => ({ language: 'en', keyboard: 'us', languages: ['en'] }),
    'GET /v1/seat/windows': () => windows,
    'PUT /v1/seat/windows': async (r) => {
      const body = await r.json();
      updates.push(body);
      Object.assign(windows, body);
    },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider unchosen="en">
        <RouterProvider
          router={createMemoryRouter(SEAT_ROUTES, { initialEntries: ['/settings/windows'] })}
        />
      </I18nProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  expect(await screen.findByRole('radio', { name: 'Halves', checked: true })).toBeTruthy();
  expect(screen.getByText('Super+←')).toBeTruthy();
  expect(screen.getByText('Super+Alt+1–2')).toBeTruthy();
  await user.click(screen.getByRole('radio', { name: 'Thirds' }));
  await user.selectOptions(screen.getByLabelText('Number of workspaces'), '4');
  await expect.poll(() => updates).toEqual([{ layout: 'thirds' }, { desktops: 4 }]);
});
