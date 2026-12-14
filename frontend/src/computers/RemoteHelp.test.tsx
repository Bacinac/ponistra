// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { open, serve } from '../testing';

const beside = vi.hoisted(() => ({ go: vi.fn(), close: vi.fn() }));
vi.mock('../meetingWindow', async (original) => ({
  ...(await original<typeof import('../meetingWindow')>()),
  useMeetingWindow: () => ({ open: vi.fn(), ready: () => beside }),
}));

const ID = '7d4b0f9e-58a3-4d7b-9a8e-3b1f0c2d9e10';
const MEETING = '0a8f4f3c-6a9a-4e8e-9d55-3c1e7f0a2b11';
const ivo = { id: 1, name: 'Ivo Bošković', email: 'ivo@example.com' };

const desk = {
  id: ID,
  name: 'recepcija',
  connected: true,
  connected_at: '2026-12-03T08:00:00Z',
  seen_at: '2026-12-03T08:00:00Z',
  agent: '0.3.5',
  facts: { machine: { os: { variant: 'desktop' } }, image: { role: 'workstation' } },
  alerts: [],
  ignored: {},
  enrolled_at: '2026-11-20T10:00:00Z',
  left_at: null,
  recovery_key_at: null,
  recovery_key_disk: '',
  replaced_by: null,
  backup_password_at: null,
  taskbar: null,
};

const asked = {
  id: 'h1',
  account: 'ivo@example.com',
  name: 'Ivo Bošković',
  meeting: `/meet/${MEETING}`,
  state: 'asking',
  asked_at: '2026-12-03T08:00:00Z',
  until: new Date(Date.now() + 90_000).toISOString(),
};

function served(handlers: Parameters<typeof serve>[0]) {
  serve({
    'GET /api/containers/all': () => ({ hosts: [] }),
    'GET /api/computers': () => ({
      computers: [desk],
      orphaned: [],
      codes: [],
      can_add: false,
      order: [],
      taskbar: [],
    }),
    'GET /api/computers/summary': () => ({}),
    'GET /api/computers/:id': () => ({ ...desk, managers: [ivo], persons: [], openings: [] }),
    'GET /api/people': () => ({ users: [ivo], groups: [] }),
    'GET /api/computers/:id/agent/v1/alerts': () => [],
    'GET /api/computers/:id/agent/v1/machine': () =>
      Response.json({ error: 'computer_offline' }, { status: 503 }),
    ...handlers,
  });
}

test('the manager asks for the screen, waits for the answer and cancels it', async () => {
  const declined = { version: 2, request: { ...asked, state: 'declined' } };
  let read = 0;
  let posted = false;
  let cancelled = false;
  served({
    'GET /api/computers/:id/agent/v1/seat/help': async (request) => {
      read++;
      if (cancelled) return declined;
      if (new URL(request.url).searchParams.get('after') === null)
        return posted ? { version: 1, request: asked } : { version: 0, request: null };
      while (!cancelled) await new Promise((done) => setTimeout(done, 10));
      return declined;
    },
    'POST /api/computers/:id/help': () => {
      posted = true;
      return { request: asked, meeting: MEETING };
    },
    'DELETE /api/computers/:id/agent/v1/seat/help': () => {
      cancelled = true;
    },
  });
  const { user } = open(`/computers/${ID}/system`);

  const help = await screen.findByRole('region', { name: 'Pomoć na daljinu' });
  const ask = within(help).getByRole('button', { name: 'Zatraži prikaz zaslona' });
  await waitFor(() => expect(read).toBeGreaterThan(0));
  await user.click(ask);
  expect(beside.go).toHaveBeenCalledWith(`/meet/${MEETING}`);
  expect(await within(help).findByText(/^Čeka se odgovor · 1:[0-9]{2}$/)).toBeTruthy();
  expect(ask).toHaveProperty('disabled', true);
  await user.click(within(help).getByRole('button', { name: 'Odustani' }));
  expect(await within(help).findByText('Odbijeno')).toBeTruthy();
  expect(beside.close).toHaveBeenCalled();
  expect(cancelled).toBe(true);
});

test("the machine's refusal is said in the page's words", async () => {
  served({
    'GET /api/computers/:id/agent/v1/seat/help': () => ({ version: 0, request: null }),
    'POST /api/computers/:id/help': () =>
      Response.json({ error: 'nobody is signed in on the screen' }, { status: 409 }),
  });
  const { user } = open(`/computers/${ID}/system`);
  const help = await screen.findByRole('region', { name: 'Pomoć na daljinu' });
  await user.click(within(help).getByRole('button', { name: 'Zatraži prikaz zaslona' }));
  expect(await within(help).findByRole('alert')).toHaveProperty(
    'textContent',
    'Na računalu nitko nije prijavljen.',
  );
});
