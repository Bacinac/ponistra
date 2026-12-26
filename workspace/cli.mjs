// What every engine's own command-line programs share: the environment they run in, their install,
// their sign-in on a machine without a browser and the reading of their plan's limits.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { refused } from './acp.mjs';

const INSTALL_WITHIN = 10 * 60 * 1000;
const SIGN_IN_STARTED_WITHIN = 30 * 1000;
const SIGN_IN_WITHIN = 15 * 60 * 1000;
const ANSWER = /^[\x21-\x7e]{1,4096}$/;

/** This service's environment without its own variables, `PONISTRA_*`, or those named: a process
    it starts would pass them on, and a `docker compose` run in it would take them over a project's
    own .env. */
export const childEnv = (without = []) =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith('PONISTRA_') && !without.includes(name),
    ),
  );

/** A shape of an engine's answer this service does not know, said aloud by the field it read. */
export class Unread extends Error {}

/** Why a read failed, as the limits carry it: `unread: <field>` for a shape not known. */
export const unreadReason = (error) =>
  error instanceof Unread ? `unread: ${error.message}` : error.message;

/** The engine's limits read by `read`, which resolves with its windows; one that fails is logged
    under the engine's title and carried as the error. */
export const limitsRead = (title, read) => async () => {
  try {
    return { windows: await read(), credits: null, error: null };
  } catch (error) {
    const reason = unreadReason(error);
    console.error(`${title}'s limits were not read (${reason})`);
    return { windows: null, credits: null, error: reason.slice(0, 60) };
  }
};

/** Installs the engine into the home by `command`, once at a time; resolves once `installed` finds
    it there, refused `not_installed` while the installer fails. */
export const installer = (title, command, args, { installed, env }) => {
  let installing = null;
  return () =>
    (installing ??= new Promise((resolve, reject) => {
      const child = spawn(command, args, {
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
          console.error(`${title} did not install (${code}): ${said}`);
          reject(refused('not_installed'));
        }
      });
    }).finally(() => {
      installing = null;
    }));
};

/** A sign-in the engine's own program runs for a machine without a browser: it says the address to
    open, matched by `address`, and reads on its input what the page the browser ends on shows. One
    runs at a time; a new one ends the one before. */
export class CliSignIn {
  constructor(title, address) {
    this.title = title;
    this.address = address;
    this.own = null;
  }

  /** Starts the login; resolves with the address it says, refused `not_started` without one. */
  start(command, args) {
    this.own?.child.kill('SIGTERM');
    const child = spawn(command, args, {
      cwd: homedir(),
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stdin.on('error', () => {});
    const own = { child, said: '', heard: null };
    own.done = new Promise((resolve, reject) => {
      const late = setTimeout(() => child.kill('SIGTERM'), SIGN_IN_WITHIN);
      child.once('exit', (code) => {
        clearTimeout(late);
        if (this.own === own) this.own = null;
        if (code === 0) resolve();
        else {
          console.error(
            `${this.title} did not sign in (${code}): ${own.said.trim().split('\n').at(-1) ?? ''}`,
          );
          reject(refused('not_signed_in'));
        }
      });
    });
    own.done.catch(() => {});
    this.own = own;
    return new Promise((resolve, reject) => {
      const late = setTimeout(() => {
        child.kill('SIGTERM');
        reject(refused('not_started'));
      }, SIGN_IN_STARTED_WITHIN);
      const heard = (part) => {
        own.said = (own.said + part).slice(-8000);
        own.heard?.();
        const url = this.address.exec(own.said)?.[0];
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
  }

  /** Gives the login what the browser brought back, and waits until it has signed in. A program
      that asks again for what it cannot read, without ending, is given `askedAgainAfter`: what it
      says that long after the answer refuses it. */
  async answer(given, { valid = () => true, askedAgainAfter = null } = {}) {
    if (!ANSWER.test(given) || !valid(given)) throw refused('invalid_address');
    const own = this.own;
    if (!own) throw refused('not_signing_in');
    if (askedAgainAfter === null) {
      own.child.stdin.write(`${given}\n`);
      return own.done;
    }
    const askedAgain = new Promise((_, reject) => {
      own.heard = () =>
        setTimeout(() => reject(refused('invalid_address')), askedAgainAfter).unref();
    });
    own.child.stdin.write(`${given}\n`);
    try {
      await Promise.race([own.done, askedAgain]);
    } finally {
      own.heard = null;
    }
  }

  get signing() {
    return Boolean(this.own);
  }
}
