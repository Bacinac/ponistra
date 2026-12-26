// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { sealedFor, Unsealable } from './mailSealing';
import { open, serve } from './testing';
import type { MailKey } from './vault/secret';

const vault = vi.hoisted(() => ({ unlocked: true, keys: [] as MailKey[] }));

vi.mock('./mailKeys', async (actual) => ({
  ...(await actual<typeof import('./mailKeys')>()),
  useMailKeys: () => ({ ...vault, pending: false }),
}));

vi.mock('./mailSealing', async (actual) => ({
  ...(await actual<typeof import('./mailSealing')>()),
  sealedFor: vi.fn(),
}));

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

const MINE: MailKey = {
  format: 'pgp',
  addresses: ['ja@example.com'],
  fingerprint: 'ab12',
  expires: null,
  private: '-----BEGIN PGP PRIVATE KEY BLOCK-----',
  public: ['cHVibGlj'],
};

/** One account whose user published a mail key, and what goes to be sent. */
function mailbox() {
  const sent: Record<string, unknown>[] = [];
  serve({
    'GET /api/mail/accounts': () => ({
      mailboxes: [],
      role: null,
      accounts: [ACCOUNT],
      signature: '',
      folders: [],
      images: [],
      rules: [],
      plain: [],
      app_passwords: {},
      providers: {},
    }),
    'GET /api/translation': () => ({ languages: null, automatic: false, known: ['hr', 'en'] }),
    'GET /api/mail/sender': () => ({ account: null }),
    'GET /api/mail/people': () => ({ people: [], unanswered: [] }),
    'GET /api/mail/unsent': () => ({ unsent: [] }),
    'POST /api/mail/unsent': async (request) => ({ ...(await request.json()), id: 1 }),
    'PUT /api/mail/unsent/:id': async (request) => ({ ...(await request.json()), id: 1 }),
    'GET /api/mail/keys': () => ({
      keys: [
        {
          id: 1,
          kind: 'pgp',
          address: 'ja@example.com',
          fingerprint: 'ab12',
          data: 'cHVibGlj',
          own: true,
          mine: true,
          expires_at: null,
          seen_at: '2026-12-22T10:00:00Z',
        },
      ],
    }),
    'GET /api/vault': () => null,
    'POST /api/mail/send': async (request) => {
      sent.push(await request.json());
      return { refused: [], kept: true };
    },
  });
  return sent;
}

test('a message the user chose to encrypt is sealed from their address to every recipient before it leaves', async () => {
  Object.assign(vault, { unlocked: true, keys: [MINE] });
  const seal = { kind: 'pgp', how: 'encrypted', data: 'c'.repeat(64) } as const;
  vi.mocked(sealedFor).mockResolvedValue(seal);
  const sent = mailbox();
  const { user } = open('/mail?compose');
  const message = await screen.findByRole('dialog', { name: 'Nova poruka' });
  await user.type(within(message).getByLabelText('Za'), 'iva@example.com,');
  await user.type(within(message).getByLabelText('Predmet'), 'Ponuda');
  const encrypt = await within(message).findByRole('button', { name: 'Šifriraj' });
  await user.click(encrypt);
  expect(encrypt.getAttribute('aria-pressed')).toBe('true');
  await user.click(within(message).getByRole('button', { name: 'Pošalji' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sealedFor).toHaveBeenCalledWith(
    expect.objectContaining({ subject: 'Ponuda', account: 1 }),
    { sign: false, encrypt: true },
    'ja@example.com',
    ['iva@example.com'],
    [MINE],
  );
  expect(sent[0]).toEqual(expect.objectContaining({ subject: 'Ponuda', sealed: seal }));
});

test('a message that cannot be sealed stays unsent and says for whom', async () => {
  Object.assign(vault, { unlocked: true, keys: [MINE] });
  vi.mocked(sealedFor).mockRejectedValue(
    new Unsealable('mail.sealing.noKeys', ['marko@example.com']),
  );
  const sent = mailbox();
  const { user } = open('/mail?compose');
  const message = await screen.findByRole('dialog', { name: 'Nova poruka' });
  await user.type(within(message).getByLabelText('Za'), 'marko@example.com,');
  await user.click(await within(message).findByRole('button', { name: 'Šifriraj' }));
  await user.click(within(message).getByRole('button', { name: 'Pošalji' }));
  await within(message).findByText('Nema ključa za šifriranje za: marko@example.com');
  expect(sent).toEqual([]);
});

test('a locked vault holds a message chosen to be signed until it is unlocked', async () => {
  Object.assign(vault, { unlocked: false, keys: [] });
  mailbox();
  const { user } = open('/mail?compose');
  const message = await screen.findByRole('dialog', { name: 'Nova poruka' });
  const send = within(message).getByRole('button', { name: 'Pošalji' });
  expect(send).toHaveProperty('disabled', false);
  await user.click(await within(message).findByRole('button', { name: 'Potpiši' }));
  expect(send).toHaveProperty('disabled', true);
  expect(within(message).getByRole('button', { name: 'Pošalji kasnije' })).toHaveProperty(
    'disabled',
    true,
  );
});
