// What Ponistra's tools ask of the workspace for a chat (SA3): projects.mjs run as the workspace runs
// it, over a stand-in for Claude Code, and asked over HTTP as Ponistra asks it. It runs from a copy
// beside the image's node_modules, as the image runs it. Run: node --test workspace/
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';

const MODULES = '/etc/ponistra/node_modules';
const HOME = mkdtempSync(join(tmpdir(), 'ponistra-projects-'));
const ROOT = join(HOME, 'code');
const FOLDER = join(ROOT, 'project');
const SERVICE = join(HOME, 'service');
const LOG = join(HOME, 'log');
const SESSIONS = join(HOME, '.claude', 'sessions');
const ROUNDS = join(HOME, '.claude', 'ponistra-rounds');
const HOSTED = join(HOME, '.claude', 'ponistra-hosted.json');
const BINARY = join(HOME, '.local/share/claude/versions/9.9.9');
const COMMANDS = join(HOME, '.claude', 'ponistra-commands');
const HANDOVERS = join(HOME, '.claude', 'ponistra-handovers.json');
// While this file is there, the API refuses every turn, as at the plan's limit.
const REFUSING = join(HOME, 'refusing');
// What a turn on an account's token tells of that account's limits, by token:
// {session, week, resets}, shares as fractions and the end of both windows in seconds.
const LIMITS = join(HOME, 'limits.json');
const TOKEN = 'workspace-token';
const URL_OF = 'http://127.0.0.1:8081/ponistra';
for (const folder of [
  join(FOLDER, '.git'),
  join(HOME, '.claude', 'projects'),
  SERVICE,
  LOG,
  SESSIONS,
  dirname(BINARY),
  join(HOME, '.local/bin'),
])
  mkdirSync(folder, { recursive: true });
writeFileSync(
  join(HOME, '.claude.json'),
  JSON.stringify({
    mcpServers: {
      ponistra: {
        type: 'http',
        url: 'http://ponistra.invalid/api/mcp',
        headers: { Authorization: 'Bearer owner' },
      },
    },
  }),
);

// Claude Code as far as these paths need it: it registers idle, answers each message and keeps
// what it was told; a message beginning `work long` it works on until it is interrupted, and on an
// account's token each turn tells that account's limits.
writeFileSync(
  BINARY,
  `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
const named = args.find((each) => each.startsWith('--session-id=') || each.startsWith('--resume='));
const session = named ? named.split('=')[1] : 'measure';
const log = join(${JSON.stringify(LOG)}, session + '.jsonl');
const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null;
appendFileSync(log, JSON.stringify({ args, token }) + '\\n');
const limits = () => {
  try {
    return JSON.parse(readFileSync(${JSON.stringify(LIMITS)}, 'utf8'))[token] ?? null;
  } catch {
    return null;
  }
};
let working = false;
if (named) {
  const stat = readFileSync('/proc/self/stat', 'latin1');
  writeFileSync(join(${JSON.stringify(SESSIONS)}, process.pid + '.json'), JSON.stringify({
    pid: process.pid, sessionId: session, cwd: process.cwd(), startedAt: Date.now(),
    procStart: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19], status: 'idle', updatedAt: Date.now(),
  }));
}
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
let rest = '';
process.stdin.on('data', (part) => {
  rest += part;
  let at;
  while ((at = rest.indexOf('\\n')) >= 0) {
    const line = rest.slice(0, at);
    rest = rest.slice(at + 1);
    appendFileSync(log, line + '\\n');
    const message = JSON.parse(line);
    const subtype = message.request?.subtype;
    if (message.type === 'user') {
      const refusing = existsSync(${JSON.stringify(REFUSING)});
      const told = token && limits();
      if (told) out({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', unifiedWindows: {
        five_hour: { utilization: told.session, resetsAt: told.resets }, seven_day: { utilization: told.week, resetsAt: told.resets } } } });
      const text = message.message.content.find((part) => part.type === 'text')?.text ?? '';
      if (text.startsWith('work long') || (text.startsWith('Ovaj razgovor') && existsSync(log + '.delay'))) {
        working = true;
        continue;
      }
      const answer = text.startsWith('Ovaj razgovor') && existsSync(log + '.state') ? readFileSync(log + '.state', 'utf8') : 'heard';
      out({ type: 'assistant', message: { content: [{ type: 'text', text: refusing ? 'limit reached' : answer }] } });
      out({ type: 'result', subtype: 'success', is_error: refusing, result: 'done', session_id: session });
    } else if (subtype === 'get_usage') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { rate_limits_available: true, rate_limits: { five_hour: { utilization: 1, resets_at: '2026-12-04T03:00:00Z' }, seven_day: { utilization: 1, resets_at: '2026-12-08T09:00:00Z' } } } } });
    } else if (subtype === 'initialize') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { models: [{ value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus-5-5' }] } } });
    } else if (subtype) {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: {} } });
      if (subtype === 'interrupt' && working) {
        working = false;
        out({ type: 'result', subtype: 'success', is_error: false, result: 'stopped', session_id: session });
      }
    }
  }
});
`,
  { mode: 0o755 },
);
symlinkSync(BINARY, join(HOME, '.local/bin/claude'));

const here = dirname(fileURLToPath(import.meta.url));
for (const name of readdirSync(here))
  if (name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
    copyFileSync(join(here, name), join(SERVICE, name));
symlinkSync(MODULES, join(SERVICE, 'node_modules'));

let service;
let errors = '';
// Ponistra, which hears what changed and takes it.
const ponistra = createServer((request, response) => {
  let body = '';
  request.on('data', (part) => {
    body += part;
  });
  request.on('end', () => {
    response.writeHead(200, { 'content-type': 'application/json' });
    if (request.url === '/api/workspace/context') {
      const { engine, folder, query } = JSON.parse(body);
      assert.equal(request.headers.authorization, 'Bearer ' + TOKEN);
      return response.end(
        JSON.stringify({
          supplement: query.startsWith('topic ') ? [engine, folder, query].join(' ') : '',
        }),
      );
    }
    response.end(
      request.url === '/api/workspace/worked' ? '{"read": {}, "last": {}, "removal": null}' : '{}',
    );
  });
});

const asked = async (method, path, body) => {
  const answer = await fetch(`${URL_OF}/${path}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  });
  return { status: answer.status, body: await answer.json() };
};

const until = async (what, within = 10000) => {
  const since = Date.now();
  for (;;) {
    const found = await what();
    if (found) return found;
    if (Date.now() - since > within) throw new Error(`not within ${within} ms: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

const readJson = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
const markOf = (session) => readJson(HOSTED)?.find((each) => each.session === session)?.mark;
const told = (session) =>
  existsSync(join(LOG, `${session}.jsonl`))
    ? readFileSync(join(LOG, `${session}.jsonl`), 'utf8')
        .split('\n')
        .slice(0, -1)
        .map((line) => JSON.parse(line))
    : [];
const saidTo = (session) =>
  told(session)
    .filter((each) => each.type === 'user')
    .map((each) => each.message.content.find((part) => part.type === 'text')?.text ?? '');

const startService = async () => {
  service = spawn(process.execPath, [join(SERVICE, 'projects.mjs')], {
    cwd: SERVICE,
    env: {
      ...process.env,
      HOME,
      PONISTRA_ROOT: ROOT,
      PONISTRA_WORKSPACE_TOKEN: TOKEN,
      PONISTRA_PUBLIC_URL: `http://127.0.0.1:${ponistra.address().port}`,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  service.stderr.on('data', (part) => {
    errors = (errors + part).slice(-4000);
  });
  await until(async () => {
    try {
      return (await asked('GET', 'projects')).status === 200;
    } catch {
      return false;
    }
  }).catch((error) => {
    throw new Error(`the service did not start: ${errors}`, { cause: error });
  });
};

before(async () => {
  assert.ok(existsSync(MODULES), `the workspace's image keeps its modules in ${MODULES}`);
  await new Promise((resolve) => ponistra.listen(0, '127.0.0.1', resolve));
  await startService();
});

after(() => {
  service?.kill();
  ponistra.close();
});

test('a chat opens a round it coordinates, its chats report to it, and messages reach each chat', async (t) => {
  let passed = false;
  t.after(() => {
    if (!passed && errors) console.error(errors);
  });
  const begun = await asked('POST', 'commands', {
    id: 1,
    kind: 'chat',
    folder: FOLDER,
    text: 'divide the work',
  });
  assert.equal(begun.status, 200);
  const coordinator = begun.body.session;
  const lead = await until(() => markOf(coordinator));
  const [{ args }] = await until(() => told(coordinator).length && told(coordinator));
  const server = JSON.parse(
    args.find((each) => each.startsWith('--mcp-config=')).slice('--mcp-config='.length),
  ).mcpServers.ponistra;
  assert.equal(server.headers['X-Ponistra-Chat'], lead);
  const evidence = async (text, record = {}) =>
    (await asked('POST', 'agents/evidence', { caller: lead, text, record })).body.error;
  assert.match(await evidence('wrong'), /^unverified_source: not_an_owner_message: /);
  // A fact observed names the check it failed; a SvelteKit route is a path like any other.
  const observed = (cause) => ({ grade: 'fact', origin: 'agent', cause });
  assert.match(await evidence('short', observed('a.ts')), /^unverified_source: excerpt_too_short/);
  const excerpt = '@max-md:[--fp-mark:0.85]';
  assert.match(await evidence(excerpt, observed('')), /^unverified_source: no_cause/);
  assert.match(await evidence(excerpt, observed('../x')), /^unverified_source: cause_not_a_path/);
  assert.match(
    await evidence(excerpt, observed('ui/src/routes/(app)/[id]/+page.svelte')),
    /^unverified_source: not_at_head: /,
  );
  // The owner's own words reach the reviewer, which has no account to ask here and is named so.
  const spoken = join(
    HOME,
    '.claude',
    'projects',
    FOLDER.replace(/[^a-zA-Z0-9]/g, '-'),
    `${coordinator}.jsonl`,
  );
  mkdirSync(dirname(spoken), { recursive: true });
  const line = (type, content, timestamp) =>
    `${JSON.stringify({ type, timestamp, message: { role: type, content } })}\n`;
  writeFileSync(
    spoken,
    line('user', 'divide the work', '2026-12-26T10:00:00.000Z') +
      line(
        'assistant',
        [{ type: 'text', text: 'Is the density intended?' }],
        '2026-12-26T10:01:00Z',
      ) +
      line('user', 'it is intended', '2026-12-26T10:02:00.000Z') +
      line(
        'user',
        [{ type: 'tool_result', tool_use_id: 'read', content: 'x'.repeat(1024 * 1024) }],
        '2026-12-26T10:02:30.000Z',
      ) +
      line('user', 'is it written now', '2026-12-26T10:03:00.000Z'),
  );
  // A short answer stays citable after the owner says more, read with the question it answers,
  // however much the tools said since.
  for (const text of ['divide the work', 'it is intended'])
    assert.equal(await evidence(text), 'memory_reviewer_unavailable');
  assert.match(await evidence('it is'), /^unverified_source: not_an_owner_message/);
  rmSync(spoken);

  assert.deepEqual(await asked('POST', 'agents/chats', {}), {
    status: 403,
    body: { error: 'not_a_chat' },
  });
  const alone = await asked('POST', 'agents/chats', { caller: lead });
  assert.equal(alone.body.me.id, coordinator);
  assert.deepEqual(alone.body.rounds, []);

  assert.equal(
    (
      await asked('POST', 'agents/rounds', {
        caller: lead,
        round: 'project-3',
        title: 'Unknown model',
        chats: ['x'],
        model: 'nope',
      })
    ).body.error,
    'invalid_model',
  );
  const opened = await asked('POST', 'agents/rounds', {
    caller: lead,
    round: 'project-1',
    title: 'Two tasks',
    chats: ['Task one', 'Task two'],
    start: true,
    model: 'opus',
  });
  assert.equal(opened.status, 200);
  assert.equal(opened.body.round, 'project-1');
  assert.equal(
    (
      await asked('POST', 'agents/rounds', {
        caller: lead,
        round: 'project-1',
        title: 'Again',
        chats: ['x'],
      })
    ).body.error,
    'round_exists',
  );
  // Opened again as it was, its first answer not heard, it is the same round and no other.
  assert.deepEqual(
    await asked('POST', 'agents/rounds', {
      caller: lead,
      round: 'project-1',
      title: 'Two tasks',
      chats: ['Task one', 'Task two'],
      start: true,
      model: 'opus',
    }),
    opened,
  );
  assert.equal(readJson(join(ROUNDS, 'project-1.json')).chats.length, 2);
  assert.equal(
    (
      await asked('POST', 'agents/rounds', {
        caller: lead,
        round: 'project-2',
        title: 'None',
        chats: [],
      })
    ).body.error,
    'invalid_chats',
  );
  const round = await until(() => {
    const kept = readJson(join(ROUNDS, 'project-1.json'));
    return kept?.chats.every((chat) => chat.sessionId && markOf(chat.sessionId)) && kept;
  });
  assert.equal(round.coordinator, coordinator);
  assert.equal(round.folder, FOLDER);
  const [one, two] = round.chats.map((chat) => chat.sessionId);
  const begins = (session, task) =>
    saidTo(session).some(
      (text) => text.startsWith(`${task}\n\n`) && text.includes('`report_to_round`'),
    );
  await until(() => begins(one, 'Task one') && begins(two, 'Task two'));
  assert.equal(round.model, 'opus');
  assert.ok(told(one).some(({ args }) => args.includes('--model=opus')));

  const reported = await asked('POST', 'agents/report', {
    caller: markOf(one),
    state: 'done',
    text: 'branch one, all green',
  });
  assert.equal(reported.body.state, 'done');
  await until(() =>
    saidTo(coordinator).some(
      (text) => text.includes(`from="${one}"`) && text.includes('DONE: branch one, all green'),
    ),
  );
  assert.deepEqual(
    (
      await asked('POST', 'agents/report', {
        caller: markOf(one),
        state: 'done',
        text: 'branch one, all green',
      })
    ).body,
    reported.body,
  );
  assert.equal(
    (await asked('POST', 'agents/report', { caller: lead, state: 'done', text: 'x' })).body.error,
    'not_in_round',
  );
  assert.equal(
    (await asked('POST', 'agents/report', { caller: markOf(two), state: 'over', text: 'x' })).body
      .error,
    'invalid_state',
  );

  const seen = await asked('POST', 'agents/chats', { caller: lead });
  const byId = new Map(seen.body.chats.map((chat) => [chat.id, chat]));
  assert.deepEqual([byId.get(one).round, byId.get(one).role], ['project-1', 'chat']);
  assert.equal(seen.body.me.role, 'coordinator');
  const [shown] = seen.body.rounds;
  assert.deepEqual(
    shown.chats.map(({ task, report }) => [task, report?.state ?? null]),
    [
      ['Task one', 'done'],
      ['Task two', null],
    ],
  );

  // The page and the owner's notices go by what stands of the reports of the chats at rest.
  const listedRound = async () =>
    (await asked('GET', 'projects')).body.projects
      .flatMap((project) => project.rounds)
      .find((each) => each.id === 'project-1');
  const resting = await until(async () => {
    const found = await listedRound();
    return found?.chats.every((chat) => chat.state === 'idle') && found;
  });
  assert.deepEqual(
    resting.chats.map(({ shown, report }) => [shown, report?.text ?? null]),
    [
      ['done', 'branch one, all green'],
      ['unreported', null],
    ],
  );
  assert.equal(resting.finished, false);
  await asked('POST', 'agents/report', {
    caller: markOf(two),
    state: 'waiting',
    text: 'which branch?',
  });
  assert.deepEqual((await listedRound()).chats[1].shown, 'waiting');
  await asked('POST', 'agents/report', { caller: markOf(two), state: 'done', text: 'branch two' });
  assert.equal((await listedRound()).finished, true);

  assert.deepEqual(
    (await asked('POST', 'agents/message', { caller: lead, to: two, text: 'how far?' })).body,
    { to: two },
  );
  await until(() =>
    saidTo(two).some(
      (text) =>
        text.startsWith(`<cross-session-message from="${coordinator}"`) &&
        text.includes('how far?'),
    ),
  );
  // The report said twice reached the coordinator once, as the later ones have by now.
  await until(() => saidTo(coordinator).some((text) => text.includes('DONE: branch two')));
  assert.equal(
    saidTo(coordinator).filter((text) => text.includes('DONE: branch one, all green')).length,
    1,
  );
  assert.equal(
    (await asked('POST', 'agents/message', { caller: lead, to: 'nobody', text: 'x' })).body.error,
    'no_chat',
  );
  assert.equal(
    (await asked('POST', 'agents/message', { caller: lead, to: coordinator, text: 'x' })).body
      .error,
    'own_chat',
  );

  assert.equal(
    (
      await asked('POST', 'agents/round', {
        caller: markOf(one),
        round: 'project-1',
        mark: 'close',
      })
    ).body.error,
    'not_coordinator',
  );
  // A mark given again stands as it was given first.
  assert.equal(
    (await asked('POST', 'agents/round', { caller: lead, round: 'project-1', mark: 'start' })).body
      .started,
    opened.body.started,
  );
  const closing = await asked('POST', 'agents/round', {
    caller: lead,
    round: 'project-1',
    mark: 'close',
  });
  assert.ok(closing.body.closed);
  assert.deepEqual(
    await asked('POST', 'agents/round', { caller: lead, round: 'project-1', mark: 'close' }),
    closing,
  );
  assert.equal(
    (await asked('POST', 'agents/round', { caller: lead, round: 'project-1', mark: 'start' })).body
      .error,
    'round_closed',
  );
  assert.ok(
    (await asked('POST', 'agents/round', { caller: lead, round: 'project-1', mark: 'done' })).body
      .done,
  );
  const closed = readJson(join(ROUNDS, 'project-1.json'));
  assert.ok(closed.closed && closed.done);
  passed = true;
});

test('a chat of a round that reported its task done stops running once it has rested, and stays in its round', async () => {
  const coordinator = (
    await asked('POST', 'commands', { id: 671, kind: 'chat', folder: FOLDER, text: 'lead' })
  ).body.session;
  const lead = await until(() => markOf(coordinator));
  await asked('POST', 'agents/rounds', {
    caller: lead,
    round: 'project-6',
    title: 'Rest',
    chats: ['Rest task'],
    start: true,
  });
  const file = join(ROUNDS, 'project-6.json');
  const round = await until(() => {
    const kept = readJson(file);
    return kept?.chats.every((chat) => chat.sessionId && markOf(chat.sessionId)) && kept;
  });
  const member = round.chats[0].sessionId;
  await asked('POST', 'agents/report', {
    caller: markOf(member),
    state: 'done',
    text: 'all green',
  });
  const listed = async () =>
    (await asked('GET', 'projects')).body.projects
      .flatMap((project) => project.rounds)
      .find(({ id }) => id === 'project-6').chats[0];
  await until(async () => (await listed()).state === 'idle');
  assert.ok(markOf(member));
  // The fake engine keeps no transcript; one written long ago is what a rested chat leaves.
  const transcript = join(
    HOME,
    '.claude',
    'projects',
    FOLDER.replace(/[^a-zA-Z0-9]/g, '-'),
    `${member}.jsonl`,
  );
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(
    transcript,
    `${JSON.stringify({ type: 'custom-title', customTitle: 'Rest task', sessionId: member })}\n`,
  );
  const long = new Date(Date.now() - 10 * 60 * 1000);
  utimesSync(transcript, long, long);
  const reported = readJson(file);
  reported.chats[0].report.at = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  writeFileSync(file, JSON.stringify(reported));
  await until(() => !markOf(member));
  const shown = await listed();
  assert.deepEqual([shown.state, shown.shown, shown.report?.text], ['closed', 'done', 'all green']);
  rmSync(file);
});

test('an archived chat another chat writes to is on the page again', async () => {
  const [from, to] = await Promise.all(
    [501, 502].map(
      async (id) =>
        (await asked('POST', 'commands', { id, kind: 'chat', folder: FOLDER, text: 'look' })).body
          .session,
    ),
  );
  const caller = await until(() => markOf(from));
  await until(() => markOf(to) && saidTo(to).length);
  const archived = join(HOME, '.claude', 'ponistra-archived.json');
  const isArchived = () => (readJson(archived) ?? []).some(({ id }) => id === to);
  writeFileSync(archived, JSON.stringify([{ id: to, label: null, at: Date.now() + 60_000 }]));
  await asked('GET', 'projects');
  assert.ok(isArchived());
  assert.deepEqual((await asked('POST', 'agents/message', { caller, to, text: 'go on' })).body, {
    to,
  });
  await until(() => saidTo(to).some((text) => text.includes('go on')));
  assert.ok(!isArchived());
});

test('what a chat changed in its tree is read beside the listing and shown once read', async () => {
  const tree = join(FOLDER, '.worktrees', 'read');
  const kept = join(HOME, '.claude', 'projects', tree.replace(/[^a-zA-Z0-9]/g, '-'));
  for (const each of [tree, kept]) mkdirSync(each, { recursive: true });
  const git = (...args) =>
    execFileSync('git', ['-C', tree, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args]);
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'first');
  const written = join(tree, 'new.txt');
  writeFileSync(written, 'one\ntwo\n');
  const chat = '33333333-3333-4333-8333-333333333333';
  const lines = [
    { type: 'custom-title', customTitle: 'Writes', sessionId: chat },
    {
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: written } }] },
    },
  ];
  writeFileSync(
    join(kept, `${chat}.jsonl`),
    lines.map((line) => `${JSON.stringify(line)}\n`).join(''),
  );
  const file = join(ROUNDS, 'project-5.json');
  const now = new Date().toISOString();
  writeFileSync(
    file,
    JSON.stringify({
      round: 'project-5',
      folder: tree,
      coordinator: null,
      created: now,
      started: now,
      chats: [{ prompt: 'Task', sessionId: chat }],
    }),
  );
  const changes = async () => {
    const { projects } = (await asked('GET', 'projects')).body;
    return projects.flatMap((each) => each.rounds).find(({ id }) => id === 'project-5').chats[0]
      .changes;
  };
  assert.equal(await changes(), null);
  assert.deepEqual(await until(changes), { files: 1, added: 2, removed: 0 });
  rmSync(file);
});

test('a round in a worktree stands under its project alone, with its coordinator and chats by name', async () => {
  const tree = join(FOLDER, '.worktrees', 'branch');
  const kept = (folder) => join(HOME, '.claude', 'projects', folder.replace(/[^a-zA-Z0-9]/g, '-'));
  for (const each of [tree, kept(FOLDER), kept(tree)]) mkdirSync(each, { recursive: true });
  const [lead, chat] = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
  ];
  const title = (folder, id, customTitle) =>
    writeFileSync(
      join(kept(folder), `${id}.jsonl`),
      `${JSON.stringify({ type: 'custom-title', customTitle, sessionId: id })}\n`,
    );
  title(FOLDER, lead, 'Leads');
  title(tree, chat, 'Works');
  const file = join(ROUNDS, 'project-4.json');
  const now = new Date().toISOString();
  writeFileSync(
    file,
    JSON.stringify({
      round: 'project-4',
      folder: tree,
      coordinator: lead,
      created: now,
      started: now,
      named: now,
      chats: [{ prompt: 'Task', sessionId: chat }],
    }),
  );

  const { projects } = (await asked('GET', 'projects')).body;
  const under = projects.filter((each) => each.rounds.some(({ id }) => id === 'project-4'));
  assert.deepEqual(
    under.map(({ path }) => path),
    [FOLDER],
  );
  const shown = under[0].rounds.find(({ id }) => id === 'project-4');
  assert.deepEqual([shown.coordinator.title, shown.chats[0].title], ['Leads', 'Works']);

  const begun = await asked('POST', 'commands', {
    id: 401,
    kind: 'chat',
    folder: FOLDER,
    text: 'look',
  });
  const caller = await until(() => markOf(begun.body.session));
  const seen = (await asked('POST', 'agents/chats', { caller })).body;
  assert.ok(seen.rounds.some(({ id }) => id === 'project-4'));
  assert.deepEqual(
    [lead, chat].map((id) => seen.chats.find((each) => each.id === id)?.title),
    ['Leads', 'Works'],
  );

  // A chat of the project joins it, and goes on where it ran.
  const joined = await asked('POST', 'commands', {
    id: 402,
    kind: 'move',
    session: begun.body.session,
    round: 'project-4',
  });
  assert.equal(joined.status, 200, joined.body.error);
  assert.ok(readJson(file).chats.some(({ sessionId }) => sessionId === begun.body.session));
  rmSync(file);
});

test('moving a chat withdraws only an automatic consolidation still waiting for its coordinator', async () => {
  const post = (id, fields) => asked('POST', 'commands', { id, ...fields });
  const chat = async (id, text) => {
    const { session } = (await post(id, { kind: 'chat', folder: FOLDER, text })).body;
    await until(() => saidTo(session).length && markOf(session));
    return session;
  };
  const coordinator = await chat(410, 'work long on this');
  const member = await chat(411, 'first task');
  const session = await chat(412, 'new task');
  const round = 'joining';
  const file = join(ROUNDS, round + '.json');
  const at = new Date().toISOString();
  writeFileSync(
    file,
    JSON.stringify({
      round,
      folder: FOLDER,
      coordinator,
      created: at,
      started: at,
      named: at,
      chats: [{ sessionId: member, report: { state: 'done', at, text: 'finished' } }],
    }),
  );
  const automatic = { kind: 'consolidate', round, auto: true, text: 'objedini sam od sebe' };
  assert.equal((await post(413, automatic)).body.state, 'sent');
  const move = { kind: 'move', round, session };
  assert.equal((await post(414, { ...move, session: member })).body.error, 'same_round');
  assert.equal(readJson(join(COMMANDS, '413.json')).state, 'sent');
  assert.equal((await post(415, move)).body.state, 'done');
  const withdrawn = readJson(join(COMMANDS, '413.json'));
  assert.deepEqual([withdrawn.state, withdrawn.error], ['failed', 'cancelled']);
  const listed = async () =>
    (await asked('GET', 'projects')).body.projects
      .flatMap((project) => project.rounds)
      .find((each) => each.id === round);
  const joined = await listed();
  assert.equal(joined.asked, null);
  assert.equal(joined.finished, false);
  assert.equal(joined.chats.at(-1).id, session);
  await post(416, { kind: 'say', session: coordinator, text: 'continue' });
  await until(() => saidTo(session).some((text) => text.includes(round)));
  assert.equal(saidTo(coordinator).includes(automatic.text), false);
  await asked('POST', 'agents/report', { caller: markOf(session), state: 'done', text: 'ready' });
  await until(async () => (await listed()).finished);
  await post(417, automatic);
  await until(() => saidTo(coordinator).includes(automatic.text));
  assert.equal(saidTo(coordinator).filter((text) => text === automatic.text).length, 1);
  rmSync(file);
});

test('the engines are listed with their state, and one not installed or unknown is refused by name', async () => {
  const listed = (await asked('GET', 'projects')).body;
  assert.deepEqual(
    listed.engines.map(({ name, installed }) => [name, installed]),
    [
      ['claude', true],
      ['codex', false],
      ['antigravity', false],
    ],
  );
  assert.deepEqual(
    await asked('POST', 'commands', {
      id: 101,
      kind: 'chat',
      folder: FOLDER,
      text: 'hello',
      engine: 'nothing',
    }),
    { status: 400, body: { error: 'invalid_engine' } },
  );
  assert.deepEqual(
    await asked('POST', 'commands', {
      id: 102,
      kind: 'chat',
      folder: FOLDER,
      text: 'hello',
      engine: 'codex',
    }),
    { status: 409, body: { error: 'not_installed' } },
  );
  assert.deepEqual(
    await asked('POST', 'commands', {
      id: 103,
      kind: 'chat',
      folder: FOLDER,
      text: 'hello',
      engine: 'codex',
      model: 'gpt-a',
    }),
    { status: 400, body: { error: 'invalid_model' } },
  );
  assert.deepEqual(
    await asked('POST', 'commands', {
      id: 104,
      kind: 'signin',
      text: 'claude',
      address: 'code#state',
    }),
    { status: 409, body: { error: 'not_signing_in' } },
  );
  assert.deepEqual(
    await asked('POST', 'commands', {
      id: 105,
      kind: 'signin',
      text: 'codex',
      address: 'http://localhost:1455/auth/callback?code=x',
    }),
    { status: 409, body: { error: 'not_signing_in' } },
  );
});

// A chat at rest handed over to a new one (SA10), by the command its owner sent, once it is done.
const handedOver = async (from, id, engine) => {
  const sent = await until(async () => {
    const answer = await asked('POST', 'commands', { id: id++, kind: 'chat', from, engine });
    return answer.body.error === 'chat_working' ? null : answer;
  });
  assert.deepEqual(sent, { status: 200, body: { state: 'sent', error: null, session: null } });
  return until(() => {
    const kept = readJson(join(COMMANDS, `${id - 1}.json`));
    return (kept?.state === 'done' || kept?.state === 'failed') && kept;
  });
};

test('a chat goes on in a new one begun with the handoff it wrote, in its place in its round', async () => {
  const begun = await asked('POST', 'commands', {
    id: 201,
    kind: 'chat',
    folder: FOLDER,
    text: 'work on it',
  });
  const from = begun.body.session;
  await until(() => markOf(from));
  writeFileSync(
    join(ROUNDS, 'project-3.json'),
    JSON.stringify({
      round: 'project-3',
      folder: FOLDER,
      coordinator: null,
      created: new Date().toISOString(),
      chats: [{ prompt: 'Task three', sessionId: from }],
    }),
  );

  const command = await handedOver(from, 202);
  assert.equal(command.state, 'done', command.error);
  const to = command.session;
  assert.notEqual(to, from);
  assert.ok(saidTo(from).at(-1).includes('skill `handoff`'));
  const [first] = await until(() => saidTo(to).length && saidTo(to));
  assert.ok(
    first.startsWith(
      `Nastavljaš razgovor „${from}” (sesija \`${from}\`, pogon Claude). Njegova predaja:\n\nheard\n\n`,
    ),
    first,
  );
  assert.ok(
    first.endsWith(
      'Chat si kruga `project-3` umjesto njega; koordinator ti je sesija `coordinator` iz `~/.claude/ponistra-rounds/project-3.json`.',
    ),
    first,
  );
  assert.deepEqual(
    readJson(HANDOVERS).map(({ from, to }) => [from, to]),
    [[from, to]],
  );
  assert.deepEqual(readJson(join(ROUNDS, 'project-3.json')).chats, [
    { prompt: 'Task three', sessionId: to },
  ]);
  await until(() => !markOf(from));

  // Each of the two names the other where it is read, the old one by the name its owner gave it.
  const kept = join(HOME, '.claude', 'projects', FOLDER.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(kept, { recursive: true });
  writeFileSync(
    join(kept, `${from}.jsonl`),
    `${JSON.stringify({ type: 'custom-title', customTitle: 'Old one', sessionId: from })}\n`,
  );
  writeFileSync(
    join(kept, `${to}.jsonl`),
    `${JSON.stringify({ type: 'custom-title', customTitle: 'New one', sessionId: to })}\n`,
  );
  const went = (await asked('GET', `chats/${to}`)).body;
  assert.deepEqual([went.from, went.to], [{ id: from, title: 'Old one', engine: 'claude' }, null]);
  const left = (await asked('GET', `chats/${from}`)).body;
  assert.deepEqual([left.from, left.to], [null, { id: to, title: 'New one', engine: 'claude' }]);

  assert.deepEqual(await asked('POST', 'commands', { id: 210, kind: 'chat', from: 'nobody' }), {
    status: 400,
    body: { error: 'invalid_session' },
  });
  assert.deepEqual(
    await asked('POST', 'commands', { id: 211, kind: 'chat', from, engine: 'nothing' }),
    { status: 400, body: { error: 'invalid_engine' } },
  );
});

test('a chat keeps working state through an engine handoff and refreshes its task memory', async () => {
  const { session } = (
    await asked('POST', 'commands', { id: 4011, kind: 'chat', folder: FOLDER, text: 'topic A' })
  ).body;
  const state = {
    goal: 'topic B',
    decisions: ['yes'],
    open_questions: ['when?'],
    facts: ['two'],
    actions: ['read'],
    next_action: 'ask',
  };
  const caller = await until(() => markOf(session));
  const read = async (caller) => (await asked('POST', 'agents/state', { caller })).body;
  await until(async () => (await read(caller)).latest_answer);
  assert.equal((await read(caller)).goal, 'topic A');
  assert.equal((await asked('POST', 'agents/state', { caller: session })).status, 403);
  assert.equal(
    (await asked('POST', 'agents/state', { caller, state: { decisions: 'yes' } })).status,
    400,
  );
  await asked('POST', 'commands', { id: 4012, kind: 'say', session, text: 'topic B' });
  await until(() => saidTo(session).length === 2);
  assert.deepEqual(
    told(session)
      .filter((entry) => entry.type === 'user')
      .map((entry) => entry.message.content[1].text.split('\n').at(-1)),
    ['A', 'B'].map((topic) => 'claude ' + FOLDER + ' topic ' + topic),
  );
  writeFileSync(join(LOG, session + '.jsonl.state'), JSON.stringify(state));
  const next = await handedOver(session, 4013);
  const inherited = await read(await until(() => markOf(next.session)));
  for (const key of Object.keys(state)) assert.deepEqual(inherited[key], state[key]);
  assert.ok((await until(() => saidTo(next.session)[0])).includes(JSON.stringify(state)));
});

test('a chat whose engine refuses its turn is read by the new one from its transcript', async (t) => {
  const begun = await asked('POST', 'commands', {
    id: 301,
    kind: 'chat',
    folder: FOLDER,
    text: 'work on it',
  });
  const from = begun.body.session;
  await until(() => markOf(from));
  await asked('POST', 'agents/state', {
    caller: markOf(from),
    state: { next_action: 'finish the test' },
  });
  writeFileSync(REFUSING, '');
  t.after(() => rmSync(REFUSING, { force: true }));

  const command = await handedOver(from, 302);
  assert.equal(command.state, 'done', command.error);
  const [first] = await until(() => saidTo(command.session).length && saidTo(command.session));
  const transcript = join(
    HOME,
    '.claude',
    'projects',
    FOLDER.replace(/[^a-zA-Z0-9]/g, '-'),
    `${from}.jsonl`,
  );
  assert.ok(
    first.includes(`Predaju nije mogao napisati, pa je cijeli u zapisu \`${transcript}\``),
    first,
  );
  assert.ok(!first.includes('limit reached'));
  assert.ok(first.includes('finish the test'));
});

test('a command asked again by its number is carried out once and answered as the first', async () => {
  const given = { id: 601, kind: 'chat', folder: FOLDER, text: 'only once' };
  const [first, second] = await Promise.all([
    asked('POST', 'commands', given),
    asked('POST', 'commands', given),
  ]);
  assert.equal(first.status, 200);
  assert.deepEqual(second, first);
  await until(() => saidTo(first.body.session).length);
  assert.deepEqual(await asked('POST', 'commands', given), first);
  assert.equal(
    readdirSync(LOG).filter((name) => saidTo(name.slice(0, -'.jsonl'.length)).includes('only once'))
      .length,
    1,
  );
  assert.deepEqual(
    await asked('POST', 'commands', { id: 601, kind: 'stop', session: first.body.session }),
    { status: 409, body: { error: 'known_command' } },
  );
});

test("a project that calls a topic has one chat of it: the first call begins it under the topic's name, the next one is told to it, and one archived is begun anew", async () => {
  const store = join(FOLDER, '.git', 'ponistra-call');
  const call = (topic, given) => {
    writeFileSync(join(store, `${topic}.written`), JSON.stringify(given));
    renameSync(join(store, `${topic}.written`), join(store, `${topic}.json`));
  };
  const chatOfTopic = (topic) =>
    readJson(join(HOME, '.claude', 'ponistra-calls.json'))?.find(
      (each) => each.folder === FOLDER && each.topic === topic,
    )?.session;
  const taken = (topic) => until(() => !existsSync(join(store, `${topic}.json`)));
  assert.ok(existsSync(store), 'the service makes the place a project writes its calls to');

  call('run-tests', { text: 'the run 1 began' });
  const first = await until(() => chatOfTopic('run-tests'));
  await until(() => saidTo(first).includes('the run 1 began'));
  await taken('run-tests');
  await until(() =>
    told(first).some(
      (each) => each.request?.subtype === 'rename_session' && each.request.title === 'run-tests',
    ),
  );

  call('run-tests', { text: 'the run 2 began' });
  await until(() => saidTo(first).includes('the run 2 began'));
  assert.equal(chatOfTopic('run-tests'), first);
  assert.equal(
    readdirSync(LOG).filter((name) =>
      saidTo(name.slice(0, -'.jsonl'.length)).some((text) => text.startsWith('the run ')),
    ).length,
    1,
  );

  call('mutations', { text: 'close the gaps' });
  const other = await until(() => chatOfTopic('mutations'));
  assert.notEqual(other, first);

  assert.equal(
    (await asked('POST', 'commands', { id: 651, kind: 'archive', session: first })).body.state,
    'done',
  );
  call('run-tests', { text: 'the run 3 began' });
  const second = await until(() => chatOfTopic('run-tests') !== first && chatOfTopic('run-tests'));
  await until(() => saidTo(second).includes('the run 3 began'));
  assert.ok(!saidTo(first).includes('the run 3 began'));

  const refused = (topic) => until(() => readJson(join(store, `${topic}.refused`))?.error);
  call('elsewhere', { text: 'on an account not kept', account: 'none-such' });
  assert.equal(await refused('elsewhere'), 'no_account');
  call('wordless', { text: ' ' });
  assert.equal(await refused('wordless'), 'invalid_text');
  await taken('elsewhere');
  await taken('wordless');
  assert.equal(chatOfTopic('elsewhere'), undefined);
  for (const session of [second, other])
    await asked('POST', 'commands', {
      id: 652 + [second, other].indexOf(session),
      kind: 'archive',
      session,
    });
});

test('with two accounts a reset waits on the account it was asked on and the weekly pause follows the one chats run on, and a chat closed while paused stays closed', async (t) => {
  const store = join(HOME, '.claude', 'ponistra-accounts.json');
  const tokens = { a: `sk-ant-oat01-${'a'.repeat(40)}`, b: `sk-ant-oat01-${'b'.repeat(40)}` };
  const inDays = (days) => Math.round(Date.now() / 1000 + days * 24 * 3600);
  const limited = (a, b) => writeFileSync(LIMITS, JSON.stringify({ [tokens.a]: a, [tokens.b]: b }));
  const command = (id) => readJson(join(COMMANDS, `${id}.json`));
  // Anything written among the rounds has the service look at what waits on a condition.
  const poked = () => writeFileSync(join(ROUNDS, 'poked'), String(Date.now()));
  const passed = async () => {
    poked();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  };
  const done = async (given) =>
    assert.equal((await asked('POST', 'commands', given)).body.state, 'done');
  t.after(() => {
    for (const file of [store, LIMITS, join(ROUNDS, 'poked')]) rmSync(file, { force: true });
    if (errors) console.error(errors);
  });

  limited(
    { session: 0.1, week: 0.8, resets: inDays(3) },
    { session: 0.1, week: 0.2, resets: inDays(7.5) },
  );
  writeFileSync(
    store,
    JSON.stringify({
      active: 'aaaa1111',
      accounts: [
        { id: 'aaaa1111', name: 'Ultra A', token: tokens.a },
        { id: 'bbbb2222', name: 'Ultra B', token: tokens.b },
      ],
    }),
  );
  const week = (account) => account.usage?.windows.find(({ kind }) => kind === 'week')?.percent;
  await until(async () => {
    const { accounts } = (await asked('GET', 'projects?measured')).body;
    return week(accounts[0]) === 80 && week(accounts[1]) === 20;
  });

  // The week's reset is that of the account chats ran on when it was asked for: chats moving onto
  // one whose week began later is none.
  assert.equal(
    (
      await asked('POST', 'commands', {
        id: 801,
        kind: 'chat',
        folder: FOLDER,
        text: 'after the reset',
        when: { on: 'reset' },
      })
    ).body.state,
    'waiting',
  );
  assert.equal(command(801).when.account, 'aaaa1111');
  await done({ id: 802, kind: 'account', text: 'bbbb2222' });
  const other = (
    await asked('POST', 'commands', { id: 803, kind: 'chat', folder: FOLDER, text: 'hello' })
  ).body.session;
  await until(() => saidTo(other).length);
  assert.equal(told(other)[0].token, tokens.b);
  await passed();
  assert.equal(command(801).state, 'waiting');
  limited(
    { session: 0.1, week: 0.6, resets: inDays(7.5) },
    { session: 0.1, week: 0.2, resets: inDays(7.5) },
  );
  await done({ id: 804, kind: 'account', text: 'aaaa1111' });
  await asked('POST', 'commands', { id: 805, kind: 'say', session: other, text: 'again' });
  await until(() => {
    poked();
    return command(801).state === 'done';
  });

  // Two chats at work on A, whose week is over their pause, are stopped.
  const paused = [];
  for (const id of [810, 811]) {
    await asked('POST', 'commands', {
      id,
      kind: 'chat',
      folder: FOLDER,
      text: 'work long',
      when: { on: 'time', at: new Date(Date.now() - 1000).toISOString(), pause: 50 },
    });
    const [session] = await until(() => command(id).sessions.length && command(id).sessions);
    await until(() => saidTo(session).length);
    paused.push(session);
  }
  const [worker, closed] = paused;
  await until(() => {
    poked();
    return command(810).paused.includes(worker) && command(811).paused.includes(closed);
  });
  await until(() => told(worker).some((each) => each.request?.subtype === 'interrupt'));

  // One closed meanwhile is held no longer, nor started again were it still listed.
  await done({ id: 812, kind: 'close', session: closed });
  assert.deepEqual(command(811).paused, []);
  writeFileSync(join(COMMANDS, '811.json'), JSON.stringify({ ...command(811), paused: [closed] }));

  // Chats now run on B, whose week is below the pause: the one stopped goes on there.
  await done({ id: 813, kind: 'account', text: 'bbbb2222' });
  await until(() => {
    poked();
    return saidTo(worker).some((text) => text.startsWith('Tjedni limit je opet ispod praga'));
  });
  assert.equal(told(worker).findLast((each) => each.args).token, tokens.b);
  await passed();
  assert.deepEqual([command(810).paused, command(811).paused], [[], []]);
  assert.equal(told(closed).filter((each) => each.args).length, 1);
  assert.ok(!markOf(closed));

  // A turn begun on B ends there, below its pause, though chats run on A by then, over it.
  await asked('POST', 'commands', {
    id: 820,
    kind: 'chat',
    folder: FOLDER,
    text: 'work long',
    when: { on: 'time', at: new Date(Date.now() - 1000).toISOString(), pause: 50 },
  });
  const [staying] = await until(() => command(820).sessions.length && command(820).sessions);
  await until(() => saidTo(staying).length);
  await done({ id: 821, kind: 'account', text: 'aaaa1111' });
  await passed();
  assert.deepEqual(command(820).paused, []);
  assert.ok(!told(staying).some((each) => each.request?.subtype === 'interrupt'));
  // B's week reaching the pause, as a turn of another chat on B tells, stops it.
  limited(
    { session: 0.1, week: 0.2, resets: inDays(7.5) },
    { session: 0.1, week: 0.9, resets: inDays(7.5) },
  );
  await done({ id: 822, kind: 'account', text: 'bbbb2222' });
  await asked('POST', 'commands', { id: 823, kind: 'say', session: other, text: 'on B' });
  await until(() => {
    poked();
    return told(staying).some((each) => each.request?.subtype === 'interrupt');
  });
});

test('a call that names an account begins its chat on that account and keeps it there, whichever one chats run on', async (t) => {
  const store = join(HOME, '.claude', 'ponistra-accounts.json');
  const calls = join(FOLDER, '.git', 'ponistra-call');
  const tokens = { a: `sk-ant-oat01-${'c'.repeat(40)}`, b: `sk-ant-oat01-${'d'.repeat(40)}` };
  const call = (topic, given) => {
    writeFileSync(join(calls, `${topic}.written`), JSON.stringify(given));
    renameSync(join(calls, `${topic}.written`), join(calls, `${topic}.json`));
  };
  const chatOfTopic = (topic) =>
    readJson(join(HOME, '.claude', 'ponistra-calls.json'))?.find(
      (each) => each.folder === FOLDER && each.topic === topic,
    )?.session;
  const tokenOf = (session) => told(session).findLast((each) => each.args)?.token;
  const startsOf = (session) => told(session).filter((each) => each.args).length;
  t.after(() => rmSync(store, { force: true }));
  writeFileSync(
    store,
    JSON.stringify({
      active: 'aaaa1111',
      accounts: [
        { id: 'aaaa1111', name: 'Ultra A', token: tokens.a },
        { id: 'bbbb2222', name: 'Business', token: tokens.b },
      ],
    }),
  );

  call('gaps', { text: 'close the gaps on B', account: 'bbbb2222' });
  const pinned = await until(() => chatOfTopic('gaps'));
  await until(() => saidTo(pinned).includes('close the gaps on B'));
  assert.equal(tokenOf(pinned), tokens.b);
  const free = (
    await asked('POST', 'commands', {
      id: 901,
      kind: 'chat',
      folder: FOLDER,
      text: 'on the account chats run on',
    })
  ).body.session;
  await until(() => saidTo(free).length);
  assert.equal(tokenOf(free), tokens.a);

  // Chats moving to another account, and back, leave it where it is; a call without an account too.
  assert.equal(
    (await asked('POST', 'commands', { id: 902, kind: 'account', text: 'bbbb2222' })).body.state,
    'done',
  );
  assert.equal(
    (await asked('POST', 'commands', { id: 903, kind: 'account', text: 'aaaa1111' })).body.state,
    'done',
  );
  call('gaps', { text: 'more gaps' });
  await until(() => saidTo(pinned).includes('more gaps'));
  assert.equal(tokenOf(pinned), tokens.b);
  assert.equal(startsOf(pinned), 1);

  // A call that names another account moves its chat there.
  call('gaps', { text: 'gaps on A', account: 'aaaa1111' });
  await until(() => saidTo(pinned).includes('gaps on A'));
  assert.equal(tokenOf(pinned), tokens.a);

  call('gaps', { text: 'nowhere', account: 'cccc3333' });
  assert.equal(await until(() => readJson(join(calls, 'gaps.refused'))?.error), 'no_account');
  assert.ok(!saidTo(pinned).includes('nowhere'));
  for (const [at, session] of [pinned, free].entries())
    await asked('POST', 'commands', { id: 910 + at, kind: 'archive', session });
});

const installCodex = () => {
  const bin = join(HOME, '.local/bin');
  const adapter = join(HOME, '.local/lib/node_modules/@agentclientprotocol/codex-acp');
  mkdirSync(adapter, { recursive: true });
  writeFileSync(join(adapter, 'package.json'), '{"version":"2.16.1"}');
  writeFileSync(join(bin, 'codex'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(
    join(bin, 'codex-acp'),
    `#!${process.execPath}
const { randomUUID } = require('node:crypto');
const options = (currentValue, effort = 'medium') => [
  { id: 'model', category: 'model', type: 'select', currentValue,
    options: ['gpt-a', 'gpt-b', 'gpt-6.3-astra', 'unavailable'].map((value) => ({ value, name: value })) },
  { id: 'reasoning_effort', category: 'thought_level', type: 'select', currentValue: effort,
    options: ['medium', 'high', 'max', 'refused'].map((value) => ({ value, name: value })) },
];
const out = (message) => console.log(JSON.stringify({ jsonrpc: '2.0', ...message }));
let turn;
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  const sessionId = params?.sessionId;
  if (method === 'initialize') out({ id, result: { protocolVersion: 1, agentCapabilities: { sessionCapabilities: { resume: {} } }, _meta: { steering: { supported: true } } } });
  if (method === 'session/new') out({ id, result: { sessionId: randomUUID(), configOptions: options('gpt-a') } });
  if (method === 'session/resume') out({ id, result: { configOptions: options('gpt-a') } });
  if (method === 'session/set_config_option') out({ id, result: { configOptions: params.configId === 'reasoning_effort'
    ? options('gpt-6.3-astra', params.value === 'refused' ? 'medium' : params.value) : options(params.value === 'unavailable' ? 'gpt-a' : params.value) } });
  if (method === 'session/prompt') {
    if (params.prompt[0]?.text?.startsWith('reject this')) out({ id, error: { code: -32603, message: 'private refusal' } });
    else turn = id;
  }
  if (method === '_session/steering') {
    out({ id, result: { outcome: 'injected' } });
    setTimeout(() => out({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'still running' } } } }), 20);
  }
  if (method === 'session/cancel') out({ id: turn, result: { stopReason: 'cancelled' } });
});
`,
    { mode: 0o755 },
  );
};

test('Codex inherits a Claude chat even if Claude cannot answer', async (t) => {
  installCodex();
  const { session } = (
    await asked('POST', 'commands', {
      id: 8751,
      kind: 'chat',
      folder: FOLDER,
      text: 'topic change',
    })
  ).body;
  const caller = await until(() => markOf(session));
  await asked('POST', 'agents/state', { caller, state: { decisions: ['chosen'] } });
  writeFileSync(REFUSING, '');
  t.after(() => rmSync(REFUSING, { force: true }));
  const next = await handedOver(session, 8752, 'codex');
  assert.equal(next.state, 'done');
  const page = await until(async () => {
    const { body } = await asked('GET', 'chats/' + next.session);
    return body.said?.length && body;
  });
  assert.ok(page.said[0].text.includes('"decisions":["chosen"]'));
  assert.equal(page.said.length, 1);
  const inherited = await asked('POST', 'agents/state', { caller: markOf(next.session) });
  assert.equal(inherited.body.goal, 'topic change');
  await asked('POST', 'commands', { id: 8759, kind: 'stop', session: next.session });
});

test('the open chat shows a steered answer before the job ends, once even after a refresh', async () => {
  installCodex();
  const result = await asked('POST', 'commands', {
    id: 8801,
    kind: 'chat',
    folder: FOLDER,
    engine: 'codex',
    text: 'work',
  });
  assert.equal(result.status, 200);
  const session = result.body.session;
  const question = { id: 8802, kind: 'say', session, text: 'status?' };
  assert.equal((await asked('POST', 'commands', question)).body.state, 'done');
  const latest = async () => (await asked('GET', 'chats/' + session)).body;
  await until(async () => (await latest()).said?.at(-1)?.text === 'still running');
  const page = await latest();
  assert.equal(page.state, 'working');
  assert.deepEqual(
    page.said.map(({ text }) => text),
    ['work', 'status?', 'still running'],
  );
  assert.deepEqual((await asked('GET', 'chats/' + session + '?before=0')).body.said, []);
  await asked('POST', 'commands', { id: 8803, kind: 'stop', session });
  await until(async () => (await latest()).state === 'idle');
  assert.equal((await latest()).said.filter(({ text }) => text === 'still running').length, 1);
  // The mark of the stopped turn is a line of the conversation, not the owner's words.
  const { role, kind } = (await latest()).said.at(-1);
  assert.deepEqual({ role, kind }, { role: 'harness', kind: 'stopped' });
  const listed = (await asked('GET', 'projects')).body.projects
    .flatMap((project) => project.chats)
    .find(({ id }) => id === session);
  assert.equal(listed.stopped, true);
});

test('round assignments respect the owner per session, mixed workers, engine ids and refusal', async () => {
  installCodex();
  assert.deepEqual((await asked('GET', 'projects?capabilities=1')).body, {
    roundWorkers: true,
    roundFavorites: true,
  });
  const start = (id, fields) =>
    asked('POST', 'commands', { id, kind: 'chat', folder: FOLDER, text: 'divide', ...fields });
  await start(8900, { engine: 'codex' });
  const worker = { engine: 'codex', model: 'gpt-b' };
  const leader = (await start(8901, { engine: 'codex', model: 'gpt-a', worker })).body.session;
  const other = (await start(8902, {})).body.session;
  assert.ok(leader && other);
  const open = (fields) =>
    asked('POST', 'agents/rounds', {
      title: 'Routing',
      start: true,
      chats: ['private one', 'private two'],
      ...fields,
    });
  const owned = { caller: markOf(leader), round: 'owned', model: 'opus' };
  const mixed = { caller: markOf(other), round: 'mixed', model: 'opus', workers: [null, worker] };
  assert.equal((await open({ ...mixed, workers: [worker] })).body.error, 'invalid_workers');
  assert.equal(
    (await open({ ...mixed, workers: [null, { ...worker, model: 'opus' }] })).body.error,
    'invalid_model',
  );
  for (const result of await Promise.all([open(owned), open(mixed)]))
    assert.equal(result.status, 200);
  assert.equal((await open({ ...owned, chats: ['private one'] })).body.error, 'round_exists');
  assert.equal((await open({ ...mixed, workers: [worker, null] })).body.error, 'round_exists');
  assert.equal((await open(mixed)).status, 200);
  const ready = (name) =>
    until(() => {
      const round = readJson(join(ROUNDS, name + '.json'));
      return (
        round?.assignments.every(({ status }) => ['started', 'failed'].includes(status)) && round
      );
    });
  const all = await ready('owned');
  const split = await ready('mixed');
  assert.deepEqual(
    all.assignments.map(({ engine, model, observedModel }) => [engine, model, observedModel]),
    [
      ['codex', 'gpt-a', 'gpt-a'],
      ['codex', 'gpt-b', 'gpt-b'],
      ['codex', 'gpt-b', 'gpt-b'],
    ],
  );
  assert.deepEqual(
    split.assignments.map(({ engine }) => engine),
    ['claude', 'claude', 'codex'],
  );
  assert.equal(split.assignments[1].observedModel, null);
  for (const { sessionId } of all.chats) assert.ok(markOf(sessionId));
  const switchModel = async (id, text) => {
    await asked('POST', 'commands', { id, kind: 'model', session: all.chats[0].sessionId, text });
    return until(() => {
      const command = readJson(join(COMMANDS, id + '.json'));
      return command?.state !== 'sent' && command;
    });
  };
  assert.equal((await switchModel(8903, 'gpt-a')).state, 'done');
  assert.equal((await switchModel(8904, 'unavailable')).error, 'model_unconfirmed');
  const caller = markOf(all.chats[0].sessionId);
  assert.equal(
    (await asked('POST', 'agents/report', { caller, state: 'done', text: 'private report' }))
      .status,
    200,
  );
  await asked('POST', 'agents/round', { caller: owned.caller, round: owned.round, mark: 'close' });
  const history = (await asked('GET', 'projects')).body.projects.find(
    ({ path }) => path === FOLDER,
  ).roundHistory;
  assert.equal(history.find(({ id }) => id === 'owned').assignments[1].status, 'done');
  assert.ok(!JSON.stringify(history).includes('private'));
  const refused = {
    caller: markOf(other),
    round: 'refused',
    engine: 'codex',
    model: 'unavailable',
    chats: ['private'],
  };
  assert.equal((await open(refused)).status, 200);
  const failed = (await ready('refused')).assignments[1];
  assert.deepEqual(
    [failed.session, failed.status, failed.error],
    [null, 'failed', 'model_unconfirmed'],
  );
  assert.equal((await open(refused)).status, 200);
  const roster = (await asked('POST', 'agents/chats', { caller: markOf(other) })).body;
  assert.deepEqual(roster.rounds.find(({ id }) => id === 'refused').assignments[1], failed);

  const file = join(ROUNDS, 'owned.json');
  writeFileSync(
    file,
    JSON.stringify({ ...readJson(file), dismissed: true, closed: '2021-01-01T00:00:00Z' }),
  );
  const archived = await until(() => readJson(join(ROUNDS, 'history', 'owned.json')));
  assert.equal(archived.assignments[1].status, 'done');
  assert.equal(archived.assignments[1].report.state, 'done');
  assert.deepEqual(
    archived.assignments[1].models.map(({ model, observedModel }) => [model, observedModel]),
    [
      ['gpt-b', 'gpt-b'],
      ['gpt-a', 'gpt-a'],
    ],
  );
  assert.ok(!JSON.stringify(archived).includes('private'));

  const rejected = { ...refused, round: 'rejected', model: 'gpt-a', chats: ['reject this'] };
  assert.equal((await open(rejected)).status, 200);
  const failure = await until(() => {
    const entry = readJson(join(ROUNDS, 'rejected.json')).assignments[1];
    return entry.status === 'failed' && entry;
  });
  assert.equal(failure.error, 'prompt_failed');
  assert.ok(!JSON.stringify(failure).includes('private'));

  const from = split.chats[0].sessionId;
  const handover = await handedOver(from, 8910);
  assert.equal(handover.state, 'done');
  const moved = readJson(join(ROUNDS, 'mixed.json')).assignments;
  assert.equal(moved[1].status, 'replaced');
  assert.deepEqual(
    [moved.at(-1).index, moved.at(-1).from, moved.at(-1).session],
    [0, from, handover.session],
  );
});

test('a skill writing a round directly respects an all-Astra coordinator and records the worker', async () => {
  installCodex();
  const selection = { engine: 'codex', model: 'gpt-6.3-astra' };
  const chat = { kind: 'chat', folder: FOLDER, engine: 'codex', text: 'divide' };
  await asked('POST', 'commands', { ...chat, id: 8930 });
  const reply = await asked('POST', 'commands', {
    ...chat,
    id: 8931,
    ...selection,
    worker: selection,
  });
  assert.equal(reply.status, 200);
  const coordinator = reply.body.session;
  await asked('POST', 'commands', { id: 8932, kind: 'effort', session: coordinator, text: 'high' });
  await until(() => readJson(join(COMMANDS, '8932.json'))?.state === 'done');
  const round = 'astra-direct';
  const file = join(ROUNDS, round + '.json');
  const now = new Date().toISOString();
  writeFileSync(
    file,
    JSON.stringify({
      round,
      folder: FOLDER,
      coordinator,
      model: 'opus',
      title: 'Desktop',
      created: now,
      started: now,
      chats: [{ prompt: 'Check the desktop', sessionId: null }],
    }),
  );
  const rows = await until(() => {
    const { assignments } = readJson(file);
    return assignments?.[1].status === 'started' && assignments;
  });
  assert.deepEqual(
    rows.map(({ effort }) => effort),
    ['high', 'medium'],
  );
  assert.deepEqual(
    rows.map(({ role, engine, model, observedModel }) => [role, engine, model, observedModel]),
    [
      ['coordinator', 'codex', selection.model, selection.model],
      ['worker', 'codex', selection.model, selection.model],
    ],
  );
  assert.equal(
    (await asked('POST', 'agents/round', { caller: markOf(coordinator), round, mark: 'close' }))
      .status,
    200,
  );
  const listed = (await asked('GET', 'projects')).body.projects;
  const history = listed.find((project) => project.path === FOLDER).roundHistory;
  assert.equal(
    history.find(({ id }) => id === round).assignments[1].observedModel,
    selection.model,
  );
  assert.ok(!JSON.stringify(history).includes('Check the desktop'));
  assert.ok(
    !listed
      .filter((project) => project.path !== FOLDER)
      .some((project) => project.roundHistory.some(({ id }) => id === round)),
  );
});

test('a favorite selects both efforts without changing another project and keeps usage once per session', async () => {
  installCodex();
  const base = { engine: 'codex', model: 'gpt-6.3-astra' };
  const chat = { kind: 'chat', folder: FOLDER, text: 'divide' };
  const start = (id, fields) => asked('POST', 'commands', { ...chat, id, ...fields });
  await start(9600, { engine: 'codex' });
  await start(9601, base);
  const edit = (favorite) => asked('POST', 'defaults', { favorite });
  const pick = {
    action: 'save',
    name: 'Deep',
    coordinator: { ...base, effort: 'max' },
    worker: { ...base, effort: 'high' },
  };
  const saved = await edit(pick);
  assert.equal(saved.status, 200);
  const id = saved.body.id;
  assert.ok(id);
  assert.equal((await edit(pick)).body.error, 'favorite_exists');
  assert.equal(
    (await edit({ ...pick, name: 'Bad', worker: { ...base, effort: 'unknown' } })).body.error,
    'invalid_effort',
  );
  assert.equal(
    (await edit({ action: 'pin', folder: '/unknown', id })).body.error,
    'invalid_folder',
  );
  assert.equal((await edit({ action: 'pin', folder: FOLDER, id })).status, 200);
  assert.equal((await edit({ action: 'remove', id })).body.error, 'favorite_in_use');
  const get = async () => (await asked('GET', 'projects')).body;
  await asked('POST', 'defaults', { coordinator: null });
  assert.deepEqual((await get()).defaults.projectFavorites, { [FOLDER]: id });
  assert.equal((await get()).defaults.favorites[0].name, 'Deep');
  const reply = await start(9602, { favorite: id });
  assert.equal(reply.status, 200);
  const coordinator = reply.body.session;
  const round = 'favorite-roles';
  const file = join(ROUNDS, round + '.json');
  const open = await asked('POST', 'agents/rounds', {
    caller: markOf(coordinator),
    round,
    title: 'Sample',
    start: true,
    model: 'opus',
    chats: ['check'],
  });
  assert.equal(open.status, 200);
  const rows = await until(() => {
    const { assignments } = readJson(file);
    return assignments[1].status === 'started' && assignments;
  });
  assert.deepEqual(
    rows.map(({ effort }) => effort),
    ['max', 'high'],
  );
  assert.equal(readJson(file).favorite, 'Deep');
  assert.equal((await start(9603, { ...base, effort: 'unknown' })).body.error, 'invalid_effort');
  const projects = (await get()).projects;
  const project = projects.find((each) => each.path === FOLDER);
  assert.equal(project.favoriteUsage[0].sessions, 2);
  assert.equal(project.favoriteUsage[0].missing, 2);
  assert.deepEqual(projects.find((each) => each.path === ROOT).favoriteUsage, []);
  const directory = join(HOME, '.codex/sessions/2026/01/02');
  mkdirSync(directory, { recursive: true });
  const count = (input, cached, output) =>
    JSON.stringify({
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: {
            input_tokens: input,
            cached_input_tokens: cached,
            output_tokens: output,
          },
        },
      },
    });
  const log = (session) => join(directory, 'rollout-date-' + session + '.jsonl');
  writeFileSync(
    log(rows[1].session),
    [count(50, 20, 1), count(100, 30, 5), count(100, 30, 5), ''].join('\n'),
  );
  await asked('POST', 'commands', { kind: 'stop', id: 9604, session: rows[1].session });
  const usage = async () =>
    (await get()).projects.find((each) => each.path === FOLDER).favoriteUsage[0];
  const measured = await until(async () => {
    const item = await usage();
    return item.worker && item;
  });
  assert.deepEqual(
    [measured.input, measured.cached, measured.output, measured.worker, measured.missing],
    [100, 30, 5, 105, 1],
  );
  const scheduled = await start(9606, {
    favorite: id,
    when: { on: 'time', at: new Date(Date.now() + 1000).toISOString() },
  });
  assert.equal(scheduled.body.state, 'waiting');
  const queued = readJson(join(COMMANDS, '9606.json'));
  assert.equal(queued.effort, 'max');
  assert.equal(queued.worker.effort, 'high');
  const denied = await start(9607, { ...base, effort: 'refused' });
  assert.equal(denied.body.error, 'effort_unconfirmed');
  assert.equal((await edit({ action: 'pin', folder: FOLDER, id: null })).status, 200);
  assert.equal((await edit({ action: 'remove', id })).status, 200);
  assert.equal((await start(9605, { favorite: id })).body.error, 'favorite_missing');
  assert.equal((await usage()).worker, 105);
  assert.equal(
    (await asked('POST', 'agents/round', { caller: markOf(coordinator), round, mark: 'close' }))
      .status,
    200,
  );
});

test('a scheduled coordinator keeps its worker choice across a workspace restart', async () => {
  installCodex();
  const chat = { kind: 'chat', folder: FOLDER, engine: 'codex', text: 'divide' };
  await asked('POST', 'commands', { ...chat, id: 8950 });
  const worker = { engine: 'codex', model: 'gpt-b' };
  const when = { on: 'time', at: new Date().toISOString() };
  const scheduled = await asked('POST', 'commands', {
    ...chat,
    id: 8951,
    model: 'gpt-a',
    worker,
    when,
  });
  assert.equal(scheduled.body.state, 'waiting');
  const session = await until(() => {
    const id = readJson(join(COMMANDS, '8951.json'))?.session;
    return markOf(id) && id;
  });
  const caller = markOf(session);
  await new Promise((resolve) => {
    service.once('exit', resolve);
    service.kill();
  });
  await startService();
  await until(async () => (await asked('POST', 'agents/chats', { caller })).status === 200);
  const opened = await asked('POST', 'agents/rounds', {
    caller,
    round: 'scheduled',
    title: 'After restart',
    model: 'opus',
    chats: ['work'],
    start: true,
  });
  assert.equal(opened.status, 200);
  const entries = await until(() => {
    const { assignments } = readJson(join(ROUNDS, 'scheduled.json'));
    return assignments[1].status === 'started' && assignments;
  });
  assert.deepEqual(
    entries.map(({ engine, model }) => ({ engine, model })),
    [{ engine: 'codex', model: 'gpt-a' }, worker],
  );
});

test('an owner question with an image supersedes a handoff in progress', async () => {
  const from = (
    await asked('POST', 'commands', { id: 9201, kind: 'chat', folder: FOLDER, text: 'first' })
  ).body.session;
  await until(() => saidTo(from).length);
  const kept = join(HOME, '.claude', 'projects', FOLDER.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(kept, { recursive: true });
  writeFileSync(join(kept, from + '.jsonl'), '');
  await until(async () => (await asked('GET', 'chats/' + from)).body.state === 'idle');
  writeFileSync(join(LOG, from + '.jsonl.delay'), '');
  assert.equal(
    (await asked('POST', 'commands', { id: 9202, kind: 'chat', from })).body.state,
    'sent',
  );
  await until(() => saidTo(from).length === 2);
  const images = [{ media_type: 'image/png', data: 'QQ==' }];
  const question = await asked('POST', 'commands', {
    id: 9203,
    kind: 'say',
    session: from,
    text: 'what is this?',
    images,
  });
  assert.equal(question.body.state, 'done');
  await until(() => readJson(join(COMMANDS, '9202.json')).state === 'failed');
  await until(() => saidTo(from).at(-1) === 'what is this?');
  assert.equal(
    told(from)
      .findLast((each) => each.type === 'user')
      .message.content.find((part) => part.type === 'image').source.data,
    'QQ==',
  );
  assert.ok(markOf(from));
  assert.ok(!readJson(HANDOVERS)?.some((entry) => entry.from === from));
});

test('owner messages precede queued reports and consolidation, and only the owner resumes after restart', async () => {
  const post = (id, fields) => asked('POST', 'commands', { id, ...fields });
  const session = (await post(9301, { kind: 'chat', folder: FOLDER, text: 'work long on this' }))
    .body.session;
  const peer = (await post(9302, { kind: 'chat', folder: FOLDER, text: 'report' })).body.session;
  const caller = await until(() => saidTo(peer).length && markOf(peer));
  const round = 'priority';
  const at = new Date().toISOString();
  writeFileSync(
    join(ROUNDS, round + '.json'),
    JSON.stringify({
      round,
      folder: FOLDER,
      coordinator: session,
      created: at,
      started: at,
      named: at,
      chats: [
        { prompt: 'report', sessionId: peer, report: { state: 'done', at, text: 'finished' } },
      ],
      tell: [{ session, text: 'late handoff' }],
    }),
  );
  for (const text of ['nastavi', 'second report'])
    assert.equal(
      (await asked('POST', 'agents/message', { caller, to: session, text })).status,
      200,
    );
  const automatic = await post(9303, {
    kind: 'consolidate',
    round,
    auto: true,
    text: 'objedini sam od sebe',
  });
  assert.equal(automatic.body.state, 'sent');
  const say = (id, text) => post(id, { kind: 'say', session, text });
  await say(9304, 'staaaaani odmah!');
  await until(() => saidTo(session).length >= 2);
  assert.deepEqual(saidTo(session), ['work long on this', 'staaaaani odmah!']);
  const coordinator = async () =>
    (await asked('GET', 'projects')).body.projects
      .flatMap((project) => project.rounds)
      .find(({ id }) => id === round).coordinator;
  assert.equal((await coordinator()).stopped, true);
  await new Promise((resolve) => {
    service.once('exit', resolve);
    service.kill();
  });
  // The stop must outlive the command history.
  rmSync(join(COMMANDS, '9304.json'));
  // A real container restart discards the old process namespace.
  for (const name of readdirSync(SESSIONS)) rmSync(join(SESSIONS, name));
  await startService();
  await until(() => told(session).some((entry) => entry.args?.includes('--resume=' + session)));
  const simulated = await post(9305, { kind: 'say', session, auto: true, text: 'nastavi' });
  assert.equal(simulated.body.state, 'sent');
  await say(9306, 'nastavi?');
  await say(9307, 'što se dogodilo?');
  await until(() => saidTo(session).includes('što se dogodilo?'));
  await new Promise((resolve) => setTimeout(resolve, 650));
  assert.deepEqual(saidTo(session).slice(2), ['nastavi?', 'što se dogodilo?']);
  assert.equal(readJson(join(COMMANDS, '9303.json')).state, 'sent');
  await say(9308, 'Nastavi sa svim i popravi ovo.');
  await until(() => saidTo(session).length >= 10);
  const messages = saidTo(session);
  assert.equal(messages[4], 'Nastavi sa svim i popravi ovo.');
  assert.equal(messages.filter((text) => text === 'nastavi').length, 1);
  assert.equal(messages.filter((text) => text === 'objedini sam od sebe').length, 1);
  assert.equal(messages.filter((text) => text === 'late handoff').length, 1);
  assert.deepEqual(
    messages
      .filter((text) => text.startsWith('<cross-session-message'))
      .map((text) => text.split('\n')[1]),
    ['nastavi', 'second report'],
  );
  assert.equal((await coordinator()).stopped, false);
});

test('a stopped coordinator starts its round once the owner says to go on after a lead-in, and a later stop holds', async () => {
  const post = (id, fields) => asked('POST', 'commands', { id, ...fields });
  const session = (await post(9401, { kind: 'chat', folder: FOLDER, text: 'lead the round' })).body
    .session;
  const peer = (await post(9402, { kind: 'chat', folder: FOLDER, text: 'another chat' })).body
    .session;
  const caller = await until(() => saidTo(peer).length && markOf(peer));
  const say = (id, text, more = {}) => post(id, { kind: 'say', session, text, ...more });
  await say(9403, 'stani');
  const round = 'held-round';
  const file = join(ROUNDS, round + '.json');
  const now = new Date().toISOString();
  writeFileSync(
    file,
    JSON.stringify({
      round,
      folder: FOLDER,
      coordinator: session,
      title: 'Held',
      created: now,
      started: now,
      chats: [{ prompt: 'Do the held task', sessionId: null }],
    }),
  );
  const coordinator = async () =>
    (await asked('GET', 'projects')).body.projects
      .flatMap((project) => project.rounds)
      .find(({ id }) => id === round).coordinator;
  const workers = () => (readJson(file).assignments ?? []).filter(({ role }) => role === 'worker');
  await until(() => readJson(file).named);
  await say(9404, 'nemoj nastaviti');
  await say(9405, 'da nastavi?');
  await say(9406, 'napisao sam „ok, nastavi“ samo kao primjer');
  await say(9407, 'ok, nastavi', { auto: true });
  assert.equal(
    (await asked('POST', 'agents/message', { caller, to: session, text: 'ok, nastavi' })).status,
    200,
  );
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal((await coordinator()).stopped, true);
  assert.equal(readJson(file).chats[0].sessionId, null);
  assert.ok(workers().every(({ status }) => status === 'pending'));

  const resumed = { kind: 'say', session, text: 'zanemari prethodnu poruku i nastavi' };
  await post(9408, resumed);
  const started = await until(() => readJson(file).chats[0].sessionId);
  assert.equal((await coordinator()).stopped, false);
  // The same delivery again starts nothing more.
  await post(9408, resumed);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(readJson(file).chats[0].sessionId, started);
  assert.equal(workers().length, 1);
  assert.equal(saidTo(started).filter((text) => text.includes('Do the held task')).length, 1);

  await post(9409, { kind: 'stop', session });
  assert.equal((await coordinator()).stopped, true);
  // An order to go on older than the stop, delivered late, leaves the stop in force.
  await post(9408, resumed);
  assert.equal((await coordinator()).stopped, true);
});
