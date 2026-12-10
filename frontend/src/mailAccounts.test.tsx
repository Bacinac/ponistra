// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { open, serve } from './testing';

const ACCOUNT = {
  id: 1,
  address: 'ja@example.com',
  name: 'Ja',
  label: '',
  signature: '',
  own_signature: false,
  username: 'ja@example.com',
  login: 'password',
  protocol: 'imap',
  activesync: { host: '' },
  imap: { host: 'mox', port: 1143, security: 'none' },
  smtp: { host: 'mox', port: 1587, security: 'none' },
  color: 0,
  default: true,
  together: true,
  unseen: 0,
  state: 'ready',
  error: '',
  synced_at: null,
  older: false,
};

function wide(width: number) {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: Number(query.match(/min-width:\s*(\d+)px/)?.[1] ?? Infinity) <= width,
        media: query,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

function served(account: object = ACCOUNT) {
  wide(1400);
  serve({
    'GET /api/mail/accounts': () => ({
      mailboxes: [],
      role: null,
      accounts: [account],
      signature: '',
      folders: [
        { id: 8, name: 'inbox', role: 'inbox', parent: null, account: null, unseen: 0, count: 0 },
      ],
      images: [],
      rules: [],
      plain: [],
      app_passwords: {},
      providers: {},
    }),
    'GET /api/mail/folders/:id/messages': () => ({
      messages: [],
      before: null,
      count: 0,
      unseen: 0,
    }),
    'GET /api/translation': () => ({ languages: null, automatic: false, known: ['hr', 'en'] }),
    'GET /api/mail/sender': () => ({ account: null }),
    'GET /api/mail/people': () => ({ people: [], unanswered: [] }),
    'GET /api/mail/drafts': () => ({ drafts: [] }),
    'GET /api/mail/unsent': () => ({ unsent: [] }),
    'GET /api/mail/later': () => ({ later: [] }),
  });
}

async function chosen(name: string) {
  const { user } = open('/mail');
  const section = await screen.findByLabelText('ja@example.com');
  fireEvent.contextMenu(within(section).getAllByText('ja@example.com')[0]);
  await user.click(await screen.findByRole('menuitem', { name }));
  return { user, dialog: await screen.findByRole('dialog') };
}

test("an account's settings are saved only once one of them changes", async () => {
  served();
  const { user, dialog } = await chosen('Postavke računa');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Ime u poslanoj pošti'), ' Horvat');
  expect(save).toHaveProperty('disabled', false);
});

test('an account signed in at its provider is saved only once its name changes', async () => {
  served({ ...ACCOUNT, login: 'google' });
  const { user, dialog } = await chosen('Postavke računa');
  const save = within(dialog).getByRole('button', { name: 'Spremi' });
  expect(save).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByLabelText('Ime u poslanoj pošti'), ' Horvat');
  expect(save).toHaveProperty('disabled', false);
});

test("an account's signature is saved only once it changes", async () => {
  served();
  const { dialog } = await chosen('Potpis');
  expect(within(dialog).getByRole('button', { name: 'Spremi' })).toHaveProperty('disabled', true);
});
