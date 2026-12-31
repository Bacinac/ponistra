// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { I18nProvider } from '../i18n/provider';
import { QueryClientProvider } from '@tanstack/react-query';
import { browser, MachineContext, newMachineQueryClient, type MachineApi } from './api';
import { GuestStandby, StandbyTargets } from './Standby';
import { MachinePage } from './MachinePage';
import { MACHINE_ROUTES } from './routes';
import { MachineSlots, type Slots } from './slots';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
globalThis.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof matchMedia;

type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };
type Route = (init: RequestInit) => Answer;

/** Opens the ⋯ menu of the page that holds `name`, once the page shows it, and gives its item. */
function menuItem(name: string | RegExp) {
  const user = userEvent.setup();
  return waitFor(async () => {
    for (const actions of screen.getAllByRole('button', { name: 'Actions' })) {
      await user.click(actions);
      const item = screen.queryByRole('menuitem', { name });
      if (item) return item;
      await user.keyboard('{Escape}');
    }
    throw new Error(`No menu holds ${String(name)}`);
  });
}

const machine = (variant: 'base' | 'desktop') => ({
  hostname: 'office-pc',
  machine_id: 'm',
  boot_id: 'b',
  booted_at: '2026-11-25T08:00:00Z',
  os: {
    name: 'Ponistra OS',
    image: 'ghcr.io/bacinac/ponistra-os',
    version: '45.3',
    variant,
    kernel: '7.0',
  },
  hardware: {
    vendor: 'Lenovo',
    product: 'ThinkCentre',
    version: '',
    serial: '',
    chassis: 'desktop',
    cpu: 'Ryzen 7',
    cpus: 16,
    memory: 32e9,
  },
  security: { secure_boot: true, tpm: '2.0' },
});

let routes: Record<string, Route>;
let calls: { method: string; path: string; body?: unknown }[];

function stub(given: Record<string, Route | Answer>) {
  routes = Object.fromEntries(
    Object.entries(given).map(([key, route]) => [
      key,
      typeof route === 'function' ? route : () => route,
    ]),
  );
}

beforeEach(() => {
  localStorage.clear();
  calls = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const path = url.split('?')[0];
    calls.push({
      method,
      path,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const route = routes[`${method} ${path}`];
    const answer = route ? route(init) : { status: 404, body: { error: `no ${method} ${path}` } };
    const status = answer.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status,
      headers: answer.headers,
    });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(path = '/', slots: Slots = {}) {
  const router = createMemoryRouter(
    [{ path: '/', element: <MachinePage />, children: MACHINE_ROUTES }],
    { initialEntries: [path] },
  );
  render(
    <I18nProvider unchosen="en">
      <MachineSlots value={slots}>
        <RouterProvider router={router} />
      </MachineSlots>
    </I18nProvider>,
  );
  return router;
}

const signedIn = (variant: 'base' | 'desktop') => ({
  'GET /api/session': { body: { name: 'admin', via: 'local' } },
  'GET /api/v1/machine': { body: machine(variant) },
  'GET /api/v1/health': { body: { status: 'ok', version: '0.9.1' } },
  'GET /api/v1/alerts': {
    body: [
      {
        id: 'disk:sda',
        kind: 'disk',
        subject: 'sda',
        severity: 'critical',
        text: 'sda fails SMART',
        raised_at: '2026-11-25T09:00:00Z',
      },
      {
        id: 'units',
        kind: 'units',
        subject: '',
        severity: 'warning',
        text: 'Failed: incus.service',
        said: { hr: 'Neuspjele usluge: incus.service', en: 'Failed services: incus.service' },
        raised_at: '2026-11-25T09:00:00Z',
      },
    ],
  },
  'GET /api/v1/resources': {
    body: {
      load: [0.5, 0.4, 0.3],
      memory: { total: 32e9, available: 16e9, swap_total: 0, swap_free: 0 },
      pressure: {},
      filesystems: [{ path: '/var', size: 100e9, free: 40e9, avail: 40e9 }],
      interfaces: [],
    },
  },
});

test('the sign-in names a wrong password and counts down after too many attempts', async () => {
  const user = userEvent.setup();
  let attempts = 0;
  stub({
    ...signedIn('base'),
    'GET /api/session': { status: 401, body: { error: 'not signed in' } },
    'POST /api/session': () => {
      attempts += 1;
      if (attempts === 1) return { status: 401, body: { error: 'wrong' } };
      if (attempts === 2)
        return { status: 429, body: { error: 'wait' }, headers: { 'Retry-After': '30' } };
      return { body: { name: 'admin' } };
    },
  });
  open('/');
  await user.type(await screen.findByLabelText('Account'), 'admin');
  await user.type(screen.getByLabelText('Password'), 'nope');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Wrong account or password.');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  // The countdown runs on the clock: a loaded host renders it a second or more after the answer.
  expect(await screen.findByText(/^Too many attempts\. Try again in (30|2\d) s\.$/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Sign in' })).toHaveProperty('disabled', true);
  expect(
    calls.filter((call) => call.path === '/api/session' && call.method === 'POST')[0].body,
  ).toEqual({
    name: 'admin',
    password: 'nope',
  });
});

test('a machine without an account says how to make one', async () => {
  const user = userEvent.setup();
  stub({
    'GET /api/session': { status: 401, body: { error: 'not signed in' } },
    'POST /api/session': { status: 503, body: { error: 'no account' } },
  });
  open('/');
  await user.type(await screen.findByLabelText('Account'), 'admin');
  await user.type(screen.getByLabelText('Password'), 'x');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect((await screen.findByRole('alert')).textContent).toContain('ponistra-agent account set');
});

const pageNames = () =>
  within(screen.getByRole('navigation', { name: 'Machine pages' }))
    .getAllByRole('link')
    .map((link) => link.textContent);

const sample = (at: string, extra: object = {}) => ({
  at,
  values: {
    cpu_wait: 0,
    memory_wait: 0,
    memory_stall: 0,
    io_wait: 0,
    io_stall: 0,
    cpu: 4,
    memory: 8e9,
    read: 1e6,
    write: 2e6,
    receive: 3e6,
    send: 4e6,
    ...extra,
  },
});

test('the overview shows what is wrong; the desktop has no guests and its interfaces are in System', async () => {
  const given = signedIn('desktop');
  stub({
    ...given,
    'GET /api/v1/resources': {
      body: {
        ...given['GET /api/v1/resources'].body,
        interfaces: [
          {
            name: 'wlp1s0',
            kind: 'wifi',
            mac: 'cc',
            state: 'up',
            addresses: ['192.168.1.14/24'],
          },
        ],
      },
    },
  });
  const router = open('/');
  expect(await screen.findByText('sda fails SMART')).toBeTruthy();
  expect(await screen.findByText('Failed services: incus.service')).toBeTruthy();
  expect(screen.queryByText('State of the machine')).toBeNull();
  await waitFor(() => expect(pageNames()).toEqual(['Overview', 'Storage', 'System', 'Journal']));
  expect(screen.getByRole('link', { name: 'Overview' }).getAttribute('aria-current')).toBe('page');
  expect(calls.some((call) => call.path === '/api/v1/guests')).toBe(false);
  await router.navigate('/system');
  expect(await screen.findByText(/Ponistra OS 45\.3 · desktop/)).toBeTruthy();
  const wifi = within((await screen.findByText('Wlp1s0')).closest('tr')!);
  expect(wifi.getByText('Wi-Fi')).toBeTruthy();
  expect(wifi.getByText('192.168.1.14/24')).toBeTruthy();
});

test('a healthy server shows its load, which opens in full, and only the guests that should run', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/alerts': { body: [] },
    'GET /api/v1/pressure/history': {
      body: { step: 60, points: [sample('2026-11-25T09:00:00Z'), sample('2026-11-25T09:01:00Z')] },
    },
    'GET /api/v1/guests': {
      body: [
        guest('web'),
        guest('db', { status: 'Stopped' }),
        guest('spare', { status: 'Stopped', autostart: false }),
        guest('before', { status: 'Stopped', replaced_at: '2026-11-25T09:00:00Z' }),
        guest('fresh', { status: 'Creating' }),
        guest('broken', { status: 'Error', autostart: false, error: 'no space left' }),
      ],
    },
    'GET /api/v1/guest-resources': {
      body: {
        cpu: { machine: 12, assigned: 14, guaranteed: 5.5, overcommitted: true },
        memory: {
          machine: 67e9,
          guests: 60e9,
          assigned: 52e9,
          guaranteed: 30e9,
          overcommitted: false,
        },
      },
    },
  });
  const router = open('/');
  const given = within(await screen.findByRole('region', { name: 'Given to guests' }));
  expect(given.getByText('14 / 12')).toBeTruthy();
  expect(given.getByRole('img', { name: 'Processor · 12 cores · guarantee 5.5' })).toBeTruthy();
  expect(given.getByText('52.00 GB / 60.00 GB')).toBeTruthy();
  expect(given.getAllByRole('img', { name: 'Overcommitted' })).toHaveLength(1);
  const guests = within(await screen.findByRole('region', { name: 'Guests not running' }));
  expect(guests.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
    '/guests/db',
    '/guests/broken',
  ]);
  expect(guests.getByRole('img', { name: /: no space left$/ })).toBeTruthy();
  expect(pageNames()).toEqual([
    'Overview',
    'Guests',
    'Storage',
    'Backups',
    'Network',
    'System',
    'Journal',
  ]);
  expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull();
  expect(screen.queryByRole('region', { name: 'State of the machine' })).toBeNull();
  const load = within(screen.getByRole('region', { name: 'Load' }));
  expect(load.getAllByRole('link')).toHaveLength(4);
  await user.click(load.getByRole('link', { name: 'Processor · 25.0 %' }));
  expect(router.state.location.pathname).toBe('/pressure');
  await user.click(await screen.findByRole('link', { name: '← Overview' }));
  expect(router.state.location.pathname).toBe('/');
});

test("what Ponistra adds stands in a guest's row, on its page, on Overview and at the end of System", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [guest('web'), guest('db')] },
    'GET /api/v1/guests/web': { body: guest('web') },
    'GET /api/v1/recipes': { body: [] },
  });
  const slots = {
    guestCount: ({ name }: { name: string }) => <b>count of {name}</b>,
    guestContainers: ({ name }: { name: string }) =>
      name === 'web' ? <button type="button">containers of {name}</button> : null,
    failedContainers: <p>failed containers</p>,
    access: <p>management</p>,
  };
  const router = open('/', slots);
  expect(await screen.findByText('failed containers')).toBeTruthy();
  await router.navigate('/system');
  expect(await screen.findByText('management')).toBeTruthy();
  await router.navigate('/guests/web');
  expect(await screen.findByRole('button', { name: 'containers of web' })).toBeTruthy();
  expect(screen.getAllByRole('tab')[0].textContent).toBe('Containers');
  await user.click(screen.getByRole('tab', { name: 'Details' }));
  expect(screen.queryByRole('button', { name: 'containers of web' })).toBeNull();
  await router.navigate('/guests');
  const row = (await screen.findByRole('link', { name: 'Db' })).closest('tr')!;
  expect(within(row).getByText('count of db')).toBeTruthy();

  cleanup();
  stub({ ...signedIn('base'), 'GET /api/v1/machine': { status: 503, body: { error: 'offline' } } });
  const away = open('/system', slots);
  expect(await screen.findByText('management')).toBeTruthy();
  await away.navigate('/');
  expect(await screen.findByText('failed containers')).toBeTruthy();

  cleanup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [guest('web')] },
    'GET /api/v1/recipes': { body: [] },
  });
  open('/guests');
  await screen.findByRole('link', { name: 'Web' });
  expect(screen.queryByRole('columnheader', { name: 'Containers' })).toBeNull();
});

test('only the latest tasks stand on System until all are asked for', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/tasks': {
      body: Array.from({ length: 12 }, (_, at) => ({
        id: `t${at}`,
        action: 'guest.start',
        target: `guest-${at}`,
        by: 'admin',
        via: 'local',
        status: 'ok',
        started_at: '2026-11-25T09:00:00Z',
        finished_at: '2026-11-25T09:01:00Z',
      })),
    },
  });
  open('/system');
  expect(await screen.findByText('guest-9')).toBeTruthy();
  expect(screen.queryByText('guest-10')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Show all' }));
  expect(screen.getByText('guest-11')).toBeTruthy();
});

test('a full battery is not an alarm, a nearly empty one and a nearly full disk are', async () => {
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/hardware': {
      body: {
        temperatures: [],
        disks: [],
        batteries: [
          { name: 'BAT0', status: 'Full', capacity: 100, health: 100, cycles: 476 },
          { name: 'BAT1', status: 'Discharging', capacity: 8 },
        ],
        errors: [],
      },
    },
    'GET /api/v1/resources': {
      body: {
        load: [0.5, 0.4, 0.3],
        memory: { total: 32e9, available: 16e9, swap_total: 0, swap_free: 0 },
        pressure: {},
        filesystems: [{ path: '/var', size: 100e9, free: 5e9, avail: 5e9 }],
        interfaces: [],
      },
    },
  });
  const alarmed = (label: string) =>
    screen.getByRole('meter', { name: label }).firstElementChild!.classList.contains('bg-danger');
  open('/storage');
  await screen.findByRole('meter', { name: '/var' });
  expect(alarmed('/var')).toBe(true);
  cleanup();
  open('/system');
  await screen.findByRole('meter', { name: 'BAT0' });
  expect(alarmed('BAT0')).toBe(false);
  expect(alarmed('BAT1')).toBe(true);
});

test('a UPS shows its battery and last shutdown, its rule is set in minutes, and an older agent says to update', async () => {
  const user = userEvent.setup();
  const rule = { runtime: 300, charge: 20, after: 0, off_delay: 120, on_delay: 180 };
  stub({
    ...signedIn('base'),
    'GET /api/v1/ups': {
      body: {
        power: 'battery',
        since: '2026-12-14T10:00:00Z',
        cycle: false,
        cycle_reason: '1-4.2: no writable DelayBeforeShutdown',
        firmware: 'unknown',
        devices: [
          {
            id: '1-4.2',
            vendor: 'APC',
            product: 'Back-UPS 950',
            on_battery: true,
            charging: false,
            charge: 64,
            runtime: 1260,
            load: 31,
            low: false,
            replace_battery: true,
            overload: false,
            can_cycle: false,
            read_at: '2026-12-14T10:05:00Z',
          },
        ],
        rule,
        shutdown: {
          started_at: '2026-12-13T22:00:00Z',
          reason: 'runtime 280 s at most 300 s',
          guests: [{ name: 'web', state: 'failed', error: 'timed out' }],
          returned_at: '2026-12-13T23:00:00Z',
        },
        errors: {},
      },
    },
    'PUT /api/v1/ups': { body: {} },
  });
  open('/system');
  const section = await screen.findByRole('region', { name: 'UPS' });
  expect(within(section).getByRole('img', { name: 'On battery' })).toBeTruthy();
  expect(within(section).getByRole('meter', { name: '1-4.2' })).toBeTruthy();
  expect(within(section).getByText('21 min')).toBeTruthy();
  expect(within(section).getByRole('img', { name: /Replace the battery/ })).toBeTruthy();
  expect(
    within(section)
      .getAllByRole('alert')
      .map((each) => each.textContent),
  ).toEqual([
    'The machine will not power on by itself after an outage: 1-4.2: no writable DelayBeforeShutdown',
  ]);
  expect(within(section).getByRole('img', { name: 'Failed: timed out' })).toBeTruthy();

  await user.click(within(section).getByRole('button', { name: 'Shutdown rule' }));
  const dialog = await screen.findByRole('dialog', { name: 'Shutdown rule' });
  const onDelay = within(dialog).getByLabelText('On after power returns (min)');
  await user.clear(onDelay);
  await user.type(onDelay, '1');
  expect(within(dialog).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.clear(onDelay);
  await user.type(onDelay, '4');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ ...rule, on_delay: 240 }),
  );

  cleanup();
  stub(signedIn('base'));
  open('/system');
  expect(
    (await screen.findByText('Update Ponistra OS to see the state of the UPS')).getAttribute(
      'role',
    ),
  ).toBe('alert');
});

test('a session that ends brings the sign-in back in place of the page', async () => {
  let expired = false;
  stub({
    ...signedIn('base'),
    'GET /api/session': () =>
      expired
        ? { status: 401, body: { error: 'expired' } }
        : { body: { name: 'admin', via: 'local' } },
    'GET /api/v1/tasks': () =>
      expired ? { status: 401, body: { error: 'expired' } } : { body: [] },
  });
  const router = open('/');
  await screen.findByText('Office-pc', { selector: 'span' });
  expired = true;
  await router.navigate('/system');
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
  expect(router.state.location.pathname).toBe('/system');
});

test('a guest from a recipe sends only what differs from the recipe', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [] },
    'GET /api/v1/isos': {
      body: [{ name: 'win11.iso', size: 6e9, created_at: '2026-11-25T09:00:00Z' }],
    },
    'GET /api/v1/guest-networks': { body: [{ name: 'br0', type: 'bridge', managed: false }] },
    'GET /api/v1/recipes': {
      body: [
        {
          id: 'windows-11',
          title: 'Windows 11',
          description: '',
          group: 'workspaces',
          kind: 'vm',
          class: 'work',
          resources: { cpu: { cores: 4 }, memory: { limit: 8e9 } },
          disk: '80GiB',
          inputs: [{ name: 'install', title: 'Windows ISO', type: 'iso' }],
        },
      ],
    },
    'POST /api/v1/guests': { status: 202, body: {} },
  });
  open('/guests');
  await user.click(await screen.findByRole('button', { name: 'New guest' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('region', { name: 'Workspaces' })).toBeTruthy();
  await user.click(within(dialog).getByRole('button', { name: /Windows 11/ }));
  const create = within(dialog).getByRole('button', { name: 'Create' });
  await user.type(within(dialog).getByLabelText('Name'), 'win-1');
  expect(create).toHaveProperty('disabled', true);
  await user.selectOptions(within(dialog).getByLabelText('Windows ISO'), 'win11.iso');
  await user.selectOptions(within(dialog).getByLabelText('Network'), 'br0');
  await user.click(create);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(
    calls.find((call) => call.method === 'POST' && call.path === '/api/v1/guests')?.body,
  ).toEqual({
    name: 'win-1',
    recipe: 'windows-11',
    inputs: { install: 'win11.iso' },
    network: 'br0',
  });
});

const image = (extra: object = {}) => ({
  follows: 'ghcr.io/bacinac/ponistra-os:stable',
  channel: 'stable',
  role: 'server',
  booted: null,
  staged: null,
  rollback: null,
  rollback_queued: false,
  available: null,
  job: null,
  ...extra,
});

test('a workspace takes an owner and names what its firewall opens; a staged workstation takes no guest', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [] },
    'GET /api/v1/image': { body: image() },
    'GET /api/v1/isos': { body: [] },
    'GET /api/v1/guest-networks': { body: [] },
    'GET /api/v1/network': {
      body: {
        config: { uplink: 'aa', bridge: true, address: { mode: 'dhcp' }, guest_ports: ['bb'] },
        links: [
          { name: 'eno1', kind: 'port', mac: 'aa', carrier: true, addresses: [] },
          { name: 'eno2', kind: 'port', mac: 'bb', carrier: true, addresses: [] },
        ],
      },
    },
    'GET /api/v1/recipes': {
      body: [
        {
          id: 'desk',
          title: 'Desk',
          description: '',
          group: 'workspaces',
          kind: 'lxc',
          class: 'work',
          resources: { cpu: { cores: 2 }, memory: { limit: 4e9 } },
          disk: '20GiB',
          open: 'tcp/443 udp/51820',
          inputs: [
            { name: 'wan', title: 'WAN', type: 'port' },
            { name: 'domain', title: 'Domain', type: 'text', pattern: '[a-z.]+', default: '' },
            {
              name: 'tls',
              title: 'TLS',
              type: 'choice',
              options: [
                { value: 'here', title: 'On this guest' },
                { value: 'front', title: 'At a proxy or tunnel in front' },
              ],
              default: 'here',
            },
            {
              name: 'dhcp',
              title: 'DHCP',
              type: 'choice',
              options: [
                { value: 'no', title: 'No' },
                { value: 'yes', title: 'Yes' },
              ],
            },
          ],
        },
      ],
    },
    'POST /api/v1/guests': { status: 202, body: {} },
  });
  open('/guests');
  await user.click(await screen.findByRole('button', { name: 'New guest' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('tcp/443 udp/51820')).toBeTruthy();
  await user.click(within(dialog).getByRole('button', { name: /Desk/ }));
  await user.type(within(dialog).getByLabelText('Name'), 'desk-1');
  await user.type(within(dialog).getByLabelText('Domain'), 'Bad Domain');
  const create = within(dialog).getByRole('button', { name: 'Create' });
  await user.selectOptions(await within(dialog).findByLabelText('WAN'), 'eno2');
  expect(create).toHaveProperty('disabled', true);
  await user.clear(within(dialog).getByLabelText('Domain'));
  expect(within(dialog).getByLabelText('TLS')).toHaveProperty('value', 'here');
  expect(create).toHaveProperty('disabled', true);
  await user.selectOptions(within(dialog).getByLabelText('DHCP'), 'Yes');
  await user.type(within(dialog).getByLabelText('Owner'), 'ana@example.com');
  await user.click(create);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(
    calls.find((call) => call.method === 'POST' && call.path === '/api/v1/guests')?.body,
  ).toEqual({
    name: 'desk-1',
    recipe: 'desk',
    inputs: { wan: 'eno2', tls: 'here', dhcp: 'yes' },
    owner: 'ana@example.com',
  });

  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [] },
    'GET /api/v1/image': { body: image({ staged_role: 'workstation' }) },
  });
  cleanup();
  open('/guests');
  expect(await screen.findByText(/takes no new guests until it restarts/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'New guest' })).toHaveProperty('disabled', true);
  await userEvent.setup().click(screen.getByRole('button', { name: 'Actions' }));
  expect(
    (await screen.findByRole('menuitem', { name: 'Import from Proxmox' })).getAttribute(
      'aria-disabled',
    ),
  ).toBe('true');
});

test('a network change goes on trial, counts down and is confirmed', async () => {
  const user = userEvent.setup();
  const config = {
    uplink: 'aa',
    bridge: false,
    address: { mode: 'dhcp' },
    vlans: [],
    guest_ports: [],
  };
  const links = [
    { name: 'eno1', kind: 'port', mac: 'aa', carrier: true, addresses: ['10.0.0.5/24'] },
  ];
  let pending: object | undefined;
  stub({
    ...signedIn('base'),
    'GET /api/v1/network': () => ({ body: { config, links, pending } }),
    'PUT /api/v1/network': () => {
      pending = { deadline: new Date(Date.now() + 120_000).toISOString(), previous: config };
      return { status: 202, body: { config, links, pending } };
    },
    'POST /api/v1/network/confirm': () => {
      pending = undefined;
      return { body: { config, links } };
    },
  });
  open('/network');
  await user.click(await screen.findByRole('button', { name: 'Change the network' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Apply on trial' })).toHaveProperty(
    'disabled',
    true,
  );
  await user.selectOptions(within(dialog).getByLabelText('Address'), 'static');
  await user.type(within(dialog).getByLabelText('Address with prefix'), '10.0.0.9/24');
  await user.type(within(dialog).getByLabelText('Gateway'), '10.0.0.1');
  await user.click(within(dialog).getByRole('checkbox', { name: 'Bridge' }));
  await user.click(within(dialog).getByRole('button', { name: 'Add a VLAN' }));
  await user.type(within(dialog).getByLabelText('VLAN'), '20');
  const vlanBridge = within(dialog).getByRole('checkbox', {
    name: 'Bridge for guests',
  }) as HTMLInputElement;
  expect(vlanBridge.disabled).toBe(true);
  expect(vlanBridge.checked).toBe(false);
  await user.click(within(dialog).getByRole('button', { name: 'Apply on trial' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
    uplink: 'aa',
    bridge: true,
    address: { mode: 'static', address: '10.0.0.9/24', gateway: '10.0.0.1' },
    vlans: [{ id: 20, bridge: false, address: { mode: 'none' } }],
    guest_ports: [],
  });
  expect(await screen.findByText(/undoes itself in [12]:\d\d unless you confirm/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(screen.queryByText(/undoes itself/)).toBeNull());
});

test("a guest's firewall shows its rules and replaces them", async () => {
  const user = userEvent.setup();
  const firewall = {
    ingress_default: 'drop',
    egress_default: 'allow',
    ingress: [{ action: 'allow', protocol: 'tcp', port: '443', description: 'web' }],
    egress: [],
    nics: [
      { name: 'eth0', network: 'br0', attached: true },
      { name: 'eth1', network: 'eno2', attached: false, reason: 'a macvlan carries no firewall' },
    ],
  };
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/web-1': {
      body: {
        name: 'web-1',
        kind: 'lxc',
        recipe: '',
        status: 'Stopped',
        description: '',
        profiles: [],
        autostart: false,
        created_at: '2026-11-25T08:00:00Z',
        last_used_at: '2026-11-25T08:00:00Z',
        resources: { cpu: { cores: 2, guarantee: 1 }, memory: { guarantee: 0, limit: 2e9 } },
        memory: 0,
        memory_peak: 0,
        cpu_time: 0,
        addresses: null,
        processes: 0,
        snapshots: 0,
        keep: null,
      },
    },
    'GET /api/v1/guests/web-1/snapshots': { body: [] },
    'GET /api/v1/guests/web-1/firewall': { body: firewall },
    'PUT /api/v1/guests/web-1/firewall': { body: firewall },
    'GET /api/v1/tasks': { body: [] },
  });
  open('/guests/web-1');
  await userEvent.click(await screen.findByRole('tab', { name: 'Firewall' }));
  const part = await screen.findByRole('region', { name: 'Firewall' });
  expect(
    await within(part).findByRole('img', { name: 'No firewall: a macvlan carries no firewall' }),
  ).toBeTruthy();
  expect(within(part).getByText('web')).toBeTruthy();
  await user.click(within(part).getByRole('button', { name: 'Edit the rules' }));
  const dialog = await screen.findByRole('dialog');
  const outgoing = within(dialog).getByRole('group', { name: 'Outgoing' });
  expect(within(dialog).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.click(within(outgoing).getByRole('button', { name: 'Add a rule' }));
  await user.type(within(outgoing).getByLabelText('Destination'), '10.0.0.0/8');
  await user.selectOptions(within(outgoing).getByLabelText('Protocol'), '');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
    ingress_default: 'drop',
    egress_default: 'allow',
    ingress: [{ action: 'allow', protocol: 'tcp', port: '443', description: 'web' }],
    egress: [{ action: 'drop', destination: '10.0.0.0/8' }],
  });
});

const copyOf = (name: string) => ({
  name,
  kind: 'lxc',
  recipe: '',
  status: 'Stopped',
  description: '',
  profiles: [],
  autostart: false,
  created_at: '2026-11-25T08:00:00Z',
  last_used_at: '2026-11-25T08:00:00Z',
  resources: { cpu: { cores: 2, guarantee: 1 }, memory: { guarantee: 0, limit: 2e9 } },
  memory: 0,
  memory_peak: 0,
  cpu_time: 0,
  addresses: null,
  processes: 0,
  snapshots: 0,
  keep: null,
  standby_copy: { source: 'pair-a' },
});

const standbyCopy = (ran?: boolean) => ({
  guest: 'dida',
  source: 'pair-a',
  at: '2026-12-13T00:00:00Z',
  start: 'auto',
  running: false,
  ...(ran === undefined ? {} : { ran }),
});

test('a copy that ran is deleted only on a second, explicit confirmation sent with force', async () => {
  const user = userEvent.setup();
  const refusal =
    "dida is the copy of pair-a's guest and has run here since 00:54, so it holds what the guest on pair-a does not";
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/dida': { body: copyOf('dida') },
    'GET /api/v1/guests/dida/snapshots': { body: [] },
    'GET /api/v1/transfer/copies': { body: [standbyCopy(true)] },
    'GET /api/v1/tasks': { body: [] },
    'DELETE /api/v1/guests/dida': (init) =>
      init.body ? { body: {} } : { status: 409, body: { error: refusal } },
  });
  open('/guests/dida');
  await user.click(await menuItem('Delete'));
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }),
  );
  const forced = await screen.findByRole('alertdialog', { name: 'Delete a copy that ran?' });
  expect(forced.textContent).toContain(refusal);
  await user.click(within(forced).getByRole('button', { name: 'Delete and lose that data' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.body)).toEqual([
      undefined,
      { force: true },
    ]),
  );
});

test('an agent that does not tell whether a copy ran is named outdated before deleting it', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/dida': { body: copyOf('dida') },
    'GET /api/v1/guests/dida/snapshots': { body: [] },
    'GET /api/v1/transfer/copies': { body: [standbyCopy()] },
    'GET /api/v1/tasks': { body: [] },
  });
  open('/guests/dida');
  await user.click(await menuItem('Delete'));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByRole('alert').textContent).toContain('Update it before deleting.');
});

test('the machine enrolls in a Ponistra with its code, warns of a key left behind and switches channel', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/ponistra': { body: { state: 'not-enrolled', url: 'https://office.example' } },
    'POST /api/v1/ponistra/enroll': {
      body: { state: 'connecting', url: 'https://office.example', recovery_key: 'machine' },
    },
  });
  open('/system');
  await user.click(await screen.findByRole('button', { name: 'Enroll in Ponistra' }));
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText('Code from Ponistra'), 'abc-123');
  expect(within(dialog).getByLabelText('Hostname')).toHaveProperty('value', 'office-pc');
  await user.click(within(dialog).getByRole('button', { name: 'Enroll in Ponistra' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.find((call) => call.path === '/api/v1/ponistra/enroll')?.body).toEqual({
    code: 'abc-123',
    url: 'https://office.example',
    name: 'office-pc',
  });

  cleanup();
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/ponistra': {
      body: { state: 'connected', url: 'https://office.example', recovery_key: 'machine' },
    },
    'GET /api/v1/image': { body: image() },
    'POST /api/v1/image/channel': { status: 202, body: {} },
  });
  open('/system');
  expect(await screen.findByText(/still on the machine/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Update' })).toHaveProperty('disabled', true);
  expect(screen.getByRole('button', { name: 'Check for updates' })).toHaveProperty(
    'disabled',
    false,
  );
  expect(await menuItem('Leave Ponistra')).toBeTruthy();
  await user.keyboard('{Escape}');
  await user.click(await screen.findByRole('button', { name: 'Switch to test' }));
  await waitFor(() =>
    expect(calls.find((call) => call.path === '/api/v1/image/channel')?.body).toEqual({
      channel: 'test',
    }),
  );
});

test('a machine pinned to a version switches to either channel, one pinned by digest to none', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/image': {
      body: image({ follows: 'ghcr.io/bacinac/ponistra-os:0.2.200', channel: '' }),
    },
    'POST /api/v1/image/channel': { status: 202, body: {} },
  });
  open('/system');
  expect(await screen.findByText('Pinned image')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Switch to test' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Switch to stable' }));
  await waitFor(() =>
    expect(calls.find((call) => call.path === '/api/v1/image/channel')?.body).toEqual({
      channel: 'stable',
    }),
  );

  cleanup();
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/image': {
      body: image({ follows: 'ghcr.io/bacinac/ponistra-os@sha256:abc', channel: '' }),
    },
  });
  open('/system');
  expect(await screen.findByText('Pinned image')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Switch to/ })).toBeNull();
});

test('Update is offered once a check has found an image newer than the one booted', async () => {
  const deployment = (digest: string) => ({
    image: 'ghcr.io/bacinac/ponistra-os:stable',
    version: digest,
    digest,
    timestamp: '2026-12-01T10:00:00Z',
    pinned: false,
  });
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/ponistra': {
      body: { state: 'connected', url: 'https://office.example', recovery_key: 'machine' },
    },
    'GET /api/v1/image': { body: image({ booted: deployment('a'), available: deployment('b') }) },
  });
  open('/system');
  expect(await screen.findByRole('button', { name: 'Update' })).toHaveProperty('disabled', false);
});

test("another account's guest says so instead of opening its files", async () => {
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/desk-1/snapshots/daily/files': {
      status: 403,
      body: { error: 'forbidden' },
    },
  });
  open('/guests/desk-1/snapshots/daily');
  expect(
    await screen.findByText(/belongs to another account: only its owner opens its files/),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
});

const guest = (name: string, extra: object = {}) => ({
  name,
  kind: 'lxc',
  recipe: '',
  status: 'Running',
  description: '',
  profiles: ['default', 'production'],
  autostart: true,
  created_at: '2026-11-20T09:00:00Z',
  last_used_at: '2026-11-25T09:00:00Z',
  resources: { cpu: { cores: 2, guarantee: 1 }, memory: { guarantee: 0, limit: 2e9 } },
  memory: 0,
  memory_peak: 0,
  cpu_time: 0,
  addresses: null,
  processes: 0,
  snapshots: 2,
  keep: null,
  ...extra,
});

const recipe = (id: string, group: string, title: string) => ({
  id,
  title,
  description: '',
  group,
  kind: 'lxc',
  class: 'production',
  resources: { cpu: { cores: 1 }, memory: { limit: 1e9 } },
  disk: '8GiB',
  inputs: null,
});

const coverage = (name: string, extra: object = {}) => ({
  guest: name,
  kind: 'lxc',
  class: 'production',
  snapshots: { hourly: 24, daily: 30, weekly: 0, monthly: 0 },
  snapshots_exception: false,
  backup: '1d',
  backup_exception: false,
  ...extra,
});

const backup = {
  rule: {
    repository: 'sftp:backup@nas:/srv/restic',
    at: '01:30',
    keep: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
    datasets: null,
    env: null,
  },
  ssh_public_key: 'ssh-ed25519 AAAA machine',
  running: false,
  guests: [
    coverage('web', {
      last: { ok_at: '2026-11-29T01:40:00Z', tried_at: '2026-11-29T01:40:00Z', bytes: 1, added: 1 },
    }),
    coverage('desk-1', {
      last: {
        ok_at: '0001-01-01T00:00:00Z',
        tried_at: '2026-11-29T01:40:00Z',
        error: 'repository unreachable',
        bytes: 0,
        added: 0,
      },
    }),
  ],
  datasets: null,
};

test('guests stand by kind with what they run, their owner and their last copy', async () => {
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': {
      body: [
        guest('web', { recipe: 'docker' }),
        guest('desk-1', { recipe: 'ubuntu-desktop', owner: 'ana@office.example' }),
        guest('imported', { profiles: ['default', 'build'] }),
      ],
    },
    'GET /api/v1/recipes': {
      body: [
        recipe('docker', 'services', 'Docker host'),
        recipe('ubuntu-desktop', 'workspaces', 'Ubuntu desktop'),
      ],
    },
    'GET /api/v1/image': { body: image() },
    'GET /api/v1/backup': { body: backup },
  });
  open('/guests');
  const group = async (name: string) => within(await screen.findByRole('rowgroup', { name }));
  const services = await group('Services');
  expect(services.getByRole('img', { name: 'Container' })).toBeTruthy();
  expect(services.getByText('Docker host')).toBeTruthy();
  const workspaces = await group('Workspaces');
  expect(workspaces.getByRole('img', { name: 'Container' })).toBeTruthy();
  expect(workspaces.getByText('Ubuntu desktop · ana@office.example')).toBeTruthy();
  expect(
    await workspaces.findByRole('img', { name: 'Failed: repository unreachable' }),
  ).toBeTruthy();
  expect((await group('Build')).getByRole('link', { name: 'Imported' })).toBeTruthy();
});

test('a guest shows the addresses it is reached at, not those of its Docker networks', async () => {
  const at = (found: string, address: string) => ({ interface: found, address });
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': {
      body: [
        guest('web', {
          addresses: [
            at('docker0', '172.17.0.1/16'),
            at('br-f5f4c3879229', '172.25.0.1/16'),
            at('eth0', '192.168.1.104/24'),
            at('eth0', 'fd00::104/64'),
          ],
        }),
        guest('router', {
          addresses: [
            at('vrrp.52', '192.168.10.1/24'),
            at('eth1', '192.168.1.252/24'),
            at('br-lan', '192.168.1.1/24'),
          ],
        }),
        guest('off', { status: 'Stopped' }),
      ],
    },
    'GET /api/v1/recipes': { body: [] },
    'GET /api/v1/image': { body: image() },
    'GET /api/v1/backup': { body: backup },
  });
  open('/guests');
  const shown = async (name: string) =>
    [...(await screen.findByRole('link', { name })).closest('tr')!.querySelectorAll('td.font-mono')]
      .map((cell) => [cell.textContent, cell.getAttribute('title')])
      .flat();
  expect(await shown('Web')).toEqual(['192.168.1.104', '192.168.1.104']);
  expect(await shown('Router')).toEqual([
    '192.168.1.1192.168.1.252+1',
    '192.168.1.1\n192.168.1.252\n192.168.10.1',
  ]);
  expect((await shown('Off'))[0]).toBe('—');
});

test("another account's guest offers no console, and its exception and copies are the guest's", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/desk-1': {
      body: guest('desk-1', { owner: 'ana@office.example' }),
    },
    'GET /api/v1/guests/desk-1/snapshots': { body: [] },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/backup/copies': {
      body: [
        {
          id: 'a1b2c3d4',
          time: '2026-11-28T01:40:00Z',
          host: 'office-pc',
          guest: 'desk-1',
          kind: 'lxc',
          run: 'r',
          parts: ['files'],
          bytes: 5e9,
        },
      ],
    },
    'PUT /api/v1/guests/desk-1/backup': { body: {} },
    'POST /api/v1/backup/copies/a1b2c3d4/restore': {
      status: 202,
      body: { guest: 'desk-1-20261128' },
    },
  });
  open('/guests/desk-1');
  expect(await screen.findByText('ana@office.example')).toBeTruthy();
  await userEvent.click(screen.getByRole('tab', { name: 'Backups' }));
  const copies = await screen.findByRole('region', { name: 'Copies in the repository' });
  expect(screen.queryByRole('link', { name: 'Console' })).toBeNull();

  await user.click(screen.getByRole('button', { name: "Guest's exception" }));
  const exception = await screen.findByRole('dialog');
  expect(within(exception).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.type(within(exception).getByLabelText('Copied every'), '6h');
  expect(within(exception).getByRole('button', { name: 'Save' })).toHaveProperty('disabled', false);
  await user.click(within(exception).getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(calls.find((call) => call.path === '/api/v1/guests/desk-1/backup')?.body).toEqual({
      backup: '6h',
    }),
  );

  await user.click(await within(copies).findByRole('button', { name: 'Restore' }));
  const restore = await screen.findByRole('dialog');
  expect(within(restore).getByLabelText('Name')).toHaveProperty('value', 'desk-1-20261128');
  await user.click(within(restore).getByRole('button', { name: 'Restore' }));
  expect(
    await screen.findByText('Restoring the copy as desk-1-20261128 has started.'),
  ).toBeTruthy();
});

test('copies stand twenty at a time, older ones once asked for', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/desk-1': { body: guest('desk-1') },
    'GET /api/v1/guests/desk-1/snapshots': { body: [] },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/backup/copies': {
      body: Array.from({ length: 25 }, (_, at) => ({
        id: `c${String(at).padStart(7, '0')}`,
        time: `2026-11-${String(28 - at).padStart(2, '0')}T01:40:00Z`,
        host: 'office-pc',
        guest: 'desk-1',
        kind: 'lxc',
        run: 'r',
        parts: ['files'],
        bytes: 5e9,
      })),
    },
  });
  open('/guests/desk-1');
  await user.click(await screen.findByRole('tab', { name: 'Backups' }));
  const copies = await screen.findByRole('region', { name: 'Copies in the repository' });
  await within(copies).findByText('c0000000');
  expect(within(copies).getAllByRole('button', { name: 'Restore' })).toHaveLength(20);
  expect(within(copies).queryByText('c0000020')).toBeNull();

  await user.click(within(copies).getByRole('button', { name: 'Older copies' }));
  expect(within(copies).getAllByRole('button', { name: 'Restore' })).toHaveLength(25);
  expect(within(copies).getByText('c0000024')).toBeTruthy();
  expect(within(copies).queryByRole('button', { name: 'Older copies' })).toBeNull();
});

test('an exception keeps snapshots by tier, and a machine on the older form only shows them', async () => {
  const user = userEvent.setup();
  const older = { ...backup, guests: [coverage('desk-1', { snapshots: 'hourly=6' })] };
  let answer: object = { ...backup, guests: [coverage('desk-1')] };
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/desk-1': { body: guest('desk-1') },
    'GET /api/v1/guests/desk-1/snapshots': { body: [] },
    'GET /api/v1/backup': () => ({ body: answer }),
    'GET /api/v1/backup/copies': { body: [] },
    'PUT /api/v1/guests/desk-1/backup': { body: {} },
  });
  open('/guests/desk-1');
  await userEvent.click(await screen.findByRole('tab', { name: 'Backups' }));
  await user.click(await screen.findByRole('button', { name: "Guest's exception" }));
  let dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByLabelText('Snapshots · daily')).toHaveProperty('placeholder', '30');
  await user.type(dialog.getByLabelText('Snapshots · daily'), '7');
  answer = {
    ...backup,
    guests: [
      coverage('desk-1', {
        snapshots: { hourly: 0, daily: 7, weekly: 0, monthly: 0 },
        snapshots_exception: true,
      }),
    ],
  };
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  const sent = () => calls.filter((call) => call.method === 'PUT').map((call) => call.body);
  await waitFor(() =>
    expect(sent().at(-1)).toEqual({
      backup: '',
      snapshots: { hourly: 0, daily: 7, weekly: 0, monthly: 0 },
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByText(/^7 daily/)).toBeTruthy();

  await user.click(await screen.findByRole('button', { name: "Guest's exception" }));
  dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByLabelText('Snapshots · daily')).toHaveProperty('value', '7');
  await user.clear(dialog.getByLabelText('Snapshots · daily'));
  for (const tier of ['hourly', 'weekly', 'monthly'])
    await user.clear(dialog.getByLabelText(`Snapshots · ${tier}`));
  answer = older;
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent().at(-1)).toEqual({ backup: '', snapshots: null }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await screen.findByText(/^6 hourly/)).toBeTruthy();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: "Guest's exception" })).toHaveProperty(
      'disabled',
      true,
    ),
  );
});

const keyed = {
  ...backup,
  rule: {
    ...backup.rule,
    repository: 's3:s3.example/bucket',
    env: ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'],
  },
};

test('a backup rule is changed without its keys, which another place asks for', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/backup': { body: keyed },
    'GET /api/v1/backup/copies': { body: [] },
    'GET /api/v1/backup/disks': { body: [] },
    'PUT /api/v1/backup': { body: { rule: keyed.rule } },
  });
  open('/backups');
  const edit = await screen.findByRole('button', { name: 'Edit rule' });
  await waitFor(() => expect(edit).toHaveProperty('disabled', false));
  await user.click(edit);
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByLabelText('Destination')).toHaveProperty('value', 's3');
  const save = dialog.getByRole('button', { name: 'Save' });
  await user.type(dialog.getByLabelText('Bucket'), '2');
  expect(save).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Bucket'), '{Backspace}');
  expect(save).toHaveProperty('disabled', true);
  fireEvent.change(dialog.getByLabelText('Nightly window from'), { target: { value: '02:00' } });
  await user.click(save);
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      repository: 's3:s3.example/bucket',
      at: '02:00',
      keep: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
      datasets: [],
    }),
  );
});

test('what is copied is added, edited one by one or together, and removed from its list', async () => {
  const user = userEvent.setup();
  const media = { name: 'tank/media', exclude: ['tank/media/tmp'] };
  const work = { name: 'tank/work', interval: '6h' };
  stub({
    ...signedIn('base'),
    'GET /api/v1/backup': {
      body: {
        ...keyed,
        rule: { ...keyed.rule, datasets: [media, work] },
        datasets: [media, work].map((each) => ({ ...each, next_at: '2026-11-30T01:30:00Z' })),
      },
    },
    'GET /api/v1/backup/copies': { body: [] },
    'GET /api/v1/backup/disks': { body: [] },
    'GET /api/v1/datasets': {
      body: [
        ['ponistra'],
        ['tank'],
        ['tank/apps', '/mnt/apps'],
        ['tank/apps/cache', '/mnt/apps/cache'],
        ['tank/media', '/mnt/media'],
        ['tank/media/tmp', '/mnt/media/tmp'],
        ['tank/work', '/mnt/work'],
      ].map(([name, mountpoint]) => ({
        name,
        mountpoint,
        type: 'filesystem',
        used: 1,
        available: 1,
        guests: name === 'ponistra',
      })),
    },
    'PUT /api/v1/backup': { body: { rule: keyed.rule } },
    'PUT /api/v1/guests/web/backup': { body: {} },
    'PUT /api/v1/guests/desk-1/backup': { body: {} },
  });
  open('/backups');
  const copied = within(await screen.findByRole('region', { name: 'What is copied' }));
  const sent = () => calls.filter((call) => call.method === 'PUT');
  const add = copied.getByRole('button', { name: 'Add dataset' });
  await waitFor(() => expect(add).toHaveProperty('disabled', false));

  await user.click(add);
  let dialog = within(await screen.findByRole('dialog'));
  const offered = await dialog.findByRole('option', { name: 'Apps · tank/apps' });
  expect(dialog.queryByRole('option', { name: /ponistra|Media|Work/ })).toBeNull();
  await user.selectOptions(dialog.getByLabelText('Dataset'), offered);
  await user.click(dialog.getByLabelText('cache'));
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(sent().at(-1)?.body).toEqual({
      repository: 's3:s3.example/bucket',
      at: '01:30',
      keep: { hourly: 24, daily: 7, weekly: 4, monthly: 12 },
      datasets: [media, work, { name: 'tank/apps', exclude: ['tank/apps/cache'] }],
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await user.click(copied.getByRole('button', { name: /tank\/work/ }));
  dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.selectOptions(dialog.getByLabelText('Copied every'), '12h');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(sent().at(-1)?.body).toMatchObject({
      datasets: [media, { name: 'tank/work', interval: '12h' }],
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  fireEvent.click(copied.getByRole('link', { name: 'Web' }), { ctrlKey: true });
  fireEvent.click(copied.getByRole('link', { name: 'Desk-1' }));
  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Copied every'), '6h');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(
      sent()
        .slice(-2)
        .map((call) => [call.path, call.body]),
    ).toEqual(['web', 'desk-1'].map((name) => [`/api/v1/guests/${name}/backup`, { backup: '6h' }])),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  fireEvent.contextMenu(copied.getByRole('button', { name: /tank\/media/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Remove dataset' }));
  dialog = within(await screen.findByRole('alertdialog'));
  await user.click(dialog.getByRole('button', { name: 'Remove dataset' }));
  await waitFor(() => expect(sent().at(-1)?.body).toMatchObject({ datasets: [work] }));
});

test('a rule with keys is not changed on a machine that would drop them', async () => {
  stub({
    ...signedIn('base'),
    'GET /api/v1/backup': { body: keyed },
    'GET /api/v1/backup/copies': { body: [] },
    'GET /api/v1/backup/disks': { status: 404, body: { error: 'not found' } },
  });
  open('/backups');
  const edit = await screen.findByRole('button', { name: 'Edit rule' });
  await waitFor(() => expect(edit.title).toBe('Update the machine first.'));
  expect(edit).toHaveProperty('disabled', true);
});

test('a server without Ponistra sets one up in a guest and enrolls in it without a code', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/ponistra': { body: { state: 'not-enrolled' } },
    'GET /api/v1/guests': {
      body: [
        guest('ponistra', {
          recipe: 'ponistra',
          result: 'Ponistra answers on 192.168.1.40; ponistra.office.example must lead there.',
          outputs: { url: 'https://ponistra.office.example/', setup_code: 'K7X2-9QPA' },
        }),
      ],
    },
    'POST /api/v1/ponistra/enroll': {
      status: 409,
      body: { error: 'no administrator yet: open the address and enter the setup code first' },
    },
  });
  open('/system');
  const here = await screen.findByRole('region', { name: 'No Ponistra here' });
  expect(
    (
      await within(here).findByRole('link', { name: 'https://ponistra.office.example/' })
    ).getAttribute('href'),
  ).toBe('https://ponistra.office.example/');
  expect(within(here).getByText('K7X2-9QPA')).toBeTruthy();
  await user.click(within(here).getByRole('button', { name: 'Enroll in Ponistra' }));
  await waitFor(() =>
    expect(calls.find((call) => call.path.endsWith('/v1/ponistra/enroll'))?.body).toEqual({
      guest: 'ponistra',
    }),
  );
  expect(await within(here).findByText(/no administrator yet/)).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('a pool opens to the disks that carry it and its scrub, a disk in no pool stands beside it', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/hardware': {
      body: {
        temperatures: [],
        disks: ['sda', 'sdb'].map((name) => ({
          name,
          size: 4e12,
          model: 'WD Red',
          transport: 'sata',
          rotational: true,
          smart: { passed: true },
        })),
        batteries: [],
        errors: [],
        pools: [
          {
            name: 'tank',
            state: 'ONLINE',
            read_errors: 0,
            write_errors: 0,
            checksum_errors: 0,
            scrub: null,
            scrub_every: '',
            disks: ['sda'],
          },
        ],
      },
    },
    'GET /api/v1/pools': {
      body: [
        {
          name: 'tank',
          health: 'ONLINE',
          size: 4e12,
          allocated: 1e12,
          free: 3e12,
          capacity: 25,
          fragmentation: 3,
        },
      ],
    },
    'PUT /api/v1/pools/tank': { body: {} },
    'POST /api/v1/pools/tank/scrub': { status: 202, body: {} },
  });
  open('/storage');
  const pool = await screen.findByRole('button', { name: 'Tank' });
  expect(screen.getByText('1,000.00')).toBeTruthy();
  expect(screen.getByText('sdb')).toBeTruthy();
  expect(screen.queryByText('sda')).toBeNull();
  await user.click(pool);
  expect(screen.getByText('sda')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Scrub every'), 'quarterly');
  const disks = within(screen.getByRole('region', { name: 'Disks' }));
  await user.click(disks.getByRole('button', { name: 'Scrub now' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method !== 'GET').map((call) => call.body)).toEqual([
      { scrub_every: 'quarterly' },
      undefined,
    ]),
  );
});

test("a pool near full says when on its row and opens to how it fills; an older agent's says to update", async () => {
  const user = userEvent.setup();
  const storage = (fullAt?: string | null) => {
    stub({
      ...signedIn('base'),
      'GET /api/v1/hardware': { body: { temperatures: [], disks: [], batteries: [], errors: [] } },
      'GET /api/v1/pools': {
        body: [
          {
            name: 'tank',
            health: 'ONLINE',
            size: 4e12,
            allocated: 3e12,
            free: 1e12,
            capacity: 75,
            fragmentation: 3,
            ...(fullAt === undefined ? {} : { full_at: fullAt }),
          },
        ],
      },
      'GET /api/v1/pools/history': {
        body: [
          {
            name: 'tank',
            points: [
              { at: '2026-12-01T00:00:00Z', allocated: 2.8e12, size: 4e12 },
              { at: '2026-12-14T00:00:00Z', allocated: 3e12, size: 4e12 },
            ],
          },
        ],
      },
    });
    open('/storage');
  };
  const soon = new Date(Date.now() + 10 * 86_400_000).toISOString();
  storage(soon);
  const pool = await screen.findByRole('button', { name: 'Tank' });
  expect(screen.getByRole('img', { name: /full around/ })).toBeTruthy();
  await user.click(pool);
  expect(screen.getByText('Filling')).toBeTruthy();
  expect(screen.queryByText(/how they fill/)).toBeNull();
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/pools/history')).toBe(true),
  );
  cleanup();

  storage(null);
  await user.click(await screen.findByRole('button', { name: 'Tank' }));
  expect(screen.getByText('not filling')).toBeTruthy();
  expect(screen.queryByText(/^full around/)).toBeNull();
  cleanup();

  storage();
  await user.click(await screen.findByRole('button', { name: 'Tank' }));
  expect(screen.getByText(/Update Ponistra OS.*how they fill/).getAttribute('role')).toBe('alert');
  expect(screen.queryByText('Filling')).toBeNull();
});

test("a pool's missing disk is replaced by a free one large enough, and the pool's resilver follows", async () => {
  const user = userEvent.setup();
  const disk = (name: string, size: number) => ({
    name,
    size,
    model: 'WD Red',
    transport: 'sata',
    rotational: true,
    smart: { passed: true },
  });
  const device = (name: string, state: string, of?: string) => ({
    name,
    guid: name,
    state,
    class: 'data',
    vdev: 'mirror-0',
    ...(of ? { disk: of } : {}),
    read_errors: 0,
    write_errors: 0,
    checksum_errors: 0,
  });
  const tank = (resilver: unknown) => ({
    name: 'tank',
    state: 'DEGRADED',
    read_errors: 0,
    write_errors: 0,
    checksum_errors: 0,
    scrub: null,
    resilver,
    scrub_every: '',
    disks: ['sda'],
    devices: [device('ata-WD-A', 'ONLINE', 'sda'), device('1234567890', 'UNAVAIL')],
  });
  let resilver: unknown = null;
  stub({
    ...signedIn('base'),
    'GET /api/v1/hardware': {
      body: {
        temperatures: [],
        disks: [disk('sda', 4e12), disk('sdb', 2e12), disk('sdc', 4e12)],
        batteries: [],
        errors: [],
        pools: [tank(null)],
      },
    },
    'GET /api/v1/pools': {
      body: [
        {
          name: 'tank',
          health: 'DEGRADED',
          size: 4e12,
          allocated: 1e12,
          free: 3e12,
          capacity: 25,
          fragmentation: 3,
          full_at: null,
        },
      ],
    },
    'GET /api/v1/pools/tank': () => ({ body: tank(resilver) }),
    'GET /api/v1/pools/history': { body: [] },
    'POST /api/v1/pools/tank/replace': () => {
      resilver = {
        state: 'scanning',
        started_at: '2026-12-14T11:00:00Z',
        ended_at: null,
        examined: 0,
        to_examine: 1e12,
        issued: 2.5e11,
        errors: 0,
      };
      return { status: 202, body: tank(resilver) };
    },
  });
  open('/storage');
  await user.click(await screen.findByRole('button', { name: 'Tank' }));
  expect(await screen.findByText('1234567890')).toBeTruthy();
  expect(screen.getByRole('img', { name: /^Unavailable/ })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Replace disk' }));
  const dialog = await screen.findByRole('dialog');
  const choice = within(dialog).getByLabelText('New disk') as HTMLSelectElement;
  expect(choice.value).toBe('sdb');
  await user.selectOptions(choice, 'sdc');
  await user.click(within(dialog).getByLabelText('Erase everything on the new disk'));
  await user.click(within(dialog).getByRole('button', { name: 'Replace disk' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      device: '1234567890',
      disk: 'sdc',
      wipe: true,
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const progress = await screen.findByRole('meter', { name: 'Resilver' });
  expect(progress.getAttribute('aria-valuenow')).toBe('25');
  const disks = within(screen.getByRole('region', { name: 'Disks' }));
  expect(disks.getByRole('button', { name: 'Scrub now' })).toHaveProperty('disabled', true);
});

test("Ponistra's accounts sign in through Ponistra, a local account stays for when it is away", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/session': {
      status: 401,
      body: { error: 'not signed in', ponistra: 'https://ponistra.example/' },
    },
  });
  const router = open('/system?sign_in_error=refused');
  const ponistra = await screen.findByRole('link', { name: 'Sign in with Ponistra' });
  expect(ponistra.getAttribute('href')).toMatch(/^\/api\/session\/ponistra\?next=/);
  expect(screen.getByRole('alert').textContent).toBe(
    'Ponistra did not let this account sign in to this machine.',
  );
  await waitFor(() => expect(router.state.location.search).toBe(''));
  expect(screen.queryByLabelText('Account')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Sign in with a local account' }));
  expect(screen.getByLabelText('Account')).toBeTruthy();
});

test('a session through Ponistra that ends goes back through Ponistra without asking', async () => {
  const assign = vi.spyOn(browser, 'assign').mockImplementation(() => {});
  let expired = false;
  stub({
    ...signedIn('base'),
    'GET /api/session': { body: { name: 'ana@example.com', via: 'ponistra' } },
    'GET /api/v1/tasks': () =>
      expired ? { status: 401, body: { error: 'expired' } } : { body: [] },
  });
  const router = open('/');
  expect(await screen.findByText('ana@example.com · Ponistra')).toBeTruthy();
  expired = true;
  await router.navigate('/system');
  await waitFor(() => expect(assign).toHaveBeenCalled());
  expect(assign.mock.calls[0][0]).toMatch(/^\/api\/session\/ponistra\?next=/);
  assign.mockRestore();
});

test('a claimed Ponistra guest offers only its one enrolment, without the spent code', async () => {
  stub({
    ...signedIn('base'),
    'GET /api/v1/ponistra': { body: { state: 'not-enrolled' } },
    'GET /api/v1/guests': {
      body: [
        guest('ponistra', {
          recipe: 'ponistra',
          outputs: { url: 'https://ponistra.office.example/' },
        }),
      ],
    },
  });
  open('/system');
  const here = await screen.findByRole('region', { name: 'No Ponistra here' });
  expect(await within(here).findByRole('button', { name: 'Enroll in Ponistra' })).toBeTruthy();
  expect(within(here).queryByRole('link', { name: 'https://ponistra.office.example/' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Enroll in Ponistra' })).toHaveLength(1);
});

test('a disk whose SMART cannot be read shows a dash, and temperatures are whole degrees', async () => {
  const unread = 'smartctl: /dev/sda: Unknown USB bridge [0x0930:0x6544 (0x001)]';
  stub({
    ...signedIn('desktop'),
    'GET /api/v1/hardware': {
      body: {
        temperatures: [{ sensor: 'coretemp', label: 'Core 0', celsius: 32.85, critical: 84.85 }],
        disks: [
          {
            name: 'sda',
            size: 32e9,
            model: 'TransMemory',
            transport: 'usb',
            rotational: false,
            smart: { passed: null, error: unread },
          },
        ],
        batteries: [],
        errors: [],
      },
    },
  });
  open('/storage');
  expect(await screen.findByRole('img', { name: unread })).toBeTruthy();
  expect(screen.queryByText(unread)).toBeNull();
  cleanup();
  open('/system');
  expect(await screen.findAllByText('33 °C')).toHaveLength(2);
  expect(screen.getByText('85 °C')).toBeTruthy();
});

test("a recipe's folder of this machine follows the guest's name, and emptied leaves the disk out", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [] },
    'GET /api/v1/isos': { body: [] },
    'GET /api/v1/guest-networks': { body: [] },
    'GET /api/v1/recipes': {
      body: [
        {
          ...recipe('docker', 'apps', 'Docker'),
          inputs: [
            {
              name: 'folder',
              title: 'Folder of this machine',
              type: 'path',
              default: '/mnt/apps/{guest}',
            },
          ],
        },
      ],
    },
    'POST /api/v1/guests': { status: 202, body: {} },
  });
  open('/guests');
  const create = async (folder?: string) => {
    await user.click(await screen.findByRole('button', { name: 'New guest' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: /Docker/ }));
    const field = dialog.getByLabelText<HTMLInputElement>('Folder of this machine');
    expect(field.value).toBe('/mnt/apps/');
    await user.type(dialog.getByLabelText('Name'), 'web');
    expect(field.value).toBe('/mnt/apps/web');
    if (folder !== undefined) {
      await user.clear(field);
      if (folder) await user.type(field, folder);
    }
    await user.click(dialog.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    return calls.filter((call) => call.method === 'POST').at(-1)?.body;
  };
  expect(await create()).toEqual({
    name: 'web',
    recipe: 'docker',
    inputs: { folder: '/mnt/apps/web' },
  });
  expect(await create('')).toEqual({ name: 'web', recipe: 'docker', inputs: { folder: '' } });
  expect(await create('/mnt/data/web')).toEqual({
    name: 'web',
    recipe: 'docker',
    inputs: { folder: '/mnt/data/web' },
  });
});

test('a recipe on the LAN goes to the first network of a machine with no br0', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [] },
    'GET /api/v1/isos': { body: [] },
    'GET /api/v1/network': {
      body: {
        config: {
          uplink: '',
          bridge: false,
          address: { mode: 'dhcp' },
          vlans: [],
          guest_ports: [],
        },
        links: [],
      },
    },
    'GET /api/v1/guest-networks': {
      body: [
        { name: 'incusbr0', type: 'bridge', managed: true },
        { name: 'enx00e04c', type: 'physical', managed: false },
      ],
    },
    'GET /api/v1/recipes': {
      body: [
        {
          id: 'ponistra',
          title: 'Ponistra',
          description: 'Ponistra for the whole organisation on this machine.',
          group: 'services',
          kind: 'lxc',
          class: 'production',
          resources: { cpu: { cores: 2 }, memory: { limit: 4e9 } },
          disk: '40GiB',
          volumes: [
            { name: 'containerd', path: '/var/lib/containerd', size: '120GiB' },
            { name: 'docker', path: '/var/lib/docker', size: '60GiB' },
          ],
          inputs: null,
          network: 'lan',
        },
      ],
    },
    'POST /api/v1/guests': { status: 202, body: {} },
  });
  open('/guests');
  await user.click(await screen.findByRole('button', { name: 'New guest' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: /Ponistra/ }));
  expect(
    within(dialog).getByText('/var/lib/containerd 120GiB · /var/lib/docker 60GiB'),
  ).toBeTruthy();
  const network = within(dialog).getByLabelText<HTMLSelectElement>('Network');
  await waitFor(() => expect(network.value).toBe('incusbr0'));
  expect(within(network).queryByRole('option', { name: /br0\)$/ })).toBeNull();
  expect(within(dialog).queryByText(/whole organisation/)).toBeNull();
  await user.type(within(dialog).getByLabelText('Name'), 'ponistra');
  const cpu = within(within(dialog).getByRole('group', { name: 'Processor' }));
  expect(cpu.getByLabelText<HTMLInputElement>('Cores').value).toBe('2');
  await user.clear(cpu.getByLabelText('Cores'));
  await user.type(cpu.getByLabelText('Cores'), '3');
  const memory = within(within(dialog).getByRole('group', { name: 'Memory (GB)' }));
  expect(memory.getByLabelText<HTMLInputElement>('Cap').value).toBe('4');
  await user.type(memory.getByLabelText('Guarantee'), '1');
  await user.click(within(dialog).getByRole('button', { name: 'Create' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.method === 'POST' && call.path === '/api/v1/guests')?.body,
    ).toEqual({
      name: 'ponistra',
      recipe: 'ponistra',
      resources: { cpu: { cores: 3 }, memory: { guarantee: 1e9 } },
      network: 'incusbr0',
    }),
  );
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600e3).toISOString();

test('the copies kept here show their age and source, start by hand and say why one cannot', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': {
      body: [guest('web'), guest('db'), guest('files', { title: 'Archive', status: 'Stopped' })],
    },
    'GET /api/v1/recipes': { body: [] },
    'GET /api/v1/image': { body: image() },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/transfer/standby': {
      body: [
        {
          guest: 'web',
          target: 'pair-b',
          interval: '1h',
          start: 'manual',
          copy: 'ran',
          held: 'the copy has run on pair-b',
        },
      ],
    },
    'GET /api/v1/transfer/copies': {
      body: [
        {
          guest: 'files',
          source: 'pair-b',
          at: hoursAgo(3),
          start: 'auto',
          running: false,
          source_answers: false,
        },
        {
          guest: 'mail',
          source: 'pair-b',
          at: hoursAgo(1),
          start: 'manual',
          running: false,
          source_answers: true,
          refused: 'the source still answers',
        },
      ],
    },
    'POST /api/v1/transfer/copies/files/start': { body: {} },
  });
  open('/guests');
  const copies = within(
    await screen.findByRole('region', { name: 'Standby copies on this machine' }),
  );
  const files = within(copies.getByText('Archive').closest('tr')!);
  expect(files.getByText('3 hours ago')).toBeTruthy();
  expect(files.getByText('pair-b')).toBeTruthy();
  expect(files.getByText('Automatic')).toBeTruthy();
  expect(files.getByRole('img', { name: /^Silent/ })).toBeTruthy();
  const mail = within(copies.getByText('Mail').closest('tr')!);
  expect(mail.getByRole('button', { name: 'Start standby' })).toHaveProperty('disabled', true);
  expect(mail.getAllByText('the source still answers').length).toBeGreaterThan(0);
  expect(await screen.findByRole('img', { name: 'Held: the copy has run on pair-b' })).toBeTruthy();

  await user.click(files.getByRole('button', { name: 'Start standby' }));
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/transfer/copies/files/start')).toBe(true),
  );
});

test("a guest's standby is set with how its copy starts and keeps the networks it had", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/web': { body: guest('web') },
    'GET /api/v1/guests/web/snapshots': { body: [] },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/transfer/standby': {
      body: [
        {
          guest: 'web',
          target: 'pair-b',
          interval: '1h',
          start: 'manual',
          networks: { eth0: { network: 'lan' } },
          last_ok: hoursAgo(2),
          copy: 'stopped',
        },
      ],
    },
    'GET /api/v1/transfer/targets': {
      body: [
        { name: 'pair-b', addresses: ['10.0.0.2'], joined_at: hoursAgo(100) },
        { name: 'pair-c', addresses: ['10.0.0.3'], joined_at: hoursAgo(100) },
      ],
    },
    'PUT /api/v1/transfer/standby/web': { body: {} },
  });
  open('/guests/web');
  await userEvent.click(await screen.findByRole('tab', { name: 'Backups' }));
  const section = within(await screen.findByRole('region', { name: 'Standby' }));
  expect(await section.findByText('2 hours ago')).toBeTruthy();
  expect(section.getByText('Manual')).toBeTruthy();
  await user.click(section.getByRole('button', { name: 'Set standby' }));
  const dialog = within(await screen.findByRole('dialog'));
  // An agent before the return's setting gives none and is told to update.
  expect(dialog.getByLabelText('Return')).toHaveProperty('disabled', true);
  expect(
    dialog.getByText(
      'Update Ponistra OS on this computer to choose how the guest returns from its copy.',
    ),
  ).toBeTruthy();
  await user.selectOptions(dialog.getByLabelText('Start'), 'auto');
  await user.selectOptions(dialog.getByLabelText('Start'), 'manual');
  expect(dialog.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.selectOptions(dialog.getByLabelText('Start'), 'auto');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      target: 'pair-b',
      interval: '1h',
      start: 'auto',
      networks: { eth0: { network: 'lan' } },
    }),
  );
});

test("a guest's return from its copy is set beside its start, empty being automatic", async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/web': { body: guest('web') },
    'GET /api/v1/guests/web/snapshots': { body: [] },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/transfer/standby': {
      body: [{ guest: 'web', target: 'pair-b', interval: '1h', start: 'auto', return: '' }],
    },
    'GET /api/v1/transfer/targets': {
      body: [{ name: 'pair-b', addresses: ['10.0.0.2'], joined_at: hoursAgo(100) }],
    },
    'PUT /api/v1/transfer/standby/web': { body: {} },
  });
  open('/guests/web');
  await userEvent.click(await screen.findByRole('tab', { name: 'Backups' }));
  const section = within(await screen.findByRole('region', { name: 'Standby' }));
  expect(await section.findAllByText('Automatic')).toHaveLength(2);
  await user.click(section.getByRole('button', { name: 'Set standby' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByLabelText('Return')).toHaveProperty('value', 'auto');
  expect(dialog.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  await user.selectOptions(dialog.getByLabelText('Return'), 'manual');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
      target: 'pair-b',
      interval: '1h',
      start: 'auto',
      return: 'manual',
    }),
  );
});

test('a machine keeping copies is added by its token and removed once no standby is on it', async () => {
  const user = userEvent.setup();
  const kept = [
    { name: 'pair-b', addresses: ['10.0.0.2'], joined_at: hoursAgo(100) },
    { name: 'pair-c', addresses: ['10.0.0.3'], joined_at: hoursAgo(100) },
  ];
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [guest('web', { title: 'Shop' })] },
    'GET /api/v1/recipes': { body: [] },
    'GET /api/v1/image': { body: image() },
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/transfer/copies': { body: [] },
    'GET /api/v1/transfer/standby': {
      body: [{ guest: 'web', target: 'pair-b', interval: '1h', start: 'manual' }],
    },
    'GET /api/v1/transfer/targets': { body: kept },
    'POST /api/v1/transfer/targets': { body: kept[0] },
    'DELETE /api/v1/transfer/targets/pair-c': {
      body: { trust_left: 'ponistra-standby-office-pc' },
    },
  });
  open('/guests');
  const section = within(
    await screen.findByRole('region', { name: 'Machines keeping standby copies' }),
  );
  const used = within((await section.findByText('pair-b')).closest('tr')!);
  expect(used.getByText('Shop')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Actions' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Send guests' }));
  const sending = within(await screen.findByRole('dialog'));
  expect(sending.getByRole('checkbox', { name: /^Shop/ })).toBeTruthy();
  await user.click(sending.getByRole('button', { name: 'Cancel' }));
  expect(used.getByRole('button', { name: 'Remove machine' })).toHaveProperty('disabled', true);

  await user.click(section.getByRole('button', { name: 'Join a standby machine' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('button', { name: 'Add' })).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Token from the receiving machine'), ' secret ');
  await user.click(dialog.getByRole('button', { name: 'Add' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ token: 'secret' }),
  );

  const free = within(section.getByText('pair-c').closest('tr')!);
  await user.click(free.getByRole('button', { name: 'Remove machine' }));
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove machine' }),
  );
  expect(
    await section.findByText('It did not answer and still trusts ponistra-standby-office-pc'),
  ).toBeTruthy();
});

test('through Ponistra a standby is set on a server it offers, joined without a token', async () => {
  const user = userEvent.setup();
  const sent: unknown[] = [];
  const api: MachineApi = {
    base: '/api/computers/1/agent',
    throughPonistra: true,
    get: async <T,>(path: string) =>
      (path === '/v1/transfer/targets'
        ? [{ name: 'pair-b', addresses: [], joined_at: hoursAgo(1) }]
        : path === '/v1/guests/web'
          ? guest('web', { title: 'Shop' })
          : []) as T,
    send: async <T,>(method: string, path: string, body?: unknown) => {
      sent.push([method, path, body]);
      return {} as T;
    },
    upload: () => Promise.reject(new Error('unused')),
    targets: {
      offered: async () => [
        { id: 'b', name: 'pair-b', title: 'Pair B' },
        { id: 'c', name: 'dev', title: 'Dev' },
      ],
      join: async (computer) => {
        sent.push(['join', computer]);
        return { name: 'dev', addresses: ['10.0.0.3'], joined_at: hoursAgo(0) };
      },
    },
  };
  render(
    <I18nProvider unchosen="en">
      <QueryClientProvider client={newMachineQueryClient()}>
        <MachineContext.Provider value={api}>
          <GuestStandby guest="web" />
        </MachineContext.Provider>
      </QueryClientProvider>
    </I18nProvider>,
  );
  await user.click(await screen.findByRole('button', { name: 'Set standby' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Set standby · Shop' }));
  const select = dialog.getByLabelText('Machine keeping the copy') as HTMLSelectElement;
  await waitFor(() =>
    expect([...select.options].map((option) => option.value)).toEqual(['pair-b', 'dev']),
  );
  await user.selectOptions(select, 'dev');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(sent).toEqual([
      ['join', 'c'],
      [
        'PUT',
        '/v1/transfer/standby/web',
        { target: 'dev', interval: '1h', start: 'manual', return: 'auto' },
      ],
    ]),
  );
});

test('a machine keeping copies stands by the title of the server Ponistra links, without its addresses', async () => {
  const api: MachineApi = {
    base: '/api/computers/1/agent',
    throughPonistra: true,
    get: async <T,>(path: string) =>
      (path === '/v1/transfer/targets'
        ? [
            { name: 'pair-b', addresses: ['10.0.0.2', '192.168.30.1'], joined_at: hoursAgo(1) },
            { name: 'lone', addresses: ['10.0.0.9'], joined_at: hoursAgo(1) },
          ]
        : []) as T,
    send: async <T,>() => ({}) as T,
    upload: () => Promise.reject(new Error('unused')),
    targets: {
      offered: async () => [{ id: 'b', name: 'pair-b', title: 'Pair B' }],
      join: () => Promise.reject(new Error('unused')),
    },
  };
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <I18nProvider unchosen="en">
            <QueryClientProvider client={newMachineQueryClient()}>
              <MachineContext.Provider value={api}>
                <StandbyTargets />
              </MachineContext.Provider>
            </QueryClientProvider>
          </I18nProvider>
        ),
      },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  const link = await screen.findByRole('link', { name: 'Pair B' });
  expect(link.getAttribute('href')).toBe('/computers/b');
  expect(screen.getByText('lone')).toBeTruthy();
  expect(screen.queryByText(/10\.0\.0\./)).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Addresses' })).toBeNull();
});

test("a server's data stands under its standard names, each opened to the datasets that carry it", async () => {
  const user = userEvent.setup();
  const dataset = (name: string, mountpoint: string, replication: object | null = null) => ({
    name,
    type: 'filesystem',
    mountpoint,
    used: 1e9,
    available: 2e9,
    replication,
  });
  const failed = { target: 'nas:photos', last: { at: '2026-11-29T01:40:00Z', error: 'no route' } };
  stub({
    ...signedIn('base'),
    'GET /api/v1/backup': { body: backup },
    'GET /api/v1/backup/copies': { body: [] },
    'GET /api/v1/datasets': {
      body: [
        dataset('fast/apps', '/mnt/apps'),
        dataset('media/photos', '/mnt/personal/photos', failed),
      ],
    },
  });
  open('/storage');
  const data = within(await screen.findByRole('region', { name: 'Data' }));
  expect((await data.findByRole('meter', { name: 'Apps' })).getAttribute('aria-valuenow')).toBe(
    '33',
  );
  expect(data.queryByText('fast/apps')).toBeNull();
  expect(data.getByRole('img', { name: 'Failed: no route' })).toBeTruthy();
  expect(data.queryByText('Personal/photos')).toBeNull();
  await user.click(data.getByRole('button', { name: 'Personal' }));
  expect(data.getByText('Personal/photos')).toBeTruthy();
  expect(data.getByRole('meter', { name: 'media/photos' })).toBeTruthy();
});

test('a server restarts once asked, by name; a refusal or an older image is no restart', async () => {
  const user = userEvent.setup();
  const restart = async (answer: { status: number; body: object }) => {
    cleanup();
    stub({ ...signedIn('base'), 'POST /api/v1/machine/restart': answer });
    open('/system');
    await user.click(await menuItem('Restart server'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Restart server: office-pc' });
    await user.click(within(dialog).getByRole('button', { name: 'Restart' }));
  };
  await restart({ status: 409, body: { error: 'a backup is running' } });
  await screen.findByText('a backup is running');
  await restart({ status: 404, body: {} });
  await screen.findByText(/has no restart/);
  expect(screen.queryByText('The server is restarting.')).toBeNull();
  await restart({ status: 202, body: {} });
  await screen.findByText('The server is restarting.');

  cleanup();
  stub(signedIn('desktop'));
  open('/system');
  await menuItem('Change hostname');
  expect(screen.queryByRole('menuitem', { name: 'Restart server' })).toBeNull();
});

test("a guest's settings send only what changed, and a running VM's restart where the agent says it must", async () => {
  const vm = guest('mail', {
    kind: 'vm',
    recipe: 'debian',
    resources: {
      cpu: { cores: 2, guarantee: 2 },
      memory: { guarantee: 4 * 2 ** 30, limit: 4 * 2 ** 30, hotplug: 0 },
    },
    description: 'Imported notes',
    group: 'apps',
  });
  const db = guest('db', {
    status: 'Stopped',
    resources: {
      cpu: { cores: 4, set: '0-3', guarantee: 1, cap: 2 },
      memory: { guarantee: 2e9, limit: 8e9 },
    },
  });
  let unattended = false;
  let tries = 0;
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [vm, db] },
    'GET /api/v1/guests/mail': { body: vm },
    'GET /api/v1/guests/db': { body: db },
    'GET /api/v1/recipes': { body: [recipe('debian', 'services', 'Debian')] },
    'GET /api/v1/tasks': { body: [] },
    'GET /api/v1/guests/mail/updates': () => ({ body: { unattended } }),
    'PUT /api/v1/guests/mail/updates': () => {
      unattended = true;
      return { body: { unattended } };
    },
    'GET /api/v1/guests/db/updates': { body: { unattended: true } },
    'PUT /api/v1/guests/mail': () =>
      ++tries === 1
        ? { status: 409, body: { error: 'mail must restart to grow beyond its hotplug' } }
        : { body: vm },
    'PUT /api/v1/guests/db': { body: db },
    'POST /api/v1/guests/db/start': { body: {} },
  });
  const router = open('/guests');
  const user = userEvent.setup();
  const apps = within(await screen.findByRole('rowgroup', { name: 'Apps' }));
  expect(apps.getByRole('img', { name: 'Virtual machine' })).toBeTruthy();
  expect(apps.getByText('Debian')).toBeTruthy();
  expect(screen.queryByText(/Imported notes/)).toBeNull();
  expect(apps.queryByRole('button', { name: 'Start' })).toBeNull();
  expect(apps.getByRole('button', { name: 'Stop' })).toBeTruthy();
  const other = within(screen.getByRole('rowgroup', { name: 'Other' }));
  expect(other.queryByRole('button', { name: 'Stop' })).toBeNull();
  await user.click(other.getByRole('button', { name: 'Start' }));
  expect(calls).toContainEqual({ method: 'POST', path: '/api/v1/guests/db/start', body: {} });

  await router.navigate('/guests/mail');
  expect(await screen.findByText('Imported notes')).toBeTruthy();
  expect(screen.getByText('2 cores · guarantee 2')).toBeTruthy();
  await user.click(await screen.findByRole('button', { name: 'Turn on' }));
  expect(await screen.findByRole('button', { name: 'Turn off' })).toBeTruthy();

  await user.click(await menuItem('Settings'));
  let dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  await user.selectOptions(dialog.getByLabelText('Group'), '');
  const memory = within(dialog.getByRole('group', { name: 'Memory (GB)' }));
  const limit = memory.getByLabelText<HTMLInputElement>('Cap');
  expect(limit.value).toBe('4.29');
  expect(memory.queryByLabelText('Guarantee')).toBeNull();
  await user.clear(limit);
  await user.type(limit, '8');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  expect(await dialog.findByText('mail must restart to grow beyond its hotplug')).toBeTruthy();
  expect(calls).toContainEqual({
    method: 'PUT',
    path: '/api/v1/guests/mail',
    body: { resources: { memory: { limit: 8e9 } }, group: '' },
  });
  await user.click(dialog.getByRole('button', { name: 'Save and restart' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls).toContainEqual({
    method: 'PUT',
    path: '/api/v1/guests/mail',
    body: { resources: { memory: { limit: 8e9 } }, group: '', restart: true },
  });

  await router.navigate('/guests/db');
  expect(await screen.findByText('4 cores (0-3) · guarantee 1 · cap 2')).toBeTruthy();
  await user.click(await menuItem('Settings'));
  dialog = within(await screen.findByRole('dialog'));
  const cpu = within(dialog.getByRole('group', { name: 'Processor' }));
  const pinned = cpu.getByLabelText<HTMLInputElement>('Pinned cores');
  expect(pinned.value).toBe('0-3');
  expect(cpu.getByLabelText<HTMLInputElement>('Cores').disabled).toBe(true);
  expect(cpu.getByLabelText<HTMLInputElement>('Cap').value).toBe('2');
  expect(
    within(dialog.getByRole('group', { name: 'Memory (GB)' })).getByLabelText<HTMLInputElement>(
      'Guarantee',
    ).value,
  ).toBe('2');
  await user.clear(pinned);
  await user.clear(cpu.getByLabelText('Cap'));
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls).toContainEqual({
    method: 'PUT',
    path: '/api/v1/guests/db',
    body: { resources: { cpu: { cores: 4, cap: 0 } } },
  });
});

test("a guest's root and volumes show what they hold, and each changes size in whole GB; an older agent says to update", async () => {
  const dida = guest('dida', {
    status: 'Stopped',
    disks: [
      { device: 'root', path: '/', size: 20e9, used: 9.1e9, snapshots: 5.4e9 },
      {
        device: 'store-containerd',
        path: '/var/lib/containerd',
        volume: 'dida-containerd',
        size: 60 * 2 ** 30,
        used: 1.2e9,
      },
    ],
  });
  const old = guest('old', { status: 'Stopped' });
  let tries = 0;
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests/dida': { body: dida },
    'GET /api/v1/guests/old': { body: old },
    'GET /api/v1/tasks': { body: [] },
    'PUT /api/v1/guests/dida': () =>
      ++tries === 1
        ? { status: 409, body: { error: 'root holds more in its snapshots: delete some first' } }
        : { body: dida },
  });
  const router = open('/guests/dida');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('tab', { name: 'Storage' }));
  const part = within(await screen.findByRole('region', { name: 'Storage' }));
  const [, root, volume] = part.getAllByRole('row');
  expect(within(root).getByText('/')).toBeTruthy();
  expect(within(root).getByText('5.40')).toBeTruthy();
  expect(within(volume).getByText('dida-containerd')).toBeTruthy();
  expect(within(volume).getByText('64.42')).toBeTruthy();

  await user.click(within(volume).getByRole('button', { name: 'Change size' }));
  let dialog = within(await screen.findByRole('dialog'));
  const size = dialog.getByLabelText<HTMLInputElement>('Size (GB)');
  expect(size.value).toBe('65');
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  await user.clear(size);
  await user.type(size, '80');
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  expect(
    await dialog.findByText('root holds more in its snapshots: delete some first'),
  ).toBeTruthy();
  expect(calls).toContainEqual({
    method: 'PUT',
    path: '/api/v1/guests/dida',
    body: { disks: [{ device: 'store-containerd', size: 80e9 }] },
  });
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await user.click(within(root).getByRole('button', { name: 'Change size' }));
  dialog = within(await screen.findByRole('dialog'));
  await user.clear(dialog.getByLabelText('Size (GB)'));
  await user.type(dialog.getByLabelText('Size (GB)'), '9');
  expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));

  await router.navigate('/guests/old?tab=storage');
  expect(
    await screen.findByText(
      'Update Ponistra OS on this computer to see and change the disks of its guests.',
    ),
  ).toBeTruthy();
});

test("an older agent's guests stay listed, and where their resources would be it says to update", async () => {
  const old = guest('web', { resources: undefined, memory: 2e9 });
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': { body: [old] },
    'GET /api/v1/guests/web': { body: old },
    'GET /api/v1/recipes': { body: [] },
    'GET /api/v1/tasks': { body: [] },
    'GET /api/v1/guests/web/updates': { body: { unattended: true } },
    'PUT /api/v1/guests/web': { body: old },
  });
  const router = open('/guests');
  const user = userEvent.setup();
  const outdated =
    'Update Ponistra OS on this computer to see and set the processors and memory of its guests.';
  expect(await screen.findByRole('link', { name: 'Web' })).toBeTruthy();
  expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toContain(outdated);
  expect(screen.getByText('2.00')).toBeTruthy();

  await router.navigate('/guests/web');
  await user.click(await menuItem('Settings'));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByRole('alert').textContent).toBe(outdated);
  expect(dialog.queryByLabelText('Cores')).toBeNull();
  await user.click(dialog.getByLabelText('Starts with the machine'));
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls).toContainEqual({
    method: 'PUT',
    path: '/api/v1/guests/web',
    body: { autostart: false },
  });
});

test('an alert of a guest without its own updates turns them on; an older image offers nothing', async () => {
  const alert = (subject: string) => ({
    id: `guest-updates:${subject}`,
    kind: 'guest-updates',
    subject,
    severity: 'warning',
    text: `Guest ${subject} does not install its security updates itself`,
    raised_at: '2026-12-08T09:00:00Z',
  });
  stub({
    ...signedIn('base'),
    'GET /api/v1/alerts': { body: [alert('web'), alert('old')] },
    'GET /api/v1/tasks': { body: [] },
    'GET /api/v1/guests/web/updates': { body: { unattended: false } },
    'PUT /api/v1/guests/web/updates': {
      status: 409,
      body: { error: 'no package archive answers' },
    },
  });
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Turn on' }));
  expect(await screen.findByText('no package archive answers')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Turn on' })).toHaveLength(1);
});

test('a fault leads to the page it is settled on and stands above it with what can be done', async () => {
  const alert = (kind: string, subject: string, text: string) => ({
    id: subject ? `${kind}:${subject}` : kind,
    kind,
    subject,
    severity: 'warning',
    text,
    raised_at: '2026-12-08T09:00:00Z',
  });
  const faults = {
    ...signedIn('base'),
    'GET /api/v1/alerts': {
      body: [
        alert('guest-updates', 'web', 'Guest web waits for a restart to finish its updates'),
        alert('backup', '', 'No backup rule: web not copied off the machine'),
        alert('update', '', 'A restart applies 1.0.5'),
        alert('guest-snapshots', 'dida', 'Snapshots of guest dida hold 12.4 GB of its root'),
      ],
    },
    'GET /api/v1/tasks': { body: [] },
    'GET /api/v1/backup': { body: { rule: null, running: false } },
    'GET /api/v1/guests/web/updates': {
      body: { unattended: true, restart_since: '2026-12-07T09:00:00Z' },
    },
    'POST /api/v1/guests/web/restart': { status: 202, body: {} },
  };
  stub(faults);
  open();
  const user = userEvent.setup();
  const all = within(await screen.findByRole('region', { name: 'Alerts' }));
  const href = (name: RegExp) => all.getByRole('link', { name }).getAttribute('href');
  expect(href(/^Guest web waits/)).toBe('/guests/web?tab=details');
  expect(href(/^No backup rule/)).toBe('/backups');
  expect(href(/^A restart applies/)).toBe('/system');
  expect(href(/^Snapshots of guest dida/)).toBe('/guests/dida?tab=storage');
  expect((await all.findByRole('link', { name: 'Set up backups' })).getAttribute('href')).toBe(
    '/backups?backup=',
  );
  await user.click(await menuItem('Restart'));
  await waitFor(() =>
    expect(calls).toContainEqual({ method: 'POST', path: '/api/v1/guests/web/restart', body: {} }),
  );

  cleanup();
  stub(faults);
  open('/system');
  const placed = within(await screen.findByRole('region', { name: 'Alerts' }));
  expect(placed.getAllByRole('listitem')).toHaveLength(1);
  expect(placed.getByText('A restart applies 1.0.5').closest('a')).toBeNull();
  await user.click(await menuItem('Restart server'));
  await screen.findByRole('alertdialog', { name: 'Restart server: office-pc' });
});

test('temperatures stand by device, the processor first, with their course once the machine keeps one', async () => {
  const disk = (name: string, model: string, temperature: number) => ({
    name,
    model,
    size: 1e12,
    transport: 'nvme',
    rotational: false,
    smart: { passed: true, temperature },
  });
  const body = {
    temperatures: [
      { sensor: 'acpitz', label: 'temp1', celsius: 28, device: 'acpitz' },
      { sensor: 'coretemp', label: 'Core 0', celsius: 58, critical: 100, device: 'coretemp' },
      { sensor: 'coretemp', label: 'Core 1', celsius: 61, critical: 100, device: 'coretemp' },
      { sensor: 'nvme', label: 'Composite', celsius: 81, critical: 85, device: 'nvme0' },
    ],
    disks: [disk('nvme0n1', 'Hot', 81), disk('nvme1n1', 'Cool', 45)],
    batteries: [],
    errors: [],
  };
  const heat = { acpitz: 28, coretemp: 60, nvme0: 80, nvme1: 45 };
  stub({
    ...signedIn('base'),
    'GET /api/v1/hardware': { body },
    'GET /api/v1/pressure/history': {
      body: {
        step: 60,
        points: [
          sample('2026-11-25T08:59:00Z'),
          { ...sample('2026-11-25T09:00:00Z'), heat },
          { ...sample('2026-11-25T09:01:00Z'), heat },
        ],
      },
    },
  });
  open('/system');
  const part = within(await screen.findByRole('region', { name: 'Temperatures' }));
  const meters = part.getAllByRole('meter');
  expect(meters.map((each) => [each.ariaLabel, each.ariaValueNow])).toEqual([
    ['Processor', '61'],
    ['Hot', '81'],
    ['Cool', '45'],
  ]);
  expect(meters.map((each) => each.firstElementChild!.classList.contains('bg-danger'))).toEqual([
    false,
    true,
    false,
  ]);
});

test('a guest goes by the name people gave it, its own in Details, and is renamed from its row', async () => {
  const user = userEvent.setup();
  let title = 'Web shop';
  stub({
    ...signedIn('base'),
    'GET /api/v1/guests': () => ({ body: [guest('web', { title }), guest('db')] }),
    'GET /api/v1/recipes': { body: [] },
    'PUT /api/v1/guests/web': (init) => {
      title = JSON.parse(init.body as string).title;
      return { body: guest('web', title ? { title } : {}) };
    },
  });
  open('/guests');
  expect(await screen.findByRole('link', { name: 'Db' })).toBeTruthy();
  fireEvent.contextMenu(screen.getByRole('link', { name: 'Web shop' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
  const name = within(screen.getByRole('dialog')).getByLabelText('Name') as HTMLInputElement;
  expect([name.value, name.placeholder]).toEqual(['Web shop', 'Web']);
  await user.clear(name);
  await user.type(name, 'Shop{Enter}');
  expect(await screen.findByRole('link', { name: 'Shop' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ title: 'Shop' });
});

test('a pool renamed on an agent that keeps no titles says to update Ponistra OS', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/hardware': { body: { temperatures: [], disks: [], pools: [], errors: [] } },
    'GET /api/v1/datasets': { body: [] },
    'GET /api/v1/pools': {
      body: [
        {
          name: 'tank',
          health: 'ONLINE',
          size: 4e12,
          allocated: 1e12,
          free: 3e12,
          capacity: 25,
          fragmentation: 3,
        },
      ],
    },
    'PUT /api/v1/pools/tank': { body: { name: 'tank' } },
  });
  open('/storage');
  fireEvent.contextMenu(await screen.findByRole('button', { name: 'Tank' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
  await user.type(within(screen.getByRole('dialog')).getByLabelText('Name'), 'Data{Enter}');
  expect((await screen.findByRole('alert')).textContent).toBe(
    "The computer's version of Ponistra OS does not support this yet.",
  );
});

test("a pair's standby side takes the addresses on an order; the active side offers none", async () => {
  const user = userEvent.setup();
  const pair = (extra: object = {}) => ({
    role: 'standby',
    reason: 'the peer holds the token',
    lan: true,
    wan: true,
    token_holder: '3c:ec:ef:00:00:01',
    addresses: [{ address: '192.168.1.1', held: false, elsewhere: '3c:ec:ef:00:00:01' }],
    errors: [],
    ...extra,
  });
  const taken = pair({
    role: 'active',
    reason: 'the peer handed the token over',
    token_holder: undefined,
    addresses: [{ address: '192.168.1.1', held: true }],
  });
  let state = pair();
  stub({
    ...signedIn('base'),
    'GET /api/v1/network': {
      body: { config: { uplink: '', bridge: false, address: { mode: 'dhcp' } }, links: [] },
    },
    'GET /api/v1/pair': () => ({ body: state }),
    'POST /api/v1/pair/take': () => {
      state = taken;
      return { status: 202, body: taken };
    },
  });
  open('/network');
  const part = within(await screen.findByRole('region', { name: 'Router pair' }));
  expect(part.getByRole('img', { name: 'standby: the peer holds the token' })).toBeTruthy();
  expect(part.getByText('192.168.1.1 → 3c:ec:ef:00:00:01')).toBeTruthy();
  await user.click(part.getByRole('button', { name: 'Take the addresses' }));
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Take the addresses' }),
  );
  expect(
    await part.findByRole('img', { name: 'holds the addresses: the peer handed the token over' }),
  ).toBeTruthy();
  expect(part.queryByRole('button', { name: 'Take the addresses' })).toBeNull();
  expect(calls).toContainEqual({ method: 'POST', path: '/api/v1/pair/take', body: undefined });
});

const plainNetwork = {
  body: { config: { uplink: '', bridge: false, address: { mode: 'dhcp' } }, links: [] },
};
const legless = {
  role: 'standby',
  reason: 'no WAN witness answers',
  lan: true,
  wan: false,
  addresses: [],
  errors: ['the pair has no key'],
};

test('a pair without both legs offers no order, and a machine without a pair no part', async () => {
  stub({
    ...signedIn('base'),
    'GET /api/v1/network': plainNetwork,
    'GET /api/v1/pair': { body: legless },
  });
  open('/network');
  const part = within(await screen.findByRole('region', { name: 'Router pair' }));
  expect(part.queryByRole('button')).toBeNull();
  expect(part.getByRole('alert').textContent).toBe('the pair has no key');
  cleanup();

  stub({
    ...signedIn('base'),
    'GET /api/v1/network': plainNetwork,
    'GET /api/v1/pair': { body: { ...legless, role: 'off' } },
  });
  open('/network');
  await screen.findByText('DHCP');
  await waitFor(() => expect(calls.some((call) => call.path === '/api/v1/pair')).toBe(true));
  expect(screen.queryByRole('region', { name: 'Router pair' })).toBeNull();
});

test('an older agent, without the order to take the addresses, says to update', async () => {
  const user = userEvent.setup();
  stub({
    ...signedIn('base'),
    'GET /api/v1/network': plainNetwork,
    'GET /api/v1/network/carrier': { body: { kept_days: 30, since: '', ports: [] } },
    'GET /api/v1/pair': { body: { ...legless, wan: true, errors: [] } },
  });
  open('/network');
  await user.click(await screen.findByRole('button', { name: 'Take the addresses' }));
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Take the addresses' }),
  );
  expect((await screen.findByRole('alert')).textContent).toBe(
    "Update Ponistra OS on this computer to take the pair's addresses by hand.",
  );
});

const measured = (values: object) => ({
  at: '2026-11-25T09:01:00Z',
  machine: sample('', values).values,
  guests: [
    {
      name: 'web',
      kind: 'lxc',
      cores: 2,
      memory_limit: 2e9,
      values: sample('', values).values,
      share: { cpu: 10, memory: 20, disk: 0, network: 0 },
    },
  ],
  causes: [],
});

const guestPage = (values: object) => ({
  ...signedIn('base'),
  'GET /api/v1/guests/web': { body: guest('web', { memory: 1.8e9 }) },
  'GET /api/v1/recipes': { body: [] },
  'GET /api/v1/tasks': { body: [] },
  'GET /api/v1/guests/web/updates': { body: { unattended: true } },
  'GET /api/v1/pressure': { body: measured(values) },
  'GET /api/v1/pressure/history': {
    body: { step: 60, points: [sample('2026-11-25T09:01:00Z', values)] },
  },
});

test("a guest's memory without the cache stands beside its cap, on its page and in its settings", async () => {
  const user = userEvent.setup();
  stub(guestPage({ memory_used: 1e9 }));
  open('/guests/web');
  const memory = (await screen.findByText('Memory', { selector: 'dt' })).nextElementSibling!;
  await waitFor(() =>
    expect(memory.textContent).toBe(
      'without cache 1.00 GB / 2.00 GB · with cache 1.80 GB · guarantee 0.00 GB',
    ),
  );
  await user.click(await menuItem('Settings'));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/1\.00 GB \/ 2\.00 GB/)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('an older agent, which measures no memory without the cache, says to update where it would stand', async () => {
  stub(guestPage({}));
  open('/guests/web');
  const memory = (await screen.findByText('Memory', { selector: 'dt' })).nextElementSibling!;
  await waitFor(() =>
    expect(within(memory as HTMLElement).getByRole('alert').textContent).toBe(
      'Update Ponistra OS on this computer to see the memory without the file cache.',
    ),
  );
  expect(memory.textContent).toContain('with cache 1.80 GB');
});

const guestLoad = (points: object[]) => {
  const page = guestPage(points.at(-1)!);
  return {
    ...page,
    'GET /api/v1/pressure/history': {
      body: {
        step: 60,
        points: points.map((values, at) => sample(`2026-11-25T09:0${at}:00Z`, values)),
      },
    },
  };
};

test('guest GPU tiles open the same series in pressure history', async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  const user = userEvent.setup();
  const points = [0, 1].map((i) => ({
    ...sample(`2026-11-25T09:0${i}:00Z`),
    gpus: { '0000:03:00.0': { compute: i, video: 9, render: 0, vram: 1.34e9 } },
  }));
  const now = measured({});
  const card = { pci: '0000:03:00.0', model: 'Intel Arc A380', at: now.at, consumers: [] };
  stub({
    ...guestPage({}),
    'GET /api/v1/pressure': { body: { ...now, gpus: [card] } },
    'GET /api/v1/pressure/history': { body: { step: 60, points } },
  });
  open('/guests/web');
  const gpu = { name: 'Intel Arc A380 · Load and memory' };
  const chart = await screen.findByRole('img', gpu);
  expect(lines(chart)).toEqual([2, 2, 2, 2]);
  expect(chart.textContent).toContain('100.0 %');
  expect(chart.textContent).toContain('1.34 GB');
  expect(
    screen.getByRole('link', { name: /Intel Arc A380 · Load and memory .*GPU memory 1.34 GB/ }),
  ).toBeTruthy();
  await user.click(chart);
  await waitFor(() => expect(screen.getAllByRole('img', gpu)).toHaveLength(2));
  const detail = screen.getAllByRole('img', gpu).find((item) => item.closest('figure'))!;
  expect(lines(detail)).toEqual([2, 2, 2, 2]);
  width.mockRestore();
});

const lines = (chart: HTMLElement) =>
  [...chart.querySelectorAll('polyline')].map(
    (line) => line.getAttribute('points')!.split(' ').length,
  );

test("a guest's load draws its memory without the cache against its cap, with a gap where it was not measured", async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  stub(
    guestLoad([
      { memory_used: 0 },
      { memory_used: 1e9 },
      { memory_used: 1.1e9 },
      { memory_used: 0 },
      { memory_used: 1.2e9 },
    ]),
  );
  open('/guests/web');
  const chart = await screen.findByRole('img', { name: 'Memory without cache' });
  // Two points joined, then one alone, drawn as a dot.
  expect(lines(chart)).toEqual([2, 2]);
  expect(chart.querySelectorAll('polyline')[1].getAttribute('points')).toMatch(/^(\S+) \1$/);
  expect(chart.textContent).toContain('2.00 GB');
  expect(chart.closest('.ponistra-card')!.textContent).toContain(
    'Memory without cache1.20 GB/ 2.00 GB',
  );
  fireEvent.pointerMove(chart, { clientX: 0 });
  expect(screen.getByRole('status').textContent).toContain('—');
  expect(chart.querySelectorAll('circle')).toHaveLength(0);
  width.mockRestore();
});

test("a guest's load whose last minute was not measured says so instead of zero", async () => {
  stub(guestLoad([{ memory_used: 1e9 }, { memory_used: 0 }]));
  open('/guests/web');
  const title = await screen.findByText('Memory without cache', { selector: 'span' });
  expect(title.parentElement!.textContent).toBe('Memory without cache—/ 2.00 GB');
});

test("an older agent's guest keeps its memory with the cache in the load, beside the word to update", async () => {
  const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  stub(guestLoad([{}, {}, {}]));
  open('/guests/web');
  const chart = await screen.findByRole('img', { name: 'Memory' });
  expect(lines(chart)).toEqual([3]);
  expect(chart.closest('.ponistra-card')!.textContent).toContain('Memory8.00 GB/ 2.00 GB');
  expect((await screen.findAllByRole('alert')).map((alert) => alert.textContent)).toContain(
    'Update Ponistra OS on this computer to see the memory without the file cache.',
  );
  width.mockRestore();
});

const holding = (extra: object = {}) => ({
  config: { peer: ['3c:ec:ef:00:00:02'] },
  role: 'active',
  reason: 'nobody answers for the token',
  lan: true,
  wan: true,
  addresses: [{ address: '192.168.1.1', held: true }],
  errors: [],
  ...extra,
});
const newer = image({
  available: { version: '2.0', digest: 'sha256:new', timestamp: '2026-12-01T00:00:00Z' },
});
const system = (reasons: object[] | null, pair: object = holding({ peer_ready: !reasons })) => ({
  ...signedIn('base'),
  'GET /api/v1/image': { body: newer },
  'GET /api/v1/pair': { body: pair },
  ...(reasons && {
    'GET /api/v1/machine/restart': { body: { ready: reasons.length === 0, reasons } },
  }),
});
const peerAway = {
  kind: 'pair',
  text: "this machine holds the pair's addresses and the peer does not answer",
};
const oldCopy = { kind: 'copy', text: 'the standby copy of dida on dev is from 11.12. 22:10' };
const alerts = () => screen.queryAllByRole('alert').map((alert) => alert.textContent);
const posted = (path: string, body?: object) =>
  waitFor(() => expect(calls).toContainEqual({ method: 'POST', path: `/api/v1${path}`, body }));

test('a machine says beside its restart and its update why it should stay, and goes on only once warned', async () => {
  const user = userEvent.setup();
  stub(system([peerAway, oldCopy]));
  open('/system');
  // The pair's reason holds an image back as well, a guest's old copy only the restart.
  await waitFor(() =>
    expect(alerts().filter((text) => text === peerAway.text || text === oldCopy.text)).toEqual([
      peerAway.text,
      oldCopy.text,
      peerAway.text,
    ]),
  );
  const network = `${peerAway.text}. If you go on, nobody takes the addresses over: once this computer restarts, the site is without its network until it is back.`;
  await user.click(screen.getByRole('button', { name: 'Update' }));
  const update = within(await screen.findByRole('alertdialog', { name: 'Update' }));
  expect(update.getByText(network)).toBeTruthy();
  expect(update.queryByText(new RegExp(oldCopy.text))).toBeNull();
  await user.click(update.getByRole('button', { name: 'Update' }));
  await posted('/image/update', { force: true });
  await user.click(screen.getByRole('button', { name: 'Switch to test' }));
  await user.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Switch to test' }),
  );
  await posted('/image/channel', { channel: 'test', force: true });
  await user.click(screen.getByRole('button', { name: 'Check for updates' }));
  await posted('/image/check');
  await user.click(await menuItem('Restart server'));
  const restart = within(await screen.findByRole('alertdialog', { name: /^Restart server/ }));
  expect(restart.getByText(network)).toBeTruthy();
  expect(
    restart.getByText(
      `${oldCopy.text}. If you go on and the server does not come back, the guest goes on from that copy.`,
    ),
  ).toBeTruthy();
  await user.click(restart.getByRole('button', { name: 'Restart' }));
  await posted('/machine/restart', { force: true });
  cleanup();

  stub(system([]));
  open('/system');
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/machine/restart')).toBe(true),
  );
  await user.click(await screen.findByRole('button', { name: 'Update' }));
  await posted('/image/update');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect((await menuItem('Restart server')).getAttribute('aria-disabled')).toBeNull();
});

test('a machine on which something runs has no restart until it is over, and says what runs', async () => {
  const user = userEvent.setup();
  stub(system([{ kind: 'busy', text: 'a backup is running' }, oldCopy]));
  open('/system');
  await waitFor(() => expect(alerts()).toContain('a backup is running'));
  expect((await menuItem('Restart server')).getAttribute('aria-disabled')).toBe('true');
  await user.keyboard('{Escape}');
  // An image is held back by the pair alone.
  await user.click(screen.getByRole('button', { name: 'Update' }));
  await posted('/image/update');
});

test('an older agent, which does not say why it would not restart, restarts and updates as before and says to update', async () => {
  const user = userEvent.setup();
  const outdated =
    "Update Ponistra OS on this computer: this version does not say whether the pair's other router is ready to take the addresses, so a restart and an update do not warn of it.";
  stub(system(null, holding()));
  open('/system');
  await waitFor(() =>
    expect(alerts().filter((text) => text === outdated)).toEqual([outdated, outdated]),
  );
  await user.click(screen.getByRole('button', { name: 'Update' }));
  await posted('/image/update');
  expect((await menuItem('Restart server')).getAttribute('aria-disabled')).toBeNull();
  cleanup();

  // Alone or without a pair there is no other side it could say anything of.
  stub(system(null, holding({ config: { peer: [] } })));
  open('/system');
  await waitFor(() =>
    expect(calls.some((call) => call.path === '/api/v1/machine/restart')).toBe(true),
  );
  await screen.findByRole('button', { name: 'Update' });
  expect(alerts()).not.toContain(outdated);
  cleanup();

  stub({ ...system(null, holding()), 'GET /api/v1/network': plainNetwork });
  open('/network');
  const part = within(await screen.findByRole('region', { name: 'Router pair' }));
  expect(part.getByRole('alert').textContent).toBe(outdated);
  expect(part.queryByText('Other router')).toBeNull();
});

test("the pair's part says whether the other router stands ready, and why not", async () => {
  stub({
    ...system(
      [],
      holding({ peer_ready: false, peer_reason: "the peer's witnesses do not answer" }),
    ),
    'GET /api/v1/network': plainNetwork,
  });
  open('/network');
  const part = within(await screen.findByRole('region', { name: 'Router pair' }));
  expect(
    part.getByRole('img', { name: "not ready: the peer's witnesses do not answer" }),
  ).toBeTruthy();
  expect(part.queryByRole('alert')).toBeNull();
});

const away = (extra: object) => ({
  ...signedIn('base'),
  'GET /api/v1/guests/web': { body: guest('web', { status: 'Stopped' }) },
  'GET /api/v1/guests/web/snapshots': { body: [] },
  'GET /api/v1/backup': { body: backup },
  'GET /api/v1/transfer/standby': {
    body: [
      {
        guest: 'web',
        target: 'pair-b',
        interval: '1h',
        start: 'manual',
        copy: 'ran',
        held: 'the copy has run on pair-b',
      },
    ],
  },
  ...extra,
});

test('a guest whose copy ran comes back from it once asked; an older agent says to update', async () => {
  const user = userEvent.setup();
  const back = async (extra: object) => {
    cleanup();
    stub(away(extra));
    open('/guests/web');
    await user.click(await screen.findByRole('tab', { name: 'Backups' }));
    const section = within(await screen.findByRole('region', { name: 'Standby' }));
    await user.click(await section.findByRole('button', { name: 'Return from the copy' }));
    const dialog = within(
      await screen.findByRole('alertdialog', { name: /^Return from the copy: / }),
    );
    expect(dialog.getByText(/Everything running in it is interrupted/)).toBeTruthy();
    await user.click(dialog.getByRole('button', { name: 'Return from the copy' }));
    return section;
  };
  await back({
    'POST /api/v1/transfer/standby/web/return': {
      status: 202,
      body: { action: 'transfer.standby.return', target: 'web' },
    },
  });
  await waitFor(() =>
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/api/v1/transfer/standby/web/return',
      body: {},
    }),
  );
  const refused = await back({
    'POST /api/v1/transfer/standby/web/return': {
      status: 409,
      body: { error: 'the guest runs here' },
    },
  });
  expect(await refused.findByText('the guest runs here')).toBeTruthy();
  const older = await back({});
  expect(
    await older.findByText(
      'Update Ponistra OS on this computer to return the guest from its copy.',
    ),
  ).toBeTruthy();
});

test('a guest whose copy never ran has nothing to come back from', async () => {
  const stopped = away({});
  stub({
    ...stopped,
    'GET /api/v1/transfer/standby': {
      body: [{ guest: 'web', target: 'pair-b', interval: '1h', start: 'manual', copy: 'stopped' }],
    },
  });
  open('/guests/web');
  await userEvent.click(await screen.findByRole('tab', { name: 'Backups' }));
  const section = within(await screen.findByRole('region', { name: 'Standby' }));
  await section.findByText('pair-b');
  expect(section.queryByRole('button', { name: 'Return from the copy' })).toBeNull();
});

test('a fault of a disk, a pool, a port or a restore test offers what can be done about it', async () => {
  const alert = (kind: string, subject: string, text: string) => ({
    id: `${kind}:${subject}`,
    kind,
    subject,
    severity: 'critical',
    text,
    raised_at: '2026-12-14T09:00:00Z',
  });
  const disk = (name: string, serial: string, smart: object) => ({
    name,
    model: `Disk ${name}`,
    serial,
    size: 1e12,
    transport: 'nvme',
    rotational: false,
    smart: { passed: true, power_on_hours: 1000, ...smart },
  });
  const hardware = (newer: boolean) => ({
    temperatures: [],
    disks: [
      {
        ...disk('nvme0n1', 'S1', {
          percent_used: 12,
          available_spare: 90,
          available_spare_threshold: 10,
          media_errors: 4,
          ...(newer && {
            can_self_test: true,
            self_test: { kind: 'short', state: 'passed', power_on_hours: 990, text: '' },
          }),
        }),
        error_counts: [
          {
            count: 'media_errors',
            value: 4,
            since: '2026-12-01T09:00:00Z',
            rising_since: '2026-12-14T08:00:00Z',
            rose_from: 1,
          },
        ],
      },
    ],
    pools: [
      {
        name: 'tank',
        state: 'ONLINE',
        read_errors: 0,
        write_errors: 0,
        checksum_errors: 0,
        scrub: null,
        scrub_every: '',
        disks: ['nvme0n1'],
      },
    ],
    batteries: [],
    errors: [],
  });
  const faults = (newer: boolean) => ({
    ...signedIn('base'),
    'GET /api/v1/alerts': {
      body: [
        alert('disk', 'S1', 'nvme0n1: 4 media errors'),
        alert('carrier', 'eno1', 'eno1 lost its carrier 3 times today'),
        alert('backup-test', 'web', 'The restore test of web failed'),
      ],
    },
    'GET /api/v1/tasks': { body: [] },
    'GET /api/v1/hardware': { body: hardware(newer) },
    'POST /api/v1/pools/tank/scrub': { status: 202, body: {} },
    'POST /api/v1/disks/nvme0n1/selftest': { status: 202, body: {} },
    'POST /api/v1/backup/test': { status: 202, body: {} },
  });
  stub(faults(true));
  open();
  const user = userEvent.setup();
  const all = within(await screen.findByRole('region', { name: 'Alerts' }));
  expect((await all.findByRole('link', { name: 'Change the network' })).getAttribute('href')).toBe(
    '/network?port=eno1',
  );
  await all.findByText(/Self-test short: passed 10 h of operation ago/);
  await user.click(await menuItem('Long self-test'));
  await user.click(all.getByRole('button', { name: 'Scrub now' }));
  await user.click(all.getByRole('button', { name: 'Test restore' }));
  await waitFor(() => {
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/api/v1/disks/nvme0n1/selftest',
      body: { kind: 'long' },
    });
    expect(calls).toContainEqual({ method: 'POST', path: '/api/v1/pools/tank/scrub' });
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/api/v1/backup/test',
      body: { guest: 'web' },
    });
  });

  cleanup();
  stub(faults(true));
  open('/storage');
  const placed = within(await screen.findByRole('region', { name: 'Alerts' }));
  await placed.findByText(/90 % spare left, failing below 10 %/);
  placed.getByText(/4 media errors, rising since .*, from 1/);
  placed.getByText(/Self-test short: passed 10 h of operation ago/);

  cleanup();
  stub(faults(false));
  open('/storage');
  const older = within(await screen.findByRole('region', { name: 'Alerts' }));
  expect((await older.findByRole('alert')).textContent).toBe(
    'Update Ponistra OS on this computer to run a disk’s self-test.',
  );
  older.getByRole('button', { name: 'Scrub now' });
});
