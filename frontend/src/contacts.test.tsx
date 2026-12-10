// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const FIELDS = {
  name: '',
  given: 'Vesna',
  family: 'Horvat',
  middle: '',
  prefix: '',
  suffix: '',
  nickname: '',
  organisation: '',
  department: '',
  title: '',
  birthday: '',
  note: '',
};

test('a contact is saved only once something is given or changed', async () => {
  const sent: unknown[] = [];
  const vesna = {
    id: 1,
    name: 'Vesna Horvat',
    organisation: '',
    title: '',
    email: 'vesna@example.com',
    phone: '',
    photo: null,
    colleague: false,
    starred: false,
    fields: FIELDS,
    points: [{ kind: 'email', label: '', value: 'vesna@example.com', parts: [] }],
    directory: null,
    sources: [],
    changed_at: '2026-12-01T10:00:00Z',
  };
  serve({
    'GET /api/contacts': () => ({
      contacts: [{ ...vesna, avatar: null }],
      failed: [],
      directories: [],
    }),
    'GET /api/contacts/:id': () => vesna,
    'PATCH /api/contacts/:id': async (request) => {
      sent.push(await request.json());
      return vesna;
    },
  });
  const { user, settled } = open('/contacts/1');
  await settled();

  await user.click(screen.getByRole('button', { name: 'Novi kontakt' }));
  let dialog = await screen.findByRole('dialog', { name: 'Novi kontakt' });
  expect(within(dialog).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Ime'), 'Zoran');
  expect(within(dialog).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', false);
  await user.click(within(dialog).getByRole('button', { name: 'Odustani' }));

  await user.click(await screen.findByRole('button', { name: 'Uredi' }));
  dialog = await screen.findByRole('dialog', { name: 'Uredi kontakt' });
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Bilješka'), 'Iz Splita');
  await user.click(save);
  await waitFor(() => expect(sent).toHaveLength(1));
});
