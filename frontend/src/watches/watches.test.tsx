// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';
import { SESSION_KEY } from '../auth';
import { I18nProvider } from '../i18n/provider';
import { newQueryClient } from '../root';
import { rowMenuItem, serve } from '../testing';
import { lasting, useServers } from './data';
import { WatchList, WatchView } from './page';
import { NewServer, ServerLine, ServerView } from './servers';

const SESSION = { user: { id: 1, is_admin: true, language: '' } };
const HEARD = 'https://ponistra.example/api/heard/tajna';

const base = {
  paused: false,
  state: 'up',
  since: '2026-12-07T10:00:00Z',
  error: '',
  detail: '',
  heard_at: '2026-12-07T10:00:00Z',
};
const web = {
  ...base,
  id: 1,
  kind: 'address',
  name: 'Web',
  target: 'https://example.com',
  status: 200,
  word: '',
  verified: true,
  every: 60,
  timeout: 48,
  retries: 2,
  slow: 0,
  took: 180,
  usual: 150,
};
const tunnel = {
  ...base,
  id: 6,
  kind: 'tunnel',
  name: 'Produkcija',
  target: 'production',
  every: 30,
  retries: 2,
};
const job = { ...base, id: 2, kind: 'job', name: 'Kopija', silence: 108_000 };
const down = { state: 'down', error: 'status', detail: '503' };
const server = {
  ...base,
  id: 3,
  kind: 'server',
  name: 'Daleki',
  faults: [
    {
      key: 'disk:/',
      kind: 'disk',
      name: '/',
      severity: 'critical',
      detail: '96 %',
      since: '2026-12-07T10:00:00Z',
    },
  ],
  ignored: [],
  listening: true,
  outdated: false,
  computer: null,
  report: {
    host: 'web',
    system: 'Ubuntu 22.04.5 LTS',
    kernel: '6.8',
    uptime: 183_600,
    load: [0.5, 0.25, 0],
    cores: 4,
    cpu: 12.5,
    memory: 40,
    memory_used: 0.4 * 1024 ** 3,
    memory_total: 1024 ** 3,
    network: 2048,
    disk: { name: '/', used: 96e9, size: 100e9, share: 96, full: true },
    disks: [{ name: '/', used: 96e9, size: 100e9, share: 96 }],
    arrays: null,
    pools: null,
    units: null,
    restart: null,
    dockers: [
      {
        user: 'ts-staging',
        total: 1,
        running: 1,
        failed: 1,
        cpu: 12.5,
        memory: 3e9,
        containers: [{ name: 'app', state: 'unhealthy', failed: true, cpu: 12.5, memory: 3e9 }],
      },
    ],
    counts: { total: 1, running: 1, failed: 1 },
  },
};

function Servers() {
  return useServers().data?.map((each) => <ServerLine key={each.id} server={each} />);
}

function show(at: string) {
  const client = newQueryClient();
  client.setQueryData(SESSION_KEY, SESSION);
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path="/computers" element={<Servers />} />
            <Route path="/computers/new" element={<NewServer />} />
            <Route path="/computers/watches" element={<WatchList />} />
            <Route path="/computers/watches/:id" element={<WatchView />} />
            <Route path="/computers/servers/:id/*" element={<ServerView />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test('A length of time is told in its two largest units', () => {
  expect([5, 600, 3900, 108_000, 172_800].map(lasting)).toEqual([
    '5 s',
    '10 min',
    '1 h 5 min',
    '1 d 6 h',
    '2 d',
  ]);
});

test('The addresses and jobs are listed with how they stand, and a new job opens with the address it reports to', async () => {
  const given: unknown[] = [];
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [web, { ...web, ...down, id: 4, name: 'Pošta' }, job] }),
    'POST /api/watches': async (request) => {
      given.push(await request.json());
      return { ...job, id: 5, address: HEARD, outages: [] };
    },
    'GET /api/watches/:id': () => ({ ...job, id: 5, address: HEARD, outages: [] }),
  });
  const user = show('/computers/watches');
  expect(await screen.findByRole('img', { name: /^Neočekivani status · 503/ })).toBeTruthy();
  const names = screen.getAllByRole('link').map((each) => each.textContent);
  expect(names.map((each) => each.slice(0, 5))).toEqual(['Pošta', 'Webht', 'Kopij']);
  await user.click(screen.getByRole('button', { name: 'Novi nadzor' }));
  const dialog = screen.getByRole('dialog');
  await user.selectOptions(within(dialog).getByLabelText('Vrsta'), 'job');
  await user.type(within(dialog).getByLabelText('Naziv'), 'Noćna');
  const silence = within(dialog).getByLabelText('Dopuštena tišina (min)');
  await user.clear(silence);
  await user.type(silence, '65');
  await user.click(within(dialog).getByRole('button', { name: 'Dodaj' }));
  expect(await screen.findByText(`${HEARD}?status=up&msg=OK`)).toBeTruthy();
  expect(given).toEqual([{ kind: 'job', name: 'Noćna', silence: 3900 }]);
});

test('A tunnel is listed in its own group and added by its name', async () => {
  const given: unknown[] = [];
  const weak = { state: 'down', error: 'tunnel_degraded', detail: '2' };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [web, { ...tunnel, ...weak }] }),
    'POST /api/watches': async (request) => {
      given.push(await request.json());
      return { ...tunnel, address: null, outages: [] };
    },
    'GET /api/watches/:id': () => ({ ...tunnel, address: null, outages: [] }),
  });
  const user = show('/computers/watches');
  expect(
    await screen.findByRole('img', { name: /^Tunel je oslabljen, broj veza · 2/ }),
  ).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Tuneli' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Novi nadzor' }));
  const dialog = screen.getByRole('dialog');
  await user.selectOptions(within(dialog).getByLabelText('Vrsta'), 'tunnel');
  expect(within(dialog).queryByLabelText('Rok odgovora (s)')).toBeNull();
  await user.type(within(dialog).getByLabelText('Naziv'), 'Produkcija');
  await user.type(within(dialog).getByLabelText('Naziv tunela'), 'production');
  await user.click(within(dialog).getByRole('button', { name: 'Dodaj' }));
  await waitFor(() =>
    expect(given).toEqual([
      { kind: 'tunnel', name: 'Produkcija', target: 'production', every: 30, retries: 2 },
    ]),
  );
  expect(await screen.findByRole('heading', { name: 'Produkcija' })).toBeTruthy();
});

test('An opened address shows its outages, and is paused and edited from its menu', async () => {
  const given: unknown[] = [];
  const outage = {
    id: 1,
    began_at: '2026-12-07T08:00:00Z',
    ended_at: '2026-12-07T09:05:00Z',
    error: 'timeout',
    detail: '',
  };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches/:id': () => ({ ...web, address: null, outages: [outage] }),
    'PATCH /api/watches/:id': async (request) => {
      given.push(await request.json());
      return { ...web, address: null, outages: [outage] };
    },
  });
  const user = show('/computers/watches/1');
  expect(await screen.findByText('1 h 5 min')).toBeTruthy();
  expect(screen.getByText('Ne odgovara na vrijeme')).toBeTruthy();
  expect(screen.getByText('Vrijeme odgovora (ms)').parentElement?.textContent).toContain('180');
  expect(screen.getByText('Uobičajeno vrijeme odgovora (ms)').parentElement?.textContent).toContain(
    '150',
  );
  expect(screen.queryByText('Sporo iznad (ms)')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Radnje' }));
  await user.click(screen.getByRole('menuitem', { name: 'Pauziraj' }));
  await waitFor(() => expect(given).toEqual([{ paused: true }]));
  await user.click(screen.getByRole('button', { name: 'Radnje' }));
  await user.click(screen.getByRole('menuitem', { name: 'Uredi' }));
  expect(screen.getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  const target = screen.getByLabelText('Adresa');
  await user.clear(target);
  await user.type(target, 'tcp://example.com:22');
  expect(screen.queryByLabelText('Očekivani status')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(given[1]).toMatchObject({ target: 'tcp://example.com:22' }));
  await user.click(screen.getByRole('button', { name: 'Radnje' }));
  await user.click(screen.getByRole('menuitem', { name: 'Uredi' }));
  const slow = screen.getByLabelText('Sporo iznad (ms)');
  await user.clear(slow);
  await user.type(slow, '1000');
  await user.click(screen.getByRole('button', { name: 'Spremi' }));
  await waitFor(() => expect(given[2]).toMatchObject({ slow: 1000 }));
});

test('A server without Ponistra OS is a line like the others, and its page tells what it did not say', async () => {
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [web, server] }),
    'GET /api/watches/:id': () => ({ ...server, address: HEARD, outages: [] }),
  });
  const user = show('/computers');
  const line = await screen.findByRole('article', { name: 'Daleki' });
  for (const shown of ['12,5', '0,4 / 1,1', '96,0 / 100,0', '1 / 1'])
    expect(within(line).getByText(shown)).toBeTruthy();
  expect(within(line).getByRole('link', { name: 'Disk se puni · / · 96 %' })).toBeTruthy();
  await user.click(within(line).getByRole('link', { name: 'Daleki' }));
  // Its page has the tabs of a Ponistra OS machine it has the like of.
  const tabs = await screen.findByRole('navigation', { name: 'Stranice računala' });
  expect(
    within(tabs)
      .getAllByRole('link')
      .map((each) => each.textContent),
  ).toEqual(['Pregled', 'Kontejneri', 'Prostor', 'Sustav']);
  await user.click(within(tabs).getByRole('link', { name: 'Sustav' }));
  expect(await screen.findByText(`curl -fsS ${HEARD}/install | sudo sh`)).toBeTruthy();
  expect(screen.getByText('2 d 3 h')).toBeTruthy();
  expect(screen.getAllByText('Nije javljeno')).toHaveLength(2);
  await user.click(within(tabs).getByRole('link', { name: 'Prostor' }));
  const root = (await screen.findByText('/')).closest('tr')!;
  expect(root.textContent).toMatch(/^\/100[,.]?0*96[,.]?0*4[,.]?0*$/);
  await user.click(within(tabs).getByRole('link', { name: 'Kontejneri' }));
  const staging = await screen.findByRole('table', { name: 'Kontejneri · ts-staging' });
  expect(within(staging).getByText('nezdrav')).toBeTruthy();
  expect(within(staging).getAllByText('12,5 %')).toHaveLength(2);
});

test("A server's containers that run or failed have their actions in the row, and those stopped wait apart", async () => {
  const asked: unknown[] = [];
  const containers = [
    { name: 'app', state: 'running', failed: false, cpu: 12.5, memory: 3e9 },
    { name: 'broken', state: 'exited', failed: true, cpu: null, memory: null },
    { name: 'run', state: 'exited', failed: false, cpu: null, memory: null },
  ];
  const opened = {
    ...server,
    faults: [],
    listening: true,
    outdated: false,
    ignored: [],
    commands: [],
    report: {
      ...server.report,
      dockers: [{ ...server.report.dockers[0], total: 3, running: 1, failed: 1, containers }],
    },
    address: HEARD,
    outages: [],
  };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
    'POST /api/watches/:id/commands': async (request) => {
      asked.push(await request.json());
      return {
        id: 7,
        of: 'container',
        action: 'restart',
        name: 'ts-staging/app',
        state: 'waiting',
      };
    },
    'GET /api/watches/:id/commands/:command': () => ({
      id: 7,
      of: 'container',
      action: 'restart',
      name: 'ts-staging/app',
      state: 'waiting',
    }),
  });
  const user = show('/computers/servers/3/containers');
  const table = await screen.findByRole('table', { name: 'Kontejneri · ts-staging' });
  const rows = within(table).getAllByRole('row');
  const app = rows.find((row) => row.id === 'container-ts-staging/app')!;
  const broken = rows.find((row) => row.id === 'container-ts-staging/broken')!;
  expect(within(app).getByRole('button', { name: 'Ponovno pokreni' })).toBeTruthy();
  expect(within(broken).getByRole('button', { name: 'Pokreni' })).toBeTruthy();
  expect(rows.some((row) => row.id === 'container-ts-staging/run')).toBe(false);
  const ended = screen.getByRole('table', { name: 'Zaustavljeni' });
  expect(within(ended).getByText('run')).toBeTruthy();
  expect(within(ended).getByRole('button', { name: 'Pokreni' })).toBeTruthy();
  await user.click(within(app).getByRole('button', { name: 'Ponovno pokreni' }));
  await waitFor(() =>
    expect(asked).toEqual([{ of: 'container', action: 'restart', name: 'ts-staging/app' }]),
  );
  expect(await within(app).findByText('Čeka server')).toBeTruthy();
});

test('A fault of a server without Ponistra OS leads to its container, acts on it and is ignored', async () => {
  const fault = (kind: string, name: string, detail: string) => ({
    key: `${kind}:${name}`,
    kind,
    name,
    severity: kind === 'container' ? 'critical' : 'warning',
    detail,
    since: '2026-12-14T09:00:00Z',
  });
  const opened = {
    ...server,
    faults: [fault('container', 'shop', 'exited'), fault('unit', 'nginx.service', '')],
    ignored: [fault('disk', '/', '96 %')],
    address: HEARD,
    outages: [],
    commands: [],
  };
  const asked: unknown[] = [];
  const patched: unknown[] = [];
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
    'PATCH /api/watches/:id': async (request) => {
      patched.push(await request.json());
      return opened;
    },
    'POST /api/watches/:id/commands': async (request) => {
      asked.push(await request.json());
      return { id: 8, of: 'unit', action: 'logs', name: 'nginx.service', state: 'waiting' };
    },
    'GET /api/watches/:id/commands/:command': () => ({
      id: 8,
      of: 'unit',
      action: 'logs',
      name: 'nginx.service',
      state: 'done',
      code: 0,
      output: 'nginx: started',
    }),
  });
  const user = show('/computers/servers/3');
  const urgent = within(await screen.findByRole('region', { name: 'Upozorenja' }));
  const shop = urgent.getByRole('link', { name: /Kontejner ne radi · shop/ });
  expect(shop.getAttribute('href')).toBe('/computers/servers/3/containers#container-shop');
  const lines = urgent.getAllByRole('listitem');
  expect(within(lines[0]).getAllByRole('button')[0].textContent).toBe('Pokreni');
  await user.click(within(lines[0]).getByRole('button', { name: 'Radnje' }));
  expect(screen.getAllByRole('menuitem').map((each) => each.textContent)).toEqual([
    'Ponovno pokreni',
    'Zapisi',
    'Zanemari',
  ]);
  await user.keyboard('{Escape}');
  await user.click(await rowMenuItem(lines[1], 'Zapisi'));
  const log = await screen.findByRole('log', { name: 'Zapisi: nginx.service' });
  expect(log.textContent).toBe('nginx: started');
  expect(asked).toEqual([{ of: 'unit', action: 'logs', name: 'nginx.service' }]);
  await user.keyboard('{Escape}');
  await user.click(await rowMenuItem(lines[0], 'Zanemari'));
  await user.click(await rowMenuItem(lines[2], 'Prestani zanemarivati'));
  await waitFor(() => expect(patched).toEqual([{ ignore: 'container:shop' }, { heed: 'disk:/' }]));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('A server whose script is older than commands says so and acts on nothing', async () => {
  const opened = {
    ...server,
    faults: [{ ...server.faults[0], key: 'container:shop', kind: 'container', name: 'shop' }],
    ignored: [],
    outdated: true,
    address: HEARD,
    outages: [],
    commands: [],
  };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
  });
  show('/computers/servers/3');
  expect((await screen.findByRole('alert')).textContent).toMatch(/^Ponovno pokrenite naredbu/);
  const urgent = within(screen.getByRole('region', { name: 'Upozorenja' }));
  expect(urgent.getByRole('button', { name: 'Pokreni' })).toHaveProperty('disabled', true);
});

test('A new server and a server with the script are given the command that installs the agent', async () => {
  const opened = { ...server, address: HEARD, outages: [], commands: [] };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
    'POST /api/computers/server': () => ({
      install: 'https://ponistra.example/api/computers/server/AAAA-BBBB/install.sh',
    }),
  });
  const user = show('/computers/new');
  const command =
    'curl -fsSL https://ponistra.example/api/computers/server/AAAA-BBBB/install.sh | sudo sh';
  await user.click(screen.getByRole('button', { name: 'Naredba za instalaciju na serveru' }));
  expect(await screen.findByText(command)).toBeTruthy();
  cleanup();
  const again = show('/computers/servers/3/system');
  await again.click(
    await screen.findByRole('button', { name: 'Naredba za zamjenu skripte agentom' }),
  );
  expect(await screen.findByText(command)).toBeTruthy();
  expect(document.body.textContent).toContain('sudo ponistra-server remove');
});

test('A server with the agent says when its link is down and is removed by the agent', async () => {
  const opened = {
    ...server,
    listening: false,
    computer: 'c-1',
    address: null,
    outages: [],
    commands: [],
  };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
  });
  const user = show('/computers/servers/3');
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Server ne prima naredbe: njegov agent nije povezan s Ponistrom.',
  );
  await user.click(screen.getByRole('link', { name: 'Sustav' }));
  expect(document.body.textContent).toContain('sudo ponistra-agent server remove');
  expect(document.body.textContent).not.toContain('ponistra-server remove');
});

test("A server's overview draws its load as a machine's, and an older script says what it lacks", async () => {
  const point = (at: string, read: number | null) => ({
    at,
    cpu: 20,
    memory: 5e8,
    read,
    write: read,
    receive: 1e3,
    send: 2e3,
  });
  const opened = {
    ...server,
    faults: [],
    ignored: [],
    listening: true,
    outdated: false,
    older: true,
    address: HEARD,
    outages: [],
    commands: [],
    points: [point('2026-12-14T15:00:00Z', null), point('2026-12-14T15:01:00Z', 4e6)],
  };
  serve({
    'GET /api/auth/session': () => SESSION,
    'GET /api/watches': () => ({ watches: [opened] }),
    'GET /api/watches/:id': () => opened,
  });
  show('/computers/servers/3');
  const load = await screen.findByRole('region', { name: 'Opterećenje' });
  expect(within(load).getByText('Diskovi')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toMatch(/promet njegovih diskova/);
});
