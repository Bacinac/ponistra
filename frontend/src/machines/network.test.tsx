// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { I18nProvider } from '../i18n/provider';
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

type Answer = { status?: number; body?: unknown };
type Route = (init: RequestInit) => Answer;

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
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(path: string, slots: Slots = {}) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <MachinePage />, children: MACHINE_ROUTES },
      { path: '/site', element: <p>site page</p> },
    ],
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

const base = {
  'GET /api/session': { body: { name: 'admin', via: 'local' } },
  'GET /api/v1/machine': {
    body: {
      hostname: 'prd',
      os: { name: 'Ponistra OS', image: 'i', version: '45.3', variant: 'base', kernel: '7.0' },
      hardware: { cpus: 8, memory: 32e9 },
      security: { secure_boot: true, tpm: '2.0' },
    },
  },
  'GET /api/v1/health': { body: { status: 'ok', version: '0.9.1' } },
  'GET /api/v1/alerts': { body: [] },
  'GET /api/v1/resources': {
    body: {
      load: [0, 0, 0],
      memory: { total: 32e9, available: 16e9, swap_total: 0, swap_free: 0 },
      pressure: {},
      filesystems: [],
      interfaces: [],
    },
  },
  'GET /api/v1/network': {
    body: {
      config: { uplink: 'aa', bridge: true, address: { mode: 'dhcp' }, vlans: [], guest_ports: [] },
      links: [
        { name: 'eno1', kind: 'port', mac: 'aa', carrier: true, addresses: [] },
        { name: 'eno2', kind: 'port', mac: 'bb', carrier: true, addresses: [] },
      ],
    },
  },
  'GET /api/v1/network/carrier': { body: { kept_days: 30, since: '', ports: [] } },
};

const inSite = {
  'GET /api/v1/site': { body: { model: { revision: 4, site: { name: 'Mlaka' } } } },
};

test("a site's server changes its network on the site, where its port alert leads", async () => {
  stub({ ...base, ...inSite });
  const site = (mac?: string) => (mac ? `/site?port=${mac}` : '/site');
  const router = open('/network', { site });
  // The first test of the file waits for the page's modules to load as well.
  const link = await screen.findByRole('link', { name: 'Mlaka' }, { timeout: 5000 });
  expect(link.getAttribute('href')).toBe('/site');
  expect(screen.getByRole('button', { name: 'Change the network' })).toHaveProperty(
    'disabled',
    true,
  );
  await router.navigate('/network?port=eno2');
  await waitFor(() => expect(router.state.location.pathname).toBe('/site'));
  expect(router.state.location.search).toBe('?port=bb');
});

test("a server of no site opens its network's change with the port its alert names", async () => {
  const user = userEvent.setup();
  stub({ ...base, 'GET /api/v1/site': { body: { model: null } } });
  const router = open('/network?port=eno2');
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText<HTMLSelectElement>("The machine's port").value).toBe('bb');
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(router.state.location.search).toBe('');
});

test("a port's lost links stand by the hour, and an older agent says to update", async () => {
  stub({
    ...base,
    ...inSite,
    'GET /api/v1/network/carrier': {
      body: {
        kept_days: 30,
        since: '2026-11-14T13:00:00Z',
        ports: [
          {
            port: 'eno1',
            mac: 'aa',
            losses: 3,
            down_seconds: 75,
            last: { at: '2026-12-14T09:10:00Z' },
            hours: [
              { at: '2026-12-13T22:00:00Z', losses: 2, down_seconds: 15 },
              { at: '2026-12-14T09:00:00Z', losses: 1, down_seconds: 60 },
            ],
          },
        ],
      },
    },
  });
  open('/network');
  const port = await screen.findByRole('region', { name: 'Eno1' });
  expect(within(port).getByText(/link not back yet/)).toBeTruthy();
  const rows = within(port).getAllByRole('row').slice(1);
  expect(rows.map((row) => row.lastElementChild?.textContent)).toEqual(['60 s', '15 s']);
  cleanup();

  stub({ ...base, ...inSite, 'GET /api/v1/network/carrier': { status: 404, body: {} } });
  open('/network');
  expect(
    await screen.findByText(
      'Update Ponistra OS on this computer to see the history of its ports losing their link.',
    ),
  ).toBeTruthy();
});

const guest = (extra: object = {}) => ({
  name: 'dida',
  kind: 'lxc',
  recipe: '',
  status: 'Running',
  description: '',
  profiles: ['default'],
  autostart: true,
  created_at: '2026-11-20T09:00:00Z',
  last_used_at: '2026-11-25T09:00:00Z',
  memory: 0,
  memory_peak: 0,
  cpu_time: 0,
  addresses: null,
  processes: 0,
  snapshots: 0,
  keep: null,
  ...extra,
});

const nics = [
  {
    name: 'eth0',
    network: 'lan',
    mac: '10:66:6a:3c:0e:51',
    interface: 'eth0',
    addresses: ['192.168.1.100/24'],
  },
];

test("a guest's network card takes a VLAN of the site and an address written into the guest", async () => {
  const user = userEvent.setup();
  stub({
    ...base,
    ...inSite,
    'GET /api/v1/guests/dida': { body: guest({ nics }) },
    'GET /api/v1/guests/dida/network': { body: { nics, setup: 'netplan' } },
    'GET /api/v1/guest-vlans': {
      body: [
        { vlan: 0, name: 'lan', subnet: '192.168.1.0/24', gateway: '192.168.1.1' },
        {
          vlan: 20,
          name: 'iot',
          subnet: '192.168.20.0/24',
          gateway: '192.168.20.1',
          dns: ['1.1.1.1'],
        },
      ],
    },
    'GET /api/v1/guest-networks': { body: [{ name: 'incusbr0', type: 'bridge', managed: true }] },
    'PUT /api/v1/guests/dida': { body: guest({ nics }) },
  });
  open('/guests/dida');
  await user.click(await screen.findByRole('tab', { name: 'Network' }));
  const card = await screen.findByRole('region', { name: 'eth0' });
  expect(within(card).getByText("The guest's own setup")).toBeTruthy();
  await user.click(within(card).getByRole('button', { name: 'Change' }));
  const dialog = await screen.findByRole('dialog');
  await user.selectOptions(within(dialog).getByLabelText('VLAN'), '20');
  await user.selectOptions(within(dialog).getByLabelText('Address'), 'static');
  expect(within(dialog).getByLabelText<HTMLInputElement>('Gateway').value).toBe('192.168.20.1');
  const save = within(dialog).getByRole('button', { name: 'Save' });
  await user.type(within(dialog).getByLabelText('Address with prefix'), '192.168.1.15/24');
  expect(save).toHaveProperty('disabled', true);
  await user.clear(within(dialog).getByLabelText('Address with prefix'));
  await user.type(within(dialog).getByLabelText('Address with prefix'), '192.168.20.15/24');
  await user.click(save);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({
    nics: [
      {
        name: 'eth0',
        network: 'lan',
        vlan: 20,
        ip: {
          mode: 'static',
          address: '192.168.20.15/24',
          gateway: '192.168.20.1',
          dns: ['1.1.1.1'],
        },
      },
    ],
  });
});

test("a running VM's refusal stands by its card, and only a change it cannot take live restarts it", async () => {
  const user = userEvent.setup();
  const unreachable = 'dida does not answer through Incus; start it or install its agent';
  const two = [
    ...nics,
    { ...nics[0], name: 'eth1', mac: '10:66:6a:3c:0e:52', ip: { mode: 'dhcp' } },
  ];
  let answer = { status: 409, body: { error: unreachable } };
  stub({
    ...base,
    ...inSite,
    'GET /api/v1/guests/dida': { body: guest({ kind: 'vm', nics: two }) },
    'GET /api/v1/guests/dida/network': { body: { nics: two, setup: '', reason: unreachable } },
    'GET /api/v1/guest-vlans': { body: [{ vlan: 0, name: 'lan', subnet: '192.168.1.0/24' }] },
    'GET /api/v1/guest-networks': { body: [] },
    'PUT /api/v1/guests/dida': () => answer,
  });
  open('/guests/dida');
  await user.click(await screen.findByRole('tab', { name: 'Network' }));
  const card = await screen.findByRole('region', { name: 'eth1' });
  await user.click(within(card).getByRole('button', { name: 'Change' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Remove the network card' }));
  expect((await within(dialog).findByRole('alert')).textContent).toBe(unreachable);
  expect(within(dialog).getByRole('button', { name: 'Save' })).toBeTruthy();
  answer = { status: 409, body: { error: 'dida cannot take it while it runs: hotplug' } };
  await user.clear(within(dialog).getByLabelText('MAC'));
  await user.type(within(dialog).getByLabelText('MAC'), '10:66:6a:3c:0e:53');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await within(dialog).findByRole('button', { name: 'Save and restart' })).toBeTruthy();
});

test("a guest's network on an agent before it says the machine needs an update", async () => {
  const user = userEvent.setup();
  stub({ ...base, ...inSite, 'GET /api/v1/guests/dida': { body: guest() } });
  open('/guests/dida');
  await user.click(await screen.findByRole('tab', { name: 'Network' }));
  expect(
    await screen.findByText(
      'Update Ponistra OS on this computer to see and change the network of its guests.',
    ),
  ).toBeTruthy();
});
