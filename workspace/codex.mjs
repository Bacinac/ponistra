// The Codex engine (SA4): OpenAI's Codex CLI and ACP's `codex-acp`, both Apache 2.0, put into the
// owner's home by npm when the owner first signs in, and updated by start.sh. A chat runs in
// `codex-acp`, which speaks ACP on its stdio; the account, its plan's limits and the sign-in are
// Codex's own `codex app-server`, asked by a process of its own that ends once nothing waits on it.
//
// Codex signs in through the browser: its login server waits on 127.0.0.1:1455 of the workspace,
// where the browser on the owner's machine cannot reach it, so the owner brings back the address
// the browser was sent to, and the workspace calls it there. Ponistra keeps none of it: Codex
// writes its own ~/.codex/auth.json.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { refused, spawned } from './acp.mjs';

const PREFIX = join(homedir(), '.local');
const BIN = join(PREFIX, 'bin');
const PACKAGES = ['@openai/codex', '@agentclientprotocol/codex-acp'];
const ADAPTER = '@agentclientprotocol/codex-acp';
const INSTALL_WITHIN = 10 * 60 * 1000;
const ASKED_WITHIN = 30 * 1000;
const SIGN_IN_WITHIN = 15 * 60 * 1000;
const IDLE = 60 * 1000;
// Where Codex's login server takes the browser back, the only address the workspace calls for it.
const CALLBACK = { hosts: new Set(['127.0.0.1', 'localhost']), port: '1455', path: '/auth/callback' };
const WINDOWS = { 300: 'session', 10080: 'week' };

// The adapter would otherwise run the Codex release bundled with it, not the one start.sh updates.
const env = () => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PONISTRA_'))),
  CODEX_PATH: join(BIN, 'codex'),
});

/** The version of `codex-acp` in the home, undefined while it is not there. */
const installed = () => {
  try {
    if (!existsSync(join(BIN, 'codex-acp')) || !existsSync(join(BIN, 'codex'))) return undefined;
    return JSON.parse(readFileSync(join(PREFIX, 'lib', 'node_modules', ADAPTER, 'package.json'), 'utf8')).version;
  } catch {
    return undefined;
  }
};

let installing = null;

/** Puts Codex and its adapter into the home, their latest releases; refused while npm fails. */
const install = () =>
  (installing ??= new Promise((resolve, reject) => {
    const child = spawn('npm', ['install', '--global', '--prefix', PREFIX, '--no-audit', '--no-fund', ...PACKAGES.map((name) => `${name}@latest`)], {
      cwd: homedir(),
      env: env(),
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let said = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (part) => {
      said = (said + part).slice(-2000);
    });
    const late = setTimeout(() => child.kill('SIGTERM'), INSTALL_WITHIN);
    child.once('error', (error) => {
      clearTimeout(late);
      reject(error);
    });
    child.once('exit', (code) => {
      clearTimeout(late);
      if (code === 0 && installed()) resolve();
      else {
        console.error(`Codex did not install (${code}): ${said}`);
        reject(refused('not_installed'));
      }
    });
  }).finally(() => {
    installing = null;
  }));

const connect = () => {
  if (!installed()) throw refused('not_installed');
  return spawned('codex', join(BIN, 'codex-acp'), [], { cwd: homedir(), env: env() });
};

// Codex's app server: JSON-RPC without its version field, one object a line, after `initialize`
// and `initialized`. It ends once nothing has asked it for a while and no sign-in waits in it.
let server = null;

const serverOf = () => {
  if (server) return server;
  if (!installed()) throw refused('not_installed');
  const child = spawn(join(BIN, 'codex'), ['app-server'], { cwd: homedir(), env: env(), stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => {});
  for (const each of [child, child.stdin, child.stdout]) each.unref?.();
  const waiting = new Map();
  const heard = new Map();
  let next = 0;
  let idle = null;
  const own = {
    child,
    signing: null,
    ask(method, params) {
      clearTimeout(idle);
      return new Promise((resolve, reject) => {
        const id = next++;
        const late = setTimeout(() => {
          waiting.delete(id);
          reject(refused('unanswered'));
        }, ASKED_WITHIN);
        waiting.set(id, { resolve, reject, late });
        child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
      }).finally(() => own.rest());
    },
    on(method, handler) {
      heard.set(method, handler);
    },
    rest() {
      clearTimeout(idle);
      if (!waiting.size && !own.signing) idle = setTimeout(() => child.kill('SIGTERM'), IDLE).unref();
    },
  };
  let rest = '';
  child.stdout.setEncoding('utf8');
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
      if (message.method !== undefined) {
        if (message.id === undefined) heard.get(message.method)?.(message.params ?? {});
        continue;
      }
      const asked = waiting.get(message.id);
      if (!asked) continue;
      waiting.delete(message.id);
      clearTimeout(asked.late);
      if (message.error) asked.reject(refused(String(message.error.message ?? 'refused').slice(0, 60)));
      else asked.resolve(message.result);
    }
  });
  const ended = () => {
    if (server === own) server = null;
    for (const { reject, late } of waiting.values()) {
      clearTimeout(late);
      reject(refused('ended'));
    }
    waiting.clear();
    own.signing?.settle(false, 'ended');
  };
  child.once('exit', ended);
  child.once('error', (error) => {
    console.error('Codex app-server did not start', error);
    ended();
  });
  server = own;
  own.ready = own.ask('initialize', { clientInfo: { name: 'ponistra', title: 'Ponistra', version: '1' } }).then((answer) => {
    child.stdin.write(`${JSON.stringify({ method: 'initialized' })}\n`);
    return answer;
  });
  return own;
};

const asked = async (method, params = {}) => {
  const own = serverOf();
  await own.ready;
  return own.ask(method, params);
};

/** Whether Codex is signed in, and to which plan. */
const account = async () => {
  if (!installed()) return { installed: false, signedIn: false, plan: null };
  const answer = await asked('account/read', {});
  return { installed: true, signedIn: Boolean(answer?.account), plan: typeof answer?.account?.planType === 'string' ? answer.account.planType : null };
};

class Unread extends Error {}

const windowOf = (given) => {
  if (given == null) return null;
  const kind = WINDOWS[given.windowDurationMins];
  if (!kind) throw new Unread(`windowDurationMins ${given.windowDurationMins}`);
  if (typeof given.usedPercent !== 'number' || !Number.isFinite(given.usedPercent)) throw new Unread('usedPercent');
  if (!Number.isFinite(given.resetsAt)) throw new Unread('resetsAt');
  return { kind, name: null, percent: given.usedPercent, resets: new Date(Math.round(given.resetsAt / 60) * 60000).toISOString() };
};

/** The plan's windows as Codex reads them, strictly: a shape not known is said aloud. */
const limits = async () => {
  try {
    const snapshot = (await asked('account/rateLimits/read', {}))?.rateLimits;
    if (!snapshot || typeof snapshot !== 'object') throw new Unread('rateLimits');
    const windows = [windowOf(snapshot.primary), windowOf(snapshot.secondary)].filter(Boolean);
    return { windows, credits: null, error: null };
  } catch (error) {
    const reason = error instanceof Unread ? `unread: ${error.message}` : error.message;
    console.error(`Codex's limits were not read (${reason})`);
    return { windows: null, credits: null, error: reason.slice(0, 60) };
  }
};

/** Starts Codex's sign-in in the browser: the address to open, its login server waiting here. */
const signIn = async () => {
  if (!installed()) await install();
  const own = serverOf();
  await own.ready;
  own.signing?.settle(false, 'replaced');
  const answer = await own.ask('account/login/start', { type: 'chatgpt' });
  if (typeof answer?.authUrl !== 'string' || typeof answer.loginId !== 'string') throw refused('not_started');
  let settle;
  const done = new Promise((resolve, reject) => {
    const late = setTimeout(() => settle(false, 'timed_out'), SIGN_IN_WITHIN);
    settle = (signed, error = null) => {
      clearTimeout(late);
      if (own.signing?.loginId === answer.loginId) own.signing = null;
      own.rest();
      if (signed) resolve();
      else reject(refused(error ?? 'not_signed_in'));
    };
  });
  done.catch(() => {});
  own.signing = { loginId: answer.loginId, settle, done };
  own.on('account/login/completed', ({ loginId, success, error }) => {
    if (loginId === own.signing?.loginId) own.signing.settle(success === true, success ? null : String(error ?? 'refused').slice(0, 60));
  });
  return { url: answer.authUrl };
};

/** Takes the owner back to Codex's login server with the address the browser was sent to. */
const signedIn = async (address) => {
  let url;
  try {
    url = new URL(address);
  } catch {
    throw refused('invalid_address');
  }
  if (url.protocol !== 'http:' || !CALLBACK.hosts.has(url.hostname) || url.port !== CALLBACK.port || url.pathname !== CALLBACK.path)
    throw refused('invalid_address');
  const signing = server?.signing;
  if (!signing) throw refused('not_signing_in');
  const answer = await fetch(`http://127.0.0.1:${CALLBACK.port}${url.pathname}${url.search}`, { redirect: 'manual' }).catch(() => {
    throw refused('not_signing_in');
  });
  // An address of another sign-in (`State mismatch`) is refused while the login keeps waiting for
  // the right one, and tells nothing that would end it.
  if (answer.status === 400) throw refused('invalid_address');
  await signing.done;
};

/** What a sign-in waits on, while one does. */
const signingIn = () => Boolean(server?.signing);

// The ACP context gauge shrinks on compaction. Only the native session's cumulative
// counters measure traffic. Cached input is included in input, as is reasoning in output.
const sessionLogs = new Map();
export const codexLog = (session) => {
  const root = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions');
  if (!sessionLogs.has(session) && existsSync(root)) {
    for (const file of readdirSync(root, { recursive: true })) {
      const match = /rollout-.*-([0-9a-f-]{36})\.jsonl$/.exec(file);
      if (match) sessionLogs.set(match[1], join(root, file));
    }
  }
  return sessionLogs.get(session);
};

export const codexTokens = (entry) => {
  if (entry?.type !== 'event_msg' || entry.payload?.type !== 'token_count') return null;
  const usage = entry.payload.info?.total_token_usage;
  if (!usage) return null;
  const { input_tokens: input, cached_input_tokens: cached, output_tokens: output } = usage;
  if (![input, cached, output].every((n) => Number.isSafeInteger(n) && n >= 0) || cached > input) return null;
  return { input, cached, output };
};

export const codex = {
  name: 'codex',
  title: 'Codex',
  vendor: 'OpenAI',
  // Codex's preset that edits the workspace and runs commands, asking only for what its own review
  // finds unsafe, as Claude Code's auto mode does.
  mode: 'agent',
  installed,
  install,
  connect,
  account,
  limits,
  signIn,
  signedIn,
  signingIn,
};
