// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { open, serve } from '../testing';

function locked(last_holder: boolean) {
  serve({
    'GET /api/vault': () => ({
      public_key: '',
      private_key: '',
      kdf: { name: 'argon2id', salt: '', memory: 19456, iterations: 2, parallelism: 1 },
      by_password: '',
      by_code: '',
      code: '',
      handed: null,
      unlocks: [],
      recovery: null,
      escrowed: false,
      last_holder,
      recovered: null,
    }),
  });
}

test('the vault is given up only by one who is not the last to hold the recovery key', async () => {
  locked(true);
  const { user } = open('/vault');
  await user.click(await screen.findByRole('button', { name: /Zaboravili ste lozinku/ }));
  expect(screen.getByRole('button', { name: 'Počni ispočetka' })).toHaveProperty('disabled', true);
});

test('the vault may be given up while another administrator holds the recovery key', async () => {
  locked(false);
  const { user } = open('/vault');
  await user.click(await screen.findByRole('button', { name: /Zaboravili ste lozinku/ }));
  expect(screen.getByRole('button', { name: 'Počni ispočetka' })).toHaveProperty('disabled', false);
});
