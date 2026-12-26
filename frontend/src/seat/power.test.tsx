// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { serve } from '../testing';
import { SEAT_ROUTES } from './routes';

function seat(path: string, routes: Parameters<typeof serve>[0]) {
  localStorage.clear();
  serve({
    'GET /v1/seat/person': () => ({ mode: 'local', person: null }),
    'GET /v1/seat/network': () => ({
      cause: 'ok',
      ponistra: 'https://ponistra.example.org',
      interfaces: [],
      checked_at: '2026-12-20T18:00:00Z',
    }),
    'GET /v1/seat/locale': () => ({ language: 'en', keyboard: 'us', languages: ['en'] }),
    ...routes,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider unchosen="en">
        <RouterProvider router={createMemoryRouter(SEAT_ROUTES, { initialEntries: [path] })} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test('the power page sets the charging of a ThinkPad and the keyboard light', async () => {
  const puts: unknown[] = [];
  const power = {
    lock_after: 300,
    sleep_after: 900,
    lid: 'suspend',
    has_lid: true,
    charge_types: null,
    charge_type: '',
    charge_start: 75,
    charge_end: 80,
    keyboard_light: 0,
    keyboard_light_max: 2,
  };
  const user = seat('/settings/power', {
    'GET /v1/seat/power': () => power,
    'PUT /v1/seat/power': async (r) => {
      const body = await r.json();
      puts.push(body);
      Object.assign(power, body);
    },
  });
  const end = await screen.findByLabelText('Stop charging at');
  expect([...(end as HTMLSelectElement).options].map((o) => o.value)).toEqual([
    '80',
    '85',
    '90',
    '95',
    '100',
  ]);
  expect(screen.queryByLabelText('Charging')).toBeNull();
  await user.selectOptions(end, '90');
  await user.selectOptions(screen.getByLabelText('Start charging below'), '85');
  await user.selectOptions(screen.getByLabelText('Keyboard light'), '2');
  await expect
    .poll(() => puts)
    .toEqual([{ charge_end: 90 }, { charge_start: 85 }, { keyboard_light: 2 }]);
});

test('the power page offers an IdeaPad its charging modes', async () => {
  const puts: unknown[] = [];
  const user = seat('/settings/power', {
    'GET /v1/seat/power': () => ({
      lock_after: 300,
      sleep_after: 900,
      lid: 'suspend',
      has_lid: true,
      charge_types: ['fast', 'standard', 'long_life'],
      charge_type: 'standard',
      charge_start: null,
      charge_end: null,
      keyboard_light: 0,
      keyboard_light_max: 1,
    }),
    'PUT /v1/seat/power': async (r) => {
      puts.push(await r.json());
    },
  });
  await user.selectOptions(await screen.findByLabelText('Charging'), 'Long life');
  expect(screen.queryByLabelText('Stop charging at')).toBeNull();
  await user.selectOptions(screen.getByLabelText('Keyboard light'), 'On');
  await expect.poll(() => puts).toEqual([{ charge_type: 'long_life' }, { keyboard_light: 1 }]);
});

test('a firmware update that changes the disk key asks first and offers the restart', async () => {
  const posts: unknown[] = [];
  const ca = {
    id: '5bc922b700000000000000000000000000000000',
    name: 'UEFI CA',
    vendor: 'Microsoft',
    version: '2011',
    update: { version: '2023', summary: 'UEFI Secure Boot Signature Database', size: 10023 },
    problem: '',
    pending: false,
    disk_key: true,
  };
  const user = seat('/settings/updates', {
    'GET /v1/seat/updates': () => ({
      channel: 'stable',
      booted: { version: '0.2.182', digest: 'sha256:aa' },
      staged: null,
      available: null,
      job: null,
    }),
    'GET /v1/seat/firmware': () => ({ devices: [ca], job: null }),
    'POST /v1/seat/firmware/update': async (r) => {
      posts.push(await r.json());
      Object.assign(ca, { pending: true });
      return new Response(null, { status: 202 });
    },
  });
  await user.click(await screen.findByRole('button', { name: /UEFI CA/ }));
  await user.click(screen.getByRole('button', { name: 'Update' }));
  expect(screen.getByText("The next start asks for the disk's recovery key. Update?")).toBeTruthy();
  expect(posts).toEqual([]);
  const buttons = screen.getAllByRole('button', { name: 'Update' });
  await user.click(buttons[buttons.length - 1]);
  await expect.poll(() => posts).toEqual([{ device: ca.id }]);
  expect(await screen.findByRole('button', { name: 'Restart now' })).toBeTruthy();
});
