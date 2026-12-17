// The Antigravity engine (SA4): Google's Antigravity CLI `agy`, which serves personal Google
// accounts since Gemini CLI stopped doing so. It comes under Google's own terms, so, as Claude Code,
// its own installer puts it into the owner's home when the owner first signs in, and from there it
// updates itself. A chat runs in `agy acp`, which speaks ACP on its stdio.
//
// It signs in by its own flow for a machine without a browser, `agy acp --login`: it says the
// address to open, and takes back the code Google shows, or the address the browser lands on, on
// its input. It keeps the credentials itself; Ponistra only carries what the owner brings back.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { refused, spawned } from './acp.mjs';

const BINARY = join(homedir(), '.local', 'bin', 'agy');
const USAGE_WITHIN = 30 * 1000;
const WINDOWS = { '5h': 'session', weekly: 'week' };
const INSTALLER = 'https://antigravity.google/cli/install.sh';
const INSTALL_WITHIN = 10 * 60 * 1000;
const STARTED_WITHIN = 30 * 1000;
const SIGN_IN_WITHIN = 15 * 60 * 1000;
const ADDRESS = /https:\/\/accounts\.google\.com\/\S+/;
const ANSWER = /^[\x21-\x7e]{1,4096}$/;

const env = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('PONISTRA_')));

const installed = () => (existsSync(BINARY) ? 'installed' : undefined);

let installing = null;

const install = () =>
  (installing ??= new Promise((resolve, reject) => {
    const child = spawn('sh', ['-c', `curl -fsSL ${INSTALLER} | bash`], { cwd: homedir(), env: env(), stdio: ['ignore', 'ignore', 'pipe'] });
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
        console.error(`Antigravity CLI did not install (${code}): ${said}`);
        reject(refused('not_installed'));
      }
    });
  }).finally(() => {
    installing = null;
  }));

const connect = () => {
  if (!installed()) throw refused('not_installed');
  return spawned('antigravity', BINARY, ['acp'], { cwd: homedir(), env: env() });
};

let signing = null;

/** Starts the sign-in: the address to open, the login waiting here for what the browser brings. */
const signIn = async () => {
  if (!installed()) await install();
  signing?.child.kill('SIGTERM');
  const child = spawn(BINARY, ['acp', '--login'], { cwd: homedir(), env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin.on('error', () => {});
  let said = '';
  const own = { child };
  own.done = new Promise((resolve, reject) => {
    const late = setTimeout(() => child.kill('SIGTERM'), SIGN_IN_WITHIN);
    child.once('exit', (code) => {
      clearTimeout(late);
      if (signing === own) signing = null;
      if (code === 0) resolve();
      else {
        console.error(`Antigravity CLI did not sign in (${code}): ${said.trim().split('\n').at(-1) ?? ''}`);
        reject(refused('not_signed_in'));
      }
    });
  });
  own.done.catch(() => {});
  signing = own;
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => {
      child.kill('SIGTERM');
      reject(refused('not_started'));
    }, STARTED_WITHIN);
    const heard = (part) => {
      said = (said + part).slice(-8000);
      const url = ADDRESS.exec(said)?.[0];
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

/** Gives the login what the browser brought back, and waits until it has signed in. */
const signedIn = async (answer) => {
  const given = String(answer ?? '').trim();
  if (!ANSWER.test(given)) throw refused('invalid_address');
  const own = signing;
  if (!own) throw refused('not_signing_in');
  own.child.stdin.write(`${given}\n`);
  await own.done;
};

const signingIn = () => Boolean(signing);

class Unread extends Error {}

const windowOf = (bucket) => {
  const kind = WINDOWS[bucket?.window];
  if (!kind) throw new Unread(`window ${bucket?.window}`);
  const left = bucket.remaining_fraction;
  if (typeof left !== 'number' || !Number.isFinite(left)) throw new Unread('remaining_fraction');
  if (bucket.reset_time == null) return { kind, used: false };
  const resets = Date.parse(bucket.reset_time);
  if (!Number.isFinite(resets)) throw new Unread('reset_time');
  return { kind, percent: (1 - left) * 100, resets, used: true };
};

/** The plan's windows as `agy usage` reads them, strictly: a shape not known is said aloud. The first
    group of models (Gemini) gives the session and the week, as Claude's plan does; every other
    group is one row under its name, at the fuller of its windows, as Claude's per-model limit is. */
const limits = async () => {
  try {
    const { stdout } = await promisify(execFile)(BINARY, ['usage', '--json'], { cwd: homedir(), env: env(), timeout: USAGE_WITHIN });
    const said = JSON.parse(stdout);
    if (said?.status !== 'SUCCESS') throw new Unread(`status ${said?.status}`);
    const groups = said.command?.data?.groups;
    if (!Array.isArray(groups)) throw new Unread('groups');
    const windows = groups.flatMap((group, index) => {
      if (typeof group?.name !== 'string' || !Array.isArray(group.buckets)) throw new Unread('group');
      // A window no model of its group has used yet has no reset_time: nothing to show until it is used.
      const read = group.buckets.map(windowOf).filter((window) => window.used);
      const at = (window) => ({ percent: window.percent, resets: new Date(window.resets).toISOString() });
      if (index === 0) return read.map((window) => ({ kind: window.kind, name: null, ...at(window) }));
      if (!read.length) return [];
      const fullest = read.reduce((most, window) => (window.percent > most.percent ? window : most));
      return [{ kind: 'model', name: group.name.replace(/ models$/i, ''), ...at(fullest) }];
    });
    return { windows, credits: null, error: null };
  } catch (error) {
    const reason = error instanceof Unread ? `unread: ${error.message}` : error.message;
    console.error(`Antigravity's limits were not read (${reason})`);
    return { windows: null, credits: null, error: reason.slice(0, 60) };
  }
};

export const antigravity = {
  name: 'antigravity',
  title: 'Antigravity',
  vendor: 'Google',
  // Its auto mode runs each command in a sandbox of its own, which needs the workspace container's
  // seccomp, AppArmor and /proc masking off (compose.yaml); without them agy refuses every session.
  mode: 'auto',
  installed,
  install,
  connect,
  signIn,
  signedIn,
  signingIn,
  limits,
};
