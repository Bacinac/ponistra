// The Claude engine behind the contract (acp.mjs): an ACP agent of ours over Claude Code's CLI in
// stream-json, one process for each session, started as Claude Code's own editor panel starts it
// (KR19), so that a chat needs no browser. The transcript stays where Claude Code keeps it, and the
// same chat goes on in a terminal's `claude --resume` once it is closed here. A session never runs in two processes: one started
// elsewhere is ended once it is idle, before a session is resumed here, and of two of the same
// session found running the older goes once it is idle. Claude Code's register of sessions and the
// plan's limits are its own, and so are read here.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { accountOf, accountsOf, environmentOf, heard as limitsHeard, limitsOf, probed, WINDOWS } from './accounts.mjs';
import { METHODS, paired, PROTOCOL_VERSION, reasonOf, refused } from './acp.mjs';

const AGENT = join(homedir(), '.claude');
const SESSIONS = join(AGENT, 'sessions');
const BINARY = join(homedir(), '.local', 'bin', 'claude');
const SHELL_BIN = '/etc/ponistra/shell';
const SESSION = /^[0-9a-f-]{36}$/;
const ENDED_WITHIN = 10 * 1000;
// What Claude Code exits with when ended by SIGTERM, as this service ends it.
const ENDED_BY_US = 143;
const TOOL = 120;
const WITHDRAW_WAIT = 5000;
const EFFORT_WAIT = 10 * 1000;
// The panel's own start (Claude Code's extension), without its debugging.
const ARGS = [
  '--output-format', 'stream-json',
  '--verbose',
  '--input-format', 'stream-json',
  '--max-thinking-tokens=31999',
  '--permission-prompt-tool=stdio',
  '--setting-sources=user,project,local',
  '--permission-mode', 'auto',
];
const ENV = {
  CLAUDE_CODE_SDK_READS_SESSION_STATE: '1',
  CLAUDE_CODE_EMIT_USER_PROMPT_SUBMIT_HOOK_EVENTS: '1',
  CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: 'true',
  MCP_CONNECTION_NONBLOCKING: 'true',
};
const DENIED = 'The owner declined this.';
// The plan's limits of Claude Code's own sign-in are read through the agent's own `get_usage`, which
// takes no turn and spends nothing, by a process of its own, so that no chat has to run for them to
// be known. An account's token (accounts.mjs) is not let read them so, and is measured by the turns
// of its chats, or by a turn of its own once they are older than these.
const MEASURE = ['--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--no-session-persistence', '--setting-sources='];
const MEASURED_WITHIN = 30 * 1000;
const ACTIVE_FRESH = 5 * 60 * 1000;
const OTHER_FRESH = 30 * 60 * 1000;
const ALLOW = 'allow';
const REJECT = 'reject';
const KINDS = {
  Read: 'read',
  Edit: 'edit',
  MultiEdit: 'edit',
  Write: 'edit',
  NotebookEdit: 'edit',
  Bash: 'execute',
  Grep: 'search',
  Glob: 'search',
  WebFetch: 'fetch',
  WebSearch: 'fetch',
};

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

// Claude Code's installer links the command to the version it runs, a file named by its number.
const installed = () => {
  try {
    return basename(realpathSync(BINARY));
  } catch {
    return undefined;
  }
};

const agent = () => {
  if (!installed()) throw refused('no_agent');
  return BINARY;
};

const startOf = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'latin1');
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
  } catch {
    return null;
  }
};

let measuring = null;

// Every process the register names as running, by session, oldest first; the one measuring the
// plan's limits is none of them.
export const registered = () => {
  const found = new Map();
  for (const name of readdirSync(SESSIONS)) {
    if (!name.endsWith('.json')) continue;
    const entry = readJson(join(SESSIONS, name));
    if (!entry?.sessionId || !entry.pid || startOf(entry.pid) !== String(entry.procStart)) continue;
    if (entry.pid === measuring) continue;
    const each = found.get(entry.sessionId) ?? [];
    each.push(entry);
    found.set(entry.sessionId, each);
  }
  for (const each of found.values()) each.sort((one, other) => one.startedAt - other.startedAt);
  return found;
};

const gone = (pid) =>
  new Promise((resolve) => {
    const since = Date.now();
    const look = () => {
      if (!existsSync(`/proc/${pid}`)) resolve(true);
      else if (Date.now() - since > ENDED_WITHIN) resolve(false);
      else setTimeout(look, 100);
    };
    look();
  });

const toolOf = (name, input) => {
  if (name === 'AskUserQuestion' && Array.isArray(input?.questions))
    return input.questions
      .map(({ question, options }) => `${question} (${(options ?? []).map(({ label }) => label).join(' / ')})`)
      .join(' ');
  const what = input?.description ?? input?.command ?? input?.file_path ?? input?.pattern ?? '';
  const line = String(what).split('\n')[0].slice(0, TOOL);
  return line ? `${name}: ${line}` : String(name);
};

// What an AskUserQuestion asks, as an ACP form with a field for each question in its order; the
// options ride in the field's `_meta`, as the owner may answer each in words of their own.
const formOf = (questions) => ({
  type: 'object',
  properties: Object.fromEntries(
    questions.map(({ question, header, options, multiSelect }, at) => [
      `q${at}`,
      {
        type: 'string',
        title: String(header ?? ''),
        description: String(question ?? ''),
        _meta: {
          ponistra: {
            options: (options ?? []).map(({ label, description }) => ({ label: String(label ?? ''), description: String(description ?? '') })),
            multiSelect: Boolean(multiSelect),
          },
        },
      },
    ]),
  ),
  required: questions.map((_, at) => `q${at}`),
});

// ACP's content as Claude Code's.
const claudeContentOf = (prompt) =>
  (prompt ?? []).flatMap((block) =>
    block?.type === 'text'
      ? [{ type: 'text', text: block.text }]
      : block?.type === 'image'
        ? [{ type: 'image', source: { type: 'base64', media_type: block.mimeType, data: block.data } }]
        : [],
  );

// The process of one session, the account it runs on, what it last asked its owner and the turns it
// owes an answer to. Its process is replaced by one on another account while it is idle, and what
// is written to it meanwhile waits for the new one.
class Session {
  constructor(id, folder, model, servers) {
    this.id = id;
    this.folder = folder;
    this.model = model;
    this.effort = null;
    this.servers = servers;
    this.child = null;
    this.account = null;
    this.ended = null;
    this.swapping = null;
    this.held = [];
    this.choosing = new Map();
    this.withdrawing = new Map();
    // Each prompt written to it, {uuid, resolve, reject}, until the turn it began ends.
    this.prompts = [];
    this.asked = null;
    this.cancelling = false;
    // Whether the turn under way was refused at the plan's limit.
    this.limited = false;
  }

  write(message) {
    if (this.swapping) this.held.push(message);
    else this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  // Asks Claude Code something of its own and resolves with its answer.
  controlled(waiting, prefix, request, wait = null) {
    const request_id = `ponistra-${prefix}-${randomUUID()}`;
    return new Promise((resolve) => {
      const timer = wait && setTimeout(() => {
        waiting.delete(request_id);
        resolve(null);
      }, wait);
      waiting.set(request_id, (response) => {
        if (timer) clearTimeout(timer);
        resolve(response);
      });
      this.write({ type: 'control_request', request_id, request });
    });
  }
}

const sessions = new Map();
let client = null;
let stopping = false;
// The models a session may run on, as last measured.
let models = [];

const update = (session, update) => client?.notify(METHODS.update, { sessionId: session.id, update });

// The session's effort as ACP's thought level, of those its model offers; null until one is set
// here, Claude Code then thinking at its settings' own.
const configOptionsOf = (session) => {
  if (!models.length) return null;
  const standard = models.find((model) => model.standard)?.value ?? models[0].value;
  const efforts = models.find(({ value }) => value === (session.model ?? standard))?.efforts ?? [];
  return [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: session.model ?? standard,
      options: models.map(({ value, name }) => ({ value, name })),
    },
    ...(efforts.length
      ? [{ id: 'effort', name: 'Effort', category: 'thought_level', type: 'select', currentValue: session.effort ?? null, options: efforts }]
      : []),
  ];
};

// What Claude Code asks before a tool runs goes to the owner as ACP asks: a question as a form, any
// other tool as a permission, and the answer back as Claude Code takes it. A request Claude Code
// takes back, or the owner cancels with the turn, is answered by no one.
const asked = (session, message) => {
  const { tool_name: tool, input, tool_use_id } = message.request;
  const { request_id } = message;
  const withdrawn = new AbortController();
  session.asked = { request_id, withdrawn };
  const answered = (response) => {
    if (session.asked?.request_id !== request_id) return;
    session.asked = null;
    if (response) session.write({ type: 'control_response', response: { subtype: 'success', request_id, response } });
  };
  const toolCallId = tool_use_id ?? request_id;
  const questions = tool === 'AskUserQuestion' && Array.isArray(input?.questions) ? input.questions : null;
  const asking = questions
    ? client
        .request(METHODS.elicitation, { mode: 'form', sessionId: session.id, toolCallId, message: toolOf(tool, input), requestedSchema: formOf(questions) }, withdrawn.signal)
        .then((answer) => {
          if (answer?.action !== 'accept') return { behavior: 'deny', message: DENIED };
          const given = Object.fromEntries(
            questions.map(({ question }, at) => {
              const value = answer.content?.[`q${at}`];
              return [question, Array.isArray(value) ? value.join(', ') : String(value ?? '')];
            }),
          );
          return { behavior: 'allow', updatedInput: { ...input, answers: given } };
        })
    : client
        .request(
          METHODS.requestPermission,
          {
            sessionId: session.id,
            toolCall: { toolCallId, title: toolOf(tool, input), kind: KINDS[tool] ?? 'other', status: 'pending', rawInput: input },
            options: [
              { optionId: ALLOW, name: 'Allow', kind: 'allow_once' },
              { optionId: REJECT, name: 'Decline', kind: 'reject_once' },
            ],
          },
          withdrawn.signal,
        )
        .then(({ outcome, _meta }) => {
          if (outcome?.outcome !== 'selected') return null;
          if (outcome.optionId === ALLOW) return { behavior: 'allow', updatedInput: input };
          return { behavior: 'deny', message: _meta?.ponistra?.message ?? DENIED };
        });
  asking.then(answered, (error) => {
    if (session.asked?.request_id === request_id) session.asked = null;
    if (!withdrawn.signal.aborted) console.error(`the chat ${session.id} could not ask its owner`, error);
  });
};

// A turn ends: every prompt it took in is answered, as Claude Code reads a prompt sent during a
// turn into it. One the API refused, as at the plan's limit, ends refused: its words are the
// refusal's, not an answer.
const turned = (session, message) => {
  const stopReason = session.cancelling
    ? 'cancelled'
    : message.subtype === 'error_max_turns'
      ? 'max_turn_requests'
      : message.is_error === true
        ? 'refusal'
        : 'end_turn';
  const limited = stopReason === 'refusal' && session.limited;
  session.cancelling = false;
  session.limited = false;
  for (const { resolve } of session.prompts.splice(0)) resolve({ stopReason, ...(limited && { _meta: { ponistra: { limited: true } } }) });
  void swapped(session);
};

const told = (session, message) => {
  for (const block of Array.isArray(message.message?.content) ? message.message.content : []) {
    if (message.type === 'assistant' && block.type === 'text')
      update(session, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: block.text } });
    else if (message.type === 'assistant' && block.type === 'thinking')
      update(session, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: block.thinking } });
    else if (message.type === 'assistant' && block.type === 'tool_use')
      update(session, {
        sessionUpdate: 'tool_call',
        toolCallId: block.id,
        title: toolOf(block.name, block.input),
        kind: KINDS[block.name] ?? 'other',
        status: 'pending',
        rawInput: block.input,
      });
    else if (message.type === 'user' && block.type === 'tool_result')
      update(session, { sessionUpdate: 'tool_call_update', toolCallId: block.tool_use_id, status: block.is_error ? 'failed' : 'completed' });
  }
};

const heard = (session, line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const answeredId = message.type === 'control_response' ? message.response?.request_id : null;
  if (message.type === 'control_request' && message.request?.subtype === 'can_use_tool') asked(session, message);
  else if (answeredId && session.choosing.has(answeredId)) {
    session.choosing.get(answeredId)(message.response);
    session.choosing.delete(answeredId);
  } else if (answeredId && session.withdrawing.has(answeredId)) {
    session.withdrawing.get(answeredId)(message.response);
    session.withdrawing.delete(answeredId);
  } else if (message.type === 'control_request') {
    session.write({
      type: 'control_response',
      response: { subtype: 'error', request_id: message.request_id, error: `${message.request?.subtype} is not served here` },
    });
  } else if (message.type === 'control_cancel_request' && session.asked?.request_id === message.request_id) {
    const { withdrawn } = session.asked;
    session.asked = null;
    withdrawn.abort();
  } else if (message.type === 'rate_limit_event') {
    if (limitsHeard(session.account, message.rate_limit_info)) session.limited = true;
  } else if (message.type === 'result') turned(session, message);
  else if (message.type === 'assistant' || message.type === 'user') told(session, message);
};

// The child keeps no variable of this service's own: a shell it opens would pass them on. It has
// the token of the account it runs on, or none, to run on Claude Code's own sign-in. Claude Code
// takes the token out of its shell, so the shell gets the account's id and a `claude` before the
// installed one that runs on it (shell/claude).
const environment = (account) => {
  const env = { ...environmentOf(account), ...ENV };
  return account ? { ...env, PONISTRA_CHAT_ACCOUNT: account, PATH: `${SHELL_BIN}:${env.PATH ?? ''}` } : env;
};

// ACP's MCP servers as Claude Code's --mcp-config has them, which win over the owner's own of the
// same name, so that Ponistra's server reaches each session with that session's own mark.
const mcpConfigOf = (servers) => {
  const pairs = (list) => Object.fromEntries((list ?? []).map(({ name, value }) => [name, value]));
  const config = {};
  for (const server of servers ?? []) {
    if (typeof server?.name !== 'string' || !server.name) throw refused('invalid_mcp_server');
    if (server.type === 'http') config[server.name] = { type: 'http', url: server.url, headers: pairs(server.headers) };
    else if (server.type === undefined || server.type === 'stdio')
      config[server.name] = { type: 'stdio', command: server.command, args: server.args ?? [], env: pairs(server.env) };
    else throw refused('invalid_mcp_server');
  }
  return Object.keys(config).length ? [`--mcp-config=${JSON.stringify({ mcpServers: config })}`] : [];
};

// The session's process on the account it is kept to, else the one chats run on now.
const run = (session, fresh) => {
  const { id, folder, model, effort, servers } = session;
  const chosen = [...(model ? [`--model=${model}`] : []), ...(effort ? [`--effort=${effort}`] : [])];
  const account = accountOf(id);
  const child = spawn(agent(), [...ARGS, ...chosen, ...mcpConfigOf(servers), fresh ? `--session-id=${id}` : `--resume=${id}`], {
    cwd: folder,
    env: environment(account),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  session.child = child;
  session.account = account;
  session.ended = new Promise((resolve) => child.once('exit', resolve));
  let rest = '';
  child.stdout.on('data', (part) => {
    rest += part;
    let at;
    while ((at = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, at);
      rest = rest.slice(at + 1);
      if (line) heard(session, line);
    }
  });
  let errors = '';
  child.stderr.on('data', (part) => {
    errors = (errors + part).slice(-2000);
  });
  child.stdin.on('error', () => {});
  child.once('error', (error) => console.error(`the chat ${id} did not start`, error));
  child.once('exit', (code, signal) => {
    if (session.child !== child || session.swapping) return;
    const own = sessions.get(id) === session;
    if (own) sessions.delete(id);
    for (const { reject } of session.prompts.splice(0)) reject(refused('ended'));
    session.asked?.withdrawn.abort();
    session.asked = null;
    const failed = code && code !== ENDED_BY_US && !stopping;
    if (failed) console.error(`the chat ${id} ended with ${code}: ${errors.trim()}`);
    else if (signal && signal !== 'SIGTERM') console.error(`the chat ${id} ended by ${signal}`);
    else console.log(`the chat ${id} ended${stopping ? ' with the workspace' : ''}`);
    if (own && !stopping) client?.notify(METHODS.ended, { sessionId: id, error: failed ? `exit ${code}` : null });
  });
};

const started = (id, folder, fresh, model = null, servers = [], effort = null) => {
  const session = new Session(id, folder, model, servers);
  session.effort = effort;
  sessions.set(id, session);
  run(session, fresh);
  return session;
};

// A session on another account than its own now, the one it is kept to or else the one chats run
// on, goes on there once it is idle: its process
// ends and the session is resumed on the account, which reads its whole context anew once.
const swapped = async (session) => {
  if (session.swapping || stopping || session.prompts.length || session.asked || sessions.get(session.id) !== session) return;
  if (session.account === accountOf(session.id)) return;
  const old = session.child;
  session.swapping = (async () => {
    old.kill('SIGTERM');
    if (!(await Promise.race([session.ended.then(() => true), gone(old.pid)]))) throw new Error('not_ended');
    run(session, false);
  })();
  try {
    await session.swapping;
    console.log(`the chat ${session.id} goes on on the account ${session.account ?? 'of the sign-in'}`);
  } catch (error) {
    console.error(`the chat ${session.id} was not moved to the account`, error);
  } finally {
    session.swapping = null;
    for (const message of session.held.splice(0)) session.write(message);
  }
};

/** Moves every session idle now onto the account it is to run on; one at work goes once its turn ends. */
export const accountMoved = () => {
  for (const session of sessions.values()) void swapped(session);
};

// The register's processes of a session other than this engine's own.
const others = (id, all = registered()) => (all.get(id) ?? []).filter((entry) => entry.pid !== sessions.get(id)?.child.pid);

/** Ends the processes of the session running elsewhere, once each is idle; false while one works. */
const freed = async (id) => {
  const elsewhere = others(id);
  if (elsewhere.some((entry) => entry.status !== 'idle')) return false;
  for (const { pid } of elsewhere) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      continue;
    }
    if (!(await gone(pid))) throw refused('not_ended');
  }
  return true;
};

const sessionOf = (id) => {
  const session = sessions.get(id);
  if (!session) throw refused('not_hosted');
  return session;
};

class Unread extends Error {}

const percentOf = (value) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Unread('utilization');
  return value;
};

// A window's end comes a little different with every answer, so it is kept to the minute.
const windowOf = (kind, name, given) => {
  const resets = Date.parse(given?.resets_at);
  if (!Number.isFinite(resets)) throw new Unread(`${kind} resets_at`);
  return { kind, name, percent: percentOf(given.utilization), resets: new Date(Math.round(resets / 60000) * 60000).toISOString() };
};

// What `get_usage` answers, read strictly: a shape this engine does not know is said aloud.
// The models by Claude Code's own short names, as its picker offers them first; a dated name or
// the account's default is no choice of its own.
const modelsFrom = (response) => {
  const given = response?.models ?? [];
  const standard = given.find(({ value }) => value === 'default')?.resolvedModel;
  return given
    .filter(({ value }) => typeof value === 'string' && value !== 'default' && !value.startsWith('claude-'))
    .map(({ value, displayName, resolvedModel, supportedEffortLevels }) => {
      const resolved = String(resolvedModel ?? value);
      const efforts = (Array.isArray(supportedEffortLevels) ? supportedEffortLevels : [])
        .filter((level) => typeof level === 'string' && level)
        .map((level) => ({ value: level, name: level[0].toUpperCase() + level.slice(1) }));
      return { value, name: String(displayName ?? value), resolved, standard: resolved === standard, efforts };
    });
};

const usageFrom = (response) => {
  const limits = response?.rate_limits;
  if (response?.rate_limits_available === false) throw new Unread('rate_limits_available');
  if (!limits || typeof limits !== 'object') throw new Unread('rate_limits');
  const windows = Object.entries(WINDOWS)
    .filter(([key]) => limits[key] != null)
    .map(([key, kind]) => windowOf(kind, null, limits[key]));
  const scoped = limits.model_scoped ?? [];
  if (!Array.isArray(scoped)) throw new Unread('model_scoped');
  for (const model of scoped) {
    if (typeof model?.display_name !== 'string') throw new Unread('model_scoped display_name');
    windows.push(windowOf('model', model.display_name, model));
  }
  if (!windows.some(({ kind }) => kind === 'week')) throw new Unread('seven_day');
  const spend = limits.spend;
  let credits = null;
  if (spend?.enabled === true) {
    const { amount_minor: minor, exponent, currency } = spend.used ?? {};
    if (!Number.isInteger(minor) || !Number.isInteger(exponent) || typeof currency !== 'string') throw new Unread('spend used');
    credits = { used: minor / 10 ** exponent, currency, using: windows.some(({ kind, percent }) => kind !== 'session' && percent >= 100) };
  }
  return { windows, credits };
};

const answerOf = (child, id) =>
  new Promise((resolve, reject) => {
    let rest = '';
    const late = setTimeout(() => reject(new Unread('unanswered')), MEASURED_WITHIN);
    child.once('error', (error) => {
      clearTimeout(late);
      reject(error);
    });
    child.once('exit', () => {
      clearTimeout(late);
      reject(new Unread('ended'));
    });
    child.stdout.on('data', (part) => {
      rest += part;
      let at;
      while ((at = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 1);
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.type !== 'control_response' || message.response?.request_id !== id) continue;
        clearTimeout(late);
        if (message.response.subtype !== 'success') reject(new Unread(String(message.response.error ?? 'refused')));
        else resolve(message.response.response);
      }
    });
  });

// The plan's limits of Claude Code's own sign-in and the models offered, read once; models read
// while the limits are not are still told.
const measureSignIn = async () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PONISTRA_')));
  let child;
  let offering = null;
  try {
    child = spawn(agent(), MEASURE, { cwd: homedir(), env, stdio: ['pipe', 'pipe', 'ignore'] });
    measuring = child.pid ?? null;
    child.stdin.on('error', () => {});
    const offered = answerOf(child, 'models');
    const read = answerOf(child, 'usage');
    child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } })}\n`);
    child.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage', skip_behaviors: true } })}\n`);
    const [initialized] = await Promise.allSettled([offered, read]);
    if (initialized.status === 'fulfilled') offering = models = modelsFrom(initialized.value);
    else console.error('the models a chat may run on were not read', initialized.reason);
    return { models: offering, ...usageFrom(await read), error: null };
  } catch (error) {
    const reason = error instanceof Unread ? `unread: ${error.message}` : (reasonOf(error) ?? 'unread');
    console.error(`the plan's limits were not read (${reason})`, error instanceof Unread || reasonOf(error) ? '' : error);
    return { models: offering, windows: null, credits: null, error: reason.slice(0, 60) };
  } finally {
    child?.kill('SIGTERM');
    measuring = null;
  }
};

// Each account's limits, measured anew where its chats have not told them lately, and the models
// offered as the account chats run on offers them; the limits the owner's chats are held to are
// that account's.
const measureAccounts = async (accounts) => {
  const binary = agent();
  await Promise.all(
    accounts.map(async ({ id, active }) => {
      const last = limitsOf(id);
      const fresh = last?.at && !last.error && Date.now() - Date.parse(last.at) < (active ? ACTIVE_FRESH : OTHER_FRESH);
      if (fresh && (!active || models.length)) return;
      const offered = await probed(id, binary);
      if (active && offered) models = modelsFrom(offered);
    }),
  );
  const own = limitsOf(accounts.find(({ active }) => active).id);
  return {
    models: models.length ? models : null,
    windows: own?.at && !own.error ? own.windows : null,
    credits: null,
    error: own?.error ?? (own?.at ? null : 'unread'),
    at: own?.at ?? null,
  };
};

const measure = async () => {
  const accounts = accountsOf();
  if (!accounts.length) return measureSignIn();
  try {
    return await measureAccounts(accounts);
  } catch (error) {
    const reason = reasonOf(error) ?? 'unread';
    if (!reasonOf(error)) console.error("the accounts' limits were not read", error);
    return { models: null, windows: null, credits: null, error: reason, at: null };
  }
};

let asking = null;

const initialize = () => {
  const version = installed();
  return {
    protocolVersion: PROTOCOL_VERSION,
    agentCapabilities: {
      loadSession: false,
      promptCapabilities: { image: true, audio: false, embeddedContext: false },
      mcpCapabilities: { http: true, sse: false },
      sessionCapabilities: { resume: {}, close: {}, title: {} },
      _meta: { ponistra: { queue: true, withdraw: true, limits: true, heard: true } },
    },
    agentInfo: { name: 'claude-code', title: 'Claude Code', version: version ?? 'none' },
    authMethods: [],
  };
};

const newSession = ({ cwd, mcpServers, _meta }) => {
  const { sessionId = randomUUID(), model = null, effort = null } = _meta?.ponistra ?? {};
  if (!SESSION.test(sessionId)) throw refused('invalid_session');
  if (sessions.has(sessionId)) throw refused('already_hosted');
  const session = started(sessionId, cwd, true, model, mcpServers, effort);
  return { sessionId, configOptions: configOptionsOf(session) };
};

// A session resumed here is taken over from wherever it runs idle; asked not to take over, it is
// refused while it runs anywhere.
const resumeSession = async ({ sessionId, cwd, mcpServers, _meta }) => {
  const { model = null, effort = null, takeOver = true } = _meta?.ponistra ?? {};
  if (!SESSION.test(sessionId ?? '')) throw refused('invalid_session');
  if (!sessions.has(sessionId)) {
    if (!takeOver && registered().has(sessionId)) throw refused('running_elsewhere');
    if (!(await freed(sessionId))) throw refused('working_elsewhere');
  }
  const session = sessions.get(sessionId) ?? started(sessionId, cwd, false, model, mcpServers, effort);
  return { configOptions: configOptionsOf(session) };
};

/** Ends the session wherever it runs, here or elsewhere. */
const closeSession = async ({ sessionId }) => {
  const session = sessions.get(sessionId);
  const pids = [...(session ? [session.child.pid] : []), ...others(sessionId).map(({ pid }) => pid)];
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Gone already.
    }
  }
  if (session && !(await Promise.race([session.ended.then(() => true), gone(session.child.pid)]))) throw refused('not_ended');
  return {};
};

const prompt = ({ sessionId, prompt: given, _meta }) => {
  const session = sessionOf(sessionId);
  const uuid = _meta?.ponistra?.messageId ?? randomUUID();
  return new Promise((resolve, reject) => {
    session.prompts.push({ uuid, resolve, reject });
    session.write({ type: 'user', uuid, message: { role: 'user', content: claudeContentOf(given) }, parent_tool_use_id: null, session_id: sessionId });
  });
};

// As Esc in a terminal's claude: the turn ends, a tool waiting on its owner is refused, the process stays.
const cancel = ({ sessionId }) => {
  const session = sessions.get(sessionId);
  if (!session) return;
  if (session.prompts.length) session.cancelling = true;
  session.write({ type: 'control_request', request_id: `ponistra-stop-${randomUUID()}`, request: { subtype: 'interrupt' } });
};

// Whether Claude Code dropped the message from its queue before it took it in.
const withdraw = async ({ sessionId, messageId }) => {
  const session = sessionOf(sessionId);
  const response = await session.controlled(session.withdrawing, 'withdraw', { subtype: 'cancel_async_message', message_uuid: messageId }, WITHDRAW_WAIT);
  const withdrawn = response?.subtype === 'success' && response.response?.cancelled === true;
  if (withdrawn) {
    const left = session.prompts.findIndex(({ uuid }) => uuid === messageId);
    if (left >= 0) session.prompts.splice(left, 1)[0].resolve({ stopReason: 'cancelled' });
  }
  return { withdrawn };
};

const setConfigOption = async ({ sessionId, configId, value }) => {
  const session = sessionOf(sessionId);
  if ((configId !== 'model' && configId !== 'effort') || typeof value !== 'string') throw refused('invalid_option');
  if (configId === 'effort') {
    const response = await session.controlled(session.choosing, 'effort', { subtype: 'apply_flag_settings', settings: { effortLevel: value } }, EFFORT_WAIT);
    if (response?.subtype !== 'success') throw refused(`effort_refused: ${response?.error ?? 'unanswered'}`);
    session.effort = value;
    return { configOptions: configOptionsOf(session) };
  }
  const response = await session.controlled(session.choosing, 'model', { subtype: 'set_model', model: value });
  if (response?.subtype !== 'success') throw refused(`model_refused: ${response?.error ?? 'unanswered'}`);
  session.model = value;
  return { configOptions: configOptionsOf(session) };
};

const setTitle = ({ sessionId, title }) => {
  sessionOf(sessionId).write({
    type: 'control_request',
    request_id: `ponistra-${randomUUID()}`,
    request: { subtype: 'rename_session', title, source: 'host', session_id: sessionId },
  });
  return {};
};

/** Serves the contract to the client on the peer given; one client at a time. */
export const serve = (peer) => {
  client = peer;
  peer
    .handle(METHODS.initialize, initialize)
    .handle(METHODS.newSession, newSession)
    .handle(METHODS.resumeSession, resumeSession)
    .handle(METHODS.closeSession, closeSession)
    .handle(METHODS.prompt, prompt)
    .handle(METHODS.cancel, cancel)
    .handle(METHODS.withdraw, withdraw)
    .handle(METHODS.setConfigOption, setConfigOption)
    .handle(METHODS.setTitle, setTitle)
    .handle(METHODS.limits, () =>
      (asking ??= measure().finally(() => {
        asking = null;
      })),
    );
};

// Claude Code signs in by its own flow for a machine without a browser, `claude auth login`: it says
// the address to open, and takes back on its input the code the sign-in page shows, `code#state`.
// A code it cannot read it asks for again without a word to its caller but its prompt; a code it
// reads and Anthropic refuses ends the login.
const LOGIN = /https:\/\/\S+\/oauth\/authorize\?\S+/;
const LOGIN_STARTED_WITHIN = 30 * 1000;
const LOGIN_WITHIN = 15 * 60 * 1000;
const ASKED_AGAIN_AFTER = 3000;
const CODE = /^[\x21-\x7e]{1,4096}$/;

let login = null;

const signIn = async () => {
  login?.child.kill('SIGTERM');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PONISTRA_')));
  const child = spawn(agent(), ['auth', 'login', '--claudeai'], { cwd: homedir(), env, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin.on('error', () => {});
  const own = { child, said: '', heard: null };
  own.done = new Promise((resolve, reject) => {
    const late = setTimeout(() => child.kill('SIGTERM'), LOGIN_WITHIN);
    child.once('exit', (code) => {
      clearTimeout(late);
      if (login === own) login = null;
      if (code === 0) resolve();
      else {
        console.error(`Claude Code did not sign in (${code}): ${own.said.trim().split('\n').at(-1) ?? ''}`);
        reject(refused('not_signed_in'));
      }
    });
  });
  own.done.catch(() => {});
  login = own;
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => {
      child.kill('SIGTERM');
      reject(refused('not_started'));
    }, LOGIN_STARTED_WITHIN);
    const heard = (part) => {
      own.said = (own.said + part).slice(-8000);
      own.heard?.();
      const url = LOGIN.exec(own.said)?.[0];
      if (!url) return;
      clearTimeout(late);
      resolve({ url });
    };
    child.stdout.setEncoding('utf8').on('data', heard);
    child.stderr.setEncoding('utf8').on('data', heard);
    child.once('exit', () => {
      clearTimeout(late);
      reject(refused('not_started'));
    });
  });
};

// The page the sign-in ends on may be brought back whole rather than the code it shows.
const codeOf = (given) => {
  try {
    const address = new URL(given);
    const code = address.searchParams.get('code');
    const state = address.searchParams.get('state');
    return code && state ? `${code}#${state}` : given;
  } catch {
    return given;
  }
};

/** Gives the login the code the sign-in page showed, and waits until it has signed in. */
const signedIn = async (answer) => {
  const given = codeOf(String(answer ?? '').trim());
  if (!CODE.test(given) || !given.includes('#')) throw refused('invalid_address');
  const own = login;
  if (!own) throw refused('not_signing_in');
  const askedAgain = new Promise((_, reject) => {
    own.heard = () => setTimeout(() => reject(refused('invalid_address')), ASKED_AGAIN_AFTER).unref();
  });
  own.child.stdin.write(`${given}\n`);
  try {
    await Promise.race([own.done, askedAgain]);
  } finally {
    own.heard = null;
  }
};

const signingIn = () => Boolean(login);

/** The Claude engine as hosted.mjs runs it: this adapter, in this process. */
export const claude = {
  name: 'claude',
  title: 'Claude',
  vendor: 'Anthropic',
  mode: null,
  installed,
  agent,
  signIn,
  signedIn,
  signingIn,
  connect: () => {
    const [client, agent] = paired();
    serve(agent);
    return { peer: client, child: null };
  },
};

// Two processes of one session write one transcript: the older goes once it is idle, whichever
// started it, as the newer is the one the owner turned to last.
export const culled = (all = registered()) => {
  for (const [id, entries] of all) {
    if (entries.length < 2) continue;
    const newest = entries.at(-1);
    for (const entry of entries) {
      if (entry === newest || entry.status !== 'idle') continue;
      if (entry.pid === sessions.get(id)?.child.pid && sessions.get(id).asked) continue;
      try {
        process.kill(entry.pid, 'SIGTERM');
      } catch {
        // Gone already.
      }
    }
  }
};

// The sessions end with this service, and start again with it.
const stop = () => {
  stopping = true;
  for (const session of sessions.values()) session.child.kill('SIGTERM');
  process.exit(0);
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
