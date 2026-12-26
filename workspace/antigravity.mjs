// The Antigravity engine (SA4): Google's Antigravity CLI `agy`, which serves personal Google
// accounts since Gemini CLI stopped doing so. It comes under Google's own terms, so, as Claude Code,
// its own installer puts it into the owner's home when the owner first signs in, and from there it
// updates itself. A chat runs in `agy acp`, which speaks ACP on its stdio.
//
// It signs in by its own flow for a machine without a browser, `agy acp --login`: it says the
// address to open, and takes back the code Google shows, or the address the browser lands on, on
// its input. It keeps the credentials itself; Ponistra only carries what the owner brings back.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { refused, spawned } from './acp.mjs';
import { childEnv, CliSignIn, installer, limitsRead, Unread } from './cli.mjs';

const BINARY = join(homedir(), '.local', 'bin', 'agy');
const USAGE_WITHIN = 30 * 1000;
const WINDOWS = { '5h': 'session', weekly: 'week' };
const INSTALLER = 'https://antigravity.google/cli/install.sh';
const ADDRESS = /https:\/\/accounts\.google\.com\/\S+/;

const installed = () => (existsSync(BINARY) ? 'installed' : undefined);

const install = installer('Antigravity CLI', 'sh', ['-c', `curl -fsSL ${INSTALLER} | bash`], {
  installed,
  env: childEnv,
});

const connect = () => {
  if (!installed()) throw refused('not_installed');
  return spawned('antigravity', BINARY, ['acp'], { cwd: homedir(), env: childEnv() });
};

const login = new CliSignIn('Antigravity CLI', ADDRESS);

/** Starts the sign-in: the address to open, the login waiting here for what the browser brings. */
const signIn = async () => {
  if (!installed()) await install();
  return login.start(BINARY, ['acp', '--login']);
};

/** Gives the login what the browser brought back, and waits until it has signed in. */
const signedIn = (answer) => login.answer(String(answer ?? '').trim());

const signingIn = () => login.signing;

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
const limits = limitsRead('Antigravity', async () => {
  const { stdout } = await promisify(execFile)(BINARY, ['usage', '--json'], {
    cwd: homedir(),
    env: childEnv(),
    timeout: USAGE_WITHIN,
  });
  const said = JSON.parse(stdout);
  if (said?.status !== 'SUCCESS') throw new Unread(`status ${said?.status}`);
  const groups = said.command?.data?.groups;
  if (!Array.isArray(groups)) throw new Unread('groups');
  return groups.flatMap((group, index) => {
    if (typeof group?.name !== 'string' || !Array.isArray(group.buckets)) throw new Unread('group');
    // A window no model of its group has used yet has no reset_time: nothing to show until it is used.
    const read = group.buckets.map(windowOf).filter((window) => window.used);
    const at = (window) => ({
      percent: window.percent,
      resets: new Date(window.resets).toISOString(),
    });
    if (index === 0)
      return read.map((window) => ({ kind: window.kind, name: null, ...at(window) }));
    if (!read.length) return [];
    const fullest = read.reduce((most, window) => (window.percent > most.percent ? window : most));
    return [{ kind: 'model', name: group.name.replace(/ models$/i, ''), ...at(fullest) }];
  });
});

export const antigravity = {
  name: 'antigravity',
  title: 'Antigravity',
  vendor: 'Google',
  // Its auto mode runs each command in a sandbox of its own, which needs the workspace container's
  // seccomp, AppArmor and /proc masking off (compose.yaml); without them agy refuses every session.
  mode: 'auto',
  // Its app shares the folder of skills.
  skills: '.gemini/config/skills',
  agents: '.gemini/AGENTS.md',
  recorded: true,
  installed,
  install,
  connect,
  signIn,
  signedIn,
  signingIn,
  limits,
};
