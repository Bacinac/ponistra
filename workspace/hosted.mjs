// The chats this service runs itself (KR19), Ponistra's side of the contract with an engine
// (acp.mjs): what the owner says, answers, renames or stops goes to the engine as ACP has it, and
// what the engine asks the owner waits here until they answer. Which chats ran is kept, and they
// start again when this service starts after a restart.
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { contentOf, Engine, paired, reasonOf } from './acp.mjs';
import { serve } from './chats.mjs';

// What this service runs, [{session, folder, model, mark}], started again when it starts after a restart.
const HOSTED = join(homedir(), '.claude', 'ponistra-hosted.json');
// Where the owner's key to Ponistra's MCP server is kept (agent.mjs), and the header that tells
// Ponistra's tools which chat calls them: a mark of the chat's own, as an engine may name its
// session only once it has started it.
const AGENT_CONFIG = join(homedir(), '.claude.json');
const SERVER = 'ponistra';
export const MARK_HEADER = 'X-Ponistra-Chat';
// What a chat says when it answered or waits on its owner, read by projects.mjs (heard.mjs writes
// the same through Claude Code's hooks for an engine that announces `heard`).
const HEARD = join(homedir(), '.claude', 'ponistra-heard');
const HEARD_MESSAGE = 500;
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
  constructor(session, folder, model, configOptions, mark) {
    this.session = session;
    this.folder = folder;
    this.mark = mark;
    // The model the owner chose for it here, which a start after a restart keeps.
    this.model = model;
    this.configOptions = configOptions ?? null;
    // What it waits on, {at, waitingFor, questions}, and how the owner's answer reaches the engine.
    this.asked = null;
    this.reply = null;
    // Turns the engine owes an answer to.
    this.prompts = 0;
    // Each message written to it by the command that carried it, which it may still withdraw.
    this.queued = new Map();
  }

  /** From a message written to it until it ends the turn that message began. */
  get answering() {
    return this.prompts > 0;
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
let changed = () => {};
let engine = null;
let ready = null;

const kept = () =>
  writeJson(HOSTED, [...hosted.values()].map(({ session, folder, model, mark }) => ({ session, folder, model, mark })));

const MARK = /^[A-Za-z0-9_-]{43}$/;
const marked = () => randomBytes(32).toString('base64url');

// Ponistra's MCP server as the chat of this mark reaches it, over HTTP where the engine can.
const serversFor = (mark) => {
  const server = readJson(AGENT_CONFIG)?.mcpServers?.[SERVER];
  if (!engine.mcpServes('http') || typeof server?.url !== 'string' || typeof server.headers?.Authorization !== 'string') return [];
  return [
    {
      type: 'http',
      name: SERVER,
      url: server.url,
      headers: [
        { name: 'Authorization', value: server.headers.Authorization },
        { name: MARK_HEADER, value: mark },
      ],
    },
  ];
};

/** The chat run here that bears this mark, as Ponistra's tools name their caller. */
export const markedChat = (mark) => (MARK.test(mark ?? '') ? ([...hosted.values()].find((chat) => chat.mark === mark) ?? null) : null);

const heard = (chat, event, message = null) => {
  if (engine.serves('heard')) return;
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

// A tool waits on the owner: Yes picks the engine's option to allow it once, No to refuse it once,
// with the owner's words beside it.
const permission = ({ sessionId, toolCall, options }, signal) => {
  const chat = hosted.get(sessionId);
  if (!chat) return { outcome: { outcome: 'cancelled' } };
  return new Promise((resolve) => {
    const answer = (yes, answers, words) => {
      if (answers) throw new Refusal(409, 'not_questions');
      const kinds = yes ? ['allow_once', 'allow_always'] : ['reject_once', 'reject_always'];
      const option = kinds.map((kind) => options.find((each) => each.kind === kind)).find(Boolean);
      if (!option) throw new Refusal(409, 'not_offered');
      chat.answered();
      resolve({ outcome: { outcome: 'selected', optionId: option.optionId }, ...(!yes && words && { _meta: { ponistra: { message: words } } }) });
    };
    const cancel = () => resolve({ outcome: { outcome: 'cancelled' } });
    chat.waits({ waitingFor: toolCall?.title ?? toolCall?.name ?? 'tool', questions: null }, { answer, cancel });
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
  const listed = field?.oneOf ?? field?.items?.anyOf ?? field?.items?.oneOf ?? (field?.enum ?? field?.items?.enum ?? []).map((value) => ({ const: value }));
  return {
    question: String(field?.description ?? field?.title ?? ''),
    header: String(field?.title ?? ''),
    options: Array.isArray(own?.options)
      ? own.options.map(({ label, description }) => ({ label: String(label ?? ''), description: String(description ?? '') }))
      : listed.map((each) => ({ label: String(each?.const ?? ''), description: String(each?.title ?? '') })),
    multiSelect: own?.multiSelect === true || field?.type === 'array',
  };
};

// The engine asks the owner questions: each is answered on its own, or all by the owner's words.
const elicitation = ({ mode, sessionId, message, requestedSchema }, signal) => {
  const chat = hosted.get(sessionId);
  if (mode !== 'form' || !chat) return { action: 'decline' };
  const fields = Object.entries(requestedSchema?.properties ?? {});
  const questions = fields.map(([, field]) => questionOf(field));
  return new Promise((resolve) => {
    const answer = (yes, answers, words) => {
      const asked = questions.map(({ question }) => question);
      if (words) answers = Object.fromEntries(asked.map((question) => [question, words]));
      if (!answers) throw new Refusal(409, 'questions');
      if (asked.some((question) => typeof answers[question] !== 'string' || !answers[question].trim()))
        throw new Refusal(400, 'invalid_text');
      chat.answered();
      resolve({
        action: 'accept',
        content: Object.fromEntries(
          fields.map(([key, field], at) => {
            const given = answers[asked[at]].trim();
            return [key, field?.type === 'array' ? [given] : given];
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

const connected = () => {
  const [client, agent] = paired();
  serve(agent);
  engine = new Engine(client, { permission, elicitation, ended: ({ sessionId }) => forget(sessionId) });
  ready = engine.initialize();
  ready.catch((error) => console.error('the engine did not start', error));
};

// A turn of the chat. An engine that reads no message during a turn is not written one then.
const sent = (chat, prompt, messageId) => {
  if (chat.prompts > 0 && !engine.serves('queue')) throw new Refusal(409, 'chat_working');
  chat.prompts++;
  engine
    .prompt(chat.session, prompt, messageId)
    .then((answer) => {
      if (answer?.stopReason === 'end_turn' && chat.prompts === 1) heard(chat, 'stop');
    })
    .catch((error) => {
      if (reasonOf(error) !== 'ended') console.error(`the chat ${chat.session} did not take a message`, error);
    })
    .finally(() => {
      chat.prompts--;
      changed();
      if (Date.now() - measuredAt > MEASURED_AFTER_TURN) void measured();
    });
};

const adopted = (session, folder, model, configOptions, mark) => {
  const chat = hosted.get(session) ?? new Chat(session, folder, model, configOptions, mark);
  hosted.set(session, chat);
  kept();
  changed();
  return chat;
};

/** The chat run here, resumed when it is not running and taken over from elsewhere when it runs
    idle there; null while it works elsewhere. */
export const takenOver = async (session, folder) => {
  if (hosted.has(session)) return hosted.get(session);
  if (!taking.has(session))
    taking.set(
      session,
      (async () => {
        await ready;
        try {
          const mark = marked();
          const answer = await engine.resumeSession(session, folder, { mcpServers: serversFor(mark) });
          return adopted(session, folder, null, answer?.configOptions, mark);
        } catch (error) {
          if (reasonOf(error) === 'working_elsewhere') return null;
          throw refusalOf(error);
        }
      })().finally(() => taking.delete(session)),
    );
  return taking.get(session);
};

/** A new chat in the folder, with its first message, on the model its owner chose or else on the
    engine's own. */
export const begun = async (session, folder, text, images = [], model = null) => {
  if (!SESSION.test(session)) throw new Refusal(400, 'invalid_session');
  if (model !== null && !offered(model)) throw new Refusal(400, 'invalid_model');
  await ready;
  const mark = marked();
  let answer;
  try {
    answer = await engine.newSession(folder, { sessionId: session, model, mcpServers: serversFor(mark) });
  } catch (error) {
    throw refusalOf(error);
  }
  if (answer.sessionId !== session) throw new Error(`the engine named the chat ${session} ${answer.sessionId}`);
  const chat = adopted(session, folder, model, answer.configOptions, mark);
  say(chat, text, images);
  return chat;
};

/** What the owner says to the chat: an answer to what it waits on, or a message it reads next,
    which the command that carried it may withdraw until the chat takes it in. */
export const say = (chat, text, images = [], command = null) => {
  if (chat.asked && text) {
    chat.reply.answer(false, null, text);
    if (images.length) sent(chat, contentOf(null, images), randomUUID());
    return;
  }
  const messageId = randomUUID();
  sent(chat, contentOf(text, images), messageId);
  if (command !== null) chat.queued.set(command, messageId);
};

/** Takes back a message the chat has not taken in yet; refused once it has. */
export const withdraw = async (session, command) => {
  const chat = hosted.get(session);
  const messageId = chat?.queued.get(command);
  if (!messageId) throw new Refusal(409, 'already_read');
  if (!(await engine.withdraw(session, messageId))) throw new Refusal(409, 'already_read');
  chat.queued.delete(command);
};

/** Yes lets the tool run, No refuses it; questions take an answer of their own to each. */
export const answer = (session, yes, answers = null) => {
  const chat = hosted.get(session);
  if (!chat?.asked) throw new Refusal(409, 'not_waiting');
  chat.reply.answer(yes, answers, null);
};

export const rename = (chat, title) =>
  engine.setTitle(chat.session, title).catch((error) => console.error(`the chat ${chat.session} was not renamed`, error));

/** Stops what the chat run here is doing; it waits for its next message. A chat the editor runs
    is stopped there, as this service cannot reach its process. */
export const interrupt = (session) => {
  const chat = hosted.get(session);
  if (!chat) throw new Refusal(409, 'not_hosted');
  engine.cancel(session);
  if (chat.asked) chat.answered().cancel();
};

/** The models a chat may run on, as the engine names them, the one a chat gets unless its owner
    chooses marked `standard`; empty until it was first asked. */
export const modelsOf = () => models;

const offered = (model) => models.some(({ value }) => value === model);

export const choose = (chat, model) => {
  if (!offered(model)) throw new Refusal(400, 'invalid_model');
  engine.setModel(chat.session, model, chat.configOptions).then(
    (answer) => {
      chat.model = model;
      chat.configOptions = answer?.configOptions ?? chat.configOptions;
      kept();
      changed();
    },
    (error) => console.error(`the chat ${chat.session} did not take the model ${model}: ${error.message}`),
  );
};

/** The model a chat run here was given by its owner, by the name the engine answers with. */
export const chosenOf = (session) => {
  const model = hosted.get(session)?.model;
  return model ? (models.find(({ value }) => value === model)?.resolved ?? null) : null;
};

/** Ends the chat wherever it runs, here or elsewhere. */
export const ended = async (session) => {
  await ready;
  try {
    await engine.close(session);
  } catch (error) {
    throw refusalOf(error);
  }
  forget(session);
};

/** What the chat waits on here, which the register cannot know: a tool or a question asked through
    this service rather than a panel. */
export const askedOf = (session) => hosted.get(session)?.asked ?? null;

export const isHosted = (session) => hosted.has(session);

/** The chats this service runs: what each waits on, and whether it is in the middle of a turn,
    which the register learns only once the process has registered and read the message. */
export const hostedChats = () =>
  [...hosted.values()].map(({ session, folder, asked, answering, model }) => ({ session, folder, asked, answering, model }));

let usage = null;
let models = [];
let measuredAt = 0;
let measuring = null;

/** The plan's limits as last measured, {windows, credits, error, at}, null before the first. */
export const usageOf = () => usage;

const measure = async () => {
  measuredAt = Date.now();
  await ready;
  let found;
  try {
    found = await engine.limits();
  } catch (error) {
    console.error("the plan's limits were not asked", error);
    found = { models: null, windows: null, credits: null, error: reasonOf(error) ?? 'unread' };
  }
  if (found.models && JSON.stringify(found.models) !== JSON.stringify(models)) {
    models = found.models;
    changed();
  }
  const before = JSON.stringify(usage);
  usage = found.error
    ? { windows: usage?.windows ?? [], credits: usage?.credits ?? null, error: found.error, at: usage?.at ?? null }
    : { windows: found.windows, credits: found.credits, error: null, at: new Date().toISOString() };
  if (JSON.stringify(usage) !== before) changed();
};

/** Measures the plan's limits once, and says so; a measure already running is the one awaited. */
export const measured = () =>
  (measuring ??= measure().finally(() => {
    measuring = null;
  }));

/** Starts again what ran here before this service last stopped, unless it runs elsewhere now. */
export const resumed = (onChange) => {
  changed = onChange;
  connected();
  const before = readJson(HOSTED) ?? [];
  const starting = before.flatMap(({ session, folder, model, mark: was }) => {
    if (typeof session !== 'string' || !SESSION.test(session) || typeof folder !== 'string' || !existsSync(folder)) return [];
    const chosen = typeof model === 'string' ? model : null;
    const mark = MARK.test(was ?? '') ? was : marked();
    return [
      ready
        .then(() => engine.resumeSession(session, folder, { model: chosen, takeOver: false, mcpServers: serversFor(mark) }))
        .then((answer) => adopted(session, folder, chosen, answer?.configOptions, mark))
        .catch((error) => {
          if (reasonOf(error) !== 'running_elsewhere') console.error(`the chat ${session} was not started again`, error);
        }),
    ];
  });
  void Promise.allSettled(starting).then(kept);
  void measured();
  setInterval(() => void measured(), MEASURED_EVERY).unref();
};
