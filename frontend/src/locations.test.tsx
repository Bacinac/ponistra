// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

test('a location is saved only once something of it changes', async () => {
  serve({
    'GET /api/locations': () => ({
      locations: [
        {
          id: 'nas',
          name: 'Arhiva',
          kind: 'smb',
          address: '\\\\nas\\arhiva',
          username: 'ured',
          role: 'own',
          owner: { id: 1, name: 'Ja' },
          tunnel: null,
        },
      ],
      adds: true,
      tunnels: [],
    }),
  });
  const { user, settled } = open('/settings/locations');
  await settled();
  await user.click(await screen.findByRole('button', { name: 'Radnje' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Uredi' }));
  const form = screen.getByRole('button', { name: 'Spremi' }).closest('form')!;
  const save = within(form).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(form).getByLabelText('Naziv'), ' 2026');
  expect(save).toHaveProperty('disabled', false);
});
