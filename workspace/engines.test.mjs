// The chats this service runs on an engine of its own process (SA4), as Codex runs: signed in by
// its own flow in the browser, its models and limits read before any chat, a chat on the session
// the engine names, recorded from what the engine tells, its messages during a turn, and
// told anew when it starts again. Over stand-ins for `codex-acp` and `codex app-server` that keep
// what they were told. Run: node --test workspace/
import assert from 'node:assert/strict';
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

const HOME = mkdtempSync(join(tmpdir(), 'ponistra-engines-'));
process.env.HOME = HOME;
const FOLDER = join(HOME, 'project');
const LOG = join(HOME, 'log');
const BIN = join(HOME, '.local/bin');
const ADAPTER = join(HOME, '.local/lib/node_modules/@agentclientprotocol/codex-acp');
const SIGNED = join(HOME, 'signed');
const SESSIONS = join(HOME, '.claude', 'sessions');
for (const folder of [
  FOLDER,
  LOG,
  BIN,
  ADAPTER,
  SESSIONS,
  join(HOME, '.local/share/claude/versions'),
])
  mkdirSync(folder, { recursive: true });
writeFileSync(join(ADAPTER, 'package.json'), JSON.stringify({ version: '2.16.1' }));
writeFileSync(
  join(HOME, '.claude.json'),
  JSON.stringify({
    mcpServers: {
      ponistra: {
        type: 'http',
        url: 'https://ponistra.example/api/mcp',
        headers: { Authorization: 'Bearer owner' },
      },
    },
  }),
);

// Claude Code only as far as measuring it goes: it is the engine the service starts with.
const CLAUDE = join(HOME, '.local/share/claude/versions/9.9.9');
writeFileSync(
  CLAUDE,
  `#!${process.execPath}
if (process.argv[2] === 'auth') {
  process.stdout.write('If the browser did not open, visit:\\nhttps://claude.example/oauth/authorize?state=s\\nPaste code here if prompted > ');
  let line = '';
  process.stdin.on('data', (part) => {
    line += part;
    if (!line.includes('\\n')) return;
    const code = line.trim();
    line = '';
    if (code === 'ok#s') process.exit(0);
    if (code.length > 8) process.exit(1);
    process.stdout.write('That does not look like the full code.\\nPaste code here if prompted > ');
  });
  return;
}
let rest = '';
process.stdin.on('data', (part) => {
  rest += part;
  let at;
  while ((at = rest.indexOf('\\n')) >= 0) {
    const message = JSON.parse(rest.slice(0, at));
    rest = rest.slice(at + 1);
    const response = message.request?.subtype === 'initialize' ? { models: [] } : { rate_limits_available: true, rate_limits: { seven_day: { utilization: 1, resets_at: '2026-12-08T09:00:00Z' } } };
    process.stdout.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response } }) + '\\n');
  }
});
`,
  { mode: 0o755 },
);
symlinkSync(CLAUDE, join(BIN, 'claude'));

// codex-acp as Codex's ACP agent answers: refused until signed in, a session of its own name in
// the read-only preset, a turn that says what it heard and edits a file, `slow` that runs until
// cancelled, and a session loaded anew told from what it kept.
writeFileSync(
  join(BIN, 'codex-acp'),
  `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const LOG = ${JSON.stringify(LOG)};
const out = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\\n');
const EFFORTS = { 'gpt-a': ['low', 'medium', 'high'], 'gpt-b': ['low', 'medium', 'high', 'xhigh'] };
const options = (mode, model, effort = 'medium') => [
  { id: 'mode', name: 'Mode', category: 'mode', type: 'select', currentValue: mode, options: [{ group: 'sandbox-modes', name: 'Sandbox Modes', options: [{ value: 'read-only', name: 'Read-only' }, { value: 'workspace-write', name: 'Workspace access' }, { value: 'agent', name: 'Auto review' }] }] },
  { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: model, options: [{ value: 'gpt-a', name: 'GPT-A' }, { value: 'gpt-b', name: 'GPT-B' }] },
  { id: 'reasoning_effort', name: 'Reasoning effort', category: 'thought_level', type: 'select', currentValue: effort, options: EFFORTS[model].map((value) => ({ value, name: value[0].toUpperCase() + value.slice(1) })) },
];
const sessions = new Map();
const kept = (id) => join(LOG, 'codex-' + id + '.json');
const update = (sessionId, update) => out({ method: 'session/update', params: { sessionId, update } });
const turns = new Map();
let rest = '';
process.stdin.on('data', (part) => {
  rest += part;
  let at;
  while ((at = rest.indexOf('\\n')) >= 0) {
    const message = JSON.parse(rest.slice(0, at));
    rest = rest.slice(at + 1);
    appendFileSync(join(LOG, 'codex-acp.jsonl'), JSON.stringify(message) + '\\n');
    const { id, method, params } = message;
    const answer = (result) => out({ id, result });
    if ((id === 9002 || id === 9006) && !method) {
      const [session, turn] = [...turns].at(-1);
      turns.delete(session);
      out({ id: turn, result: { stopReason: 'end_turn' } });
      continue;
    }
    if (method === 'initialize')
      answer({ protocolVersion: 1, _meta: process.argv.includes('acp') ? {} : { steering: { supported: true } }, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true }, sessionCapabilities: { list: {}, resume: {}, close: {} } }, agentInfo: { name: 'codex-acp', version: '2.16.1' }, authMethods: [] });
    else if (method === 'session/new' || method === 'session/load' || method === 'session/resume') {
      if (!existsSync(${JSON.stringify(SIGNED)})) { out({ id, error: { code: -32000, message: 'Authentication required' } }); continue; }
      const sessionId = method === 'session/new' ? randomUUID() : params.sessionId;
      sessions.set(sessionId, { mode: 'read-only', model: 'gpt-a', reasoning_effort: 'medium' });
      if (method === 'session/load' && existsSync(kept(sessionId)))
        for (const [kind, text] of JSON.parse(readFileSync(kept(sessionId), 'utf8'))) update(sessionId, { sessionUpdate: kind, content: { type: 'text', text } });
      answer({ ...(method === 'session/new' && { sessionId }), configOptions: options('read-only', 'gpt-a') });
    } else if (method === 'session/set_config_option') {
      const session = sessions.get(params.sessionId);
      session[params.configId] = params.value;
      // A model thinks at its own default once chosen, as Codex's does.
      if (params.configId === 'model') session.reasoning_effort = 'medium';
      answer({ configOptions: options(session.mode, session.model, session.reasoning_effort) });
    } else if (method === '_session/steering') {
      const { sessionId, prompt, _meta } = params;
      if (_meta?.steering?.idleBehavior !== 'promptRequired') throw new Error('an untracked turn');
      if (!turns.has(sessionId)) { answer({ outcome: 'promptRequired' }); continue; }
      const text = prompt[0].text;
      if (text === 'unsteerable') { answer({ outcome: 'promptRequired' }); continue; }
      if (text === 'failed') { out({ id, error: { code: -32603, message: 'lost' } }); continue; }
      if (text === 'late') {
        out({ id: turns.get(sessionId), result: { stopReason: 'end_turn' } });
        turns.delete(sessionId);
        setTimeout(() => answer({ outcome: 'promptRequired' }), 20);
        continue;
      }
      answer({ outcome: 'injected' });
      setTimeout(() => update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'answer ' + text } }), 10);
    } else if (method === 'session/prompt') {
      const text = params.prompt.find((block) => block.type === 'text')?.text ?? '';
      const said = existsSync(kept(params.sessionId)) ? JSON.parse(readFileSync(kept(params.sessionId), 'utf8')) : [];
      said.push(['user_message_chunk', text]);
      if (text === 'slow') { turns.set(params.sessionId, id); writeFileSync(kept(params.sessionId), JSON.stringify(said)); continue; }
      if (text === 'tools') {
        turns.set(params.sessionId, id);
        const offered = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
        out({ id: 9001, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't2', name: 'mcp_ponistra_read_board_data', title: 'Run mcp_ponistra_read_board_data', kind: 'other' }, options: offered } });
        out({ id: 9003, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't4', name: 'call_mcp_tool', title: 'MCP Tool memory_read', kind: 'execute', rawInput: { ServerName: 'ponistra', ToolName: 'memory_read' } }, options: offered } });
        out({ id: 9004, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't5', name: 'call_mcp_tool', title: 'MCP Tool memory_search', kind: 'execute', args: { ServerName: 'ponistra_e369eff0', ToolName: 'memory_search' } }, options: offered } });
        out({ id: 9005, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't6', name: 'list_resources', title: 'List resources', kind: 'read', rawInput: { ServerName: 'ponistra_e369eff0' } }, options: offered } });
        out({ id: 9002, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't3', name: 'run_command', title: 'Run rm -rf build', kind: 'execute' }, options: offered } });
        continue;
      }
      if (text === 'other-mcp') {
        turns.set(params.sessionId, id);
        const offered = [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }];
        out({ id: 9006, method: 'session/request_permission', params: { sessionId: params.sessionId, toolCall: { toolCallId: 't7', name: 'call_mcp_tool', title: 'MCP Tool delete_all', kind: 'execute', rawInput: { ServerName: 'ponistra_other', ToolName: 'delete_all' } }, options: offered } });
        continue;
      }
      if (text === 'question') {
        turns.set(params.sessionId, id);
        out({ id: 9007, method: 'elicitation/create', params: { mode: 'form', sessionId: params.sessionId, message: 'Where?', requestedSchema: { type: 'object', properties: {
          where: { type: 'string', title: 'Place', description: 'Where?', oneOf: [{ const: 'Here', title: 'here' }] },
          note: { type: 'string', title: 'Additional answer or note', description: 'Anything else?' },
        }, required: ['where'] } } });
        continue;
      }
      if (text === 'wait') { writeFileSync(kept(params.sessionId), JSON.stringify(said)); setTimeout(() => answer({ stopReason: 'end_turn' }), 300); continue; }
      update(params.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'heard ' } });
      update(params.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: text } });
      update(params.sessionId, { sessionUpdate: 'tool_call', toolCallId: 't1', kind: 'edit', title: 'Edit notes.md', locations: [{ path: ${JSON.stringify(join(FOLDER, 'notes.md'))} }] });
      update(params.sessionId, { sessionUpdate: 'usage_update', used: 1234, size: 200000 });
      said.push(['agent_message_chunk', 'heard ' + text]);
      writeFileSync(kept(params.sessionId), JSON.stringify(said));
      answer({ stopReason: 'end_turn' });
    } else if (method === 'session/cancel') {
      const turn = turns.get(params.sessionId);
      turns.delete(params.sessionId);
      if (turn !== undefined) out({ id: turn, result: { stopReason: 'cancelled' } });
    } else if (method === 'session/close') answer({});
    else if (id !== undefined) out({ id, error: { code: -32601, message: method + ' is not served here' } });
  }
});
`,
  { mode: 0o755 },
);

// Codex's app server: the account signed in once its login server was called back with `ok`.
writeFileSync(
  join(BIN, 'codex'),
  `#!${process.execPath}
const { existsSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const SIGNED = ${JSON.stringify(SIGNED)};
const out = (message) => process.stdout.write(JSON.stringify(message) + '\\n');
let rest = '';
process.stdin.on('data', (part) => {
  rest += part;
  let at;
  while ((at = rest.indexOf('\\n')) >= 0) {
    const { id, method } = JSON.parse(rest.slice(0, at));
    rest = rest.slice(at + 1);
    if (method === 'initialize') out({ id, result: { userAgent: 'fake' } });
    else if (method === 'account/read') out({ id, result: { account: existsSync(SIGNED) ? { type: 'chatgpt', planType: 'plus' } : null, requiresOpenaiAuth: true } });
    else if (method === 'account/rateLimits/read')
      out({ id, result: { rateLimits: { primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 1796400000 }, secondary: { usedPercent: 20, windowDurationMins: 10080, resetsAt: 1796900000 } } } });
    else if (method === 'account/login/start') {
      const server = createServer((request, response) => {
        const given = new URL(request.url, 'http://127.0.0.1').searchParams;
        if (given.get('state') !== 's') { response.statusCode = 400; response.end('State mismatch'); return; }
        const ok = given.get('code') === 'ok';
        if (ok) writeFileSync(SIGNED, '');
        response.end(ok ? 'signed in' : 'refused');
        out({ method: 'account/login/completed', params: { loginId: 'login-1', success: ok, error: ok ? null : 'bad code' } });
        server.close();
      });
      server.listen(1455, '127.0.0.1', () => out({ id, result: { type: 'chatgpt', loginId: 'login-1', authUrl: 'https://auth.openai.example/authorize?state=s' } }));
    } else if (id !== undefined) out({ id, error: { code: -32600, message: 'not here' } });
  }
});
`,
  { mode: 0o755 },
);

const told = () =>
  existsSync(join(LOG, 'codex-acp.jsonl'))
    ? readFileSync(join(LOG, 'codex-acp.jsonl'), 'utf8')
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
let records;
const begun = [];

before(async () => {
  chats = await import('./hosted.mjs');
  records = await import('./recorded.mjs');
  chats.resumed(() => {});
  await chats.measured();
});

after(async () => {
  for (const session of begun) if (chats.isHosted(session)) await chats.ended(session);
});

const codexOf = () => chats.enginesOf().find(({ name }) => name === 'codex');
const hosted = (session) => chats.hostedChats().find((chat) => chat.session === session);
const recordLines = (session) =>
  readFileSync(records.recordOf('codex', FOLDER, session), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

test('favorite usage counts each Claude answer and its agents once, even across a restart', async () => {
  const meter = await import('./worked.mjs');
  const role = { model: 'sample', engine: 'claude', effort: 'high' };
  const favorite = { id: randomUUID(), name: 'Deep', worker: role, coordinator: role };
  const session = randomUUID();
  const chat = { engine: role.engine, folder: FOLDER, session };
  meter.trackFavorite(chat, favorite, 'coordinator', FOLDER);
  const namespace = FOLDER.replace(/[^a-zA-Z0-9]/g, '-');
  const directory = join(HOME, '.claude/projects', namespace);
  const agents = join(directory, session, 'subagents');
  mkdirSync(agents, { recursive: true });
  const reply = (id) =>
    JSON.stringify({
      type: 'assistant',
      timestamp: new Date().toISOString(),
      message: {
        id,
        model: role.model,
        usage: {
          input_tokens: 40,
          cache_creation_input_tokens: 10,
          cache_read_input_tokens: 20,
          output_tokens: 4,
        },
      },
    }) + '\n';
  const file = join(directory, session + '.jsonl');
  writeFileSync(file, reply('one') + reply('one'));
  writeFileSync(join(agents, 'agent-123.jsonl'), reply('nested'));
  const check = () => meter.measureFavorite(session, () => {});
  await check();
  const totals = (source) =>
    source
      .favoriteUsage()
      .get(FOLDER)
      .find((row) => row.favorite.id === favorite.id);
  assert.equal(totals(meter).total, 148);
  writeFileSync(file, reply('one') + reply('two'), { flag: 'a' });
  await check();
  await check();
  assert.equal(totals(meter).total, 222);
  assert.equal(totals(meter).cached, 60);
  assert.equal(totals(meter).coordinator, 222);
  assert.equal(totals(meter).worker, null);
  const again = await import('./worked.mjs?again');
  await again.measureFavorite(session, () => {});
  assert.equal(totals(again).total, 222);
  assert.deepEqual(again.favoriteRole(session), role);
  meter.favoriteChanged(session);
  assert.equal(meter.favoriteRole(session), null);
  assert.equal(totals(meter).changed, 1);
});

test('an engine not signed in is said so, and refuses a chat by name', async () => {
  const codex = codexOf();
  assert.equal(codex.installed, true);
  assert.equal(codex.signedIn, false);
  assert.equal(chats.enginesOf().find(({ name }) => name === 'antigravity').installed, false);
  await assert.rejects(chats.begun(randomUUID(), FOLDER, 'hello', [], null, 'codex'), {
    status: 409,
    message: 'not_signed_in',
  });
  await assert.rejects(chats.begun(randomUUID(), FOLDER, 'hello', [], null, 'other'), {
    status: 400,
    message: 'invalid_engine',
  });
});

test('Codex signs in through the browser, by the address the browser was sent back to', async () => {
  assert.throws(() => chats.signedIn('codex', 'http://localhost:1455/auth/callback?code=ok'), {
    status: 409,
    message: 'not_signing_in',
  });
  chats.signIn('codex');
  assert.deepEqual(codexOf().signing, { url: null, finishing: false });
  await until(() => codexOf().signing?.url);
  const url = 'https://auth.openai.example/authorize?state=s';
  assert.deepEqual(codexOf().signing, { url, finishing: false });
  for (const address of [
    'https://evil.example:1455/auth/callback?code=ok',
    'http://127.0.0.1:8081/auth/callback?code=ok',
    'http://127.0.0.1:1455/auth/callback?code=ok&state=other',
  ]) {
    chats.signedIn('codex', address);
    await until(() => codexOf().refused);
    assert.deepEqual(
      [codexOf().refused, codexOf().signing],
      ['invalid_address', { url, finishing: false }],
    );
  }
  chats.signedIn('codex', 'http://localhost:1455/auth/callback?code=ok&state=s');
  assert.equal(codexOf().signing.finishing, true);
  await until(() => codexOf().signedIn);
  assert.deepEqual([codexOf().signing, codexOf().refused], [null, null]);
  await chats.measured();
  const codex = codexOf();
  assert.equal(codex.signedIn, true);
  assert.equal(codex.plan, 'plus');
  assert.deepEqual(
    codex.usage.windows.map(({ kind, percent }) => [kind, percent]),
    [
      ['session', 10],
      ['week', 20],
    ],
  );
  assert.deepEqual(
    chats
      .modelsOf()
      .filter(({ engine }) => engine === 'codex')
      .map(({ value, name, standard }) => [value, name, standard]),
    [
      ['gpt-a', 'GPT-A', true],
      ['gpt-b', 'GPT-B', false],
    ],
  );
  // The models were asked by a session closed at once, which is no chat of the owner's.
  assert.ok(told().some((each) => each.method === 'session/close'));
});

test('The default models are kept, each a model Claude offers or none', () => {
  assert.deepEqual(chats.defaultsOf(), { chat: null, coordinator: null, efforts: {} });
  assert.throws(() => chats.defaultsChosen({ chat: 'nobody-offers' }), {
    status: 400,
    message: 'invalid_model',
  });
  assert.throws(() => chats.defaultsChosen({ coordinator: 5 }), {
    status: 400,
    message: 'invalid_model',
  });
  assert.deepEqual(chats.defaultsChosen({ coordinator: null }), {
    chat: null,
    coordinator: null,
    efforts: {},
  });
  writeFileSync(
    join(HOME, '.claude', 'ponistra-defaults.json'),
    JSON.stringify({
      chat: 'opus',
      coordinator: 7,
      efforts: { 'claude/opus': 'high', 'claude/fable': 3 },
    }),
  );
  assert.deepEqual(chats.defaultsOf(), {
    chat: 'opus',
    coordinator: null,
    efforts: { 'claude/opus': 'high' },
  });
  rmSync(join(HOME, '.claude', 'ponistra-defaults.json'));
});

test('Claude signs in by its own login, with the code the sign-in page shows', async () => {
  const claudeOf = () => chats.enginesOf().find(({ name }) => name === 'claude');
  chats.signIn('claude');
  await until(() => claudeOf().signing?.url);
  const url = 'https://claude.example/oauth/authorize?state=s';
  assert.deepEqual(claudeOf().signing, { url, finishing: false });
  chats.signedIn('claude', 'no hash');
  await until(() => claudeOf().refused);
  assert.deepEqual(
    [claudeOf().refused, claudeOf().signing],
    ['invalid_address', { url, finishing: false }],
  );
  // A code the login cannot read it asks for again, and the sign-in stays open.
  chats.signedIn('claude', 'a#b');
  await until(() => claudeOf().refused, 8000);
  assert.deepEqual(
    [claudeOf().refused, claudeOf().signing],
    ['invalid_address', { url, finishing: false }],
  );
  // The page the sign-in ends on, brought back whole, is its code.
  chats.signedIn('claude', 'https://claude.example/oauth/code/callback?code=ok&state=s');
  await until(() => claudeOf().signedIn && !claudeOf().signing);
  assert.equal(claudeOf().refused, null);
  // A code Anthropic refuses ends the login.
  chats.signIn('claude');
  await until(() => claudeOf().signing?.url);
  chats.signedIn('claude', 'refused#code');
  await until(() => claudeOf().refused);
  assert.deepEqual([claudeOf().refused, claudeOf().signing], ['not_signed_in', null]);
});

test('a chat on Codex runs on the session Codex names, in its auto preset, and is recorded', async () => {
  const asked = randomUUID();
  const chat = await chats.begun(asked, FOLDER, 'hello', [], 'gpt-b', 'codex');
  begun.push(chat.session);
  assert.notEqual(chat.session, asked);
  assert.equal(chat.engine, 'codex');
  await until(() => hosted(chat.session) && !hosted(chat.session).answering);
  const set = told().filter(
    (each) => each.method === 'session/set_config_option' && each.params.sessionId === chat.session,
  );
  assert.deepEqual(
    set.map(({ params }) => [params.configId, params.value]),
    [
      ['model', 'gpt-b'],
      ['mode', 'agent'],
    ],
  );
  const lines = recordLines(chat.session);
  assert.deepEqual(lines.find((each) => each.type === 'user').message.content, [
    { type: 'text', text: 'hello' },
  ]);
  assert.equal(lines.find((each) => each.type === 'last-prompt').lastPrompt, 'hello');
  const said = lines.find(
    (each) => each.type === 'assistant' && each.message.content[0]?.type === 'text',
  );
  assert.equal(said.message.content[0].text, 'heard hello');
  assert.equal(said.message.model, 'gpt-b');
  const tool = lines.find((each) => each.message?.content?.[0]?.type === 'tool_use').message
    .content[0];
  assert.deepEqual([tool.name, tool.input.file_path], ['Edit', join(FOLDER, 'notes.md')]);
  const end = lines.at(-1);
  assert.deepEqual(
    [end.message.stop_reason, end.message.usage],
    ['end_turn', { input_tokens: 1234 }],
  );
  assert.equal(chats.engineFound(FOLDER, chat.session), 'codex');
  const { mark: _mark, ...kept } = JSON.parse(
    readFileSync(join(HOME, '.claude', 'ponistra-hosted.json'), 'utf8'),
  ).find((each) => each.session === chat.session);
  assert.deepEqual(kept, {
    session: chat.session,
    folder: FOLDER,
    model: 'gpt-b',
    effort: null,
    engine: 'codex',
  });
  assert.throws(() => chats.choose(chat, 'opus'), { status: 400, message: 'invalid_model' });
});

test("a chat thinks at its model's default effort, at the one its owner chooses, and keeps it on another model that offers it", async () => {
  const efforts = (model) =>
    chats
      .modelsOf()
      .find((each) => each.engine === 'codex' && each.value === model)
      ?.efforts.map(({ value }) => value);
  await until(() => efforts('gpt-a')?.length && efforts('gpt-b')?.length);
  assert.deepEqual(
    [efforts('gpt-a'), efforts('gpt-b')],
    [
      ['low', 'medium', 'high'],
      ['low', 'medium', 'high', 'xhigh'],
    ],
  );
  assert.throws(() => chats.defaultsChosen({ efforts: { 'codex/gpt-a': 'xhigh' } }), {
    status: 400,
    message: 'invalid_effort',
  });
  assert.throws(() => chats.defaultsChosen({ efforts: { 'nobody/gpt-a': 'low' } }), {
    status: 400,
    message: 'invalid_effort',
  });
  chats.defaultsChosen({ efforts: { 'codex/gpt-b': 'xhigh' } });
  assert.equal(
    chats.modelsOf().find((each) => each.engine === 'codex' && each.value === 'gpt-b').effort,
    'xhigh',
  );
  const chat = await chats.begun(randomUUID(), FOLDER, 'hello', [], 'gpt-b', 'codex');
  begun.push(chat.session);
  await until(() => hosted(chat.session) && !hosted(chat.session).answering);
  const set = () =>
    told()
      .filter(
        (each) =>
          each.method === 'session/set_config_option' && each.params.sessionId === chat.session,
      )
      .map(({ params }) => [params.configId, params.value]);
  assert.deepEqual(set(), [
    ['model', 'gpt-b'],
    ['mode', 'agent'],
    ['reasoning_effort', 'xhigh'],
  ]);
  assert.equal(hosted(chat.session).effort, 'xhigh');
  assert.throws(() => chats.effortChosen(chat, 'ultra'), {
    status: 400,
    message: 'invalid_effort',
  });
  chats.effortChosen(chat, 'high');
  await until(() => hosted(chat.session).effort === 'high');
  // gpt-a offers the chat's own effort too, so the chat keeps it there.
  chats.choose(chat, 'gpt-a');
  await until(() => set().length === 6);
  assert.deepEqual(set().slice(3), [
    ['reasoning_effort', 'high'],
    ['model', 'gpt-a'],
    ['reasoning_effort', 'high'],
  ]);
  await until(
    () => hosted(chat.session).effort === 'high' && hosted(chat.session).model === 'gpt-a',
  );
  const { mark: _mark, ...kept } = JSON.parse(
    readFileSync(join(HOME, '.claude', 'ponistra-hosted.json'), 'utf8'),
  ).find((each) => each.session === chat.session);
  assert.deepEqual(kept, {
    session: chat.session,
    folder: FOLDER,
    model: 'gpt-a',
    effort: 'high',
    engine: 'codex',
  });
  chats.defaultsChosen({ efforts: { 'codex/gpt-b': null } });
  assert.deepEqual(chats.defaultsOf().efforts, {});
});

test('Codex takes a question and its picture and shows its answer inside the same running turn', async () => {
  const chat = await chats.begun(randomUUID(), FOLDER, 'slow', [], null, 'codex');
  begun.push(chat.session);
  await chats.say(chat, 'which?', [{ media_type: 'image/png', data: 'QQ==' }], 50);
  await until(() => chats.speaking(chat.session)?.text === 'answer which?');
  assert.equal(hosted(chat.session).spoken, 1);
  assert.equal(chat.timing.size, 0);
  assert.equal(hosted(chat.session).answering, true);
  await assert.rejects(chats.withdraw(chat.session, 50), { message: 'already_read' });
  const requests = told().filter((each) => each.params?.sessionId === chat.session);
  assert.equal(requests.filter(({ method }) => method === 'session/prompt').length, 1);
  assert.equal(
    requests.find(({ method }) => method === '_session/steering').params.prompt[1].data,
    'QQ==',
  );
  await assert.rejects(chats.say(chat, 'failed', [], 54), /lost/);
  assert.equal(chat.timing.size, 0);
  chats.interrupt(chat.session);
  await until(() => !hosted(chat.session).answering);
  assert.equal(chats.speaking(chat.session), null);
  assert.deepEqual(
    recordLines(chat.session).flatMap((line) => line.message?.content[0]?.text ?? []),
    ['slow', 'which?', 'answer which?', '[Request interrupted by user]'],
  );
});

test('Antigravity without steering holds one question and withdraws another before delivery', async () => {
  symlinkSync(join(BIN, 'codex-acp'), join(BIN, 'agy'));
  const chat = await chats.begun(randomUUID(), FOLDER, 'wait', [], null, 'antigravity');
  begun.push(chat.session);
  chats.say(chat, 'which?', [], 71);
  chats.say(chat, 'withdraw', [], 72);
  await chats.withdraw(chat.session, 72);
  assert.equal(chat.held.length, 1);
  await until(() => !hosted(chat.session).answering);
  const requests = told().filter((each) => each.params?.sessionId === chat.session);
  assert.ok(!requests.some(({ method }) => method === '_session/steering'));
  assert.deepEqual(
    requests
      .filter(({ method }) => method === 'session/prompt')
      .map(({ params }) => params.prompt[0].text),
    ['wait', 'which?'],
  );
  assert.equal(chat.timing.size, 0);
});

test('a turn ending during delivery starts exactly one new turn for the missed message', async () => {
  const chat = await chats.begun(randomUUID(), FOLDER, 'slow', [], null, 'codex');
  begun.push(chat.session);
  await Promise.all([chats.say(chat, 'late', [], 60), chats.say(chat, 'after', [], 61)]);
  await until(() => !hosted(chat.session).answering);
  assert.deepEqual(
    recordLines(chat.session)
      .filter((line) => line.type === 'user')
      .map((line) => line.message.content[0].text),
    ['slow', 'late', 'after'],
  );
});

test('when steering requires a new turn a message waits and may be withdrawn till then', async () => {
  const prompted = (session) =>
    told()
      .filter((each) => each.method === 'session/prompt' && each.params.sessionId === session)
      .map(({ params }) => params.prompt[0].text);
  const chat = await chats.begun(randomUUID(), FOLDER, 'wait', [], null, 'codex');
  begun.push(chat.session);
  await chats.say(chat, 'second', [], 51);
  await chats.say(chat, 'third', [], 52);
  await chats.withdraw(chat.session, 52);
  await assert.rejects(chats.withdraw(chat.session, 52), { status: 409, message: 'already_read' });
  await until(() => prompted(chat.session).length > 0);
  assert.deepEqual(prompted(chat.session), ['wait']);
  assert.equal(hosted(chat.session).answering, true);
  await until(() => prompted(chat.session).length > 1);
  assert.deepEqual(prompted(chat.session), ['wait', 'second']);

  const stopped = await chats.begun(randomUUID(), FOLDER, 'slow', [], null, 'codex');
  begun.push(stopped.session);
  chats.say(stopped, 'more');
  chats.interrupt(stopped.session);
  await until(() => !hosted(stopped.session).answering);
  assert.deepEqual(prompted(stopped.session), ['slow', 'more']);
  assert.deepEqual(
    recordLines(stopped.session)
      .filter((line) => line.type === 'user')
      .map((line) => line.message.content[0].text),
    ['slow', '[Request interrupted by user]', 'more'],
  );
});

test('a running turn that refuses a message is stopped, and the message starts the next turn', async () => {
  const prompted = (session) =>
    told()
      .filter((each) => each.method === 'session/prompt' && each.params.sessionId === session)
      .map(({ params }) => params.prompt[0].text);
  const chat = await chats.begun(randomUUID(), FOLDER, 'slow', [], null, 'codex');
  begun.push(chat.session);
  await chats.say(chat, 'unsteerable', [], 62);
  await until(() => !hosted(chat.session).answering);
  assert.deepEqual(prompted(chat.session), ['slow', 'unsteerable']);
  assert.equal(
    told().filter(
      (each) => each.method === 'session/cancel' && each.params.sessionId === chat.session,
    ).length,
    1,
  );
  assert.deepEqual(
    recordLines(chat.session)
      .filter((line) => line.type === 'user')
      .map((line) => line.message.content[0].text),
    ['slow', '[Request interrupted by user]', 'unsteerable'],
  );
});

test("Ponistra's own tools run without asking, and any other tool still waits on the owner", async () => {
  const chat = await chats.begun(randomUUID(), FOLDER, 'tools', [], null, 'codex');
  begun.push(chat.session);
  await until(() => chats.askedOf(chat.session));
  assert.equal(chats.askedOf(chat.session).waitingFor, 'Run rm -rf build');
  for (const requestId of [9001, 9003, 9004, 9005])
    assert.deepEqual(told().find((each) => each.id === requestId && !each.method).result, {
      outcome: { outcome: 'selected', optionId: 'allow' },
    });
  chats.answer(chat.session, false);
  await until(() => !hosted(chat.session).answering);
  assert.equal(
    told().find((each) => each.id === 9002 && !each.method).result.outcome.optionId,
    'deny',
  );

  chats.say(chat, 'other-mcp');
  await until(() => chats.askedOf(chat.session));
  assert.equal(chats.askedOf(chat.session).waitingFor, 'MCP Tool delete_all');
  chats.answer(chat.session, false);
  await until(() => !hosted(chat.session).answering);
  assert.equal(
    told().find((each) => each.id === 9006 && !each.method).result.outcome.optionId,
    'deny',
  );
});

test('a question the engine leaves optional may go unanswered', async () => {
  const chat = await chats.begun(randomUUID(), FOLDER, 'question', [], null, 'codex');
  begun.push(chat.session);
  const asked = await until(() => chats.askedOf(chat.session));
  assert.deepEqual(
    asked.questions.map(({ question, optional }) => [question, optional]),
    [
      ['Where?', false],
      ['Anything else?', true],
    ],
  );
  await chats.say(chat, 'why?', [{ media_type: 'image/png', data: 'QQ==' }], 80);
  await until(() => chats.speaking(chat.session)?.text === 'answer why?');
  assert.equal(chats.askedOf(chat.session), asked);
  assert.throws(() => chats.answer(chat.session, true, { 'Anything else?': 'note' }), {
    status: 400,
    message: 'invalid_text',
  });
  chats.answer(chat.session, true, { 'Where?': ' Here ' });
  const answered = await until(() => told().find((each) => each.id === 9007 && !each.method));
  assert.deepEqual(answered.result, { action: 'accept', content: { where: 'Here' } });
});

test('a recorded chat started again is told anew, keeping the name its owner gave it', async () => {
  const chat = await chats.begun(randomUUID(), FOLDER, 'first', [], null, 'codex');
  await until(() => !hosted(chat.session).answering);
  await chats.rename(chat, 'Named');
  await chats.ended(chat.session);
  assert.equal(chats.isHosted(chat.session), false);
  const again = await chats.takenOver(chat.session, FOLDER);
  begun.push(again.session);
  assert.equal(again.engine, 'codex');
  assert.ok(
    told().some((each) => each.method === 'session/load' && each.params.sessionId === chat.session),
  );
  const lines = recordLines(chat.session);
  assert.deepEqual(
    lines
      .filter((each) => each.type === 'user' || each.type === 'assistant')
      .map((each) => each.message.content[0]?.text ?? each.message.stop_reason),
    ['first', 'heard first', 'end_turn'],
  );
  assert.equal(lines.findLast((each) => each.type === 'custom-title').customTitle, 'Named');
  const set = told().filter(
    (each) => each.method === 'session/set_config_option' && each.params.sessionId === chat.session,
  );
  assert.equal(set.at(-1).params.value, 'agent');
});
