// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const APP = {
  id: 4,
  name: 'Wiki',
  client_id: 'wiki',
  redirect_uris: ['https://wiki.example.com/callback'],
  everyone: true,
  computer: false,
  created_at: '2026-11-01T10:00:00Z',
  used_at: null,
};

test('an application is saved only once something of it changes', async () => {
  serve({
    'GET /api/identity/applications': () => ({
      issuer: 'https://ponistra.example.com',
      applications: [APP],
    }),
    'GET /api/users': () => ({ users: [], groups: [] }),
  });
  const { user } = open('/applications', { is_admin: true });
  const row = within((await screen.findByText('Wiki')).closest('tr')!);
  await user.click(row.getByRole('button', { name: 'Radnje' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Uredi aplikaciju' }));
  const dialog = await screen.findByRole('dialog');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Naziv'), ' 2');
  expect(save).toHaveProperty('disabled', false);
});

test('a provider registration is saved only once a field of it changes', async () => {
  serve({
    'GET /api/mail/clients': () => ({
      clients: [
        {
          provider: 'google',
          redirect: 'https://ponistra.example.com/oauth',
          client_id: 'abc',
          hint: '1234',
          lost: false,
          expires: null,
          changed_at: '2026-11-01T10:00:00Z',
        },
      ],
    }),
    'GET /api/mail/setting': () => ({ opened: false, changed_at: null }),
  });
  const { user } = open('/providers', { is_admin: true });
  const form = within(await screen.findByRole('region', { name: 'Google' }));
  await user.click(form.getByRole('button', { name: 'Promijeni' }));
  const save = form.getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(form.getByLabelText('Tajna klijenta'), 'novo');
  expect(save).toHaveProperty('disabled', false);
  await user.clear(form.getByLabelText('Tajna klijenta'));
  await user.clear(form.getByLabelText('ID klijenta'));
  expect(save).toHaveProperty('disabled', true);
});
