// The contract between Ponistra and an agent engine: the Agent Client Protocol (ACP) v1, JSON-RPC 2.0
// as one JSON object a line, as https://agentclientprotocol.com/protocol/v1 defines it. Ponistra is
// the client; an engine is the agent, whether a process speaking ACP on its stdio (`codex-acp`,
// `agy acp`) or an adapter of ours served in this process over a pair of streams (chats.mjs, Claude
// Code over its stream-json). What ACP v1 has no stable word for travels as its extensibility allows,
// under `_meta.ponistra` and in methods named `_ponistra/…`, and an engine announces what it serves
// of them in `agentCapabilities._meta.ponistra`:
//
//   queue      it takes a prompt while a turn runs and reads it next, as Claude Code does; without it
//              Ponistra holds the prompt unless the engine advertises _meta.steering.supported
//   withdraw   `_ponistra/withdraw` {sessionId, messageId} → {withdrawn}: takes back a prompt it holds
//              unread, named by `_meta.ponistra.messageId` of its `session/prompt`
//   limits     `_ponistra/limits` {} → {models, windows, credits, error}: the plan's limits and the
//              models a session may run on, known before any session
//   heard      it tells Ponistra itself when a session has answered or waits on its owner (Claude
//              Code through its hooks, heard.mjs); without it Ponistra tells it from the turn's end
//              and from what the engine asks
//
// and it may send `_ponistra/ended` {sessionId, error} when a session ends without being closed.
// `session/new` takes `_meta.ponistra` {sessionId, model}, `session/resume` {model, takeOver},
// and a rejected permission `_meta.ponistra.message`, what the owner said
// instead; an engine may ignore each of them, and Ponistra reads back what it did.
import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';

export const PROTOCOL_VERSION = 1;

export const METHODS = {
  initialize: 'initialize',
  newSession: 'session/new',
  resumeSession: 'session/resume',
  loadSession: 'session/load',
  closeSession: 'session/close',
  prompt: 'session/prompt',
  steer: '_session/steering',
  cancel: 'session/cancel',
  setConfigOption: 'session/set_config_option',
  setTitle: 'session/set_title',
  update: 'session/update',
  requestPermission: 'session/request_permission',
  elicitation: 'elicitation/create',
  cancelRequest: '$/cancel_request',
  withdraw: '_ponistra/withdraw',
  limits: '_ponistra/limits',
  ended: '_ponistra/ended',
};

export const CODES = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  cancelled: -32800,
  // What a request was refused for, named in `data.reason`. ACP answers the same code without a
  // reason when the engine is not signed in.
  refused: -32000,
};

export class RpcError extends Error {
  constructor(code, message, data = undefined) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

/** A refusal whose reason Ponistra knows by name (`not_ended`, `working_elsewhere`, …). */
export const refused = (reason) => new RpcError(CODES.refused, reason, { reason });

export const reasonOf = (error) =>
  error instanceof RpcError ? (error.data?.reason ?? null) : null;

/** One side of a JSON-RPC connection: requests and notifications out, handlers for those in. An
    incoming request cancelled by `$/cancel_request` aborts its handler's signal and is answered as
    cancelled at once. */
export class Peer {
  constructor(input, output) {
    this.output = output;
    this.handlers = new Map();
    this.waiting = new Map();
    this.running = new Map();
    this.next = 0;
    this.closed = false;
    let rest = '';
    input.setEncoding('utf8');
    input.on('data', (part) => {
      rest += part;
      let at;
      while ((at = rest.indexOf('\n')) >= 0) {
        const line = rest.slice(0, at);
        rest = rest.slice(at + 1);
        if (line.trim()) this.heard(line);
      }
    });
    input.once('close', () => this.ended());
    input.once('end', () => this.ended());
  }

  handle(method, handler) {
    this.handlers.set(method, handler);
    return this;
  }

  send(message) {
    if (!this.closed) this.output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  notify(method, params) {
    this.send({ method, params });
  }

  /** The answer to a request; an aborted signal tells the other side the request is withdrawn. */
  request(method, params, signal = null) {
    if (this.closed) return Promise.reject(new RpcError(CODES.internal, 'closed'));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const withdrawn = () => this.notify(METHODS.cancelRequest, { requestId: id });
      this.waiting.set(id, { resolve, reject, signal, withdrawn });
      signal?.addEventListener('abort', withdrawn, { once: true });
      this.send({ id, method, params });
    });
  }

  settled(id) {
    const waiting = this.waiting.get(id);
    this.waiting.delete(id);
    waiting?.signal?.removeEventListener('abort', waiting.withdrawn);
    return waiting;
  }

  heard(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      this.send({ id: null, error: { code: CODES.parse, message: 'unreadable' } });
      return;
    }
    if (message.method === undefined) {
      const waiting = this.settled(message.id);
      if (!waiting) return;
      if (message.error)
        waiting.reject(new RpcError(message.error.code, message.error.message, message.error.data));
      else waiting.resolve(message.result);
      return;
    }
    if (message.method === METHODS.cancelRequest) {
      const running = this.running.get(message.params?.requestId);
      if (!running) return;
      this.running.delete(message.params.requestId);
      running.abort();
      this.send({
        id: message.params.requestId,
        error: { code: CODES.cancelled, message: 'cancelled' },
      });
      return;
    }
    const handler = this.handlers.get(message.method);
    if (message.id === undefined) {
      if (handler)
        Promise.resolve()
          .then(() => handler(message.params ?? {}))
          .catch((error) => console.error(`${message.method} failed`, error));
      return;
    }
    if (!handler) {
      this.send({
        id: message.id,
        error: { code: CODES.methodNotFound, message: `${message.method} is not served here` },
      });
      return;
    }
    const running = new AbortController();
    this.running.set(message.id, running);
    Promise.resolve()
      .then(() => handler(message.params ?? {}, running.signal))
      .then(
        (result) => ({ result: result ?? null }),
        (error) => {
          if (!(error instanceof RpcError)) console.error(`${message.method} failed`, error);
          return {
            error:
              error instanceof RpcError
                ? {
                    code: error.code,
                    message: error.message,
                    ...(error.data !== undefined && { data: error.data }),
                  }
                : { code: CODES.internal, message: 'failed' },
          };
        },
      )
      .then((answer) => {
        if (this.running.get(message.id) !== running) return;
        this.running.delete(message.id);
        this.send({ id: message.id, ...answer });
      });
  }

  ended() {
    if (this.closed) return;
    this.closed = true;
    for (const id of [...this.waiting.keys()])
      this.settled(id).reject(new RpcError(CODES.internal, 'closed'));
    for (const running of this.running.values()) running.abort();
    this.running.clear();
  }
}

/** Two peers joined in this process, the client's first and the agent's second. */
export const paired = () => {
  const toAgent = new PassThrough();
  const toClient = new PassThrough();
  return [new Peer(toClient, toAgent), new Peer(toAgent, toClient)];
};

/** The client's peer of an engine that speaks ACP on its stdio, with its process; what the
    process says on stderr is logged under its name. */
export const spawned = (name, command, args, { cwd, env }) => {
  const child = spawn(command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin.on('error', () => {});
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (part) => {
    for (const line of part.split('\n')) if (line.trim()) console.error(`${name}: ${line}`);
  });
  child.once('error', (error) => console.error(`${name} did not start`, error));
  // The engine lives no longer than this service, which it alone does not keep running: it ends
  // once its input closes with this process.
  for (const each of [child, child.stdin, child.stdout, child.stderr]) each.unref?.();
  return { peer: new Peer(child.stdout, child.stdin), child };
};

/** Ponistra's own content, text and images {media_type, data}, as ACP's content blocks. */
export const contentOf = (text, images = []) => [
  ...(text ? [{ type: 'text', text }] : []),
  ...images.map(({ media_type, data }) => ({ type: 'image', mimeType: media_type, data })),
];

// The engine's option of a category of ACP's (`model`, `mode`).
const optionOf = (configOptions, category) =>
  (configOptions ?? []).find(
    (option) => option?.category === category && option.type === 'select',
  ) ?? null;

/** The models a session's options offer, as Ponistra lists them, the current one `standard`. */
export const modelsIn = (configOptions) => {
  const option = optionOf(configOptions, 'model');
  return (option?.options ?? [])
    .filter(({ value }) => typeof value === 'string' && value)
    .map(({ value, name }) => ({
      value,
      name: String(name ?? value),
      resolved: value,
      standard: value === option.currentValue,
    }));
};

/** The model a session's options say it runs on. */
export const modelIn = (configOptions) => {
  const current = optionOf(configOptions, 'model')?.currentValue;
  return typeof current === 'string' ? current : null;
};

// The effort a session starts at, where the engine takes it so (Claude Code, as it starts); any
// other engine is given it as an option once the session is there.
const effortAsked = (effort, model) => {
  const level = typeof effort === 'function' ? effort(model) : effort;
  return level ? { effort: level } : {};
};

// An option's choices, flat: ACP lets an engine group them.
const choicesOf = (option) =>
  (option?.options ?? []).flatMap((each) => (Array.isArray(each?.options) ? each.options : [each]));

/** The efforts the session's model may think at, as the engine names them. */
export const effortsIn = (configOptions) =>
  choicesOf(optionOf(configOptions, 'thought_level'))
    .filter(({ value }) => typeof value === 'string' && value)
    .map(({ value, name }) => ({ value, name: String(name ?? value) }));

/** The effort a session's options say it thinks at. */
export const effortIn = (configOptions) => {
  const current = optionOf(configOptions, 'thought_level')?.currentValue;
  return typeof current === 'string' ? current : null;
};

// ACP's refusal of an engine not signed in carries no reason of Ponistra's.
const signedOut = (error) =>
  error instanceof RpcError && error.code === CODES.refused && error.data?.reason === undefined
    ? refused('not_signed_in')
    : error;

/** An engine as Ponistra speaks to it, the client's side of the contract. What the engine asks of
    the owner and tells of a session comes to the handlers given: `permission(params, signal)` and
    `elicitation(params, signal)` answer as ACP has it, `update(params)` and `ended(params)` hear. */
export class Engine {
  constructor(peer, { permission, elicitation, update = () => {}, ended = () => {} }) {
    this.peer = peer;
    this.capabilities = null;
    this.info = null;
    peer
      .handle(METHODS.requestPermission, permission)
      .handle(METHODS.elicitation, elicitation)
      .handle(METHODS.update, update)
      .handle(METHODS.ended, ended);
  }

  async initialize() {
    const answer = await this.peer.request(METHODS.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: {
        fs: { readTextFile: false, writeTextFile: false },
        terminal: false,
        elicitation: { form: {} },
      },
      clientInfo: { name: 'ponistra', version: '1' },
    });
    if (answer?.protocolVersion !== PROTOCOL_VERSION)
      throw new RpcError(
        CODES.invalidRequest,
        `protocol ${answer?.protocolVersion} is not ${PROTOCOL_VERSION}`,
      );
    this.capabilities = answer.agentCapabilities ?? {};
    this.steering = answer._meta?.steering?.supported === true;
    this.info = answer.agentInfo ?? null;
    return this;
  }

  request(method, params, signal = null) {
    return this.peer.request(method, params, signal).catch((error) => {
      throw signedOut(error);
    });
  }

  /** What the engine serves of Ponistra's own extensions. */
  serves(extension) {
    return this.capabilities?._meta?.ponistra?.[extension] === true;
  }

  /** Whether the engine reaches an MCP server over this transport; every engine reaches stdio. */
  mcpServes(transport) {
    return this.capabilities?.mcpCapabilities?.[transport] === true;
  }

  sessionServes(capability) {
    return this.capabilities?.sessionCapabilities?.[capability] != null;
  }

  /** A new session, on the model and in the mode asked for; its options as they then stand. */
  async newSession(
    cwd,
    { sessionId = null, model = null, mode = null, effort = null, mcpServers = [] } = {},
  ) {
    const answer = await this.request(METHODS.newSession, {
      cwd,
      mcpServers,
      _meta: {
        ponistra: {
          ...(sessionId && { sessionId }),
          ...(model && { model }),
          ...effortAsked(effort, model),
        },
      },
    });
    return {
      ...answer,
      configOptions: await this.configured(
        answer.sessionId,
        answer.configOptions,
        { model, mode },
        effort,
      ),
    };
  }

  async resumeSession(
    sessionId,
    cwd,
    { model = null, mode = null, effort = null, takeOver = true, mcpServers = [] } = {},
  ) {
    if (!this.sessionServes('resume')) throw refused('no_resume');
    const answer = await this.request(METHODS.resumeSession, {
      sessionId,
      cwd,
      mcpServers,
      _meta: { ponistra: { takeOver, ...(model && { model }), ...effortAsked(effort, model) } },
    });
    return {
      ...answer,
      configOptions: await this.configured(
        sessionId,
        answer?.configOptions,
        { model, mode },
        effort,
      ),
    };
  }

  /** A session started again with what was said in it told anew through `session/update`. */
  async loadSession(
    sessionId,
    cwd,
    { model = null, mode = null, effort = null, mcpServers = [] } = {},
  ) {
    if (this.capabilities?.loadSession !== true) throw refused('no_load');
    const answer = await this.request(METHODS.loadSession, { sessionId, cwd, mcpServers });
    return {
      ...answer,
      configOptions: await this.configured(
        sessionId,
        answer?.configOptions,
        { model, mode },
        effort,
      ),
    };
  }

  // An engine that left the model or the mode asked for unset, or set its own anew on a resume, is
  // given them as ACP sets an option. The effort is asked of the model the session ends up on, as
  // each model thinks at efforts of its own.
  async configured(sessionId, configOptions, wanted, effort = null) {
    let options = configOptions ?? null;
    const set = async (category, value) => {
      const option = optionOf(options, category);
      if (value && option && option.currentValue !== value)
        options =
          (await this.setConfigOption(sessionId, option.id, value))?.configOptions ?? options;
    };
    for (const [category, value] of Object.entries(wanted)) await set(category, value);
    const level = typeof effort === 'function' ? effort(modelIn(options)) : effort;
    if (level && effortsIn(options).some(({ value }) => value === level))
      await set('thought_level', level);
    return options;
  }

  /** The session's effort, of those its model offers. */
  setEffort(sessionId, effort, configOptions = null) {
    return this.setConfigOption(
      sessionId,
      optionOf(configOptions, 'thought_level')?.id ?? 'effort',
      effort,
    );
  }

  setModel(sessionId, model, configOptions = null) {
    return this.setConfigOption(sessionId, optionOf(configOptions, 'model')?.id ?? 'model', model);
  }

  setConfigOption(sessionId, configId, value) {
    return this.request(METHODS.setConfigOption, { sessionId, configId, value });
  }

  /** A turn: resolves with ACP's stop reason once the engine ends it. */
  prompt(sessionId, prompt, messageId = null) {
    return this.request(METHODS.prompt, {
      sessionId,
      prompt,
      ...(messageId && { _meta: { ponistra: { messageId } } }),
    });
  }

  // The adapter must never start a turn of its own. Only session/prompt tracks its end here.
  async steer(sessionId, prompt) {
    const result = await this.request(METHODS.steer, {
      sessionId,
      prompt,
      _meta: { steering: { idleBehavior: 'promptRequired' } },
    });
    if (result?.outcome === 'injected') return true;
    if (result?.outcome === 'promptRequired') return false;
    throw new RpcError(CODES.internal, 'unknown steering outcome');
  }

  cancel(sessionId) {
    this.peer.notify(METHODS.cancel, { sessionId });
  }

  async withdraw(sessionId, messageId) {
    if (!this.serves('withdraw')) return false;
    return (await this.request(METHODS.withdraw, { sessionId, messageId }))?.withdrawn === true;
  }

  async setTitle(sessionId, title) {
    if (!this.sessionServes('title')) throw refused('no_title');
    return this.request(METHODS.setTitle, { sessionId, title });
  }

  async close(sessionId) {
    if (!this.sessionServes('close')) throw refused('no_close');
    return this.request(METHODS.closeSession, { sessionId });
  }

  async limits() {
    if (!this.serves('limits')) throw refused('no_limits');
    return this.request(METHODS.limits, {});
  }
}
