// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { machineApi, MachineContext, newMachineQueryClient } from './api';
import type { Guest } from './contract';
import { GuestBackup } from './Backups';
import { Journal } from './Journal';

type Answer = { status?: number; body?: unknown };

let routes: Record<string, (url: URL) => Answer>;
let calls: { method: string; url: URL; body?: unknown }[];

beforeEach(() => {
  localStorage.clear();
  calls = [];
  vi.stubGlobal('fetch', async (given: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const url = new URL(given, 'http://machine');
    calls.push({
      method,
      url,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const route = routes[`${method} ${url.pathname}`];
    const answer = route ? route(url) : { status: 404, body: { error: 'not found' } };
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(element: ReactNode, path = '/') {
  const router = createMemoryRouter([{ path: '/', element }], { initialEntries: [path] });
  render(
    <I18nProvider unchosen="en">
      <QueryClientProvider client={newMachineQueryClient()}>
        <MachineContext value={machineApi('/api')}>
          <RouterProvider router={router} />
        </MachineContext>
      </QueryClientProvider>
    </I18nProvider>,
  );
}

const MACHINE = { hostname: 'srv', os: { variant: 'base' } };
const GUESTS = [
  { name: 'web', status: 'Running' },
  { name: 'db', status: 'Stopped' },
];

const entry = (message: string, boot = 'b2', priority = 6) => ({
  at: '2026-12-14T10:00:05Z',
  priority,
  unit: 'ssh.service',
  identifier: 'sshd',
  pid: 42,
  boot,
  message,
});

test('reads the journal page by page, filtered, with a start between two boots', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /api/v1/machine': () => ({ body: MACHINE }),
    'GET /api/v1/guests': () => ({ body: GUESTS }),
    'GET /api/v1/journal/units': () => ({ body: ['nginx.service', 'ssh.service'] }),
    'GET /api/v1/journal': (url) =>
      url.searchParams.get('before') === 'c1'
        ? { body: { entries: [entry('older one', 'b1', 3)] } }
        : { body: { entries: [entry('newest')], before: 'c1' } },
  };
  show(<Journal base />);
  expect(await screen.findByText('newest')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Older' }));
  expect(await screen.findByText('older one')).toBeTruthy();
  expect(screen.getByText('Previous start')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Older' })).toBeNull();
  await user.selectOptions(screen.getByLabelText('Service'), 'ssh.service');
  await user.selectOptions(screen.getByLabelText('Level'), 'err');
  await waitFor(() =>
    expect(
      calls.some(
        (each) =>
          each.url.pathname === '/api/v1/journal' &&
          each.url.searchParams.get('unit') === 'ssh.service' &&
          each.url.searchParams.get('priority') === 'err',
      ),
    ).toBe(true),
  );
});

test("reads a running guest's journal and not a stopped one's", async () => {
  const user = userEvent.setup();
  routes = {
    'GET /api/v1/machine': () => ({ body: MACHINE }),
    'GET /api/v1/guests': () => ({ body: GUESTS }),
    'GET /api/v1/guests/web': () => ({ body: GUESTS[0] }),
    'GET /api/v1/guests/db': () => ({ body: GUESTS[1] }),
    'GET /api/v1/guests/web/journal/units': () => ({ body: [] }),
    'GET /api/v1/guests/web/journal': () => ({ body: { entries: [entry('from the guest')] } }),
  };
  show(<Journal base />, '/?guest=web');
  expect(await screen.findByText('from the guest')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Source'), 'db');
  expect(await screen.findByText("A guest's journal is read while the guest runs.")).toBeTruthy();
  expect(calls.some((each) => each.url.pathname === '/api/v1/guests/db/journal')).toBe(false);
});

test('says an older Ponistra OS must be updated to read the journal', async () => {
  routes = {
    'GET /api/v1/machine': () => ({ body: MACHINE }),
    'GET /api/v1/guests': () => ({ body: [] }),
  };
  show(<Journal base />);
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Update Ponistra OS on this computer to read its journal.',
  );
});

const GUEST = { name: 'web', status: 'Running' } as Guest;
const RULE = {
  repository: 'sftp:copies@nas:/srv',
  at: '01:30',
  keep: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
  datasets: null,
  env: null,
};
const coverage = (extra: object) => ({
  guest: 'web',
  kind: 'container',
  snapshots: 'hourly=24',
  snapshots_exception: false,
  backup: '1d',
  backup_exception: false,
  last: { tried_at: '2026-12-14T01:40:00Z', ok_at: '2026-12-14T01:40:00Z' },
  ...extra,
});

test("shows a guest's failed restore test beside its last copy and tests again on asking", async () => {
  const user = userEvent.setup();
  routes = {
    'GET /api/v1/backup': () => ({
      body: {
        rule: { ...RULE, test: '7d' },
        ssh_public_key: '',
        running: false,
        datasets: null,
        guests: [
          coverage({
            test: {
              at: '2026-12-14T02:10:00Z',
              copy: 'abc',
              ok: false,
              restored: true,
              started: false,
              seconds: 40,
              error: 'the guest stopped within 30 s',
            },
            test_next_at: '2026-12-15T01:30:00Z',
          }),
        ],
      },
    }),
    'GET /api/v1/backup/copies': () => ({ body: [] }),
    'POST /api/v1/backup/test': () => ({ status: 202, body: { action: 'backup.test' } }),
  };
  show(<GuestBackup guest={GUEST} />);
  expect(await screen.findByRole('img', { name: /the guest stopped within 30 s/ })).toBeTruthy();
  expect(screen.getByText('Restore test')).toBeTruthy();
  expect(screen.getByText('Next test')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Test restore' }));
  await waitFor(() =>
    expect(calls.find((each) => each.method === 'POST')?.body).toEqual({ guest: 'web' }),
  );
});

test('says an older Ponistra OS must be updated to test restores', async () => {
  routes = {
    'GET /api/v1/backup': () => ({
      body: {
        rule: RULE,
        ssh_public_key: '',
        running: false,
        datasets: null,
        guests: [coverage({})],
      },
    }),
    'GET /api/v1/backup/copies': () => ({ body: [] }),
  };
  show(<GuestBackup guest={GUEST} />);
  expect((await screen.findByRole('alert')).textContent).toBe(
    "Update Ponistra OS on this computer so it tests restoring its guests' copies.",
  );
  expect(screen.queryByRole('button', { name: 'Test restore' })).toBeNull();
});
