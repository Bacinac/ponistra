import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const directory = join(homedir(), '.claude', 'ponistra-state');
export const MEMORY_PREFIX = 'Ponistra project memory for this task:\n';
const file = (session) => join(directory, session + '.json');
const empty = {
  goal: '',
  decisions: [],
  open_questions: [],
  facts: [],
  actions: [],
  next_action: '',
};
const short = (value) => typeof value === 'string' && value.length <= 2048;

export const validState = (state) =>
  state &&
  typeof state === 'object' &&
  !Array.isArray(state) &&
  JSON.stringify(state).length <= 12000 &&
  Object.entries(state).every(
    ([key, value]) =>
      Object.hasOwn(empty, key) &&
      (Array.isArray(empty[key]) ? Array.isArray(value) && value.every(short) : short(value)),
  );

export const stateOf = (session) => {
  try {
    return JSON.parse(readFileSync(file(session), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { ...empty };
  }
};

export const remember = (session, state) => {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = file(session);
  writeFileSync(path + '.tmp', JSON.stringify(state), { mode: 0o600 });
  renameSync(path + '.tmp', path);
  return state;
};

export const handoffState = (text) => {
  if (!text) return null;
  try {
    const state = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    if (validState(state) && Object.keys(empty).every((key) => Object.hasOwn(state, key)))
      return state;
  } catch {
    // An engine can still give a prose handoff. Keep its words as such.
  }
  return null;
};

export const supplement = async (folder, engine, query) => {
  if (!query || (!process.env.PONISTRA_PUBLIC_URL && !process.env.PONISTRA_WORKSPACE_TOKEN))
    return '';
  const answer = await fetch(new URL('/api/workspace/context', process.env.PONISTRA_PUBLIC_URL), {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + process.env.PONISTRA_WORKSPACE_TOKEN,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ folder, engine, query: query.slice(0, 2048) }),
    signal: AbortSignal.timeout(3000),
  });
  if (!answer.ok) throw new Error('Workspace context refused: ' + answer.status);
  const { supplement } = await answer.json();
  if (typeof supplement !== 'string') throw new Error('Invalid workspace context');
  return supplement;
};
