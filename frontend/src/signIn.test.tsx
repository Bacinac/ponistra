// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from './testing';

const PASSKEY = { id: 1, name: 'Laptop', created_at: '2026-12-01T10:00:00Z', used_at: null };

test('the last passkey and the authenticator stay while the second-factor policy needs them', async () => {
  serve({
    'GET /api/passkeys': () => ({ passkeys: [PASSKEY], last_needed: true }),
    'GET /api/authenticator': () => ({
      authenticator: true,
      confirmed_at: '2026-12-01T10:00:00Z',
      removable: false,
    }),
  });
  const { user } = open('/settings/sign-in');
  const row = await screen.findByRole('row', { name: /Laptop/ });
  await user.click(within(row).getByRole('button', { name: 'Radnje' }));
  expect((await screen.findByRole('menuitem', { name: 'Ukloni ključ' })).ariaDisabled).toBe('true');
  expect(screen.getByRole('button', { name: 'Ukloni' })).toHaveProperty('disabled', true);
});

test('a passkey and the authenticator go when the policy is met without them', async () => {
  serve({
    'GET /api/passkeys': () => ({ passkeys: [PASSKEY], last_needed: false }),
    'GET /api/authenticator': () => ({
      authenticator: true,
      confirmed_at: '2026-12-01T10:00:00Z',
      removable: true,
    }),
  });
  const { user } = open('/settings/sign-in');
  const row = await screen.findByRole('row', { name: /Laptop/ });
  await user.click(within(row).getByRole('button', { name: 'Radnje' }));
  expect((await screen.findByRole('menuitem', { name: 'Ukloni ključ' })).ariaDisabled).toBeNull();
  expect(screen.getByRole('button', { name: 'Ukloni' })).toHaveProperty('disabled', false);
});
