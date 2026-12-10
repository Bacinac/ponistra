// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { segment } from './address';
import { open, serve } from './testing';

const FOLDER = { id: '6b1f3c2d-4e5a-4b7c-8d9e-0f1a2b3c4d5e', kind: 'folder', title: 'Ponude' };
const PLACE = { path: [FOLDER], root: 'mine', role: 'own', confined: false };
const ME = { kind: 'user', id: 1, name: 'Ivo', email: 'ivo@example.com', outside: false };
const ANA = { kind: 'user', id: 2, name: 'Ana', email: 'ana@example.com', outside: false };

test('the last owner of a top-level folder can be neither demoted nor removed', async () => {
  serve({
    'GET /api/nodes/:id/access': () => ({
      role: 'own',
      grants: [
        { id: 'a', grantee: ME, role: 'own', download: true, last_owner: true, from: null },
        { id: 'b', grantee: ANA, role: 'read', download: true, last_owner: false, from: null },
      ],
      below: [],
    }),
    'GET /api/nodes/:id/outside-links': () => ({ allowed: false, links: [] }),
    'GET /api/nodes/:id': () => ({ node: FOLDER, ...PLACE, room: null, tabs: [], pdf: null }),
    'GET /api/nodes': () => ({ folder: FOLDER, ...PLACE, children: [] }),
    'GET /api/people': () => ({ users: [], groups: [] }),
  });
  open(`/f/${segment('Ponude', FOLDER.id)}?panel=access`);
  const mine = (await screen.findByText('Ivo')).closest('li')!;
  const hers = screen.getByText('Ana').closest('li')!;
  expect(within(mine).getByRole('button', { name: 'Ukloni' })).toHaveProperty('disabled', true);
  expect(within(mine).getByRole('option', { name: 'Čitanje' })).toHaveProperty('disabled', true);
  expect(within(hers).getByRole('button', { name: 'Ukloni' })).toHaveProperty('disabled', false);
  expect(within(hers).getByRole('option', { name: 'Vlasnik' })).toHaveProperty('disabled', false);
});
