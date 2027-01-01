// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

vi.hoisted(() => {
  vi.stubGlobal('PublicKeyCredential', {
    parseRequestOptionsFromJSON: (options: unknown) => options,
  });
});

import { open, serve } from './testing';

test('a separate device names the workstation and requests a passkey only on confirmation', async () => {
  const reference = 'abcdefghjkmn';
  const path = '/api/computers/seat/approve/' + reference;
  const get = vi.fn().mockResolvedValue({ toJSON: () => ({ id: 'key' }) });
  vi.stubGlobal('navigator', Object.assign(navigator, { credentials: { get } }));
  serve({
    [`GET ${path}`]: () => ({ computer: 'desk' }),
    [`POST ${path}/options`]: () => ({ challenge: 'challenge' }),
    [`POST ${path}`]: async (request) => {
      expect(await request.json()).toEqual({ credential: { id: 'key' } });
      return new Response(null, { status: 204 });
    },
  });
  const { user } = open('/seat/' + reference);
  expect(await screen.findByRole('heading', { name: 'Prijava u desk' })).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Prijavi se pristupnim ključem' }));
  expect(await screen.findByText(/Prijava je odobrena/)).toBeTruthy();
  expect(get).toHaveBeenCalledOnce();
});
