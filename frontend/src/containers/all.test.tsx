// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import { SESSION_KEY } from '../auth';
import { I18nProvider } from '../i18n';
import { newQueryClient } from '../root';
import { serve } from '../testing';
import { ContainersView } from './all';
import { FailedContainers, GuestCount } from './guest';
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
  memory: 40,
  network: 2048,
  disk: { name: '/srv', share: 61 },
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
  for (const shown of ['12,5 %', '40 %', '61 %', '8 / 9'])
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
    'POST /api/containers/confirm': () => undefined,
    'POST /api/containers/hosts/:host/stacks/:name': async (request, { name }) => {
      done.push(`${name}:${((await request.json()) as { verb: string }).verb}`);
      return new Response('{"status": 0}\n');
    },
  });
  const user = show(<Stacks host={NAS} />);
  const stack = await screen.findByRole('article', { name: 'app' });
  expect(within(stack).getByText('1 / 2')).toBeTruthy();
  expect(within(screen.getByRole('article', { name: 'web' })).getByText('nezdrav')).toBeTruthy();
  expect(screen.queryByRole('article', { name: 'other' })).toBeNull();
  await user.click(within(stack).getByRole('button', { name: 'app' }));
  const row = screen.getByRole('article', { name: 'other' });
  expect(within(row).getByRole('link', { name: 'other' }).getAttribute('href')).toBe(
    `/computers/containers/${NAS}/c/other`,
  );
  await user.click(within(row).getByRole('button', { name: 'Pokreni' }));
  await waitFor(() => expect(done).toEqual(['other:start']));

  await user.click(within(stack).getByRole('button', { name: 'Podigni' }));
  const asked = await screen.findByRole('alertdialog', { name: 'Podigni: app' });
  expect(asked.textContent).toContain('other');
  expect(done).toHaveLength(1);
  await user.click(within(asked).getByRole('button', { name: 'Podigni' }));
  await waitFor(() => expect(done).toEqual(['other:start', 'app:up']));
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
  expect(within(failed).getByRole('link', { name: 'web' }).getAttribute('href')).toBe(
    `/computers/containers/${URED}/dok/c/web`,
  );
  expect(screen.getByTestId('dok').textContent).toContain('2 / 3');
  expect(screen.getByTestId('plain').childElementCount).toBe(0);
  expect(asked).toEqual([URED]);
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
