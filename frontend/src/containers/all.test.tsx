// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from '../testing';

const NAS = '5d2f0c4e-1a7b-4c3d-9e8f-0a1b2c3d4e5f';
const URED = '0b9a8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';

const container = (state: string) => ({
  id: 'c1',
  name: 'app-1',
  image: 'nginx',
  state,
  status: state === 'running' ? 'Up 2 minutes' : 'Exited (0)',
  service: 'app',
  project: 'app',
  ports: [],
});

test('Every container of every host in one list: a stopped one started from its row, a host that cannot be reached one line with its error', async () => {
  const started: string[] = [];
  let state = 'exited';
  serve({
    'GET /api/files/bookmarks': () => ({ bookmarks: [] }),
    'GET /api/containers/hosts': () => ({
      hosts: [
        { location: NAS, name: 'Poslužitelj', address: 'dock@far', public_key: '', authorized: '' },
      ],
      candidates: [],
    }),
    'GET /api/guests': () => ({
      computers: [
        {
          id: URED,
          name: 'ured',
          guests: [{ name: 'dok', kind: 'lxc', status: 'Running', recipe: 'docker' }],
        },
      ],
    }),
    'GET /api/containers/all': () => ({
      hosts: [
        { host: NAS, name: 'Poslužitelj', containers: [container(state)] },
        { host: `${URED}/dok`, name: 'ured / dok', error: 'docker_down' },
      ],
    }),
    'POST /api/containers/confirm': () => new Response(null, { status: 204 }),
    'POST /api/containers/hosts/:host/containers/:id/:action': (_, { host, id, action }) => {
      started.push(`${host}:${id}:${action}`);
      state = 'running';
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/docker', { is_admin: true });
  const first = await screen.findByRole('region', { name: 'Poslužitelj' });
  expect(await within(first).findByText('app-1')).toBeTruthy();
  const second = screen.getByRole('region', { name: 'ured / dok' });
  expect(within(second).getByText('Docker na domaćinu nije pokrenut.')).toBeTruthy();
  await user.click(within(first).getByRole('button', { name: 'Radnje' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Pokreni' }));
  await waitFor(() => expect(started).toEqual([`${NAS}:c1:start`]));
  await waitFor(() => expect(within(first).getByText('radi')).toBeTruthy());
});
