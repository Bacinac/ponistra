// Antigravity's limits come from `agy usage --json`: each group of models with its weekly and
// five-hour windows, a group not used yet left out, and a shape not known said aloud.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-antigravity-'));
process.env.HOME = HOME;
const BIN = join(HOME, '.local/bin');
mkdirSync(BIN, { recursive: true });
const SAID = join(HOME, 'said.json');

writeFileSync(
  join(BIN, 'agy'),
  `#!/bin/sh\n[ "$1 $2" = "usage --json" ] && exec cat ${SAID}\nexit 2\n`,
);
chmodSync(join(BIN, 'agy'), 0o755);

const { antigravity } = await import('./antigravity.mjs');

const said = (groups, status = 'SUCCESS') =>
  writeFileSync(SAID, JSON.stringify({ status, command: { name: 'usage', data: { groups } } }));

const bucket = (window, left, reset) => ({
  id: window,
  window,
  remaining_fraction: left,
  reset_time: reset,
});

test('the first group gives the session and the week, and every other group one row at its fullest window', async () => {
  said([
    {
      name: 'Gemini Models',
      buckets: [
        bucket('weekly', 0.75, '2026-12-12T10:55:12Z'),
        bucket('5h', 0.5, '2026-12-05T15:55:12Z'),
      ],
    },
    {
      name: 'Claude and GPT models',
      buckets: [
        bucket('weekly', 0.9, '2026-12-12T09:00:00Z'),
        bucket('5h', 0.6, '2026-12-05T14:00:00Z'),
      ],
    },
  ]);
  assert.deepEqual(await antigravity.limits(), {
    windows: [
      { kind: 'week', name: null, percent: 25, resets: '2026-12-12T10:55:12.000Z' },
      { kind: 'session', name: null, percent: 50, resets: '2026-12-05T15:55:12.000Z' },
      { kind: 'model', name: 'Claude and GPT', percent: 40, resets: '2026-12-05T14:00:00.000Z' },
    ],
    credits: null,
    error: null,
  });
});

test('a group no model of it has used yet gives no row', async () => {
  said([
    { name: 'Gemini Models', buckets: [bucket('weekly', 0.75, '2026-12-12T10:55:12Z')] },
    {
      name: 'Claude and GPT models',
      buckets: [
        { id: '3p-weekly', window: 'weekly', remaining_fraction: 1 },
        { id: '3p-5h', window: '5h', remaining_fraction: 1, reset_time: null },
      ],
    },
  ]);
  assert.deepEqual((await antigravity.limits()).windows, [
    { kind: 'week', name: null, percent: 25, resets: '2026-12-12T10:55:12.000Z' },
  ]);
});

test('a window or an answer not known is said aloud instead of guessed', async () => {
  said([
    {
      name: 'Gemini Models',
      buckets: [bucket('daily', 0.5, '2026-12-05T15:55:12Z')],
    },
  ]);
  assert.deepEqual(await antigravity.limits(), {
    windows: null,
    credits: null,
    error: 'unread: window daily',
  });
  said([], 'FAILED');
  assert.deepEqual(await antigravity.limits(), {
    windows: null,
    credits: null,
    error: 'unread: status FAILED',
  });
});
