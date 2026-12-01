// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { open, serve } from './testing';

const OWNER = { workspace: { url: '/code/', here: true } };

const TOKENS = {
  turns: 40,
  input: 1_200_000,
  output: 30_000,
  cache_read: 25_000_000,
  cache_write: 400_000,
  unpriced: [],
};

const MONTH = {
  months: [{ month: '2026-11', ...TOKENS, worth: 30, api: 0 }],
  month: '2026-11',
  days: [],
  projects: [{ project: 'alpha', ...TOKENS, worth: 30 }],
  models: [],
  rounds: [],
  chats: [],
  actions: [],
  limits: [],
  rate: null,
  weeks: [
    {
      began: '2026-11-15T09:00:00Z',
      ended: '2026-11-22T09:00:00Z',
      ...TOKENS,
      worth: 24,
      percent: 40,
      projects: [
        { project: 'alpha', worth: 18, share: 30 },
        { project: 'beta', worth: 6, share: 10 },
      ],
      cause: { kind: 'chat', key: 'one', title: 'Kod → Krugovi', share: 0.8, above: 1.5 },
    },
    {
      began: '2026-11-08T09:00:00Z',
      ended: '2026-11-15T09:00:00Z',
      ...TOKENS,
      worth: 6,
      percent: null,
      projects: [{ project: 'alpha', worth: 6, share: null }],
      cause: null,
    },
  ],
};

const ANALYSIS = {
  project: 'alpha',
  weeks: [
    {
      began: '2026-11-15T09:00:00Z',
      ended: '2026-11-22T09:00:00Z',
      ...TOKENS,
      worth: 18,
      share: 30,
      chats: 3,
      prompts: 20,
      per_prompt: 2,
      median: 170_000,
      p90: 320_000,
      opening: 42_000,
    },
  ],
  plan: true,
  steps: [{ ref: 'PJ14', title: 'Analiza potrošnje', worth: 12, seconds: 5400, chats: 1 }],
  unplanned: { worth: 6, seconds: 1800, chats: 2 },
  commits: [
    { hash: null, at: null, subject: null, worth: 3, seconds: 600 },
    {
      hash: 'd8e471d556b9f92c5e8ee395cb7768978463ec5b',
      at: '2026-11-20T08:00:00Z',
      subject: 'Restart workspace',
      worth: 15,
      seconds: 7200,
    },
  ],
};

function served() {
  const asked: string[] = [];
  serve({
    'GET /api/workspace/projects': () => ({
      projects: [
        { name: 'alpha', path: '/work/alpha', gate: null, plan: null, chats: [], rounds: [] },
      ],
      restart: { sessions: 0, working: [], scripts: [], pending: null },
    }),
    'POST /api/workspace/opened': () => ({ ok: true }),
    'GET /api/workspace/commands': () => ({ commands: [] }),
    'GET /api/memory/waiting': () => ({ count: 0 }),
    'GET /api/workspace/spend': (request) => {
      const project = new URL(request.url).searchParams.get('project');
      asked.push(project ?? '');
      return project === null ? MONTH : ANALYSIS;
    },
  });
  vi.stubGlobal('open', vi.fn());
  return asked;
}

test('the weeks show each project share of the weekly window and what carried a week above', async () => {
  served();
  open('/workspace?view=spend', OWNER);
  const weeks = await screen.findByRole('region', { name: 'Po tjednima' });
  within(weeks).getByRole('row', { name: /^Tjedan .* Tjedno Alpha Beta Iznad prosjeka$/ });
  within(weeks).getByRole('row', { name: /24,00 \$ 40 % ≈ 30 % ≈ 10 % \+150 % Kod → Krugovi$/ });
  within(weeks).getByRole('row', { name: /6,00 \$ · 6,00 \$ ·$/ });
});

test('a project opens its analysis by week, plan step and commit, and goes back', async () => {
  const asked = served();
  const { user } = open('/workspace?view=spend', OWNER);
  const projects = await screen.findByRole('region', { name: 'Po projektima' });
  await user.click(within(projects).getByRole('button', { name: 'Alpha' }));
  const weeks = await screen.findByRole('region', { name: 'Po tjednima' });
  within(weeks).getByRole('row', { name: /18,00 \$ ≈ 30 % 170 k 320 k 2 42 k 3$/ });
  const steps = screen.getByRole('region', { name: 'Po koracima plana' });
  within(steps).getByRole('row', { name: 'PJ14 Analiza potrošnje 12,00 $ 1:30' });
  within(steps).getByRole('row', { name: 'Bez koraka 6,00 $ 0:30' });
  const commits = screen.getByRole('region', { name: 'Po commitima' });
  within(commits).getByRole('row', { name: 'Još necommitano 3,00 $ 0:10' });
  within(commits).getByRole('row', { name: /^d8e471d .* Restart workspace 15,00 \$ 2:00$/ });
  expect(asked).toEqual(['', 'alpha']);
  await user.click(screen.getByRole('button', { name: 'Natrag na potrošnju' }));
  await screen.findByRole('region', { name: 'Po projektima' });
});
