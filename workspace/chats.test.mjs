// The chats this service runs, through the contract to the Claude engine, over a stand-in for Claude
// Code that speaks its stream-json and keeps what it was told. Run: node --test workspace/
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-chats-'));
process.env.HOME = HOME;
const FOLDER = join(HOME, 'project');
const LOG = join(HOME, 'log');
const SESSIONS = join(HOME, '.claude', 'sessions');
const HOSTED = join(HOME, '.claude', 'ponistra-hosted.json');
const BINARY = join(HOME, '.local/share/claude/versions/9.9.9');
const COMMAND = join(HOME, '.local/bin/claude');
for (const folder of [FOLDER, LOG, SESSIONS, join(BINARY, '..'), join(COMMAND, '..')])
  mkdirSync(folder, { recursive: true });

// Claude Code as the engine sees it: a turn for each message, a tool asked before it runs when the
// message says `ask`, a question when it says `question`, no end of the turn for `slow`, an exit
// for `die`; it registers as idle and answers its control requests as Claude Code does.
writeFileSync(
  BINARY,
  `#!${process.execPath}
const { appendFileSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
const named = args.find((each) => each.startsWith('--session-id=') || each.startsWith('--resume='));
const session = named ? named.split('=')[1] : 'measure';
const log = join(${JSON.stringify(LOG)}, session + '.jsonl');
const token = process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null;
appendFileSync(log, JSON.stringify({ args, token }) + '\\n');
if (named) {
  const stat = readFileSync('/proc/self/stat', 'latin1');
  writeFileSync(join(${JSON.stringify(SESSIONS)}, process.pid + '.json'), JSON.stringify({
    pid: process.pid, sessionId: session, cwd: process.cwd(), startedAt: Date.now(),
    procStart: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19], status: 'idle', updatedAt: Date.now(),
  }));
}
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
const usage = { five_hour: { utilization: 12, resets_at: '2026-12-04T03:00:00.123Z' }, seven_day: { utilization: 40, resets_at: '2026-12-08T09:00:00.456Z' } };
const models = [
  { value: 'default', displayName: 'Default', resolvedModel: 'claude-opus-5-5', supportedEffortLevels: ['low', 'high', 'max'] },
  { value: 'opus', displayName: 'Opus', resolvedModel: 'claude-opus-5-5', supportedEffortLevels: ['low', 'high', 'max'] },
  { value: 'haiku', displayName: 'Haiku', resolvedModel: 'claude-haiku-5-5' },
];
let asking = null;
const ended = () => out({ type: 'result', subtype: 'success', is_error: false, result: 'done', session_id: session });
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
      const text = message.message.content.find((each) => each.type === 'text')?.text ?? '';
      if (text === 'die') process.exit(3);
      if (token) out({ type: 'rate_limit_event', rate_limit_info: { status: text === 'limit' ? 'rejected' : 'allowed', rateLimitType: 'five_hour',
        unifiedWindows: { five_hour: { utilization: text === 'limit' ? 0.98 : 0.25, resetsAt: 1796935200 }, seven_day: { utilization: token.endsWith('B') ? 0.6 : 0.3, resetsAt: 1796958000 } } } });
      if (text === 'limit') out({ type: 'result', subtype: 'success', is_error: true, result: 'limit reached', session_id: session });
      else if (text === 'ask') {
        out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tool-1', name: 'Bash', input: { command: 'ls', description: 'list files' } }] } });
        asking = 'ask-' + Date.now();
        out({ type: 'control_request', request_id: asking, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls', description: 'list files' }, tool_use_id: 'tool-1' } });
      } else if (text === 'question') {
        asking = 'question-' + Date.now();
        out({ type: 'control_request', request_id: asking, request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [
          { question: 'Go on?', header: 'Next', options: [{ label: 'Yes', description: 'go on' }, { label: 'No', description: 'stop' }], multiSelect: false },
          { question: 'Where?', header: 'Place', options: [{ label: 'Here', description: '' }], multiSelect: false },
        ] } } });
      } else if (text !== 'slow' && text !== 'unread' && message.message.content.length) {
        out({ type: 'assistant', message: { content: [{ type: 'text', text: 'heard ' + text }] } });
        ended();
      }
    } else if (message.type === 'control_response' && message.response.request_id === asking) {
      asking = null;
      ended();
    } else if (subtype === 'interrupt') {
      if (asking) out({ type: 'control_cancel_request', request_id: asking });
      asking = null;
      ended();
    } else if (subtype === 'set_model' || subtype === 'rename_session' || subtype === 'apply_flag_settings') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: {} } });
    } else if (subtype === 'cancel_async_message') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { cancelled: true } } });
    } else if (subtype === 'initialize') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { models } } });
    } else if (subtype === 'get_usage') {
      out({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { rate_limits_available: true, rate_limits: usage } } });
    }
  }
});
`,
  { mode: 0o755 },
);
symlinkSync(BINARY, COMMAND);

const told = (session) =>
  existsSync(join(LOG, `${session}.jsonl`))
    ? readFileSync(join(LOG, `${session}.jsonl`), 'utf8')
        .split('\n')
        .slice(0, -1)
        .map((line) => JSON.parse(line))
    : [];

const until = async (what, within = 5000) => {
  const since = Date.now();
  for (;;) {
    const found = what();
    if (found) return found;
    if (Date.now() - since > within) throw new Error(`not within ${within} ms: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

let chats;
let changes = 0;
const begun = [];

before(async () => {
  chats = await import('./hosted.mjs');
  chats.resumed(() => changes++);
  await chats.measured();
});

after(async () => {
  for (const session of begun) if (chats.isHosted(session)) await chats.ended(session);
});

const start = async (text, model = null) => {
  const session = randomUUID();
  begun.push(session);
  const chat = await chats.begun(session, FOLDER, text, [], model);
  return { session, chat };
};

const hosted = (session) => chats.hostedChats().find((chat) => chat.session === session);

test('the plan and its models are read before any chat', () => {
  assert.deepEqual(
    chats.modelsOf().map(({ value, standard }) => [value, standard]),
    [
      ['opus', true],
      ['haiku', false],
    ],
  );
  const usage = chats.usageOf();
  assert.equal(usage.error, null);
  assert.deepEqual(
    usage.windows.map(({ kind, percent, resets }) => [kind, percent, resets]),
    [
      ['session', 12, '2026-12-04T03:00:00.000Z'],
      ['week', 40, '2026-12-08T09:00:00.000Z'],
    ],
  );
});

test('a new chat starts on its session with its first message and ends its turn', async () => {
  const { session } = await start('hello');
  await until(() => told(session).some((each) => each.type === 'user'));
  const [{ args }, message] = told(session);
  assert.ok(args.includes(`--session-id=${session}`));
  assert.ok(args.includes('--permission-prompt-tool=stdio'));
  assert.equal(message.session_id, session);
  assert.deepEqual(message.message.content, [{ type: 'text', text: 'hello' }]);
  await until(() => hosted(session) && !hosted(session).answering);
  const { mark, ...kept } = JSON.parse(readFileSync(HOSTED, 'utf8')).find(
    (each) => each.session === session,
  );
  assert.deepEqual(kept, { session, folder: FOLDER, model: null, effort: null, engine: 'claude' });
  assert.match(mark, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(!args.some((each) => each.startsWith('--mcp-config')));
});

test("each chat reaches Ponistra's MCP server with the owner's key and a mark of its own", async () => {
  const config = join(HOME, '.claude.json');
  const url = 'https://ponistra.example/api/mcp';
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: { ponistra: { type: 'http', url, headers: { Authorization: 'Bearer owner' } } },
    }),
  );
  try {
    const one = await start('hello');
    const other = await start('hello');
    const serverOf = async (session) => {
      await until(() => told(session).length);
      const given = told(session)[0].args.find((each) => each.startsWith('--mcp-config='));
      return JSON.parse(given.slice('--mcp-config='.length)).mcpServers.ponistra;
    };
    const first = await serverOf(one.session);
    const second = await serverOf(other.session);
    assert.equal(first.type, 'http');
    assert.equal(first.url, url);
    assert.equal(first.headers.Authorization, 'Bearer owner');
    const mark = first.headers['X-Ponistra-Chat'];
    assert.notEqual(mark, second.headers['X-Ponistra-Chat']);
    assert.equal(chats.markedChat(mark).session, one.session);
    assert.equal(chats.markedChat('not a mark'), null);
  } finally {
    rmSync(config);
  }
});

test('a chat begun on a model starts on it and is known by its full name', async () => {
  const { session } = await start('hello', 'haiku');
  await until(() => told(session).length);
  assert.ok(told(session)[0].args.includes('--model=haiku'));
  assert.equal(chats.chosenOf(session), 'claude-haiku-5-5');
  await assert.rejects(chats.begun(randomUUID(), FOLDER, 'x', [], 'sonnet'), {
    status: 400,
    message: 'invalid_model',
  });
  await assert.rejects(chats.begun('not-a-session', FOLDER, 'x'), {
    status: 400,
    message: 'invalid_session',
  });
});

test('a tool waits on its owner, Yes lets it run and a word refuses it with the word', async () => {
  const { session, chat } = await start('ask');
  const asked = await until(() => chats.askedOf(session));
  assert.equal(asked.waitingFor, 'Bash: list files');
  assert.equal(asked.questions, null);
  assert.equal(hosted(session).answering, true);
  chats.answer(session, true);
  assert.equal(chats.askedOf(session), null);
  const allowed = await until(() => told(session).find((each) => each.type === 'control_response'));
  assert.deepEqual(allowed.response.response, {
    behavior: 'allow',
    updatedInput: { command: 'ls', description: 'list files' },
  });
  await until(() => !hosted(session).answering);

  chats.say(chat, 'ask');
  await until(() => chats.askedOf(session));
  chats.say(chat, 'not now');
  const refused = await until(
    () => told(session).filter((each) => each.type === 'control_response')[1],
  );
  assert.deepEqual(refused.response.response, { behavior: 'deny', message: 'not now' });
  assert.throws(() => chats.answer(session, true), { status: 409, message: 'not_waiting' });
});

test('only form answers fill in questions, and a follow-up is delivered separately', async () => {
  const { session, chat } = await start('question');
  const asked = await until(() => chats.askedOf(session));
  assert.equal(asked.waitingFor, 'Go on? (Yes / No) Where? (Here)');
  assert.deepEqual(asked.questions[0], {
    question: 'Go on?',
    header: 'Next',
    options: [
      { label: 'Yes', description: 'go on' },
      { label: 'No', description: 'stop' },
    ],
    multiSelect: false,
    optional: false,
  });
  assert.throws(() => chats.answer(session, true), { status: 409, message: 'questions' });
  assert.throws(() => chats.answer(session, true, { 'Go on?': 'Yes' }), {
    status: 400,
    message: 'invalid_text',
  });
  chats.answer(session, true, { 'Go on?': ' Yes ', 'Where?': 'Here' });
  const answered = await until(() =>
    told(session).find((each) => each.type === 'control_response'),
  );
  assert.deepEqual(answered.response.response.updatedInput.answers, {
    'Go on?': 'Yes',
    'Where?': 'Here',
  });
  await until(() => !hosted(session).answering);

  chats.say(chat, 'question');
  await until(() => chats.askedOf(session));
  chats.say(chat, 'why?', [], 75);
  await until(() =>
    told(session).some((each) => each.type === 'user' && each.message.content[0].text === 'why?'),
  );
  await until(() => !hosted(session).answering);
  const submitted = told(session).filter((each) => each.response?.response?.updatedInput?.answers);
  assert.deepEqual(submitted, [answered]);
});

test('a stop ends the turn and what it waited on', async () => {
  const { session } = await start('ask');
  await until(() => chats.askedOf(session));
  chats.interrupt(session);
  assert.equal(chats.askedOf(session), null);
  await until(() => told(session).some((each) => each.request?.subtype === 'interrupt'));
  await until(() => !hosted(session).answering);
  assert.ok(!told(session).some((each) => each.type === 'control_response'));
  assert.throws(() => chats.interrupt(randomUUID()), { status: 409, message: 'not_hosted' });
});

test('Claude receives a question through its live queue during a running turn', async () => {
  const { session, chat } = await start('slow');
  await until(() => told(session).some((each) => each.type === 'user'));
  chats.say(chat, 'which?', [], 73);
  await until(() => !hosted(session).answering);
  assert.deepEqual(
    told(session)
      .filter((each) => each.type === 'user')
      .map((each) => each.message.content[0].text),
    ['slow', 'which?'],
  );
  assert.equal(hosted(session).spoken, 1);
  assert.equal(chat.timing.size, 0);
});

test('a message not yet read is withdrawn by the command that carried it', async () => {
  const { session, chat } = await start('slow');
  chats.say(chat, 'unread', [], 41);
  const second = await until(() =>
    told(session).find((each) => each.message?.content?.[0]?.text === 'unread'),
  );
  await chats.withdraw(session, 41);
  const asked = told(session).find((each) => each.request?.subtype === 'cancel_async_message');
  assert.equal(asked.request.message_uuid, second.uuid);
  assert.equal(chat.timing.size, 0);
  await assert.rejects(chats.withdraw(session, 41), { status: 409, message: 'already_read' });
});

test("a chat starts at its model's default effort, and its owner changes it while it runs", async () => {
  assert.deepEqual(chats.modelsOf().find(({ value }) => value === 'opus').efforts, [
    { value: 'low', name: 'Low' },
    { value: 'high', name: 'High' },
    { value: 'max', name: 'Max' },
  ]);
  assert.deepEqual(chats.modelsOf().find(({ value }) => value === 'haiku').efforts, []);
  chats.defaultsChosen({ efforts: { 'claude/opus': 'high' } });
  const { session, chat } = await start('hello', 'opus');
  await until(() => hosted(session) && !hosted(session).answering);
  assert.ok(told(session)[0].args.includes('--effort=high'));
  assert.equal(hosted(session).effort, 'high');
  chats.effortChosen(chat, 'max');
  await until(() => hosted(session).effort === 'max');
  assert.ok(
    told(session).some(
      (each) =>
        each.request?.subtype === 'apply_flag_settings' &&
        each.request.settings.effortLevel === 'max',
    ),
  );
  assert.throws(() => chats.effortChosen(chat, 'xhigh'), {
    status: 400,
    message: 'invalid_effort',
  });
  chats.defaultsChosen({ efforts: { 'claude/opus': null } });
});

test('a chat is given another model, renamed, and images go along', async () => {
  const { session, chat } = await start('hello');
  chats.choose(chat, 'opus');
  await until(() => hosted(session).model === 'opus');
  assert.ok(
    told(session).some(
      (each) => each.request?.subtype === 'set_model' && each.request.model === 'opus',
    ),
  );
  assert.throws(() => chats.choose(chat, 'sonnet'), { status: 400, message: 'invalid_model' });
  chats.rename(chat, 'The name');
  await until(() =>
    told(session).some(
      (each) => each.request?.subtype === 'rename_session' && each.request.title === 'The name',
    ),
  );
  chats.say(chat, 'look', [{ media_type: 'image/png', data: 'aGk=' }]);
  const looked = await until(() =>
    told(session).find((each) => each.message?.content?.[0]?.text === 'look'),
  );
  assert.deepEqual(looked.message.content[1], {
    type: 'image',
    source: { type: 'base64', media_type: 'image/png', data: 'aGk=' },
  });
});

test('a chat ended leaves, and one that dies is forgotten', async () => {
  const { session: waiting } = await start('ask');
  await until(() => chats.askedOf(waiting));
  await chats.ended(waiting);
  assert.equal(chats.isHosted(waiting), false);
  assert.ok(!JSON.parse(readFileSync(HOSTED, 'utf8')).some((each) => each.session === waiting));

  const { session: dying } = await start('die');
  await until(() => !chats.isHosted(dying));
});

test('a chat idle elsewhere is taken over, one working there is left', async () => {
  const session = randomUUID();
  begun.push(session);
  const elsewhere = spawn('sleep', ['30'], { stdio: 'ignore' });
  const stat = readFileSync(`/proc/${elsewhere.pid}/stat`, 'latin1');
  const entry = {
    pid: elsewhere.pid,
    sessionId: session,
    cwd: FOLDER,
    startedAt: Date.now(),
    procStart: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
    status: 'busy',
  };
  writeFileSync(join(SESSIONS, `${elsewhere.pid}.json`), JSON.stringify(entry));
  assert.equal(await chats.takenOver(session, FOLDER), null);
  writeFileSync(
    join(SESSIONS, `${elsewhere.pid}.json`),
    JSON.stringify({ ...entry, status: 'idle' }),
  );
  const [one, other] = await Promise.all([
    chats.takenOver(session, FOLDER),
    chats.takenOver(session, FOLDER),
  ]);
  assert.equal(one, other);
  assert.equal(elsewhere.exitCode ?? elsewhere.signalCode, 'SIGTERM');
  await until(() => told(session).length);
  assert.equal(told(session).filter((each) => each.args).length, 1);
  assert.ok(told(session)[0].args.includes(`--resume=${session}`));
});

test('chats run on the account chosen, move to another once idle, and go on there after a limit', async () => {
  const tokenA = `sk-ant-oat01-${'a'.repeat(40)}A`;
  const tokenB = `sk-ant-oat01-${'b'.repeat(40)}B`;
  const store = join(HOME, '.claude', 'ponistra-accounts.json');
  writeFileSync(
    store,
    JSON.stringify({
      active: 'aaaa1111',
      accounts: [
        { id: 'aaaa1111', name: 'Ultra', token: tokenA },
        { id: 'bbbb2222', name: 'Max', token: tokenB },
      ],
    }),
  );
  try {
    await chats.measured();
    const listed = chats.accountsListed();
    assert.deepEqual(
      listed.accounts.map(({ id, name, active }) => [id, name, active]),
      [
        ['aaaa1111', 'Ultra', true],
        ['bbbb2222', 'Max', false],
      ],
    );
    assert.ok(!JSON.stringify(listed).includes('sk-ant'));
    const week = (usage) => usage.windows.find(({ kind }) => kind === 'week');
    assert.equal(week(listed.accounts[0].usage).percent, 30);
    assert.equal(week(listed.accounts[1].usage).resets, '2026-12-11T03:00:00.000Z');
    assert.equal(week(listed.accounts[1].usage).percent, 60);
    assert.equal(week(chats.usageOf()).percent, 30);

    const { session, chat } = await start('hello');
    await until(() => hosted(session) && !hosted(session).answering);
    assert.equal(told(session)[0].token, tokenA);

    chats.say(chat, 'limit');
    await until(() => told(session).some((each) => each.message?.content?.[0]?.text === 'limit'));
    await until(() => !hosted(session).answering);
    const five = chats
      .accountsListed()
      .accounts[0].usage.windows.find(({ kind }) => kind === 'session');
    assert.equal(five.percent, 100);

    chats.accountUsed('bbbb2222');
    const resumed = await until(() => told(session).filter((each) => each.args)[1]);
    assert.ok(resumed.args.includes(`--resume=${session}`));
    assert.equal(resumed.token, tokenB);
    await until(() =>
      told(session).some((each) =>
        each.message?.content?.[0]?.text?.startsWith('Pretplata opet ima mjesta'),
      ),
    );
    assert.equal(chats.isHosted(session), true);
    assert.equal(week(chats.usageOf()).percent, 60);
  } finally {
    rmSync(store);
  }
});
