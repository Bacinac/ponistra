// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

test('a shared mailbox keeps its one owner: neither demoted nor removed', async () => {
  const grant = (id: number, name: string, role: string) => ({
    id,
    role,
    grantee: { kind: 'user', id, name },
  });
  serve({
    'GET /api/mail/accounts': () => ({
      mailboxes: [{ id: 7, name: 'Prodaja', role: 'own', unseen: 0 }],
      role: null,
      accounts: [],
      signature: '',
      folders: [],
    }),
    'GET /api/people': () => ({ users: [], groups: [] }),
    'GET /api/mail/mailboxes/:id/grants': () => ({
      grants: [grant(1, 'Ivo', 'own'), grant(2, 'Ana', 'read')],
    }),
  });
  const { user } = open('/settings/mail-accounts');
  fireEvent.contextMenu(await screen.findByText('Prodaja'));
  await user.click(await screen.findByRole('menuitem', { name: 'Dijeljenje' }));
  const list = await screen.findByRole('list', { name: 'Dijeljenje' });
  const row = (name: string) => within(within(list).getByText(name).closest('li')!);
  expect(row('Ivo').getByRole('button', { name: 'Ukloni Ivo' })).toHaveProperty('disabled', true);
  expect(row('Ivo').getByRole('option', { name: 'Čitanje' })).toHaveProperty('disabled', true);
  expect(row('Ana').getByRole('button', { name: 'Ukloni Ana' })).toHaveProperty('disabled', false);
});
