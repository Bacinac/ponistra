// What was said in a chat of an engine whose own store Ponistra does not read (SA4), Codex's and
// Antigravity's, recorded from what the engine tells through ACP's `session/update`. It is written
// in the shape of Claude Code's transcript, the one projects.mjs reads, so that a chat of any engine
// is listed, titled, read and measured alike. The engine's store stays the chat's own: each time a
// chat is started again here, the engine tells all of it anew (`session/load`) and the record is
// written again from that, so that what went on in a terminal is in it too.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const RECORDS = join(homedir(), '.claude', 'ponistra-chats');
const STOPPED = '[Request interrupted by user]';
// ACP's kinds of tool as the transcript names them; `Edit` is what projects.mjs counts as a change.
const TOOLS = {
  read: 'Read',
  edit: 'Edit',
  delete: 'Delete',
  move: 'Move',
  search: 'Search',
  execute: 'Run',
  fetch: 'Fetch',
  think: 'Think',
  switch_mode: 'Mode',
  other: 'Tool',
};
const TOOL = 120;

const slugOf = (folder) => folder.replace(/[^a-zA-Z0-9]/g, '-');

/** Where a chat of the engine in the folder is recorded. */
export const recordOf = (engine, folder, session) =>
  join(RECORDS, engine, slugOf(folder), `${session}.jsonl`);

/** The folders that keep the records of the chats run in this folder, by engine. */
export const recordedIn = (folder) =>
  existsSync(RECORDS)
    ? readdirSync(RECORDS)
        .map((engine) => ({ engine, kept: join(RECORDS, engine, slugOf(folder)) }))
        .filter(({ kept }) => existsSync(kept))
    : [];

/** The engine and the record of a chat in the folder, null when none of them recorded it. */
export const recordFound = (folder, session) => {
  for (const { engine, kept } of recordedIn(folder)) {
    const file = join(kept, `${session}.jsonl`);
    if (existsSync(file)) return { engine, file };
  }
  return null;
};

const now = () => new Date().toISOString();

const contentOf = (prompt) =>
  prompt.flatMap((block) =>
    block?.type === 'text'
      ? [{ type: 'text', text: block.text }]
      : block?.type === 'image'
        ? [{ type: 'image', source: { type: 'base64', media_type: block.mimeType, data: '' } }]
        : [],
  );

const textOf = (content) =>
  content?.type === 'text' && typeof content.text === 'string' ? content.text : '';

/** The record of one chat, written as the engine tells it. */
export class Record {
  constructor(engine, folder, session) {
    this.file = recordOf(engine, folder, session);
    this.session = session;
    this.model = null;
    this.usage = null;
    // The words the engine is telling, kept until it tells something else.
    this.telling = null;
    this.told = new Set();
    this.loading = null;
    mkdirSync(dirname(this.file), { recursive: true });
  }

  get writing() {
    return this.loading ?? this.file;
  }

  get partial() {
    return !this.loading && this.telling?.role === 'assistant' ? this.telling : null;
  }

  write(entry) {
    appendFileSync(
      this.writing,
      `${JSON.stringify({ ...entry, sessionId: this.session, timestamp: entry.timestamp ?? now() })}\n`,
    );
  }

  assistant(content, extra = {}) {
    this.write({
      type: 'assistant',
      message: { role: 'assistant', model: this.model ?? 'unknown', content, ...extra },
    });
  }

  flush() {
    if (!this.telling) return;
    const { role, text } = this.telling;
    this.telling = null;
    if (!text.trim()) return;
    if (role === 'user') this.said([{ type: 'text', text }]);
    else this.assistant([{ type: 'text', text }]);
  }

  /** What the owner said, as the engine was given it. */
  said(prompt) {
    this.flush();
    const content = contentOf(prompt);
    this.write({ type: 'user', message: { role: 'user', content } });
    const text = content.find((block) => block.type === 'text')?.text;
    if (text) this.write({ type: 'last-prompt', lastPrompt: text.slice(0, 200) });
  }

  tool(id, kind, title, locations) {
    const path = Array.isArray(locations)
      ? locations.find((each) => typeof each?.path === 'string')?.path
      : undefined;
    if (this.told.has(id) && !path) return;
    if (this.told.has(`${id} path`)) return;
    this.flush();
    this.told.add(id);
    if (path) this.told.add(`${id} path`);
    const input = {
      description: String(title ?? '')
        .split('\n')[0]
        .slice(0, TOOL),
      ...(path && { file_path: path }),
    };
    this.assistant([{ type: 'tool_use', id, name: TOOLS[kind] ?? TOOLS.other, input }]);
  }

  /** One `session/update` of the chat. */
  heard(update) {
    switch (update?.sessionUpdate) {
      case 'user_message_chunk':
      case 'agent_message_chunk': {
        const role = update.sessionUpdate === 'user_message_chunk' ? 'user' : 'assistant';
        if (this.telling?.role !== role) this.flush();
        this.telling ??= { role, text: '', at: now() };
        this.telling.text += textOf(update.content);
        return;
      }
      case 'tool_call':
        this.tool(update.toolCallId, update.kind, update.title, update.locations);
        return;
      case 'tool_call_update':
        if (update.locations || !this.told.has(update.toolCallId))
          this.tool(update.toolCallId, update.kind, update.title, update.locations);
        return;
      case 'usage_update':
        if (Number.isFinite(update.used)) this.usage = { input_tokens: update.used };
        return;
      case 'session_info_update':
        if (typeof update.title === 'string' && update.title) {
          this.flush();
          this.write({ type: 'ai-title', aiTitle: update.title });
        }
        return;
      default:
    }
  }

  /** The end of a turn, by ACP's stop reason: an answer, the owner's stop, or anything else cut short. */
  ended(stopReason) {
    this.flush();
    if (stopReason === 'cancelled')
      this.write({
        type: 'user',
        message: { role: 'user', content: [{ type: 'text', text: STOPPED }] },
      });
    else
      this.assistant([], {
        stop_reason: stopReason === 'end_turn' ? 'end_turn' : String(stopReason ?? 'error'),
        ...(this.usage && { usage: this.usage }),
      });
  }

  /** The name the owner gave the chat. */
  titled(title) {
    this.flush();
    this.write({ type: 'custom-title', customTitle: title });
  }

  /** Everything the engine tells from here goes into a record of its own, which replaces this one
      once the engine has told all of it; the owner's name for the chat is kept. */
  reloading() {
    this.loading = `${this.file}.loading`;
    rmSync(this.loading, { force: true });
    this.telling = null;
    this.told.clear();
  }

  reloaded(ok) {
    const loading = this.loading;
    if (!loading) return;
    if (!ok) {
      this.telling = null;
      this.loading = null;
      rmSync(loading, { force: true });
      return;
    }
    // A chat told anew is at rest: ACP tells no turn's end of what it tells again.
    this.flush();
    if (existsSync(loading)) this.assistant([], { stop_reason: 'end_turn' });
    this.loading = null;
    const named = existsSync(this.file)
      ? readFileSync(this.file, 'utf8')
          .split('\n')
          .filter((line) => line.includes('"custom-title"'))
          .at(-1)
      : undefined;
    if (named) appendFileSync(loading, `${named}\n`);
    if (existsSync(loading)) renameSync(loading, this.file);
  }
}
