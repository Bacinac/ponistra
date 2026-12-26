// The chats this service runs itself (KR19), Ponistra's side of the contract with its engines
// (acp.mjs): Claude Code through our adapter (chats.mjs), Codex (codex.mjs) and Antigravity
// (antigravity.mjs) through their own ACP agents (SA4). Each chat runs on the engine it was begun
// on; what the owner says, answers, renames or stops goes to that engine as ACP has it, and what
// the engine asks the owner waits here until they answer. Which chats ran is kept, and they start
// again when this service starts after a restart. Each engine is signed in by its own flow and
// keeps its own credentials; Ponistra keeps none of them.
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentOf, Engine, effortIn, effortsIn, modelIn, modelsIn, reasonOf } from './acp.mjs';
import {
  accountOf,
  accountsOf,
  activated,
  activeAccount,
  add,
  addingOf,
  cancelled,
  finish,
  limitsOf,
  pinned,
  removed,
  unpinned,
} from './accounts.mjs';
import { accountMoved, claude } from './chats.mjs';
import { ENGINES, STANDARD } from './engines.mjs';
import { favoriteRole, measureFavorite } from './worked.mjs';
import { Record, recordFound } from './recorded.mjs';
import { MEMORY_PREFIX, remember, stateOf as workingState, supplement } from './continuity.mjs';

const recorded = (name) => ENGINES.get(name)?.recorded ?? true;

// What this service runs, [{session, folder, model, mark, engine}], started again when it starts
// after a restart.
const HOSTED = join(homedir(), '.claude', 'ponistra-hosted.json');
// Where the owner's key to Ponistra's MCP server is kept (agent.mjs), and the header that tells
// Ponistra's tools which chat calls them: a mark of the chat's own, as an engine may name its
// session only once it has started it.
const AGENT_CONFIG = join(homedir(), '.claude.json');
const SERVER = 'ponistra';
export const MARK_HEADER = 'X-Ponistra-Chat';
// What carries Ponistra's MCP server to an engine that reaches MCP servers only over stdio.
const BRIDGE = fileURLToPath(new URL('./mcp-stdio.mjs', import.meta.url));
// What a chat says when it answered or waits on its owner, read by projects.mjs (heard.mjs writes
// the same through Claude Code's hooks for an engine that announces `heard`).
const HEARD = join(homedir(), '.claude', 'ponistra-heard');
const HEARD_MESSAGE = 500;
// The models Claude's chats start on when nobody chose one (PJ30): {chat, coordinator}, each a
// model Claude offers or null for Claude Code's own.
const DEFAULTS = join(homedir(), '.claude', 'ponistra-defaults.json');
const ROLES = ['chat', 'coordinator'];
const SESSION = /^[0-9a-f-]{36}$/;
const MEASURED_EVERY = 5 * 60 * 1000;
const MEASURED_AFTER_TURN = 60 * 1000;

export class Refusal extends Error {
  constructor(status, error) {
    super(error);
    this.status = status;
  }
}

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const writeJson = (file, value) => {
  const written = `${file}.${process.pid}`;
  writeFileSync(written, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(written, file);
};

// An engine's refusal by name is the owner's to hear; anything else is ours.
const refusalOf = (error) => (reasonOf(error) ? new Refusal(409, reasonOf(error)) : error);

// A chat run here and what it last asked its owner.
class Chat {
  constructor(session, folder, model, configOptions, mark, engine, record) {
    this.session = session;
    this.folder = folder;
    this.mark = mark;
    this.engine = engine;
    this.record = record;
    // The model and the effort the owner chose for it here, which a start after a restart keeps.
    this.model = model;
    this.effort = null;
    this.configOptions = configOptions ?? null;
    // What it waits on, {at, waitingFor, questions}, and how the owner's answer reaches the engine.
    this.asked = null;
    this.reply = null;
    // Turns the engine owes an answer to, and the messages held for an engine that reads none
    // during a turn, each sent once the turn before it ends.
    this.prompts = 0;
    this.held = [];
    this.turn = null;
    this.spoken = 0;
    this.answer = '';
    this.context = '';
    this.timing = new Map();
    // Each message written to it by the command that carried it, which it may still withdraw.
    this.queued = new Map();
    // What it says in a turn Ponistra asked of it (`written`), its words after its last tool.
    this.writing = null;
    // When a turn of its own ended at the plan's limit, {at, account}, until it is told to go on.
    this.limited = null;
    // The account its turn began on, which it stays on until the turn ends whichever chats run on
    // by then; null for an engine without accounts.
    this.account = null;
  }

  /** From a message written to it until it ends the turn that message began. */
  get answering() {
    return this.prompts > 0 || this.held.length > 0;
  }

  delivered(id, route) {
    const sample = this.timing.get(id);
    if (!sample) return;
    sample.delivered = true;
    console.log(
      `${this.engine} command ${sample.command} ${route} after ${Math.round(performance.now() - sample.start)} ms`,
    );
  }

  waits(asked, reply) {
    this.asked = { at: new Date().toISOString(), ...asked };
    this.reply = reply;
    heard(this, 'notification', asked.waitingFor);
  }

  answered() {
    const { reply } = this;
    this.asked = null;
    this.reply = null;
    return reply;
  }
}

const hosted = new Map();
const taking = new Map();
// The records of chats an engine is telling anew before they are hosted here.
const loading = new Map();
let changed = () => {};
let mayResume = () => true;

// Each engine's connection, {kind, engine, child, ready}, made once a chat or a measure needs it.
const connections = new Map();

const kindOf = (name) => {
  const kind = ENGINES.get(name ?? STANDARD);
  if (!kind) throw new Refusal(400, 'invalid_engine');
  return kind;
};

const connectionOf = (name) => {
  const kind = kindOf(name);
  const known = connections.get(kind.name);
  if (known) return known;
  let joined;
  try {
    joined = kind.connect();
  } catch (error) {
    throw refusalOf(error);
  }
  const engine = new Engine(joined.peer, {
    permission,
    elicitation,
    update: (params) => updated(params),
    ended: ({ sessionId }) => forget(sessionId),
  });
  const connection = { kind, engine, child: joined.child, ready: engine.initialize() };
  const dropped = () => {
    if (connections.get(kind.name) !== connection) return;
    connections.delete(kind.name);
    for (const chat of [...hosted.values()]) if (chat.engine === kind.name) forget(chat.session);
  };
  connection.ready.catch((error) => {
    console.error(`the engine ${kind.name} did not start`, error);
    dropped();
    joined.child?.kill('SIGTERM');
  });
  joined.child?.once('exit', (code) => {
    console.error(`the engine ${kind.name} ended (${code})`);
    dropped();
  });
  connections.set(kind.name, connection);
  return connection;
};

/** The engine of this name as the contract speaks to it, once it has started. */
const engineOf = async (name) => {
  const connection = connectionOf(name);
  try {
    await connection.ready;
  } catch (error) {
    throw refusalOf(error);
  }
  return connection.engine;
};

// The engine a chat runs on, when it runs here.
const runningOn = (chat) => connections.get(chat.engine)?.engine ?? null;

const kept = () =>
  writeJson(
    HOSTED,
    [...hosted.values()].map(({ session, folder, model, effort, mark, engine }) => ({
      session,
      folder,
      model,
      effort,
      mark,
      engine,
    })),
  );

const MARK = /^[A-Za-z0-9_-]{43}$/;
const marked = () => randomBytes(32).toString('base64url');

// Ponistra's MCP server as the chat of this mark reaches it: over HTTP where the engine can, else
// over stdio through mcp-stdio.mjs, which every ACP agent must take.
export const serversFor = (engine, mark) => {
  const server = readJson(AGENT_CONFIG)?.mcpServers?.[SERVER];
  if (typeof server?.url !== 'string' || typeof server.headers?.Authorization !== 'string')
    return [];
  const headers = { Authorization: server.headers.Authorization, [MARK_HEADER]: mark };
  if (!engine.mcpServes('http'))
    return [
      {
        name: SERVER,
        command: process.execPath,
        args: [BRIDGE],
        env: [
          { name: 'PONISTRA_MCP_URL', value: server.url },
          { name: 'PONISTRA_MCP_HEADERS', value: JSON.stringify(headers) },
        ],
      },
    ];
  return [
    {
      type: 'http',
      name: SERVER,
      url: server.url,
      headers: Object.entries(headers).map(([name, value]) => ({ name, value })),
    },
  ];
};

/** The chat run here that bears this mark, as Ponistra's tools name their caller. */
export const markedChat = (mark) =>
  MARK.test(mark ?? '') ? ([...hosted.values()].find((chat) => chat.mark === mark) ?? null) : null;

const heard = (chat, event, message = null) => {
  if (runningOn(chat)?.serves('heard')) return;
  mkdirSync(HEARD, { recursive: true });
  writeJson(join(HEARD, `${chat.session}.json`), {
    event,
    message: typeof message === 'string' ? message.slice(0, HEARD_MESSAGE) : null,
    at: new Date().toISOString(),
  });
};

const forget = (session) => {
  if (!hosted.delete(session)) return;
  kept();
  changed();
};

// What an engine tells of a chat: the record writes it down, and an option it changed is read.
const updated = ({ sessionId, update }) => {
  const chat = hosted.get(sessionId);
  const record = chat?.record ?? loading.get(sessionId);
  if (
    update?.sessionUpdate === 'config_option_update' &&
    Array.isArray(update.configOptions) &&
    chat
  ) {
    chat.configOptions = update.configOptions;
    if (chat.record) chat.record.model = modelIn(update.configOptions) ?? chat.record.model;
  }
  const text =
    update?.sessionUpdate === 'agent_message_chunk' &&
    update.content?.type === 'text' &&
    typeof update.content.text === 'string'
      ? update.content.text
      : '';
  const starting = chat && text.trim() && !record?.partial?.text.trim();
  record?.heard(update);
  if (chat?.answering && chat.writing === null) {
    if (update?.sessionUpdate === 'tool_call') chat.answer = '';
    else if (text) chat.answer = (chat.answer + text).slice(-2048);
  }
  if (chat?.timing.size && text.trim()) {
    for (const [id, sample] of chat.timing) {
      if (!sample.delivered) continue;
      console.log(
        `${chat.engine} command ${sample.command} next assistant text after ${Math.round(performance.now() - sample.start)} ms`,
      );
      chat.timing.delete(id);
    }
  }
  if (starting) {
    chat.spoken++;
    changed();
  }
  if (chat && chat.writing !== null) {
    if (update?.sessionUpdate === 'tool_call') chat.writing = '';
    else if (text) chat.writing += text;
  }
};

// Ponistra's own tools as an engine names them: `mcp_ponistra_…` / `mcp__ponistra__…` when tools
// are eager, or Antigravity 1.6+'s lazy `call_mcp_tool` / `list_resources` / `read_resource` whose
// server is `ponistra` (or `ponistra_<hex>` when agy disambiguates per-session headers). Allowed
// without asking: they act with the owner's rights, a draft waits for the owner and nothing
// deletes, as Claude Code's auto mode lets them run. An engine whose own mode allows them never asks.
const OWN_TOOL = new RegExp(`^mcp_{1,2}${SERVER}_{1,2}`);
const OWN_SERVER = new RegExp(`^${SERVER}(?:_[0-9a-f]+)?$`);
const LAZY_MCP = new Set(['call_mcp_tool', 'list_resources', 'read_resource']);

const ownServerIn = (input) => {
  if (!input || typeof input !== 'object') return false;
  const server = input.ServerName ?? input.serverName ?? input.server_name;
  return typeof server === 'string' && OWN_SERVER.test(server);
};

const ownTool = (toolCall) => {
  const name = toolCall?.name ?? '';
  if (OWN_TOOL.test(name)) return true;
  return LAZY_MCP.has(name) && (ownServerIn(toolCall?.rawInput) || ownServerIn(toolCall?.args));
};

// A tool waits on the owner: Yes picks the engine's option to allow it once, No to refuse it once,
// with the owner's words beside it.
const permission = ({ sessionId, toolCall, options }, signal) => {
  const chat = hosted.get(sessionId);
  if (!chat) return { outcome: { outcome: 'cancelled' } };
  const allowed = ownTool(toolCall) && options.find((each) => each.kind === 'allow_once');
  if (allowed) return { outcome: { outcome: 'selected', optionId: allowed.optionId } };
  return new Promise((resolve) => {
    const answer = (yes, answers, words) => {
      if (answers) throw new Refusal(409, 'not_questions');
      const kinds = yes ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'];
      const option = kinds.map((kind) => options.find((each) => each.kind === kind)).find(Boolean);
      if (!option) throw new Refusal(409, 'not_offered');
      chat.answered();
      resolve({
        outcome: { outcome: 'selected', optionId: option.optionId },
        ...(!yes && words && { _meta: { ponistra: { message: words } } }),
      });
    };
    const cancel = () => resolve({ outcome: { outcome: 'cancelled' } });
    chat.waits(
      { waitingFor: toolCall?.title ?? toolCall?.name ?? 'tool', questions: null },
      { answer, cancel },
    );
    signal.addEventListener('abort', () => {
      if (chat.reply?.answer !== answer) return;
      chat.answered();
      changed();
    });
    changed();
  });
};

// A form's fields as the page lays out its questions: the options a field offers, as Ponistra's
// engines send them in `_meta` or as an enum.
const questionOf = (field) => {
  const own = field?._meta?.ponistra;
  const listed =
    field?.oneOf ??
    field?.items?.anyOf ??
    field?.items?.oneOf ??
    (field?.enum ?? field?.items?.enum ?? []).map((value) => ({ const: value }));
  return {
    question: String(field?.description ?? field?.title ?? ''),
    header: String(field?.title ?? ''),
    options: Array.isArray(own?.options)
      ? own.options.map(({ label, description }) => ({
          label: String(label ?? ''),
          description: String(description ?? ''),
        }))
      : listed.map((each) => ({
          label: String(each?.const ?? ''),
          description: String(each?.title ?? ''),
        })),
    multiSelect: own?.multiSelect === true || field?.type === 'array',
  };
};

// Only the form's explicit answers can satisfy its required fields.
const elicitation = ({ mode, sessionId, message, requestedSchema }, signal) => {
  const chat = hosted.get(sessionId);
  if (mode !== 'form' || !chat) return { action: 'decline' };
  const fields = Object.entries(requestedSchema?.properties ?? {});
  const required = Array.isArray(requestedSchema?.required) ? requestedSchema.required : [];
  const questions = fields.map(([key, field]) => ({
    ...questionOf(field),
    optional: !required.includes(key),
  }));
  return new Promise((resolve) => {
    const answer = (yes, answers) => {
      if (!answers) throw new Refusal(409, 'questions');
      const givenTo = ({ question }) =>
        typeof answers[question] === 'string' ? answers[question].trim() : '';
      if (questions.some((asked) => !asked.optional && !givenTo(asked)))
        throw new Refusal(400, 'invalid_text');
      chat.answered();
      resolve({
        action: 'accept',
        content: Object.fromEntries(
          fields.flatMap(([key, field], at) => {
            const given = givenTo(questions[at]);
            return given ? [[key, field?.type === 'array' ? [given] : given]] : [];
          }),
        ),
      });
    };
    const cancel = () => resolve({ action: 'cancel' });
    chat.waits({ waitingFor: String(message ?? ''), questions }, { answer, cancel });
    signal.addEventListener('abort', () => {
      if (chat.reply?.answer !== answer) return;
      chat.answered();
      changed();
    });
    changed();
  });
};

// Deliver in order even when the previous input found the turn already over. A failed
// request may actually have landed, so only an explicit promptRequired permits a resend.
// A turn still running that refuses the message is stopped, so that it runs no further tool
// before the message is read: the message starts the next turn.
const steer = (chat, engine, prompt, messageId) => {
  const turn = chat.turn;
  const entry = { prompt, messageId, sending: true };
  chat.held.push(entry);
  const delivery = turn.delivery.then(async () => {
    if (!chat.held.includes(entry) || hosted.get(chat.session) !== chat)
      throw new Refusal(409, 'cancelled');
    if (turn !== chat.turn || chat.held[0] !== entry) {
      entry.sending = false;
      return;
    }
    try {
      if (!(await engine.steer(chat.session, prompt))) {
        if (!chat.held.includes(entry)) throw new Refusal(409, 'cancelled');
        entry.sending = false;
        if (turn === chat.turn) {
          console.log(
            `${chat.engine} chat ${chat.session} refused a message in its running turn, which is stopped to deliver it`,
          );
          interrupt(chat.session);
        }
      } else {
        chat.delivered(messageId, 'accepted in turn');
        received(chat, prompt, messageId);
        chat.record?.said(prompt);
      }
    } finally {
      if (entry.sending && chat.held[0] === entry) chat.held.shift();
    }
  });
  turn.delivery = delivery.catch(() => chat.timing.delete(messageId));
  return delivery;
};

const received = (chat, prompt, messageId) => {
  if (![...chat.queued.values()].includes(messageId)) return;
  const text = prompt.find((block) => block.type === 'text')?.text;
  if (text)
    remember(chat.session, { ...workingState(chat.session), latest_request: text.slice(0, 2048) });
};

// A message the chat takes in, and the reason its turn ended, null for one held until the turn
// before it ends.
const sent = (chat, prompt, messageId) => {
  const engine = runningOn(chat);
  if (!engine) throw new Refusal(409, 'not_hosted');
  if (chat.prompts > 0 && !engine.serves('queue')) {
    chat.held.push({ prompt, messageId });
    return null;
  }
  if (chat.prompts === 0) chat.account = chat.engine === STANDARD ? accountOf(chat.session) : null;
  chat.prompts++;
  if (chat.prompts === 1) chat.answer = '';
  received(chat, prompt, messageId);
  chat.delivered(messageId, chat.prompts > 1 ? 'sent to queue' : 'sent in new turn');
  chat.limited = null;
  chat.record?.said(prompt);
  const turn = engine.steering ? { delivery: Promise.resolve() } : null;
  chat.turn = turn;
  return engine
    .prompt(chat.session, prompt, messageId)
    .finally(() => {
      chat.turn = null;
      return turn?.delivery;
    })
    .then((answer) => {
      if (answer?._meta?.ponistra?.limited === true)
        chat.limited = { at: new Date().toISOString(), account: accountOf(chat.session) };
      chat.record?.ended(answer?.stopReason);
      if (answer?.stopReason === 'end_turn' && chat.prompts === 1 && !chat.held.length) {
        if (chat.answer && chat.writing === null)
          remember(chat.session, { ...workingState(chat.session), latest_answer: chat.answer });
        heard(chat, 'stop');
      }
      return answer?.stopReason ?? null;
    })
    .catch((error) => {
      chat.record?.ended('error');
      if (reasonOf(error) !== 'ended')
        console.error(`the chat ${chat.session} did not take a message`, error);
      return 'error';
    })
    .finally(() => {
      chat.prompts--;
      void measureFavorite(chat.session, changed);
      const next = hosted.has(chat.session) ? chat.held.shift() : null;
      if (!chat.prompts) {
        for (const [id, sample] of chat.timing) if (sample.delivered) chat.timing.delete(id);
        if (!next) chat.queued.clear();
      }
      if (next) sent(chat, next.prompt, next.messageId);
      changed();
      if (Date.now() - measuredAt > MEASURED_AFTER_TURN) void measured();
    });
};

const adopted = (session, folder, model, configOptions, mark, engine, record, effort = null) => {
  const role = favoriteRole(session);
  if (role) {
    if (record && modelIn(configOptions) !== role.model)
      throw new Refusal(409, 'model_unconfirmed');
    if (role.effort && effortIn(configOptions) !== role.effort)
      throw new Refusal(409, 'effort_unconfirmed');
    model = role.model;
    effort = role.effort;
  }
  const chat =
    hosted.get(session) ?? new Chat(session, folder, model, configOptions, mark, engine, record);
  if (effort !== null) chat.effort = effort;
  if (record) record.model = modelIn(configOptions) ?? model ?? record.model;
  if (configOptions) learned(engine, configOptions);
  hosted.set(session, chat);
  kept();
  changed();
  return chat;
};

// A chat started again on its engine: Claude's taken over from where it runs idle, a recorded
// one told anew, so that its record holds what was said wherever it went on.
const restarted = async (
  name,
  session,
  folder,
  { model = null, effort = null, takeOver = true, mark },
) => {
  const kind = kindOf(name);
  const engine = await engineOf(kind.name);
  const role = favoriteRole(session);
  const options = {
    model: role?.model ?? model,
    mode: kind.mode,
    effort: role ? role.effort : effortFor(kind.name, effort),
    mcpServers: serversFor(engine, mark),
  };
  if (!recorded(kind.name) || engine.capabilities?.loadSession !== true)
    return {
      answer: await engine.resumeSession(session, folder, { ...options, takeOver }),
      record: recorded(kind.name) ? new Record(kind.name, folder, session) : null,
    };
  const record = new Record(kind.name, folder, session);
  record.reloading();
  loading.set(session, record);
  try {
    const answer = await engine.loadSession(session, folder, options);
    record.reloaded(true);
    return { answer, record };
  } catch (error) {
    record.reloaded(false);
    throw error;
  } finally {
    loading.delete(session);
  }
};

/** The engine a chat of the folder was begun on, by where its words are kept. */
export const engineFound = (folder, session) =>
  hosted.get(session)?.engine ?? recordFound(folder, session)?.engine ?? STANDARD;

/** The chat run here, resumed when it is not running and taken over from elsewhere when it runs
    idle there; null while it works elsewhere. */
export const takenOver = async (session, folder) => {
  if (hosted.has(session)) return hosted.get(session);
  if (!taking.has(session))
    taking.set(
      session,
      (async () => {
        try {
          const mark = marked();
          const name = engineFound(folder, session);
          const { answer, record } = await restarted(name, session, folder, { mark });
          return adopted(session, folder, null, answer?.configOptions, mark, name, record);
        } catch (error) {
          if (reasonOf(error) === 'working_elsewhere') return null;
          throw refusalOf(error);
        }
      })().finally(() => taking.delete(session)),
    );
  return taking.get(session);
};

export const contextFor = async (folder, engine, text) => {
  try {
    return await supplement(folder, engine, text);
  } catch (error) {
    console.error('The workspace could not refresh the memory for the task', error);
    throw new Refusal(409, 'memory_context_unavailable');
  }
};

const withContext = (chat, text, images, context) => {
  const prompt = contentOf(text, images);
  if (context && chat.context !== context) {
    prompt.push({ type: 'text', text: MEMORY_PREFIX + context });
    chat.context = context;
  }
  return prompt;
};

/** A new chat in the folder on the engine its owner chose, with its first message, on the model
    they chose or else on the engine's own. Claude takes the session asked for; another engine
    names its own, which the chat returned bears. A chat of Claude's begun for an account is kept
    to it. */
export const begun = async (
  session,
  folder,
  text,
  images = [],
  model = null,
  name = STANDARD,
  account = null,
  beforePrompt = null,
  failed = null,
  effort = undefined,
  inherited = null,
) => {
  if (!SESSION.test(session)) throw new Refusal(400, 'invalid_session');
  const kind = kindOf(name);
  if (model !== null && !offered(kind.name, model)) throw new Refusal(400, 'invalid_model');
  if (account !== null && kind.name !== STANDARD) throw new Refusal(400, 'invalid_account');
  if (model === null && kind.name === STANDARD) model = defaultsOf().chat;
  const engine = await engineOf(kind.name);
  const context = await contextFor(
    folder,
    kind.name,
    inherited ? inherited.latest_request || inherited.goal : text,
  );
  const mark = marked();
  let answer;
  try {
    if (account !== null) pinned(session, account);
    answer = await engine.newSession(folder, {
      sessionId: session,
      model,
      mode: kind.mode,
      effort: effort === undefined ? effortFor(kind.name) : effort,
      mcpServers: serversFor(engine, mark),
    });
  } catch (error) {
    unpinned(session);
    throw refusalOf(error);
  }
  const named = answer.sessionId;
  if (
    typeof named !== 'string' ||
    !SESSION.test(named) ||
    (!recorded(kind.name) && named !== session)
  )
    throw new Error(`the engine ${kind.name} named the chat ${session} ${named}`);
  const wrongModel =
    recorded(kind.name) && model !== null && modelIn(answer.configOptions) !== model;
  const wrongEffort = effort != null && effortIn(answer.configOptions) !== effort;
  if (wrongModel || wrongEffort) {
    if (engine.sessionServes('close'))
      await engine
        .close(named)
        .catch((error) => console.error(`the refused chat ${named} did not close`, error));
    unpinned(session);
    throw new Refusal(409, wrongModel ? 'model_unconfirmed' : 'effort_unconfirmed');
  }
  const record = recorded(kind.name) ? new Record(kind.name, folder, named) : null;
  const chat = adopted(
    named,
    folder,
    model,
    answer.configOptions,
    mark,
    kind.name,
    record,
    effort ?? null,
  );
  try {
    beforePrompt?.(chat);
    remember(named, inherited ?? { ...workingState(named), goal: text.slice(0, 2048) });
    const turn = sent(chat, withContext(chat, text, images, context), randomUUID());
    if (failed)
      void turn.then((reason) => {
        if (reason === 'error') failed(chat);
      });
  } catch (error) {
    forget(named);
    if (engine.sessionServes('close'))
      await engine
        .close(named)
        .catch((failure) => console.error(`the failed chat ${named} did not close`, failure));
    throw error;
  }
  return chat;
};

/** Keeps Claude's chat to the account: it goes on there at once when idle, else after its turn. */
export const keptTo = (chat, account) => {
  if (chat.engine !== STANDARD) throw new Refusal(400, 'invalid_account');
  try {
    pinned(chat.session, account);
  } catch (error) {
    throw refusalOf(error);
  }
  accountMoved();
};

/** What the owner says to the chat: an answer to what it waits on, or a message it reads next,
    which the command that carried it may withdraw until the chat takes it in. */
export const say = (chat, text, images = [], command = null, context = '') => {
  if (chat.asked && !chat.turn && (command !== null || chat.asked.questions))
    interrupt(chat.session);
  if (command === null && chat.asked && !chat.asked.questions && text) {
    chat.reply.answer(false, null, text);
    if (images.length) sent(chat, contentOf(null, images), randomUUID());
    return;
  }
  const messageId = randomUUID();
  const prompt = withContext(chat, text, images, context);
  if (command !== null) {
    chat.queued.set(command, messageId);
    if (chat.answering) chat.timing.set(messageId, { command, start: performance.now() });
  }
  if (command !== null && chat.turn && chat.writing === null)
    return steer(chat, runningOn(chat), prompt, messageId);
  sent(chat, prompt, messageId);
};

/** What the chat at rest writes when Ponistra asks it something of its own, as its last words of
    the turn that asks it; null when the turn ended any other way, cut short, refused or failed. */
export const written = async (chat, text) => {
  if (chat.answering || chat.asked) throw new Refusal(409, 'chat_working');
  chat.writing = '';
  try {
    const stopReason = await sent(chat, contentOf(text, []), randomUUID());
    return stopReason === 'end_turn' && chat.writing.trim() ? chat.writing.trim() : null;
  } finally {
    chat.writing = null;
  }
};

/** Takes back a message the chat has not taken in yet; refused once it has. */
export const withdraw = async (session, command) => {
  const chat = hosted.get(session);
  const messageId = chat?.queued.get(command);
  if (!messageId) throw new Refusal(409, 'already_read');
  const held = chat.held.findIndex((each) => each.messageId === messageId);
  if (held >= 0 && !chat.held[held].sending) chat.held.splice(held, 1);
  else if (!(await runningOn(chat)?.withdraw(session, messageId)))
    throw new Refusal(409, 'already_read');
  chat.queued.delete(command);
  chat.timing.delete(messageId);
  changed();
};

/** Yes lets the tool run, No refuses it; questions take an answer of their own to each. */
export const answer = (session, yes, answers = null) => {
  const chat = hosted.get(session);
  if (!chat?.asked) throw new Refusal(409, 'not_waiting');
  chat.reply.answer(yes, answers, null);
};

/** Names the chat: in its record, and for an engine that keeps names, there too. */
export const rename = (chat, title) => {
  chat.record?.titled(title);
  const engine = runningOn(chat);
  if (!engine?.sessionServes('title')) return Promise.resolve();
  return engine
    .setTitle(chat.session, title)
    .catch((error) => console.error(`the chat ${chat.session} was not renamed`, error));
};

/** Stops what the chat run here is doing; a message it holds unread starts its next turn, else it
    waits for its next message. A chat a terminal runs is stopped there, as this service cannot
    reach its process. */
export const interrupt = (session) => {
  const chat = hosted.get(session);
  if (!chat) throw new Refusal(409, 'not_hosted');
  chat.turn = null;
  runningOn(chat)?.cancel(session);
  if (chat.asked) chat.answered().cancel();
};

// The models of each engine as it names them, the one a chat gets unless its owner chooses
// marked `standard`; an engine that does not say them before a session tells them with each.
const models = new Map();

const learned = (name, configOptions) => {
  if (!recorded(name)) return;
  const found = modelsIn(configOptions).map((model) => ({ ...model, standard: false }));
  if (!found.length) return;
  const before = models.get(name) ?? [];
  // The model a session starts on is the engine's own only while the owner chose none.
  const standard = before.find((model) => model.standard)?.value ?? modelIn(configOptions);
  // An engine tells the efforts of the model a session runs on only, so the others' are kept.
  const current = modelIn(configOptions);
  const now = found.map((model) => ({
    ...model,
    standard: model.value === standard,
    efforts:
      model.value === current
        ? effortsIn(configOptions)
        : (before.find(({ value }) => value === model.value)?.efforts ?? []),
  }));
  if (JSON.stringify(now) === JSON.stringify(before)) return;
  models.set(name, now);
  changed();
};

/** The models a chat may run on, each with its engine, as the engines name them; an engine's
    are empty until it was first asked. */
export const modelsOf = () => {
  const { efforts } = defaultsOf();
  return [...ENGINES.keys()].flatMap((name) =>
    (models.get(name) ?? []).map((model) => ({
      engine: name,
      ...model,
      efforts: model.efforts ?? [],
      effort: efforts[effortKey(name, model.value)] ?? null,
    })),
  );
};

const effortKey = (engine, model) => `${engine}/${model}`;

const standardOf = (name) =>
  (models.get(name) ?? []).find((model) => model.standard)?.value ?? null;

const effortOffered = (name, model, effort) =>
  (models.get(name) ?? [])
    .find(({ value }) => value === model)
    ?.efforts?.some(({ value }) => value === effort) ?? false;

/** The effort a session on the engine thinks at on a model: the one its owner chose for the chat
    where that model offers it, else the owner's default for the model, else the engine's own. */
const effortFor =
  (name, chosen = null) =>
  (model) => {
    const on = model ?? standardOf(name);
    if (on === null) return null;
    if (chosen && effortOffered(name, on, chosen)) return chosen;
    return defaultsOf().efforts[effortKey(name, on)] ?? null;
  };

/** The models Claude's chats and rounds' coordinators start on unless chosen, null for Claude
    Code's own. */
export const defaultsOf = () => {
  const kept = readJson(DEFAULTS) ?? {};
  const efforts = Object.fromEntries(
    Object.entries(kept.efforts && typeof kept.efforts === 'object' ? kept.efforts : {}).filter(
      ([, level]) => typeof level === 'string',
    ),
  );
  const roles = Object.fromEntries(
    ROLES.map((role) => [role, typeof kept[role] === 'string' ? kept[role] : null]),
  );
  const saved = Array.isArray(kept.favorites)
    ? { favorites: kept.favorites, projectFavorites: kept.projectFavorites ?? {} }
    : {};
  return { ...roles, efforts, ...saved };
};

/** The owner's choice of the default models, each one Claude offers or null. */
export const defaultsChosen = (given, saved = {}) => {
  const chosen = { ...defaultsOf(), ...saved };
  for (const role of ROLES) {
    if (!(role in (given ?? {}))) continue;
    const model = given[role];
    if (model !== null && (typeof model !== 'string' || !offered(STANDARD, model)))
      throw new Refusal(400, 'invalid_model');
    chosen[role] = model;
  }
  // The effort each model thinks at unless a chat's owner chose one, by `<engine>/<model>`; null
  // leaves the model at its engine's own.
  for (const [key, level] of Object.entries(given?.efforts ?? {})) {
    const at = key.indexOf('/');
    const name = key.slice(0, at);
    if (
      at < 1 ||
      !ENGINES.has(name) ||
      (level !== null &&
        (typeof level !== 'string' || !effortOffered(name, key.slice(at + 1), level)))
    )
      throw new Refusal(400, 'invalid_effort');
    if (level === null) delete chosen.efforts[key];
    else chosen.efforts[key] = level;
  }
  writeJson(DEFAULTS, chosen);
  changed();
  return chosen;
};

const offered = (name, model) => (models.get(name) ?? []).some(({ value }) => value === model);

export const choose = (chat, model, selected = null) => {
  if (!offered(chat.engine, model)) throw new Refusal(400, 'invalid_model');
  const engine = runningOn(chat);
  return engine.setModel(chat.session, model, chat.configOptions).then(async (answer) => {
    if (chat.record && modelIn(answer?.configOptions) !== model)
      throw new Refusal(409, 'model_unconfirmed');
    chat.model = model;
    chat.configOptions = answer?.configOptions ?? chat.configOptions;
    if (chat.record) chat.record.model = model;
    kept();
    changed();
    // The new model thinks at the effort chosen for the chat where it offers it, else at its own
    // default, as it would have started.
    const effort = effortFor(chat.engine, chat.effort)(model);
    if (
      effort &&
      effortIn(chat.configOptions) !== effort &&
      effortsIn(chat.configOptions).some(({ value }) => value === effort)
    )
      chat.configOptions =
        (await engine.setEffort(chat.session, effort, chat.configOptions))?.configOptions ??
        chat.configOptions;
    selected?.();
    changed();
  });
};

/** The effort the chat thinks at from its next answer on, of those its model offers. */
export const effortChosen = (chat, effort) => {
  if (!effortsIn(chat.configOptions).some(({ value }) => value === effort))
    throw new Refusal(400, 'invalid_effort');
  return runningOn(chat)
    .setEffort(chat.session, effort, chat.configOptions)
    .then((answer) => {
      if (effortIn(answer?.configOptions) !== effort) throw new Refusal(409, 'invalid_effort');
      chat.effort = effort;
      chat.configOptions = answer.configOptions;
      kept();
      changed();
    });
};

/** The effort a chat run here thinks at, null where its engine's own is not told. */
export const effortOf = (session) => effortIn(hosted.get(session)?.configOptions);

// Claude's options echo the requested alias. Only the transcript identifies the answering model.
export const observedOf = (session) => {
  const chat = hosted.get(session);
  return chat?.record ? modelIn(chat.configOptions) : null;
};
export const requestedOf = (session) => hosted.get(session)?.model ?? null;

/** The model a chat run here was given by its owner, by the name the engine answers with. */
export const chosenOf = (session) => {
  const chat = hosted.get(session);
  if (!chat?.model) return null;
  return (
    (models.get(chat.engine) ?? []).find(({ value }) => value === chat.model)?.resolved ?? null
  );
};

/** Ends the chat wherever it runs, here or elsewhere. */
export const ended = async (session) => {
  const name = hosted.get(session)?.engine ?? STANDARD;
  try {
    await (await engineOf(name)).close(session);
  } catch (error) {
    throw refusalOf(error);
  }
  forget(session);
};

/** What the chat waits on here, which the register cannot know: a tool or a question asked through
    this service rather than a panel. */
export const askedOf = (session) => hosted.get(session)?.asked ?? null;

export const answeringOwner = (session) => Boolean(hosted.get(session)?.queued.size);

export const isHosted = (session) => hosted.has(session);

export const speaking = (session) => hosted.get(session)?.record?.partial ?? null;

/** The chats this service runs: what each waits on, whether it is in the middle of a turn, which
    the register learns only once the process has registered and read the message, and the account
    that turn runs on, null at rest. */
export const hostedChats = () =>
  [...hosted.values()].map(
    ({ session, folder, asked, answering, model, engine, account, configOptions, spoken }) => ({
      session,
      spoken,
      folder,
      asked,
      answering,
      model,
      effort: effortIn(configOptions),
      engine,
      account: answering ? account : null,
    }),
  );

// What is known of each engine: whether it is in the home and signed in, to which plan, its plan's
// limits as last measured {windows, credits, error, at}, a sign-in under way {url, finishing} and
// why the last one failed.
const states = new Map();
let measuredAt = 0;
let measuring = null;

const stateOf = (name) =>
  states.get(name) ?? {
    installed: false,
    signedIn: null,
    plan: null,
    usage: null,
    signing: null,
    refused: null,
  };

const stated = (name, given) => {
  const before = JSON.stringify(stateOf(name));
  const now = { ...stateOf(name), ...given };
  states.set(name, now);
  if (JSON.stringify(now) !== before) changed();
};

const usageFrom = (before, found) =>
  found.error
    ? {
        windows: before?.windows ?? [],
        credits: before?.credits ?? null,
        error: found.error,
        at: before?.at ?? null,
      }
    : {
        windows: found.windows,
        credits: found.credits,
        error: null,
        at: found.at ?? new Date().toISOString(),
      };

// Whether one of the plan's own windows is full, not a model's.
const full = (usage) =>
  (usage?.windows ?? []).some((window) => window.name == null && window.percent >= 100);

/** Whether the engine cannot take a turn, as far as is known: signed out, or one of its plan's
    own windows full. */
export const spent = (name) => {
  const { signedIn, usage } = stateOf(name);
  return signedIn === false || full(usage);
};

/** Claude's plan's limits as last measured, {windows, credits, error, at}, null before the first:
    the plan the conditions of rounds and chats are read against. */
export const usageOf = () => stateOf(STANDARD).usage;

/** Each engine as the owner chooses among them. */
export const enginesOf = () =>
  [...ENGINES.values()].map(({ name, title, vendor }) => {
    const { installed, signedIn, plan, usage, signing, refused } = stateOf(name);
    return { name, title, vendor, installed, signedIn, plan, usage, signing, refused };
  });

const measureClaude = async () => {
  let found;
  try {
    found = await (await engineOf(STANDARD)).limits();
  } catch (error) {
    console.error("the plan's limits were not asked", error);
    found = { models: null, windows: null, credits: null, error: reasonOf(error) ?? 'unread' };
  }
  if (found.models && JSON.stringify(found.models) !== JSON.stringify(models.get(STANDARD) ?? [])) {
    models.set(STANDARD, found.models);
    changed();
  }
  const installed = Boolean(claude.installed());
  stated(STANDARD, {
    installed,
    // An account kept is a sign-in of its own, whatever its last measure said; its row says that.
    signedIn: installed ? accountsOf().length > 0 || !found.error || found.windows !== null : false,
    usage: usageFrom(stateOf(STANDARD).usage, found),
  });
  relieved();
};

// What a chat stopped at the plan's limit is told once the account chats run on has room again.
const RELIEVED = 'Pretplata opet ima mjesta. Nastavi zadatak od mjesta gdje si stao.';

// The chats a limit stopped go on once the limits of the account each runs on leave room: measured
// after it, or of another account than the one it stopped on. A chat kept to an account of its own
// goes by that account's limits.
const relieved = () => {
  const active = activeAccount();
  for (const chat of hosted.values()) {
    if (!chat.limited || chat.answering || chat.asked || !mayResume(chat.session)) continue;
    const account = accountOf(chat.session);
    const usage = account === active ? stateOf(STANDARD).usage : limitsOf(account);
    if (!usage?.at || usage.error || (account === active ? spent(STANDARD) : full(usage))) continue;
    if (chat.limited.at < usage.at || chat.limited.account !== account) {
      chat.limited = null;
      try {
        say(chat, RELIEVED);
      } catch (error) {
        console.error(`the chat ${chat.session} was not told to go on`, error);
      }
    }
  }
};

/** Claude's accounts, each with its limits as its chats or a measure last told them, and the one
    being added. */
export const accountsListed = () => ({
  accounts: accountsOf().map((account) => ({ ...account, usage: limitsOf(account.id) })),
  adding: addingOf(),
});

const accountsChanged = () => {
  changed();
  void measured();
};

/** Chats run on the account from now on: those idle go on there at once, those at work after
    their turn. */
export const accountUsed = (id) => {
  if (!activated(id)) return;
  accountMoved();
  accountsChanged();
};

/** The account forgotten; chats on it go on on the one chats run on now. */
export const accountRemoved = (id) => {
  removed(id);
  accountMoved();
  accountsChanged();
};

/** Starts adding a Claude account by its own sign-in, or ends it with the code its page showed. */
export const accountAdded = (name, address) => {
  if (typeof address === 'string') finish(address, accountsChanged);
  else if (name === null) {
    cancelled();
    changed();
  } else add(name, claude.agent(), accountsChanged);
};

// An engine that names its models only in a session is asked by a session opened in the home and
// closed at once, which leaves nothing behind it.
const modelsAsked = async (name) => {
  const engine = await engineOf(name);
  const answer = await engine.newSession(homedir(), { mode: kindOf(name).mode });
  learned(name, answer.configOptions);
  // Each model tells its efforts once the session runs on it.
  let options = answer.configOptions;
  try {
    for (const { value } of modelsIn(options)) {
      if (value === modelIn(options)) continue;
      options = (await engine.setModel(answer.sessionId, value, options))?.configOptions ?? options;
      learned(name, options);
    }
  } finally {
    await engine.close(answer.sessionId).catch(() => {});
  }
};

const signedOut = (error) =>
  reasonOf(error) === 'not_signed_in' || error?.message === 'not_signed_in';

const measureOther = async (kind) => {
  if (!kind.installed()) {
    stated(kind.name, { installed: false, signedIn: false, plan: null });
    return;
  }
  try {
    const account = kind.account ? await kind.account() : null;
    if (account && !account.signedIn) {
      stated(kind.name, { installed: true, signedIn: false, plan: null });
      return;
    }
    // The limits need no session, so one the engine refuses leaves them read.
    if (!models.get(kind.name)?.length) {
      await modelsAsked(kind.name).catch((error) => {
        if (signedOut(error)) throw error;
        console.error(`the engine ${kind.name} gave no session to ask its models in`, error);
      });
    }
    const found = kind.limits ? await kind.limits() : null;
    stated(kind.name, {
      installed: true,
      signedIn: true,
      plan: account?.plan ?? null,
      ...(found && { usage: usageFrom(stateOf(kind.name).usage, found) }),
    });
  } catch (error) {
    if (signedOut(error)) stated(kind.name, { installed: true, signedIn: false, plan: null });
    else console.error(`the engine ${kind.name} was not measured`, error);
  }
};

const measure = async () => {
  measuredAt = Date.now();
  await Promise.all([
    measureClaude(),
    ...[...ENGINES.values()].filter(({ name }) => name !== STANDARD).map(measureOther),
  ]);
};

/** Measures the engines once, and says so; a measure already running is the one awaited. */
export const measured = () =>
  (measuring ??= measure().finally(() => {
    measuring = null;
  }));

// A sign-in outlasts Ponistra's wait on a command, installing the engine first or trading the
// browser's code for the account's tokens, so its command only starts it and the engine's state
// tells how it went: the address to open, its end, or why it failed.
const failedIn = (kind, error, signing = null) => {
  const refused = reasonOf(error) ?? 'unread';
  if (!reasonOf(error)) console.error(`${kind.title} did not sign in`, error);
  stated(kind.name, { signing, refused });
};

/** Starts the engine's sign-in by its own flow, installing it first when it is not in the home. */
export const signIn = (name) => {
  const kind = kindOf(name);
  stated(kind.name, { signing: { url: null, finishing: false }, refused: null });
  kind.signIn().then(
    ({ url }) => stated(kind.name, { installed: true, signing: { url, finishing: false } }),
    (error) => failedIn(kind, error),
  );
};

/** Ends the engine's sign-in with what the browser was sent to, and measures it signed in. */
export const signedIn = (name, address) => {
  const kind = kindOf(name);
  const { signing } = stateOf(kind.name);
  if (!signing?.url) throw new Refusal(409, 'not_signing_in');
  stated(kind.name, { signing: { ...signing, finishing: true }, refused: null });
  kind.signedIn(address).then(
    () => {
      stated(kind.name, { signing: null, signedIn: true });
      models.delete(kind.name);
      void measured();
    },
    (error) => failedIn(kind, error, kind.signingIn() ? signing : null),
  );
};

/** Starts again what ran here before this service last stopped, unless it runs elsewhere now. */
export const resumed = (onChange, allowed = () => true) => {
  mayResume = allowed;
  changed = onChange;
  connectionOf(STANDARD);
  const before = readJson(HOSTED) ?? [];
  const starting = before.flatMap(({ session, folder, model, effort, mark: was, engine }) => {
    if (
      typeof session !== 'string' ||
      !SESSION.test(session) ||
      typeof folder !== 'string' ||
      !existsSync(folder)
    )
      return [];
    const name = engine ?? STANDARD;
    const chosen = typeof model === 'string' ? model : null;
    const thinking = typeof effort === 'string' ? effort : null;
    const mark = MARK.test(was ?? '') ? was : marked();
    const restart = restarted(name, session, folder, {
      model: chosen,
      effort: thinking,
      takeOver: false,
      mark,
    })
      .then(({ answer, record }) => {
        if (record && chosen && modelIn(answer?.configOptions) !== chosen)
          throw new Refusal(409, 'model_unconfirmed');
        return adopted(
          session,
          folder,
          chosen,
          answer?.configOptions,
          mark,
          name,
          record,
          thinking,
        );
      })
      .catch((error) => {
        if (reasonOf(error) !== 'running_elsewhere')
          console.error(`the chat ${session} was not started again`, error);
        return null;
      })
      .finally(() => taking.delete(session));
    taking.set(session, restart);
    return [restart];
  });
  void Promise.allSettled(starting).then(kept);
  void measured();
  setInterval(() => void measured(), MEASURED_EVERY).unref();
};
