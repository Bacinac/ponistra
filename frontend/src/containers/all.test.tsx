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
import { FailedContainers, GuestContainers } from './guest';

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

test('Every container of every host in one list: a stopped one started from its row, a running one with what it takes, a host that cannot be reached one line with its error, the hosts set up below', async () => {
  const started: string[] = [];
  let state = 'exited';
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
        {
          host: NAS,
          name: 'Poslužitelj',
          containers: [container('app-1', state, state === 'running' ? 'Up' : 'Exited (0)')],
          counts: { total: 1, running: Number(state === 'running'), failed: 0 },
        },
      ],
    }),
    'GET /api/containers/hosts/:host/usage': () => ({
      usage: { 'app-1': { cpu: 12.5, memory: 2048 } },
    }),
    'POST /api/containers/hosts/:host/containers/:id/:action': (_, { host, id, action }) => {
      started.push(`${host}:${id}:${action}`);
      state = 'running';
      return new Response(null, { status: 204 });
    },
  });
  const user = show(<ContainersView />, true);
  const host = await screen.findByRole('region', { name: 'Poslužitelj' });
  const down = screen.getByRole('region', { name: 'ured / dok' });
  expect(within(down).getByText('Docker na domaćinu nije pokrenut.')).toBeTruthy();
  expect(within(host).getByRole('link', { name: 'Poslužitelj' }).getAttribute('href')).toBe(
    `/computers/containers/${NAS}`,
  );
  await user.click(within(host).getByRole('button', { name: 'Radnje' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Pokreni' }));
  await waitFor(() => expect(started).toEqual([`${NAS}:app-1:start`]));
  expect(await within(host).findByText('radi')).toBeTruthy();
  expect(await within(host).findByText(/^CPU 12,5 % · 2/)).toBeTruthy();
  const setUp = screen.getByRole('region', { name: 'Docker domaćini' });
  expect(await within(setUp).findByText('dock@far')).toBeTruthy();
});

test("A machine's pages show a guest's containers by stack and on their own those that failed, and nothing for a guest without Docker", async () => {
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
            containers: [
              container('web', 'running', 'Up 2 hours (unhealthy)'),
              container('alone', 'running', 'Up 2 hours', ''),
              container('migrate', 'exited', 'Exited (0) 2 hours ago'),
            ],
            counts: { total: 3, running: 2, failed: 1 },
          },
        ],
      };
    },
    'GET /api/containers/guests/:computer/:guest/usage': () => ({ usage: {} }),
  });
  show(
    <>
      <GuestContainers computer={URED} guest="dok" />
      <div data-testid="plain">
        <GuestContainers computer={URED} guest="plain" />
      </div>
      <FailedContainers computer={URED} />
    </>,
  );
  const stack = await screen.findByRole('region', { name: 'app' });
  expect(within(stack).getAllByRole('listitem')).toHaveLength(2);
  expect(within(stack).getByText('nezdrav')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: 'Bez stoga' })).getByText('alone')).toBeTruthy();
  expect(screen.getByTestId('plain').childElementCount).toBe(0);
  const failed = screen.getByRole('region', { name: 'Kontejneri koji ne rade' });
  expect(within(failed).getAllByRole('listitem')).toHaveLength(1);
  expect(within(failed).getByText('web')).toBeTruthy();
  expect(asked).toEqual([URED]);
});
