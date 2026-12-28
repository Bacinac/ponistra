// The accounts this service keeps and the limits a turn tells of each, over a home of its own.
// Run: node --test workspace/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-accounts-'));
process.env.HOME = HOME;
mkdirSync(join(HOME, '.claude'));
const STORE = join(HOME, '.claude', 'ponistra-accounts.json');
const TOKEN = (letter) => `sk-ant-oat01-${letter.repeat(40)}`;

const { accountOf, accountsOf, heard, limitsOf, pinned, removed, unpinned, windowsFrom } =
  await import('./accounts.mjs');

after(() => rmSync(HOME, { recursive: true, force: true }));

const RESETS = 1797562800;
const told = (windows) => ({ status: 'allowed', unifiedWindows: windows });

test("a model's week goes by the model's name, never by the key the API gives it", () => {
  const { windows, unknown } = windowsFrom(
    told({
      five_hour: { utilization: 0.25, resetsAt: RESETS - 7 },
      seven_day: { utilization: 0.14, resetsAt: RESETS },
      seven_day_overage_included: { utilization: 0.151, resetsAt: RESETS },
    }),
  );
  assert.deepEqual(
    windows.map(({ kind, name, percent }) => [kind, name, percent]),
    [
      ['session', null, 25],
      ['week', null, 14],
      ['model', 'Fable', 15.1],
    ],
  );
  assert.equal(windows[0].resets, new Date(RESETS * 1000).toISOString());
  assert.deepEqual(unknown, []);
});

test('a window of a name not known is said, and is no window to show', () => {
  const info = told({
    seven_day: { utilization: 0.14, resetsAt: RESETS },
    seven_day_harbour: { utilization: 0.5, resetsAt: RESETS },
  });
  assert.deepEqual(windowsFrom(info).unknown, ['seven_day_harbour']);
  assert.equal(heard('aaaa0001', info), false);
  const limits = limitsOf('aaaa0001');
  assert.deepEqual(
    limits.windows.map(({ kind, name }) => [kind, name]),
    [['week', null]],
  );
  assert.equal(limits.error, null);
  assert.equal(limits.unknown, 'seven_day_harbour');
  heard('aaaa0001', told({ seven_day: { utilization: 0.14, resetsAt: RESETS } }));
  assert.equal(limitsOf('aaaa0001').unknown, null);
});

test('limits without the week are not read, and what was heard before stays', () => {
  heard('aaaa0002', told({ seven_day: { utilization: 0.14, resetsAt: RESETS } }));
  heard('aaaa0002', told({ five_hour: { utilization: 0.2, resetsAt: RESETS } }));
  const limits = limitsOf('aaaa0002');
  assert.equal(limits.error, 'unread: seven_day');
  assert.deepEqual(
    limits.windows.map(({ kind }) => kind),
    ['week'],
  );
});

test('a turn refused at a window leaves that window full', () => {
  const info = {
    ...told({
      five_hour: { utilization: 0.98, resetsAt: RESETS },
      seven_day: { utilization: 0.3, resetsAt: RESETS },
    }),
    status: 'rejected',
    rateLimitType: 'five_hour',
  };
  assert.equal(heard('aaaa0003', info), true);
  assert.deepEqual(
    limitsOf('aaaa0003').windows.map(({ percent }) => percent),
    [100, 30],
  );
});

test("a turn refused at a model's limit fills that model's window, not the week", () => {
  const info = {
    ...told({
      seven_day: { utilization: 0.65, resetsAt: RESETS },
      seven_day_overage_included: { utilization: 0.99, resetsAt: RESETS },
    }),
    status: 'rejected',
    rateLimitType: 'seven_day_overage_included',
  };
  assert.equal(heard('aaaa0004', info), true);
  assert.deepEqual(
    limitsOf('aaaa0004').windows.map(({ kind, name, percent }) => [kind, name, percent]),
    [
      ['week', null, 65],
      ['model', 'Fable', 100],
    ],
  );
});

test("a model's window an answer leaves out stands until its reset", () => {
  const ahead = Date.now() / 1000 + 3600;
  const gone = Date.now() / 1000 - 3600;
  const week = { seven_day: { utilization: 0.35, resetsAt: ahead } };
  heard(
    'aaaa0005',
    told({ ...week, seven_day_overage_included: { utilization: 0.53, resetsAt: ahead } }),
  );
  heard('aaaa0005', told(week));
  assert.deepEqual(
    limitsOf('aaaa0005').windows.map(({ kind, name, percent }) => [kind, name, percent]),
    [
      ['week', null, 35],
      ['model', 'Fable', 53],
    ],
  );
  heard(
    'aaaa0006',
    told({ ...week, seven_day_overage_included: { utilization: 0.53, resetsAt: gone } }),
  );
  heard('aaaa0006', told(week));
  assert.deepEqual(
    limitsOf('aaaa0006').windows.map(({ kind }) => kind),
    ['week'],
  );
});

test("an account's limits outlast a restart of the service, each window until its reset", async () => {
  const ahead = Date.now() / 1000 + 3600;
  const gone = Date.now() / 1000 - 3600;
  heard('aaaa0007', {
    status: 'rejected',
    rateLimitType: 'seven_day_overage_included',
    unifiedWindows: {
      seven_day: { utilization: 0.78, resetsAt: ahead },
      seven_day_overage_included: { utilization: 1, resetsAt: ahead },
      five_hour: { utilization: 0.2, resetsAt: gone },
    },
  });
  const again = await import(`./accounts.mjs?restarted=${Date.now()}`);
  assert.deepEqual(
    again.limitsOf('aaaa0007').windows.map(({ kind, name, percent }) => [kind, name, percent]),
    [
      ['week', null, 78],
      ['model', 'Fable', 100],
    ],
  );
});

test('one sign-in kept twice is one account', () => {
  writeFileSync(
    STORE,
    JSON.stringify({
      active: 'bbbb0003',
      accounts: [
        { id: 'bbbb0001', name: 'Private', token: TOKEN('A') },
        { id: 'bbbb0002', name: 'Business', token: TOKEN('B') },
        { id: 'bbbb0003', name: 'Business', token: TOKEN('B') },
      ],
    }),
  );
  assert.deepEqual(accountsOf(), [
    { id: 'bbbb0001', name: 'Private', active: false },
    { id: 'bbbb0002', name: 'Business', active: true },
  ]);
  removed('bbbb0001');
  assert.deepEqual(accountsOf(), [{ id: 'bbbb0002', name: 'Business', active: true }]);
});

test('a chat kept to an account runs on it whichever one chats run on, until it is let go or the account is forgotten', () => {
  const chat = '11111111-2222-3333-4444-555555555555';
  writeFileSync(
    STORE,
    JSON.stringify({
      active: 'aaaa1111',
      accounts: [
        { id: 'aaaa1111', name: 'A', token: TOKEN('p') },
        { id: 'bbbb2222', name: 'B', token: TOKEN('q') },
      ],
    }),
  );
  assert.equal(accountOf(chat), 'aaaa1111');
  pinned(chat, 'bbbb2222');
  assert.equal(accountOf(chat), 'bbbb2222');
  assert.equal(accountOf('99999999-2222-3333-4444-555555555555'), 'aaaa1111');
  assert.throws(() => pinned(chat, 'cccc3333'), /invalid_account/);
  unpinned(chat);
  assert.equal(accountOf(chat), 'aaaa1111');
  pinned(chat, 'bbbb2222');
  removed('bbbb2222');
  assert.equal(accountOf(chat), 'aaaa1111');
  assert.deepEqual(
    accountsOf().map(({ id }) => id),
    ['aaaa1111'],
  );
});

test("a chat's shell gets the token of the chat's account, and nothing for an account no longer kept", () => {
  writeFileSync(
    STORE,
    JSON.stringify({
      accounts: [{ id: 'shell001', name: 'Shell', token: TOKEN('s') }],
      active: 'shell001',
    }),
  );
  const run = (id) =>
    spawnSync(process.execPath, [join(import.meta.dirname, 'token.mjs'), id], {
      env: { ...process.env, HOME },
      encoding: 'utf8',
    });
  const kept = run('shell001');
  assert.equal(kept.status, 0);
  assert.equal(kept.stdout, TOKEN('s'));
  const gone = run('gone0001');
  assert.equal(gone.status, 1);
  assert.equal(gone.stdout, '');
  assert.match(gone.stderr, /no longer kept in Projects/);
});

test('memory evidence is reviewed with the subscription and no tools', async () => {
  const { confirmsDecision } = await import('./accounts.mjs');
  writeFileSync(
    STORE,
    JSON.stringify({
      active: 'bbbb0001',
      accounts: [{ id: 'bbbb0001', name: 'Private', token: TOKEN('A') }],
    }),
  );
  const binary = join(HOME, 'reviewer');
  writeFileSync(
    binary,
    `#!/usr/bin/env node
    if (!process.env.CLAUDE_CODE_OAUTH_TOKEN || process.env.ANTHROPIC_API_KEY || !process.argv.includes('--strict-mcp-config') || process.argv[process.argv.indexOf('--tools') + 1] !== '') process.exit(1);
    let input = '';
    const said = { directive: 'MATCH', explained: 'MATCH\\n\\nEvery claim follows.', question: 'REVIEW', doubted: 'REVIEW\\n\\nTwo claims go beyond it.' };
    process.stdin.on('data', part => input += part).on('end', () => console.log(said[JSON.parse(input).answer] ?? 'MATCHES, I think'));
  `,
    { mode: 0o700 },
  );
  const judged = (answer) => confirmsDecision(binary, 'chat', { question: '', answer, record: {} });
  assert.deepEqual(await judged('directive'), { confirmed: true, why: null });
  assert.deepEqual(await judged('explained'), { confirmed: true, why: null });
  assert.deepEqual(await judged('question'), { confirmed: false, why: null });
  // Its reason for a refusal is told the chat, which can then say what is missing.
  assert.deepEqual(await judged('doubted'), {
    confirmed: false,
    why: 'Two claims go beyond it.',
  });
  await assert.rejects(judged('unclear'), /invalid_memory_review/);
});
