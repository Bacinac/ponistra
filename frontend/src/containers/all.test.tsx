// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { titled } from '../machines/names';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test } from 'vitest';
import { SESSION_KEY } from '../auth';
import { I18nProvider } from '../i18n';
import { newQueryClient } from '../root';
import { serve } from '../testing';
import { ContainersView } from './all';
import { FailedContainers, GuestCount } from './guest';
import { DockerHostView } from './host';
import { DockerLine } from './line';
import { Stacks } from './stacks';

const NAS = '5d2f0c4e-1a7b-4c3d-9e8f-0a1b2c3d4e5f';
const URED = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';

const session = (admin: boolean) => ({ user: { id: 1, is_admin: admin, language: '' } });

function show(view: ReactNode, admin = false) {
  const client = newQueryClient();
  client.setQueryData(SESSION_KEY, session(admin));
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>{view}</MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const container = (name: string, state: string, status: string, project = 'app') => ({
  id: name,
  name,
  image: 'nginx',
  state,
  status,
  failed: status.includes('unhealthy') || status.startsWith('Exited (1)'),
  service: name,
  project,
  ports: [],
});

const line = (counts: object, failed: object[] = []) => ({
  counts,
  failed,
  cpu: 12.5,
  memory: { used: 4e9, total: 10e9 },
  network: 2048,
  disk: { name: '/srv', used: 61e9, size: 100e9, share: 61 },
  history: { cpu: [10, 12.5], memory: [40, 40], network: [0, 2048] },
});

test('Every Docker host is one line of what its containers take, one that cannot be reached with its error, the hosts set up below', async () => {
  serve({
    'GET /api/auth/session': () => session(true),
    'GET /api/containers/hosts': () => ({
      hosts: [
        { location: NAS, name: 'Poslužitelj', address: 'dock@far', public_key: '', authorized: '' },
      ],
      candidates: [],
    }),
    'GET /api/containers/all': () => ({
      hosts: [
        { host: `${URED}/dok`, name: 'ured / dok', error: 'docker_down' },
        { host: NAS, name: 'Poslužitelj', ...line({ total: 9, running: 8, failed: 0 }) },
      ],
    }),
  });
  show(<ContainersView />, true);
  const host = await screen.findByRole('article', { name: 'Poslužitelj' });
  const down = screen.getByRole('article', { name: 'ured / dok' });
  expect(within(down).getByText('Docker na domaćinu nije pokrenut.')).toBeTruthy();
  for (const shown of ['12,5 %', '4,00 / 10,00 GB', '61,00 / 100,00 GB', '8 / 9'])
    expect(within(host).getByText(shown)).toBeTruthy();
  expect(within(host).getByRole('link', { name: 'Poslužitelj' }).getAttribute('href')).toBe(
    `/computers/containers/${NAS}`,
  );
  const setUp = screen.getByRole('region', { name: 'Docker domaćini' });
  expect(await within(setUp).findByText('dock@far')).toBeTruthy();
});

test('A host shows a line for each stack with its failed containers, all of them once it is opened, and asks before it stops one or removes a stray', async () => {
  const done: string[] = [];
  const web = container('web', 'running', 'Up 2 hours (unhealthy)');
  const other = container('other', 'exited', 'Exited (0) 2 hours ago');
  serve({
    'GET /api/containers/hosts/:host/containers': () => ({
      stacks: [
        {
          name: 'app',
          title: 'Trgovina',
          folder: '/srv/app',
          strays: ['other'],
          verbs: ['up', 'pull', 'restart', 'stop', 'down'],
          counts: { total: 2, running: 1, failed: 1 },
          usage: { cpu: 3, memory: 2048, network: 0, history: { cpu: [1, 3], memory: [1, 2] } },
          containers: [web, other],
        },
      ],
    }),
    'POST /api/containers/hosts/:host/containers/:id/:action': (_, { id, action }) => {
      done.push(`${id}:${action}`);
      return new Response(null, { status: 204 });
    },
    'PUT /api/containers/hosts/:host/titles': async (request) => {
      done.push(JSON.stringify(await request.json()));
      return new Response(null, { status: 204 });
    },
    'POST /api/containers/confirm': () => undefined,
    'GET /api/containers/hosts/:host/stacks/:name': () => ({ changed: true }),
    'POST /api/containers/hosts/:host/stacks/:name': async (request, { name }) => {
      done.push(`${name}:${((await request.json()) as { verb: string }).verb}`);
      return new Response('{"status": 0}\n');
    },
  });
  const user = show(<Stacks host={NAS} />);
  const stack = await screen.findByRole('article', { name: 'Trgovina' });
  expect(within(stack).getByText('1 / 2')).toBeTruthy();
  expect(within(stack).getByText('app · /srv/app')).toBeTruthy();
  expect(within(screen.getByRole('article', { name: 'Web' })).getByText('nezdrav')).toBeTruthy();
  expect(screen.queryByRole('article', { name: 'Other' })).toBeNull();
  await user.click(within(stack).getByRole('button', { name: 'Trgovina' }));
  const row = screen.getByRole('article', { name: 'Other' });
  expect(within(row).getByRole('link', { name: 'Other' }).getAttribute('href')).toBe(
    `/computers/containers/${NAS}/c/other`,
  );
  expect(within(row).getByRole('button', { name: 'Ponovno pokreni' })).toHaveProperty(
    'disabled',
    true,
  );
  await user.click(within(row).getByRole('button', { name: 'Pokreni' }));
  await waitFor(() => expect(done).toEqual(['other:start']));

  await user.click(within(stack).getByRole('button', { name: 'Podigni' }));
  const asked = await screen.findByRole('alertdialog', { name: 'Podigni: Trgovina' });
  expect(asked.textContent).toContain('other');
  expect(done).toHaveLength(1);
  await user.click(within(asked).getByRole('button', { name: 'Podigni' }));
  await waitFor(() => expect(done).toEqual(['other:start', 'app:up']));

  fireEvent.contextMenu(row);
  await user.click(await screen.findByRole('menuitem', { name: 'Preimenuj' }));
  await user.type(within(screen.getByRole('dialog')).getByLabelText('Naziv'), 'Arhiva{Enter}');
  await waitFor(() =>
    expect(done[2]).toBe(JSON.stringify({ kind: 'container', name: 'other', title: 'Arhiva' })),
  );
});

test('A stack offers only what would change it: no Podigni while all of it runs as its files say, no Zaustavi while none runs, no Spusti while nothing is left', async () => {
  const stack = (name: string, running: number, total: number) => ({
    name,
    folder: `/srv/${name}`,
    strays: [],
    verbs: ['up', 'pull', 'restart', 'stop', 'down'],
    counts: { total, running, failed: 0 },
    usage: null,
    containers: [],
  });
  serve({
    'GET /api/containers/hosts/:host/containers': () => ({
      stacks: [
        stack('up', 2, 2),
        stack('edited', 2, 2),
        stack('half', 1, 2),
        stack('down', 0, 1),
        stack('gone', 0, 0),
      ],
    }),
    'GET /api/containers/hosts/:host/stacks/:name': (_, { name }) => ({
      changed: name === 'edited' || name === 'gone',
    }),
  });
  show(<Stacks host={NAS} />);
  const offered = async (name: string) => {
    const line = await screen.findByRole('article', { name: titled(name) });
    return ['Podigni', 'Preuzmi slike', 'Ponovno pokreni', 'Zaustavi', 'Spusti'].filter(
      (label) => !(within(line).getByRole('button', { name: label }) as HTMLButtonElement).disabled,
    );
  };
  await waitFor(async () =>
    expect(await offered('up')).toEqual(['Preuzmi slike', 'Ponovno pokreni', 'Zaustavi', 'Spusti']),
  );
  expect(await offered('edited')).toEqual([
    'Podigni',
    'Preuzmi slike',
    'Ponovno pokreni',
    'Zaustavi',
    'Spusti',
  ]);
  expect(await offered('half')).toEqual([
    'Podigni',
    'Preuzmi slike',
    'Ponovno pokreni',
    'Zaustavi',
    'Spusti',
  ]);
  expect(await offered('down')).toEqual(['Podigni', 'Preuzmi slike', 'Spusti']);
  expect(await offered('gone')).toEqual(['Podigni', 'Preuzmi slike']);
});

test('A prune is offered only while it would remove something', async () => {
  serve({
    'GET /api/auth/session': () => session(true),
    'GET /api/containers/hosts/:host': () => ({
      name: 'NAS',
      version: '29.1',
      api: '1.52',
      os: 'Debian',
      arch: 'amd64',
      cpus: 4,
      memory: null,
      containers: { running: 1, stopped: 0, paused: 0 },
      images: 1,
      disk: null,
      history: [],
    }),
    'GET /api/containers/hosts/:host/containers': () => ({
      stacks: [],
      prunable: { containers: 0 },
    }),
    'GET /api/containers/hosts/:host/networks': () => ({
      networks: [
        {
          id: 'n',
          name: 'bridge',
          driver: 'bridge',
          scope: 'local',
          created: null,
          project: '',
          used: false,
          built_in: true,
        },
      ],
      prunable: { networks: 0 },
    }),
    'GET /api/containers/hosts/:host/images': () => ({
      images: [{ id: 'sha256:1', tags: ['old:1'], size: 10, created: null, used: false }],
      prunable: { images: 1, builder: 0 },
    }),
  });
  const client = newQueryClient();
  client.setQueryData(SESSION_KEY, session(true));
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[`/computers/containers/${NAS}`]}>
          <Routes>
            <Route path="/computers/containers/:location" element={<DockerHostView />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const pressable = async (label: string) =>
    !((await screen.findByRole('button', { name: label })) as HTMLButtonElement).disabled;
  expect(await pressable('Ukloni zaustavljene kontejnere')).toBe(false);
  await user.click(screen.getByRole('tab', { name: 'Mreže' }));
  expect(await pressable('Ukloni nekorištene mreže')).toBe(false);
  await user.click(screen.getByRole('tab', { name: 'Slike' }));
  await waitFor(async () => expect(await pressable('Ukloni nekorištene slike')).toBe(true));
  expect(await pressable('Isprazni priručnu memoriju izgradnje')).toBe(false);
});

test("A machine's pages count a guest's containers and name those that failed, and nothing for a guest without Docker", async () => {
  const asked: (string | null)[] = [];
  serve({
    'GET /api/containers/all': (request) => {
      asked.push(new URL(request.url).searchParams.get('computer'));
      return {
        hosts: [
          {
            host: `${URED}/dok`,
            name: 'ured / dok',
            computer: URED,
            guest: 'dok',
            ...line({ total: 3, running: 2, failed: 1 }, [
              container('web', 'running', 'Up 2 hours (unhealthy)'),
            ]),
          },
        ],
      };
    },
  });
  show(
    <>
      <div data-testid="dok">
        <GuestCount computer={URED} guest="dok" />
      </div>
      <div data-testid="plain">
        <GuestCount computer={URED} guest="plain" />
      </div>
      <FailedContainers computer={URED} />
    </>,
  );
  const failed = await screen.findByRole('region', { name: 'Kontejneri koji ne rade' });
  expect(within(failed).getByRole('link', { name: 'Web' }).getAttribute('href')).toBe(
    `/computers/containers/${URED}/dok/c/web`,
  );
  expect(within(failed).getByRole('link', { name: 'dok' }).getAttribute('href')).toBe(
    `/computers/${URED}/guests/dok`,
  );
  expect(screen.getByTestId('dok').textContent).toContain('2 / 3');
  expect(within(screen.getByTestId('dok')).getByRole('link').getAttribute('href')).toBe(
    `/computers/${URED}/guests/dok`,
  );
  expect(screen.getByTestId('plain').childElementCount).toBe(0);
  expect(asked).toEqual([URED]);
});

test("A guest's container is reached at the guest's address and port, with the name its site publishes it under or that it is not published", async () => {
  serve({
    'GET /api/containers/guests/:computer/:guest/containers': () => ({
      stacks: [
        {
          name: 'app',
          title: '',
          folder: '/srv/app',
          strays: [],
          verbs: [],
          counts: { total: 1, running: 0, failed: 1 },
          usage: null,
          containers: [
            {
              ...container('web', 'running', 'Up 2 hours (unhealthy)'),
              doors: [
                {
                  address: '192.168.1.30',
                  port: 8080,
                  protocol: 'tcp',
                  published: ['app.example.com'],
                  scheme: 'https',
                },
                { address: '192.168.1.30', port: 9000, protocol: 'tcp', published: [], scheme: '' },
                { address: '192.168.1.30', port: 53, protocol: 'udp', published: [], scheme: '' },
              ],
            },
          ],
        },
      ],
    }),
  });
  show(<Stacks host={`${URED}/dok`} />);
  const row = await screen.findByRole('article', { name: 'Web' });
  expect(within(row).getByRole('link', { name: '192.168.1.30:8080' }).getAttribute('href')).toBe(
    'https://192.168.1.30:8080',
  );
  expect(within(row).getByText('app.example.com')).toBeTruthy();
  expect(within(row).getByRole('link', { name: '192.168.1.30:9000' }).getAttribute('href')).toBe(
    'http://192.168.1.30:9000',
  );
  expect(within(row).queryByRole('link', { name: /:53/ })).toBeNull();
  expect(within(row).getByText('192.168.1.30:53/udp')).toBeTruthy();
  expect(within(row).getAllByText('nije objavljen')).toHaveLength(2);
});

test('A Docker host someone stopped says so and counts as no failure', async () => {
  const STOPPED = {
    host: `${URED}/dok`,
    name: 'ured / dok',
    computer: URED,
    guest: 'dok',
    stopped: true,
  };
  serve({
    'GET /api/containers/all': () => ({
      hosts: [STOPPED],
    }),
  });
  show(
    <>
      <DockerLine host={STOPPED} />
      <FailedContainers computer={URED} />
    </>,
  );
  const host = await screen.findByRole('article', { name: 'ured / dok' });
  expect(within(host).getByText('Ugašen')).toBeTruthy();
  expect(screen.queryByRole('region', { name: 'Kontejneri koji ne rade' })).toBeNull();
});
