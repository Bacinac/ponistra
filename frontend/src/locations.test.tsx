// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const ARHIVA = {
  id: 'nas',
  name: 'Arhiva',
  kind: 'smb',
  address: '\\\\nas\\arhiva',
  host: 'nas',
  username: 'ured',
  role: 'own',
  owner: { id: 1, name: 'Ja' },
  tunnel: null,
};

test('a location is changed from its menu in Files, saved only once something of it changes', async () => {
  serve({
    'GET /api/locations': () => ({ locations: [ARHIVA], adds: true, tunnels: [] }),
    'GET /api/locations/offers': () => ({ devices: [] }),
  });
  const { user, settled } = open('/files');
  await settled();
  fireEvent.contextMenu(await screen.findByRole('link', { name: 'Arhiva' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Uredi' }));
  const form = within(screen.getByRole('dialog', { name: 'Arhiva' }));
  const save = form.getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(form.getByLabelText('Naziv'), ' 2026');
  expect(save).toHaveProperty('disabled', false);
});

test('a location at the address of a machine the user manages is refused with the way to it', async () => {
  serve({
    'GET /api/locations': () => ({ locations: [], adds: true, tunnels: [] }),
    'GET /api/locations/offers': () => ({ devices: [] }),
    'POST /api/locations': () =>
      Response.json({ error: 'location_on_machine', detail: 'computer:ured/web' }, { status: 409 }),
  });
  const { user, settled } = open('/files');
  await settled();
  await user.click(await screen.findByRole('button', { name: 'Dodaj vezu' }));
  const form = within(await screen.findByRole('dialog', { name: 'Dodaj vezu' }));
  await user.selectOptions(form.getByLabelText('Vrsta'), 'sftp');
  await user.type(form.getByLabelText('Naziv'), 'Web');
  await user.type(form.getByLabelText('Poslužitelj'), '10.0.0.5');
  await user.type(form.getByLabelText('Korisničko ime'), 'root');
  await user.type(form.getByLabelText('Lozinka'), 'tajna');
  await user.click(form.getByRole('button', { name: 'Spremi' }));
  expect(await form.findByRole('link', { name: 'Otvori' })).toHaveProperty(
    'href',
    expect.stringContaining(`/files/${encodeURIComponent('computer:ured/web')}`),
  );
});
