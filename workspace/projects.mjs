// What the workspace holds, for PONISTRA's page of code: its projects, each one's latest chats and
// its rounds of chats, read from the disk on every request, so that nothing has to be kept in step
// with it. Whether a chat is open and what it is doing comes from the agent's own register of its
// running sessions; when that or a round changes, PONISTRA is told, and its page reads again.
//
// A round is a file `~/.claude/ponistra-rounds/<round>.json` (`nastavi` makes it, `objedini` closes
// it): {round, folder, coordinator, created, started, closed, chats: [{prompt, sessionId, report}], named,
// ended, archived, auto, when, fired, paused, done}. Between the two this service alone writes it,
// but for `done`, which its coordinator writes: once the round is started it starts each chat
// (chats.mjs) and names its session, and ends them once its owner closes its coordinator (`dismissed`),
// or once it is closed where it has none.
//
// What the owner asks from PONISTRA's page of code is a command (D52), a file
// `~/.claude/ponistra-commands/<id>.json` {id, kind, folder, round, session, text, images, label,
// auto, state, error, created, at}, which this service carries out itself (KR19): a chat runs here.
// What goes into a chat running in a terminal (`claude --resume`) waits there until it is idle, and
// is then taken over here. Each command moves from sent to done or failed, and PONISTRA hears
// every move with the next change. A chat says when it answered or waits on its owner through
// Claude Code's hooks (heard.mjs), kept in `~/.claude/ponistra-heard/<session>.json`.
//
// A round or a new chat may wait to start until a condition holds (PJ4), `when` {on, at, every,
// percent, round, pause, since}: a moment, once or every day or week (`time`), the weekly limit's
// window beginning anew (`reset`), the five-hour window below `percent` (`below`), another round
// closed (`round`) or the night's run of the project's gate failing (`red`), each only after
// `since`, when it was set. A round waiting is its file's `when`, started once it holds (`fired`);
// a chat waiting is its command, `waiting` until it starts, and again after each start while it
// repeats. What started by a condition stops working while the weekly window is at `pause` or above,
// each chat it stopped kept in `paused` and told to go on once the window is below it again.
//
// A round's coordinator says when it has done all of its round, consolidated, written the plan and
// the memory and pushed if it was asked to, as `done` in the round's file; the page then offers to
// close it (PJ5). A word sent to it from the page or another chat takes that back.
//
// A chat goes on in a new one on an engine and model its owner chose (SA10), a command `chat` with
// `from`: the old chat writes its handoff, which the new one is begun with, or, where its engine
// cannot take a turn, the new one reads the old one's transcript itself. The old chat is ended
// and keeps its place in history; each of the two names the other (`from`, `to`), and the new one
// takes the old one's place in its round.
//
// A chat of any engine reaches the others through Ponistra's tools (SA3), which come here: it opens,
// starts, closes and marks a round done as its coordinator, reports to its round where its task
// stands (`report` of its chat in the round's file), and sends another chat a message, which waits
// in `~/.claude/ponistra-letters.json` until that chat can read it.
//
// A project calls a chat of its own (PJ27) by writing `.git/ponistra-call/<topic>.json` {text,
// account, model} into its tree: each topic of a project has one chat, kept in
// `~/.claude/ponistra-calls.json`, which is told the text while it is there and begun anew, under
// the topic's name, once it is closed. A call that names an account keeps its chat to that account
// (accounts.mjs), whichever one the other chats run on. A call carried out is removed; one refused leaves
// `<topic>.refused` {error, at} in its place.
//
// Each project also says how its gate last went (`.git/ponistra-check`, written by its check
// scripts) and each chat how much context it holds and what it has changed in the tree; the
// workspace says whether it can be restarted without cutting work short, and restarts itself. It
// also says how much of the plan's limits the owner's chats have used (KR21).
import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { claude, culled, registered } from './chats.mjs';
import { confirmsDecision } from './accounts.mjs';
import { reasonOf } from './acp.mjs';
import { handoffState, MEMORY_PREFIX, remember, stateOf, validState } from './continuity.mjs';
import {
  accountAdded,
  accountRemoved,
  accountsListed,
  accountUsed,
  answer as answered,
  askedOf,
  begun,
  choose,
  chosenOf,
  contextFor,
  effortChosen,
  effortOf,
  ended,
  engineFound,
  enginesOf,
  hostedChats,
  answeringOwner,
  isHosted,
  keptTo,
  markedChat,
  Refusal,
  rename,
  resumed,
  say,
  speaking,
  signedIn,
  signIn,
  spent,
  defaultsChosen,
  defaultsOf,
  withdraw,
  interrupt,
  measured,
  modelsOf,
  observedOf,
  requestedOf,
  takenOver,
  usageOf,
  written,
} from './hosted.mjs';
import { STANDARD } from './engines.mjs';
import { projectFolders } from './folders.mjs';
import { recordedIn, recordFound } from './recorded.mjs';
import { hostOf } from './host.mjs';
import { serveGuests } from './docker.mjs';
import { FILES, filesAnswered } from './files.mjs';
import { followMemory, MEMORY, memoryAnswered } from './memory.mjs';
import { TERMINAL, upgraded } from './terminal.mjs';
import {
  favoriteChanged,
  favoriteUsage,
  followWork,
  measureFavorite,
  trackFavorite,
} from './worked.mjs';

const ROOT = process.env.PONISTRA_ROOT;
const TOKEN = process.env.PONISTRA_WORKSPACE_TOKEN;
const TOLD = new URL('/api/workspace/changed', process.env.PONISTRA_PUBLIC_URL);
serveGuests({ publicUrl: process.env.PONISTRA_PUBLIC_URL, token: TOKEN }).catch((error) =>
  console.error("the guests' Docker sockets did not open; ponistra-docker refuses", error),
);
const AGENT = join(homedir(), '.claude');
const SESSIONS = join(AGENT, 'sessions');
const ROUNDS = join(AGENT, 'ponistra-rounds');
const WORKERS = join(AGENT, 'ponistra-workers');
const workerFile = (session) => join(WORKERS, `${session}.json`);
const workerOf = (session) => {
  const file = workerFile(session);
  if (!existsSync(file)) return null;
  const choice = readJson(file);
  if (!choice?.engine || !Object.hasOwn(choice, 'model')) throw new Refusal(409, 'invalid_worker');
  return choice;
};
const rememberWorker = (worker, chat) => {
  if (worker) writeJson(workerFile(chat.session), worker);
  if (worker?.favorite) trackFavorite(chat, worker.favorite, 'coordinator', projectAt(chat.folder));
};
const COMMANDS = join(AGENT, 'ponistra-commands');
const HEARD = join(AGENT, 'ponistra-heard');
// The chats archived, {id, label, at}: those the owner archived and every chat that stopped; a
// window that loads closes the tabs it brings back with their labels.
const ARCHIVED = join(AGENT, 'ponistra-archived.json');
const KEPT_ARCHIVED = 1000;
// Which chat went on in which (SA10), [{from, to, at}].
const HANDOVERS = join(AGENT, 'ponistra-handovers.json');
const KEPT_HANDOVERS = 1000;
// A chat not running whose transcript changed this recently may be one just starting.
const SETTLED = 2 * 60 * 1000;
const CHATS = 5;
const TITLE = 100;
const TRIED = 20;
const TAIL = 512 * 1024;
const QUIET = 300;
// A closed round stays this long, so that the work its chats did is still measured by its round.
const KEPT_CLOSED = 7 * 24 * 60 * 60 * 1000;
const SESSION = /^[0-9a-f-]{36}$/;
const TRANSCRIPT = /^[0-9a-f-]{36}\.jsonl$/;
const ROUND = '[A-Za-z0-9._-]{1,100}';
const STATES = { busy: 'working', waiting: 'waiting', idle: 'idle' };
// What the coordinator is asked to do, as the word it is sent.
const ASKED = { consolidate: 'objedini', push: 'pushaj' };
// How a restart goes while chats work: once they finish, or at once.
const RESTARTS = new Set(['finish', 'force']);
// What goes into a chat's process, which waits while the chat works in a terminal.
const CARRIED = new Set(['say', 'rename', 'model', 'effort', ...Object.keys(ASKED)]);
const KINDS = new Set([
  ...CARRIED,
  'chat',
  'answer',
  'close',
  'archive',
  'start',
  'auto',
  'restart',
  'stop',
  'move',
  'cancel',
  'signin',
  'account',
]);
// An effort as engines name theirs (`high`, `xhigh`), which the chat's engine then checks.
const EFFORT = /^[a-z][a-z0-9_-]{0,19}$/;
const HOUR = 60 * 60 * 1000;
// What Claude Code writes as a compaction begins, the hook that announced it among it.
const COMPACTION_WRITES = 5000;
const WEEK = 7 * 24 * HOUR;
const REPEATS = { day: 24 * HOUR, week: WEEK };
const CONDITIONS = new Set(['time', 'reset', 'below', 'round', 'red']);
const AWAITED_EVERY = 60 * 1000;
// What a chat stopped at the weekly limit is told once the window is below it again; never the word
// `nastavi`, which opens a round.
const RESUMED = 'Tjedni limit je opet ispod praga. Dovrši zadatak od mjesta gdje si stao.';
const CONTINUED =
  'Radni prostor je ponovno pokrenut usred tvog posla. Nastavi zadatak od mjesta gdje si stao.';
const COMMAND = /^(\d{1,18})\.json$/;
// A command for a chat that works in a terminal all this long fails.
const UNTAKEN = 60 * 60 * 1000;
const KEPT_SETTLED = 24 * 60 * 60 * 1000;
// How far back one page of a conversation reads to reach its owner's words, a chat's tools'
// output running to megabytes between them.
const PAGE_TURNS = 2;
const PAGE_READ = 16 * 1024 * 1024;
// Four images of 5 MB each, as base64, besides the words.
const COMMAND_BODY = 28 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const IMAGES = 4;
const TOOL = 120;
// Claude Code's own cut of a session's title for the tab that holds it.
const tabLabel = (title) => (title.length > 25 ? `${title.substring(0, 24)}…` : title);
const CHECKS = join('.git', 'ponistra-check');
// The files whose change moves what the page shows of a gate.
const GATE_FILES = new Set(['passed', 'pushed', 'full', 'failed.json']);
const OUTCOME = /^([0-9a-f]{40}) (passed|failed) (\d{4}-\d{2}-\d{2} \d{2}:\d{2})$/;
// What a project asks of a chat of its own (PJ27), `<topic>.json` {text, account, model}, written
// whole (under another name, then renamed) by the project's own code into its tree.
const CALLS = join('.git', 'ponistra-call');
const CALL = /^([a-z0-9][a-z0-9-]{0,39})\.json$/;
// The chat each topic of each project was last carried to, [{folder, topic, session, at}].
const CALLED = join(AGENT, 'ponistra-calls.json');
// A call that does not read as JSON may be one still being written, for this long.
const CALL_WRITTEN = 2000;
const EDITS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const SCRIPTS = { 'check-full.sh': 'check-full', 'release.sh': 'release' };
const SOCKET = '/var/run/docker.sock';

const digest = (text) => createHash('sha256').update(text).digest();
const allowed = (header) => timingSafeEqual(digest(header ?? ''), digest(`Bearer ${TOKEN}`));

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

const linesOf = (file, from, length) => {
  const buffer = Buffer.alloc(length);
  const handle = openSync(file, 'r');
  try {
    readSync(handle, buffer, 0, length, from);
  } finally {
    closeSync(handle);
  }
  return buffer.toString('utf8').split('\n');
};

// A transcript runs to tens of megabytes, and its title is written again with every turn.
const tailOf = (file, size) => linesOf(file, Math.max(0, size - TAIL), Math.min(size, TAIL));

const parsed = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
};

// The name the owner gave a session outranks the one the agent made up for it.
const titleOf = (lines) => {
  let made = null;
  let prompt = null;
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (!line.includes('-title"') && !line.includes('"last-prompt"')) continue;
    const entry = parsed(line);
    if (entry?.type === 'custom-title' && entry.customTitle) return entry.customTitle;
    if (entry?.type === 'ai-title' && entry.aiTitle) made ??= entry.aiTitle;
    if (entry?.type === 'last-prompt' && entry.lastPrompt) prompt ??= entry.lastPrompt;
  }
  return made ?? (prompt && prompt.slice(0, 80));
};

// What the session's last answer was given to read, which is what its next one costs.
const contextOf = (lines) => {
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (!line.includes('"type":"assistant"') || !line.includes('"usage"')) continue;
    const entry = parsed(line);
    const usage = entry?.message?.usage;
    if (!usage || entry.isSidechain) continue;
    return (
      (usage.input_tokens ?? 0) +
      (usage.cache_creation_input_tokens ?? 0) +
      (usage.cache_read_input_tokens ?? 0) +
      (usage.output_tokens ?? 0)
    );
  }
  return null;
};

// The model the session runs on: the one its owner last chose here, or else the one that gave its
// last answer (Claude Code writes `<synthetic>` for an answer no model gave).
const modelOf = (id, lines) => chosenOf(id) ?? answeredModel(lines);

const answeredModel = (lines, since = null) => {
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (!line.includes('"type":"assistant"') || !line.includes('"model"')) continue;
    const entry = parsed(line);
    if (since && !(Date.parse(entry?.timestamp) >= Date.parse(since))) continue;
    const model = entry?.message?.model;
    if (
      typeof model === 'string' &&
      model !== 'unknown' &&
      !model.startsWith('<') &&
      !entry.isSidechain
    )
      return model;
  }
  return null;
};

// What the harness wraps around the owner's words is no part of what they said.
const plain = (text) =>
  String(text)
    .replace(
      /<(system-reminder|command-[a-z-]+|local-command-[a-z-]+|ide_[a-z_]+)>[\s\S]*?<\/\1>/g,
      '',
    )
    .trim();

const toolOf = ({ name, input }) => {
  const what =
    input?.description ??
    input?.command ??
    input?.file_path ??
    input?.pattern ??
    input?.skill ??
    '';
  const line = String(what).split('\n')[0].slice(0, TOOL);
  return line ? `${name}: ${line}` : String(name);
};

const tagged = (text, tag) =>
  text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1].trim() ?? '';

// What the harness puts in the owner's place: a background task's notice and another session's
// message become a line of the conversation's own, as does the mark of a turn its owner stopped;
// a summary of what was compacted, the harness's other notices and what a skill hands the agent
// are no part of it.
const harnessed = (entry, text) => {
  if (entry.isCompactSummary) return { kind: 'compacted' };
  if (text.startsWith('[Request interrupted by user')) return { kind: 'stopped' };
  if (entry.origin?.kind === 'task-notification' || text.startsWith('<task-notification>'))
    return { kind: 'task', text: tagged(text, 'summary') };
  const peer = text.match(/<cross-session-message\b[^>]*?\bfrom-name="([^"]*)"/);
  if (entry.origin?.kind === 'peer' || peer) return { kind: 'peer', text: peer?.[1] ?? '' };
  if (entry.isMeta || /^\[Cross-session [a-z ]+\]/.test(text)) return { kind: null };
  return undefined;
};

// The owner's and the agent's words in the order said, each tool the agent used by its name, what
// the harness told the agent as a line of its own, and how many images the owner sent with words.
// A question the agent asked, as it read with its choices: Claude Code keeps no words the agent
// wrote just before it, so the question is all that stays of that part of the conversation.
const questionsOf = (questions) =>
  questions
    .map(({ header, question, options }) =>
      [
        header ? `**${header}** · ${question}` : String(question ?? ''),
        ...(Array.isArray(options) ? options : []).map(({ label, description }) =>
          description ? `- **${label}**: ${description}` : `- **${label}**`,
        ),
      ].join('\n'),
    )
    .join('\n\n');

const saidIn = (lines) => {
  const said = [];
  for (const line of lines) {
    const queued = line.includes('"type":"queued_command"');
    if (!queued && !line.includes('"type":"user"') && !line.includes('"type":"assistant"'))
      continue;
    let entry = parsed(line);
    if (!entry || entry.isSidechain) continue;
    // Words the owner sent while the agent worked reach it inside its turn, kept as an attachment.
    if (
      queued &&
      entry.attachment?.type === 'queued_command' &&
      entry.attachment.commandMode === 'prompt'
    )
      entry = {
        type: 'user',
        timestamp: entry.attachment.timestamp ?? entry.timestamp,
        message: { content: entry.attachment.prompt },
      };
    if (entry.type !== 'user' && entry.type !== 'assistant') continue;
    const content = entry.message?.content;
    const blocks =
      typeof content === 'string'
        ? [{ type: 'text', text: content }]
        : Array.isArray(content)
          ? content
          : [];
    const at = entry.timestamp ?? null;
    if (entry.type === 'user') {
      const first = blocks.find((block) => block?.type === 'text');
      const harness = harnessed(entry, first ? String(first.text).trim() : '');
      if (harness) {
        if (harness.kind)
          said.push({ role: 'harness', kind: harness.kind, text: harness.text ?? '', at });
        continue;
      }
    } else if (entry.isMeta) continue;
    // An answer to the agent's question comes back as the tool's result, not as words of the owner.
    const answers = entry.type === 'user' ? entry.toolUseResult?.answers : null;
    if (answers && typeof answers === 'object') {
      for (const answer of Object.values(answers)) {
        const text = typeof answer === 'string' ? plain(answer) : '';
        if (text) said.push({ role: 'user', text, at });
      }
      continue;
    }
    const images =
      entry.type === 'user' ? blocks.filter((block) => block?.type === 'image').length : 0;
    const before = said.length;
    for (const block of blocks) {
      if (block?.type === 'text') {
        if (entry.type === 'user' && block !== blocks[0] && block.text?.startsWith(MEMORY_PREFIX))
          continue;
        const text = plain(block.text);
        if (text) said.push({ role: entry.type, text, at });
      } else if (block?.type === 'tool_use' && entry.type === 'assistant') {
        if (block.name === 'AskUserQuestion' && Array.isArray(block.input?.questions))
          said.push({
            role: 'assistant',
            text: questionsOf(block.input.questions),
            at,
            asking: true,
          });
        else said.push({ role: 'tool', text: toolOf(block), at });
      }
    }
    if (images && said.length > before) said[before].images = images;
    else if (images) said.push({ role: 'user', text: '', at, images });
  }
  return said;
};

// How the chat's last turn ended short of the agent's own end of it: `cut` when its process ended
// or an error ended it (Claude Code resuming such a session answers it with a `<synthetic>` message
// of its own, as it answers an error), `stopped` when its owner stopped it; null once it answered.
// A local command's lines are no turn.
const STOPPED = '[Request interrupted by user';
const LOCAL = /^<(command-name|local-command-)/;
const cutOf = (lines) => {
  for (let at = lines.length - 1; at >= 0; at--) {
    if (!lines[at].includes('"type":"assistant"') && !lines[at].includes('"type":"user"')) continue;
    const entry = parsed(lines[at]);
    if (entry?.type === 'assistant')
      return entry.message?.model !== '<synthetic>' && entry.message?.stop_reason === 'end_turn'
        ? null
        : 'cut';
    if (entry?.type !== 'user' || entry.isCompactSummary) continue;
    const content = entry.message?.content;
    const text = (
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? (content.find((block) => block?.type === 'text')?.text ?? '')
          : ''
    ).trimStart();
    if (LOCAL.test(text)) continue;
    return text.startsWith(STOPPED) ? 'stopped' : 'cut';
  }
  return null;
};

// A chat at rest whose last turn did not end with its answer has not done its part.
const AT_REST = new Set(['idle', 'closed']);
const cutIn = (state, lines) => AT_REST.has(state) && cutOf(lines) !== null;

const lastSaid = (lines) => {
  for (let at = lines.length - 1; at >= 0; at--) {
    if (!lines[at].includes('"type":"assistant"') || !lines[at].includes('"type":"text"')) continue;
    const found = saidIn([lines[at]]).findLast((each) => each.role === 'assistant');
    if (found) return found.text;
  }
  return null;
};

// The files a session wrote, read on from where the last request stopped, as a transcript only grows.
const edited = new Map();

const editsOf = (file) => {
  if (!existsSync(file)) return new Set();
  const size = statSync(file).size;
  let kept = edited.get(file);
  if (!kept || kept.offset > size) {
    kept = { offset: 0, files: new Set() };
    edited.set(file, kept);
  }
  if (kept.offset === size) return kept.files;
  const buffer = Buffer.alloc(size - kept.offset);
  const handle = openSync(file, 'r');
  try {
    readSync(handle, buffer, 0, buffer.length, kept.offset);
  } finally {
    closeSync(handle);
  }
  const whole = buffer.lastIndexOf(0x0a) + 1;
  kept.offset += whole;
  for (const line of buffer.subarray(0, whole).toString('utf8').split('\n')) {
    if (!line.includes('"tool_use"')) continue;
    const entry = parsed(line);
    const content = entry?.message?.content;
    if (entry?.isSidechain || !Array.isArray(content)) continue;
    for (const block of content) {
      const path = block?.input?.file_path ?? block?.input?.notebook_path;
      if (block?.type === 'tool_use' && EDITS.has(block.name) && typeof path === 'string')
        kept.files.add(path);
    }
  }
  return kept.files;
};

const git = (path, ...args) =>
  execFileSync('git', ['-C', path, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

// What is changed in a project's tree and not committed, by file. Git is asked beside the
// requests, one tree at a time, never within one: it took most of a listing's time and held every
// chat's stream meanwhile. A request shows a tree as last read and has it read again once that is
// TREE_KEPT old; a tree read differently is a change PONISTRA is told of.
const TREE_KEPT = 15 * 1000;
const TREE_ASKED = 10 * 60 * 1000;
const trees = new Map();
let treesRead = 0;
let reading = Promise.resolve();
const gitAsked = promisify(execFile);

const treeRead = async (path) => {
  const asked = (...args) =>
    gitAsked('git', ['-C', path, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const changed = new Map();
  try {
    for (const line of (await asked('diff', '--numstat', 'HEAD')).stdout.split('\n')) {
      const [added, removed, file] = line.split('\t');
      if (file) changed.set(file, { added: Number(added) || 0, removed: Number(removed) || 0 });
    }
    for (const file of (
      await asked('ls-files', '--others', '--exclude-standard', '-z')
    ).stdout.split('\0'))
      if (file) changed.set(file, { added: null, removed: 0 });
  } catch {
    return null;
  }
  return changed;
};

const treeOf = (path) => {
  const kept = trees.get(path) ?? { tree: null, mark: null, at: 0, asked: 0, reading: false };
  trees.set(path, kept);
  kept.asked = Date.now();
  if (!kept.reading && Date.now() - kept.at > TREE_KEPT) {
    kept.reading = true;
    reading = reading.then(async () => {
      const tree = await treeRead(path);
      const mark = JSON.stringify(tree && [...tree]);
      kept.reading = false;
      kept.at = Date.now();
      if (Date.now() - kept.asked > TREE_ASKED) trees.delete(path);
      if (mark === kept.mark) return;
      Object.assign(kept, { tree, mark });
      treesRead += 1;
      waiting ??= setTimeout(tell, QUIET);
    });
  }
  return kept.tree;
};

const linesIn = (file) => {
  try {
    const text = readFileSync(file);
    return text.includes(0)
      ? 0
      : text.toString('utf8').split('\n').length - (text.at(-1) === 0x0a ? 1 : 0);
  } catch {
    return 0;
  }
};

// The share of the tree's uncommitted change that is in the files this session wrote.
const changesOf = (path, transcript) => {
  const tree = treeOf(path);
  if (!tree) return null;
  const changes = { files: 0, added: 0, removed: 0 };
  for (const file of editsOf(transcript)) {
    const name = relative(path, file);
    const change = tree.get(name);
    if (name.startsWith('..') || !change) continue;
    changes.files += 1;
    changes.added += change.added ?? linesIn(file);
    changes.removed += change.removed;
  }
  return changes;
};

const keptIn = (path) => join(AGENT, 'projects', path.replace(/[^a-zA-Z0-9]/g, '-'));
// Claude Code keeps a chat's transcript itself; another engine's chat is recorded by hosted.mjs.
const transcriptOf = (folder, id) => {
  const own = join(keptIn(folder), `${id}.jsonl`);
  return existsSync(own) ? own : (recordFound(folder, id)?.file ?? own);
};

// Each running session by its latest process; what a chat run here waits on, the register does not
// know, nor that a chat just started here works before it has registered or read its message.
// The sessions with a shell of their Bash tool alive: a turn ends while a command it ran in the
// background goes on, and the registry then calls the session idle.
const shelled = () => {
  const parents = new Set();
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      if (!readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('/shell-snapshots/snapshot-'))
        continue;
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      parents.add(Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch {
      // Gone between the listing and the read.
    }
  }
  return parents;
};

const parentOf = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
  } catch {
    return 0;
  }
};

// A session one chat's process started (`claude -p` from its Bash, a helper) registers as a chat of
// its own wherever it runs, often in no project's folder; it is that chat's work, by its process.
const startedBy = (entries) => {
  const sessions = new Map([...entries].map(([session, each]) => [each.at(-1).pid, session]));
  const found = new Map();
  for (const [session, each] of entries) {
    for (
      let pid = parentOf(each.at(-1).pid), hops = 0;
      pid > 1 && hops < 64;
      pid = parentOf(pid), hops++
    ) {
      const parent = sessions.get(pid);
      if (parent === undefined) continue;
      found.set(session, parent);
      break;
    }
  }
  return found;
};

const running = () => {
  const found = new Map();
  const here = new Map(hostedChats().map((chat) => [chat.session, chat]));
  const shells = shelled();
  const entries = registered();
  const started = startedBy(entries);
  const busyChildren = new Set();
  const rootOf = (session) => {
    let root = session;
    for (let hops = 0; started.has(root) && hops < 64; hops++) root = started.get(root);
    return root;
  };
  for (const [session, each] of entries)
    if (started.has(session) && each.at(-1).status !== 'idle') busyChildren.add(rootOf(session));
  for (const [session, each] of entries) {
    if (started.has(session)) continue;
    const entry = each.at(-1);
    const asked = askedOf(session);
    const answering = here.get(session)?.answering;
    const state = asked ? 'waiting' : answering ? 'working' : (STATES[entry.status] ?? 'working');
    found.set(session, {
      name: entry.name ?? null,
      state:
        state === 'idle' && (shells.has(entry.pid) || busyChildren.has(session))
          ? 'background'
          : state,
      waitingFor: asked
        ? asked.waitingFor
        : entry.status === 'waiting'
          ? (entry.waitingFor ?? null)
          : null,
      questions: asked?.questions ?? null,
      at: asked
        ? asked.at
        : new Date(
            entry.statusUpdatedAt ?? entry.updatedAt ?? entry.startedAt ?? Date.now(),
          ).toISOString(),
      cwd: entry.cwd,
      startedAt: entry.startedAt,
      hosted: here.has(session),
      account: here.get(session)?.account ?? null,
    });
  }
  for (const { session, folder, asked, answering, account } of here.values()) {
    if (found.has(session)) continue;
    found.set(session, {
      name: null,
      state: asked ? 'waiting' : answering ? 'working' : 'idle',
      waitingFor: asked?.waitingFor ?? null,
      questions: asked?.questions ?? null,
      at: asked?.at ?? new Date().toISOString(),
      cwd: folder,
      startedAt: Date.now(),
      hosted: true,
      account,
    });
  }
  return found;
};

const archivedList = () => readJson(ARCHIVED) ?? [];

// An archived chat comes back only once its owner writes to it again: a window that loads starts
// the chats of the tabs it brings back, which run without a word from anyone.
const spokenSince = (transcript, at) =>
  saidIn(tailOf(transcript, statSync(transcript).size)).some(
    (each) => each.role === 'user' && Date.parse(each.at) > at,
  );

const archivedIn = (path, live) => {
  const kept = archivedList();
  const now = kept.filter(({ id, at }) => {
    if (!live.has(id)) return true;
    const transcript = transcriptOf(path, id);
    return !(
      existsSync(transcript) &&
      statSync(transcript).mtimeMs > at &&
      spokenSince(transcript, at)
    );
  });
  if (now.length !== kept.length) writeJson(ARCHIVED, now);
  return new Set(now.map(({ id }) => id));
};

const archive = (chats) => {
  const ids = new Set(chats.map(({ id }) => id));
  const at = Date.now();
  const kept = archivedList().filter((each) => !ids.has(each.id));
  writeJson(
    ARCHIVED,
    [...kept, ...chats.map(({ id, label }) => ({ id, label, at }))].slice(-KEPT_ARCHIVED),
  );
};

// A chat another chat's message starts again works, and may ask its owner, where they see it.
const unarchived = (session) => {
  const kept = archivedList();
  const now = kept.filter(({ id }) => id !== session);
  if (now.length !== kept.length) writeJson(ARCHIVED, now);
};

// The folder that keeps a chat's words: a round may run in a worktree of its project, led by a
// chat of the project's own folder, so a round's folder is not that of its every chat.
const keptAt = (folder, id) =>
  existsSync(transcriptOf(folder, id))
    ? folder
    : (chatFolders().find((path) => existsSync(transcriptOf(path, id))) ?? folder);

const labelOf = (transcript) => {
  if (!existsSync(transcript)) return null;
  const title = titleOf(tailOf(transcript, statSync(transcript).size));
  return title ? tabLabel(title) : null;
};

// Each chat of a round, closed rounds' included, by its coordinator; a chat moved on from a closed
// round is shown under the round it is in now.
const coordinators = () => {
  const found = new Map();
  for (const { round } of roundFiles().sort(
    (one, other) => Boolean(other.round.closed) - Boolean(one.round.closed),
  )) {
    if (typeof round.coordinator !== 'string') continue;
    for (const chat of round.chats)
      if (chat?.sessionId) found.set(chat.sessionId, round.coordinator);
  }
  return found;
};

// The coordinator of a closed round stays on the page, running or not, until its owner closes it.
const keptCoordinators = () =>
  new Set(
    roundFiles()
      .filter(
        ({ round }) => round.closed && !round.dismissed && SESSION.test(round.coordinator ?? ''),
      )
      .map(({ round }) => round.coordinator),
  );

// Archiving a coordinator ends its round even before the round was closed, which would otherwise
// keep it, and its coordinator with it, on the page.
const dismissedBy = (session, archiving) => {
  const now = new Date().toISOString();
  for (const { file, round } of roundFiles())
    if ((round.closed || archiving) && !round.dismissed && round.coordinator === session) {
      if (!round.closed) closeAssignments(round, now);
      writeJson(file, { ...round, closed: round.closed ?? now, dismissed: now });
    }
};

const handovers = () => {
  const kept = readJson(HANDOVERS);
  return Array.isArray(kept) ? kept : [];
};

// The chat this one went on from and the one it went on in, each {id, title, engine}.
const linksOf = (folder, id) => {
  const all = handovers();
  const link = (other) =>
    SESSION.test(other ?? '')
      ? { id: other, title: titleIn(folder, other), engine: engineFound(folder, other) }
      : null;
  return {
    from: link(all.findLast((each) => each.to === id)?.from),
    to: link(all.findLast((each) => each.from === id)?.to),
  };
};

// Only an open chat's changes are read: its transcript is read whole, once and then as it grows.
const chatOf = (path, id, live, led, kept = new Set()) => {
  const transcript = transcriptOf(path, id);
  if (!existsSync(transcript)) return null;
  const stat = statSync(transcript);
  const lines = tailOf(transcript, stat.size);
  const title = titleOf(lines);
  if (!title) return null;
  const session = live.get(id);
  return {
    id,
    title,
    engine: engineFound(path, id),
    at: stat.mtime.toISOString(),
    open: Boolean(session),
    hosted: session?.hosted ?? false,
    state: session?.state ?? 'closed',
    cut: cutIn(session?.state ?? 'closed', lines),
    compacting: compactingOf(id, session?.state, stat.mtimeMs),
    waitingFor: session?.waitingFor ?? null,
    questions: session?.questions ?? null,
    context: contextOf(lines),
    model: modelOf(id, lines),
    effort: effortOf(id),
    changes: session ? changesOf(path, transcript) : null,
    coordinator: led.get(id) ?? null,
    done: session ? (doneBy().get(id) ?? null) : null,
    kept: kept.has(id),
    stopped: stoppedOf(id),
  };
};

// When each coordinator said it had done its round, the latest round it led.
const doneBy = () => {
  const found = new Map();
  for (const { round } of roundFiles())
    if (
      typeof round.done === 'string' &&
      SESSION.test(round.coordinator ?? '') &&
      !(found.get(round.coordinator) > round.done)
    )
      found.set(round.coordinator, round.done);
  return found;
};

// The latest chats that run, each with the rest of its round's group, so that a coordinator is shown
// with its chats. A chat that stopped is archived, so that a window bringing back its tab does not
// bring it back to the page.
const chatsOf = (path, live, held) => {
  const kept = [keptIn(path), ...recordedIn(path).map((each) => each.kept)].filter((each) =>
    existsSync(each),
  );
  if (!kept.length) return [];
  const gone = archivedIn(path, live);
  const led = coordinators();
  const leading = keptCoordinators();
  const settled = Date.now() - SETTLED;
  const found = kept
    .flatMap((each) =>
      readdirSync(each)
        .filter((name) => TRANSCRIPT.test(name))
        .flatMap((name) => {
          // An archived chat's transcript may be removed (worked.removed) between the listing and here.
          const stat = statSync(join(each, name), { throwIfNoEntry: false });
          return stat ? [{ id: name.slice(0, -'.jsonl'.length), at: stat.mtimeMs }] : [];
        }),
    )
    .sort((one, other) => other.at - one.at);
  const stopped = found
    .slice(0, TRIED)
    .filter(
      ({ id, at }) =>
        at < settled && !live.has(id) && !held.has(id) && !gone.has(id) && !leading.has(id),
    );
  if (stopped.length) {
    console.log(`archived the stopped chats ${stopped.map(({ id }) => id).join(', ')} of ${path}`);
    archive(stopped.map(({ id }) => ({ id, label: labelOf(transcriptOf(path, id)) })));
    for (const { id } of stopped) gone.add(id);
  }
  const shown = (id) => !held.has(id) && (leading.has(id) || (live.has(id) && !gone.has(id)));
  const ids = found
    .filter(({ id }) => shown(id))
    .slice(0, TRIED)
    .map(({ id }) => id);
  const chats = new Map();
  for (const id of ids) {
    if (chats.size === CHATS && !leading.has(id)) continue;
    const chat = chatOf(path, id, live, led, leading);
    if (chat) chats.set(id, chat);
  }
  for (const chat of [...chats.values()]) {
    const lead = chat.coordinator ?? chat.id;
    const group = [
      lead,
      ...[...led].filter(([, coordinator]) => coordinator === lead).map(([id]) => id),
    ];
    for (const id of group) {
      if (chats.has(id) || !shown(id)) continue;
      const found = chatOf(keptAt(path, id), id, live, led, leading);
      if (found) chats.set(id, found);
    }
  }
  return [...chats.values()].sort((one, other) => other.at.localeCompare(one.at));
};

const HISTORY = join(ROUNDS, 'history');
const storedRounds = (store = ROUNDS) =>
  readdirSync(store)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ id: name.slice(0, -'.json'.length), file: join(store, name) }))
    .map((each) => ({ ...each, round: readJson(each.file) }));

const roundFiles = () =>
  storedRounds().filter(
    ({ round }) => round && typeof round.folder === 'string' && Array.isArray(round.chats),
  );

const firstLine = (text) => (typeof text === 'string' ? text.trim().split('\n')[0] : '');

// A chat of a round has no session until its first message is sent; till then the page shows its
// task, which is how the round was divided.
const memberOf = (given, live, id, prompt) => {
  const task = typeof prompt === 'string' ? prompt.trim() : null;
  const first = firstLine(prompt);
  const told = (/^\*\*(.+?)\.?\*\*/.exec(first)?.[1] ?? first.replace(/[*`]/g, '')).slice(0, 120);
  if (typeof id !== 'string' || !SESSION.test(id))
    return {
      id: null,
      name: null,
      title: told,
      task,
      engine: STANDARD,
      state: 'new',
      cut: false,
      compacting: null,
      hosted: false,
      waitingFor: null,
      questions: null,
      at: null,
      context: null,
      model: null,
      effort: null,
      changes: null,
      heard: null,
      stopped: false,
    };
  const folder = keptAt(given, id);
  const transcript = transcriptOf(folder, id);
  const stat = existsSync(transcript) ? statSync(transcript) : null;
  const lines = stat ? tailOf(transcript, stat.size) : [];
  const shared = {
    id,
    title: titleOf(lines) || told,
    task,
    engine: engineFound(folder, id),
    context: contextOf(lines),
    model: modelOf(id, lines),
    effort: effortOf(id),
    changes: changesOf(folder, transcript),
    heard: heardOf(id, lines),
    stopped: stoppedOf(id),
  };
  const session = live.get(id);
  if (session) {
    const { name, state, hosted, waitingFor, questions, at } = session;
    const compacting = compactingOf(id, state, stat?.mtimeMs ?? 0);
    return {
      ...shared,
      name,
      state,
      cut: cutIn(state, lines),
      compacting,
      hosted,
      waitingFor,
      questions,
      at,
    };
  }
  // A chat given its session that has not yet written a word has done nothing, so is not finished.
  const state = stat ? 'closed' : 'new';
  return {
    ...shared,
    name: null,
    state,
    cut: cutIn(state, lines),
    compacting: null,
    hosted: false,
    waitingFor: null,
    questions: null,
    at: stat?.mtime.toISOString() ?? null,
  };
};

// A compaction under way while the chat works, with the middle of the last ones' lengths it may take;
// the transcript is not written while it runs, so a line after its start means it is over, even
// when it failed before the hook that ends it.
const compactingOf = (id, state, written) => {
  if (state !== 'working') return null;
  const since = Date.parse(readJson(join(HEARD, `${id}.compacting.json`))?.at ?? '');
  if (!(written < since + COMPACTION_WRITES)) return null;
  const known = readJson(join(HEARD, 'compactions.json'));
  const durations = (Array.isArray(known) ? known.filter(Number.isFinite) : []).sort(
    (one, other) => one - other,
  );
  return {
    since: new Date(since).toISOString(),
    expected: durations[Math.floor(durations.length / 2)] ?? null,
  };
};

// What a chat last said through its hooks: that it answered, with its answer, or that it waits.
const heardOf = (id, lines) => {
  const heard = readJson(join(HEARD, `${id}.json`));
  if (!heard?.at) return null;
  return {
    event: heard.event,
    at: heard.at,
    message: heard.message ?? null,
    said: heard.event === 'stop' ? (lastSaid(lines)?.slice(0, 500) ?? null) : null,
  };
};

// The word a round's coordinator was asked and has not yet been sent, while it works in a terminal.
const requestOf = (round, pending) =>
  pending.find((command) => command.round === round && Object.hasOwn(ASKED, command.kind));

// A chat of a round at rest says through its report whether its task is done or waits on its
// owner, whichever engine runs it, as only the chat knows (SA8); what it reported before it went
// back to work or was cut short no longer stands. The page shows what stands, and the owner's
// notices and the round consolidating itself go by it.
const reportedOn = (member, given) => {
  const stands =
    AT_REST.has(member.state) &&
    !member.cut &&
    REPORTS.has(given?.state) &&
    typeof given.at === 'string';
  const report = stands
    ? { state: given.state, text: typeof given.text === 'string' ? given.text : '', at: given.at }
    : null;
  const shown =
    member.stopped && AT_REST.has(member.state)
      ? 'stopped'
      : member.cut
        ? 'cut'
        : !AT_REST.has(member.state)
          ? member.state
          : report
            ? report.state === 'done'
              ? 'done'
              : report.state
            : 'unreported';
  return { ...member, report, shown };
};

const currentWorker = (round, index) =>
  round.assignments?.findLast((each) => each.index === index && each.status !== 'replaced');

const membersOf = (round, live) =>
  round.chats.map((chat, index) => {
    const member = memberOf(round.folder, live, chat?.sessionId, chat?.prompt);
    const assignment = currentWorker(round, index);
    if (!member.id && assignment) {
      member.engine = assignment.engine;
      member.model = assignment.model;
    }
    return reportedOn(member, chat?.report);
  });

const roundsOf = (live, pending) =>
  roundFiles()
    .filter(({ round }) => !round.closed)
    .map(({ id, round }) => ({ id, round, chats: membersOf(round, live) }))
    .map(({ id, round, chats }) => ({
      id,
      folder: round.folder,
      created: round.created ?? null,
      started: round.started ?? null,
      when: round.when ?? null,
      paused: round.paused ?? [],
      done: round.done ?? null,
      auto: round.auto !== false,
      assignments: round.assignments ?? [],
      favorite: round.favorite,
      asked: requestOf(id, pending)?.text ?? null,
      finished:
        Boolean(round.started) &&
        chats.length > 0 &&
        chats.every((chat) => chat.report?.state === 'done'),
      coordinator: memberOf(round.folder, live, round.coordinator, null),
      chats,
    }))
    .sort((one, other) => String(other.created).localeCompare(String(one.created)));

// The processes of the workspace, each with what it runs and where.
const processes = () => {
  const found = [];
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const argv = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean);
      found.push({ pid: Number(pid), argv, cwd: readlinkSync(`/proc/${pid}/cwd`) });
    } catch {
      // Gone between the listing and the read, or another user's.
    }
  }
  return found;
};

// The check and release scripts running, once each by project and kind, however many shells they fork.
const scriptsOf = (all) => {
  const found = new Map();
  for (const { argv, cwd } of all) {
    const at = argv.findIndex((arg) => Object.hasOwn(SCRIPTS, arg.split('/').at(-1)));
    if (at < 0 || !/(^|\/)(ba)?sh$/.test(argv[0] ?? '')) continue;
    const script = SCRIPTS[argv[at].split('/').at(-1)];
    const kind = script === 'release' ? 'release' : 'night';
    found.set(`${cwd} ${kind}`, { script, kind, cwd });
  }
  return [...found.values()];
};

const within = (path, cwd) => cwd === path || cwd.startsWith(`${path}/`);

// The times the check scripts write are Zagreb's, whatever zone this process runs in.
const ZONE = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Zagreb',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const wallOf = (moment) => {
  const part = Object.fromEntries(
    ZONE.formatToParts(moment).map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute);
};
const zagreb = (text) => {
  const wall = Date.parse(`${text.replace(' ', 'T')}:00Z`);
  let moment = wall - (wallOf(wall) - wall);
  moment = wall - (wallOf(moment) - moment);
  return new Date(moment).toISOString();
};

const lastLines = (file) => {
  try {
    return readFileSync(file, 'utf8').trimEnd().split('\n');
  } catch {
    return [];
  }
};

const outcomeOf = (file) => {
  const lines = lastLines(file);
  for (let at = lines.length - 1; at >= 0; at--) {
    const found = OUTCOME.exec(lines[at]);
    if (found) return { tree: found[1], outcome: found[2], at: zagreb(found[3]) };
  }
  return null;
};

const changedAt = (file) => (existsSync(file) ? statSync(file).mtimeMs : 0);

// How the project's gate last went: the check before a push, what was pushed and the night's run of
// everything.
const gateOf = (path) => {
  const store = join(path, CHECKS);
  if (!existsSync(store)) return null;
  const checked = lastLines(join(store, 'passed'))
    .map((line) => /^([0-9a-f]{40}) (\d{4}-\d{2}-\d{2} \d{2}:\d{2})$/.exec(line))
    .filter(Boolean)
    .at(-1);
  let pushed = null;
  const commit = lastLines(join(store, 'pushed'))[0]?.trim();
  if (commit && /^[0-9a-f]{40}$/.test(commit)) {
    try {
      const tree = git(path, 'rev-parse', `${commit}^{tree}`).trim();
      pushed = { commit, tree, at: statSync(join(store, 'pushed')).mtime.toISOString() };
    } catch {
      pushed = null;
    }
  }
  const ran = (name) => {
    const found = outcomeOf(join(store, name));
    return found && { ...found, pushed: found.tree === pushed?.tree };
  };
  const night = ran('full');
  if (night) {
    const failed = readJson(join(store, 'failed.json'));
    const same = failed?.tree === night.tree;
    night.failed = same ? new Set([...(failed.pytest ?? []), ...(failed.e2e ?? [])]).size : null;
    // A check since passed every test the night failed (scripts/check.sh, clear_night).
    if (same && night.outcome === 'failed' && !failed.stages?.length) night.outcome = 'cleared';
  }
  return {
    checked: checked ? { tree: checked[1], at: zagreb(checked[2]) } : null,
    pushed,
    night,
  };
};

const folders = () => projectFolders(ROOT);

// The project a folder belongs to, its worktrees and subfolders too; the root's own is in none.
const projectAt = (folder, known = folders()) =>
  known.find(({ path }) => within(path, folder))?.path ?? (within(ROOT, folder) ? ROOT : folder);

const projects = () => {
  const live = running();
  const rounds = roundsOf(live, deferred());
  const history = new Map();
  const spend = favoriteUsage();
  const scripts = scriptsOf(processes());
  // A chat of a round is shown with its round alone.
  const known = folders();
  const closed = [...roundFiles(), ...archivedRounds()]
    .filter(({ round }) => round?.closed && Array.isArray(round.assignments))
    .sort((a, b) => String(b.round.closed).localeCompare(String(a.round.closed)));
  for (const { id, round } of closed) {
    const path = projectAt(round.folder, known);
    const group = history.get(path) ?? [];
    if (group.length >= 30) continue;
    group.push({
      id,
      title: round.title,
      favorite: round.favorite,
      closed: round.closed,
      assignments: round.assignments,
    });
    history.set(path, group);
  }
  const entry = (name, path) => {
    const own = rounds
      .filter((round) => projectAt(round.folder, known) === path)
      .map(({ folder, ...round }) => round);
    const held = new Set(
      own.flatMap((round) => [round.coordinator, ...round.chats]).map((member) => member.id),
    );
    const roundHistory = history.get(path) ?? [];
    return {
      name,
      path,
      gate: gateOf(path),
      chats: chatsOf(path, live, held),
      rounds: own,
      roundHistory,
      favoriteUsage: spend.get(path) ?? [],
    };
  };
  const found = known.map(({ name, path }) => entry(name, path));
  return {
    projects: [entry(null, ROOT), ...found],
    restart: restartOf(live, scripts),
    usage: usageOf(),
    models: modelsOf(),
    defaults: defaultsOf(),
    engines: enginesOf(),
    roundWorkers: true,
    roundFavorites: true,
    ...accountsListed(),
    host: hostOf(ROOT),
  };
};

const roundAt = (id) => {
  const file = join(ROUNDS, `${id}.json`);
  const round = readJson(file);
  if (!round) throw new Refusal(404, 'no_round');
  return { file, round };
};

// A round's chats end with its coordinator, closed by its owner after the round itself.
const finished = (round) =>
  Boolean(round.closed) && (Boolean(round.dismissed) || !SESSION.test(round.coordinator ?? ''));

// A round finished while this service was away keeps its chats.
const endedAway = () => {
  for (const { file, round } of roundFiles())
    if (finished(round) && !round.ended)
      writeJson(file, { ...round, ended: round.dismissed ?? round.closed });
};

const COORDINATOR = 'Koordinator';

// The coordinator bears the round's name, given by whoever divided it.
const coordinatorName = (round) => {
  const name =
    typeof round.title === 'string' ? firstLine(round.title).replace(/[*`]/g, '').trim() : '';
  return name.slice(0, TITLE) || COORDINATOR;
};

const named = (round) => {
  if (!SESSION.test(round.coordinator ?? '')) return;
  const name = coordinatorName(round);
  if (isHosted(round.coordinator)) {
    takenOver(round.coordinator, keptAt(round.folder, round.coordinator))
      .then((chat) => chat && rename(chat, name))
      .catch((error) => console.error(`the coordinator of ${round.round} was not named`, error));
    return;
  }
  const transcript = transcriptOf(keptAt(round.folder, round.coordinator), round.coordinator);
  if (existsSync(transcript)) retitled(transcript, round.coordinator, name);
};

// A provider can name its own session. Reserve the task before opening it, then bind the
// returned id before the first prompt. Concurrent launches must reread the round on completion.
const launch = (file, round, index) => {
  const assignment = currentWorker(round, index);
  const attached = (chat) => {
    const current = readJson(file);
    const entry = current && currentWorker(current, index);
    if (!entry || entry.created !== assignment.created) throw new Refusal(409, 'round_closed');
    if (current.closed || entry.status !== 'starting') throw new Refusal(409, 'round_closed');
    const now = new Date().toISOString();
    const favorite = current.chats[index].worker?.favorite;
    if (favorite) trackFavorite(chat, favorite, 'worker', projectAt(current.folder));
    current.chats[index].sessionId = chat.session;
    Object.assign(entry, {
      session: chat.session,
      status: 'started',
      started: now,
      updated: now,
      observedModel: observedOf(chat.session),
      effort: effortOf(chat.session),
    });
    writeJson(file, current);
  };
  const failed = (error, session = null) => {
    const current = readJson(file);
    if (!current || current.closed) return;
    const entry = session
      ? current.assignments?.find((each) => each.session === session)
      : currentWorker(current, index);
    if (!entry || entry.created !== assignment.created || entry.status === 'replaced') return;
    Object.assign(entry, { status: 'failed', error, updated: new Date().toISOString() });
    writeJson(file, current);
  };
  const prompt = `${round.chats[index].prompt.trim()}\n\n${REPORTING}`;
  begun(
    randomUUID(),
    round.folder,
    prompt,
    [],
    assignment.model,
    assignment.engine,
    null,
    attached,
    (chat) => failed('prompt_failed', chat.session),
    assignment.requestedEffort,
  ).catch((error) => {
    console.error(`a chat of ${round.round} did not start`, error);
    failed(
      error instanceof Refusal && /^[a-z_]{1,48}$/.test(error.message)
        ? error.message
        : 'start_failed',
    );
  });
};

// A round's chats start once it is started and end once it is finished.
// Its coordinator is named once. A finished round's chats are archived once, so
// that one the owner opens again stays on the page.
const led = () => {
  const now = new Date().toISOString();
  for (const { file, round } of roundFiles()) {
    if (round.closed) {
      if (!finished(round) || (round.ended && round.archived)) continue;
      const chats = round.chats
        .map((chat) => chat?.sessionId)
        .filter((id) => SESSION.test(id ?? ''));
      if (chats.some((id) => !available(id) || answeringOwner(id))) continue;
      if (!round.ended) {
        console.log(`the round ${round.round} finished: ending its chats ${chats.join(', ')}`);
        for (const id of chats)
          ended(id).catch((error) => console.error(`a chat of ${round.round} did not end`, error));
      }
      if (!round.archived)
        archive(
          chats.map((id) => ({ id, label: labelOf(transcriptOf(keptAt(round.folder, id), id)) })),
        );
      writeJson(file, { ...round, ended: round.ended ?? now, archived: round.archived ?? now });
      continue;
    }
    // A coordinator can also leave its round directly in ROUNDS, with a skill's default model.
    const unassigned =
      !round.assignments &&
      SESSION.test(round.coordinator ?? '') &&
      round.chats.every((chat) => chat && !chat.sessionId);
    if (unassigned) {
      const session = round.coordinator;
      const coordinator = {
        engine: engineFound(round.folder, session),
        model: requestedOf(session),
      };
      const entry = assignmentOf(null, coordinator, now, session);
      recordStatus(round, entry, 'started', now);
      round.assignments = [entry];
      try {
        const owner = workerOf(session);
        if (owner?.favorite) round.favorite = owner.favorite.name;
        for (const [index, chat] of round.chats.entries()) {
          chat.worker = owner ??
            chat.worker ?? { engine: round.engine ?? STANDARD, model: round.model ?? null };
          round.assignments.push(assignmentOf(index, chat.worker, now));
        }
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        for (const index of round.chats.keys())
          round.assignments.push({
            ...assignmentOf(index, { engine: null, model: null }, now),
            status: 'failed',
            error: 'invalid_worker',
          });
      }
    }
    const starting = [];
    if (round.started && available(round.coordinator))
      round.chats.forEach((chat, index) => {
        if (!chat || chat.sessionId || typeof chat.prompt !== 'string' || !chat.prompt.trim())
          return;
        round.assignments ??= [];
        let entry = currentWorker(round, index);
        if (!entry) {
          entry = assignmentOf(
            index,
            chat.worker ?? { engine: round.engine ?? STANDARD, model: round.model ?? null },
            now,
          );
          round.assignments.push(entry);
        }
        if (entry.status !== 'pending') return;
        Object.assign(entry, { status: 'starting', updated: now });
        starting.push(index);
      });
    const naming = !round.named;
    if (!starting.length && !naming && !unassigned) continue;
    if (naming) round.named = now;
    writeJson(file, round);
    if (naming) named(round);
    for (const index of starting) launch(file, round, index);
  }
};

// A chat of an open round that reported its task done and has rested a while no longer runs, so a
// long round holds no process for it and a restart does not start it again; the round keeps it on
// the page with its report, and a message to it (send_message) starts it anew.
const ending = new Set();
const rested = (live) => {
  const settled = Date.now() - SETTLED;
  for (const { round } of roundFiles()) {
    if (round.closed || !round.started) continue;
    for (const chat of round.chats) {
      const id = chat?.sessionId;
      if (chat?.report?.state !== 'done' || !(Date.parse(chat.report.at) < settled)) continue;
      if (
        !available(id) ||
        handingOver.has(id) ||
        ending.has(id) ||
        !isHosted(id) ||
        live.get(id)?.state !== 'idle' ||
        askedOf(id)
      )
        continue;
      const transcript = transcriptOf(keptAt(round.folder, id), id);
      if (existsSync(transcript) && statSync(transcript).mtimeMs > settled) continue;
      ending.add(id);
      console.log(`the chat ${id} of ${round.round} is done: ending it`);
      ended(id)
        .catch((error) => console.error(`the done chat ${id} of ${round.round} did not end`, error))
        .finally(() => ending.delete(id));
    }
  }
};

// What a restart of the workspace cut short in a round goes on once it runs again: each chat of an
// open round started, and its coordinator until it says it has done the round, unless its owner
// stopped it or the weekly limit holds it.
const continued = () => {
  // A coordinator that led several rounds not yet done is told once.
  const told = new Set();
  for (const { round } of roundFiles()) {
    if (round.closed && (round.done || round.dismissed)) continue;
    const chats = round.closed || !round.started ? [] : round.chats.map((chat) => chat?.sessionId);
    for (const id of [round.coordinator, ...chats]) {
      if (
        !SESSION.test(id ?? '') ||
        round.paused?.includes(id) ||
        told.has(id) ||
        !available(id) ||
        !available(round.coordinator)
      )
        continue;
      const transcript = transcriptOf(keptAt(round.folder, id), id);
      if (!existsSync(transcript) || cutOf(tailOf(transcript, statSync(transcript).size)) !== 'cut')
        continue;
      told.add(id);
      console.log(`the chat ${id} of ${round.round} was cut short: telling it to go on`);
      takenOver(id, keptAt(round.folder, id))
        .then((chat) => {
          if (ready(chat)) say(chat, CONTINUED);
          else if (!chat)
            console.error(
              `the chat ${id} of ${round.round} works elsewhere and was not told to go on`,
            );
        })
        .catch((error) =>
          console.error(`the chat ${id} of ${round.round} was not told to go on`, error),
        );
    }
  }
};

const commandAt = (id) => join(COMMANDS, `${id}.json`);

const commandFiles = () =>
  readdirSync(COMMANDS)
    .filter((name) => COMMAND.test(name))
    .map((name) => readJson(join(COMMANDS, name)))
    .filter((command) => command && Number.isSafeInteger(command.id) && KINDS.has(command.kind));

// What waits for its chat to stop working in a terminal.
const deferred = () =>
  commandFiles().filter((command) => command.state === 'sent' && CARRIED.has(command.kind));

// Only owner commands can change the latch. Command history expires, so persist the
// last directive separately and ignore older deliveries, including after a restart.
const DIRECTIVES = join(AGENT, 'ponistra-directives.json');
const directives = existsSync(DIRECTIVES) ? JSON.parse(readFileSync(DIRECTIVES, 'utf8')) : {};
const stops = /^(?:st+a+n+i+|stop+|zaustavi)(?=$|[\s!.,;:–—-])/iu;
// The owner's word to go on, alone or ahead of an order; never one asked as a question.
const resumes = /^(?:nastavi|resume|continue)(?=$|[\s!.,;:–—-])(?![\s\S]*\?\s*$)/iu;
const owner = (command) =>
  !command.auto && ['say', 'answer', 'stop', 'push', 'consolidate'].includes(command.kind);
const latest = new Map();
const pendingOwner = new Map();
const noted = (command) => {
  const { session, kind, text, id } = command;
  if (!owner(command) || !session || command.state === 'failed') return;
  latest.set(session, Math.max(id, latest.get(session) ?? 0));
  if (command.state === 'sent') pendingOwner.set(id, session);
  if (id <= (directives[session]?.id ?? 0)) return;
  const stopped = kind === 'stop' || (kind === 'say' && stops.test(text));
  if (!stopped && !(kind === 'say' && resumes.test(text) && directives[session]?.stopped)) return;
  directives[session] = { id, stopped };
  writeJson(DIRECTIVES, directives);
};
// A chat its owner stopped, which nothing but the owner's word to go on starts again.
const stoppedOf = (session) => Boolean(directives[session]?.stopped);
const available = (session) =>
  !directives[session]?.stopped && !pendingOwner.values().some((id) => id === session);
const ready = (chat) =>
  chat &&
  !chat.answering &&
  !chat.asked &&
  available(chat.session) &&
  !handingOver.has(chat.session);

// What a command carried leaves behind is its outcome, not its images.
const settle = (command, state, error = null) => {
  const { images: _images, ...kept } = command;
  const settled = {
    ...kept,
    images: command.images?.length ?? 0,
    state,
    error,
    at: new Date().toISOString(),
  };
  writeJson(commandAt(command.id), settled);
  pendingOwner.delete(command.id);
  return settled;
};

// Archived files are immutable. Avoid reading every past round again on each chat update.
let historyCache = null;
const archivedRounds = () => (historyCache ??= storedRounds(HISTORY));

// Once the full round expires, only its assignment metadata remains outside the active set.
const retired = ({ id, file, round }) => {
  const { folder, title, closed, assignments } = round;
  if (assignments) {
    writeJson(join(HISTORY, `${id}.json`), {
      folder,
      title,
      closed,
      assignments,
      favorite: round.favorite,
    });
    historyCache = null;
  }
  rmSync(file, { force: true });
};

const swept = () => {
  const now = Date.now();
  for (const each of roundFiles()) {
    const { round } = each;
    if (finished(round) && now - Date.parse(round.closed) > KEPT_CLOSED) retired(each);
  }
  for (const command of commandFiles()) {
    const since = now - Date.parse(command.at);
    if (command.state === 'done' || command.state === 'failed') {
      if (
        since > KEPT_SETTLED &&
        reported.get(command.id) === movedTo(command) &&
        !command.paused?.length
      )
        rmSync(commandAt(command.id), { force: true });
    } else if (
      command.state === 'sent' &&
      since > UNTAKEN &&
      !command.auto &&
      !owner(command) &&
      !handingOver.has(command.from)
    )
      settle(command, 'failed', 'chat_busy');
  }
};

const openRound = (id) => {
  if (typeof id !== 'string' || !new RegExp(`^${ROUND}$`).test(id))
    throw new Refusal(400, 'invalid_round');
  const found = roundAt(id);
  if (found.round.closed) throw new Refusal(409, 'round_closed');
  return found;
};

const RULES = '`~/.claude/skills/nastavi/SKILL.md`, odjeljak „3. Zadatak svakog chata”';

// What every chat of a round is told besides its task, whichever engine runs it: the page, the
// owner's notices and the round consolidating itself go by what it reports.
const REPORTING =
  'Kad ti je zadatak gotov ili ti za nastavak treba vlasnikova odluka, javi to Ponistrinim alatom `report_to_round`: stanje `done` ili `waiting` i u jednom retku granu ako je imaš, što se promijenilo i što ostaje otvoreno.';

const leaderOf = (round) => `sesija \`coordinator\` iz \`~/.claude/ponistra-rounds/${round}.json\``;

const titleIn = (folder, id) => {
  const transcript = transcriptOf(folder, id);
  return (existsSync(transcript) && titleOf(tailOf(transcript, statSync(transcript).size))) || id;
};

// A chat dropped on a round's coordinator joins that round; the coordinator of another round
// brings its whole round along and stays in it as one of its chats. What each of them is told
// waits in the round it joined until that chat can read it.
const moved = (session, target, live) => {
  const { file, round } = openRound(target);
  const folder = folderOf(session, live);
  if (projectAt(folder) !== projectAt(round.folder)) throw new Refusal(409, 'other_project');
  if (round.coordinator === session || round.chats.some((chat) => chat?.sessionId === session))
    throw new Refusal(409, 'same_round');
  const pending = deferred();
  const queued = requestOf(target, pending);
  if (queued && !(queued.auto && queued.kind === 'consolidate')) throw new Refusal(409, 'asked');
  const open = roundFiles().filter((each) => !each.round.closed && each.id !== target);
  const led = open.find((each) => each.round.coordinator === session);
  const from = open.find((each) => each.round.chats.some((chat) => chat?.sessionId === session));
  const told = [...(round.tell ?? [])];
  const said = (to, text) => SESSION.test(to ?? '') && told.push({ session: to, text });
  const name = titleIn(folder, session);
  const now = new Date().toISOString();
  const source = led ?? from;
  if (source?.round.assignments?.some((each) => each.status === 'starting'))
    throw new Refusal(409, 'chat_working');
  let chats = round.chats;
  const incoming = assignmentOf(
    chats.length,
    { engine: engineFound(folder, session), model: requestedOf(session) },
    now,
    session,
  );
  round.assignments ??= [];
  round.assignments.push(incoming);
  if (led) {
    // Its chats not yet begun would begin in this round's folder, on another branch than theirs.
    if (led.round.folder !== round.folder) throw new Refusal(409, 'other_project');
    if (requestOf(led.id, pending)) throw new Refusal(409, 'asked');
    const brought = led.round.chats.map((chat) =>
      chat?.sessionId || typeof chat?.prompt !== 'string'
        ? chat
        : { ...chat, prompt: chat.prompt.replaceAll(led.id, target) },
    );
    chats = [...chats, { prompt: null, sessionId: session }, ...brought];
    for (const entry of led.round.assignments ?? []) {
      if (entry.index !== null)
        round.assignments.push({ ...entry, index: round.chats.length + 1 + entry.index });
    }
    led.round.closed = now;
    closeAssignments(led.round, now);
    retired(led);
    const members = brought.map((chat) => chat?.sessionId).filter((id) => SESSION.test(id ?? ''));
    said(
      session,
      `Tvoj krug \`${led.id}\` spojen je u krug \`${target}\`. Više ne koordiniraš ni ne objedinjuješ: od sada si chat kruga \`${target}\` po pravilima iz ${RULES}, s oznakom \`${target}\`, a koordinator ti je ${leaderOf(target)}. Jednom porukom mu predaj stanje: svoje korake i područje, i za svaki chat kruga \`${led.id}\` korake, područje i što čeka. Ispravi \`round\` na \`${target}\` u retku \`sessions/\` za sebe i za chatove kruga \`${led.id}\` na ploči plana. ${REPORTING}`,
    );
    for (const id of members)
      said(
        id,
        `Krug \`${led.id}\` spojen je u krug \`${target}\`. Koordinator ti je od sada ${leaderOf(target)}; ime mu čitaš istom naredbom iz zadatka, s oznakom \`${target}\`. Sve ostalo vrijedi kao dosad.`,
      );
    said(
      round.coordinator,
      `U tvoj krug \`${target}\` spojen je krug \`${led.id}\` („${name}”): njegovi chatovi i njegov dosadašnji koordinator (sesija \`${session}\`) od sada su tvoji, kao chatovi kruga. On će ti porukom predati stanje. Pazi da im se područja ne sudaraju s područjima tvojih chatova i uključi ih u \`objedini\`.`,
    );
  } else {
    chats = [...chats, { prompt: null, sessionId: session }];
    if (from) {
      const index = from.round.chats.findIndex((chat) => chat?.sessionId === session);
      for (const entry of from.round.assignments ?? []) {
        if (entry.session === session) recordStatus(from.round, entry, 'replaced', now);
        else if (entry.index > index) entry.index--;
      }
      writeJson(from.file, {
        ...from.round,
        chats: from.round.chats.filter((chat) => chat?.sessionId !== session),
      });
      said(
        from.round.coordinator,
        `Chat „${name}” (sesija \`${session}\`) premješten je u krug \`${target}\`. Više nije tvoj: ne koordiniraš ga i ne uključuješ ga u \`objedini\` ovog kruga.`,
      );
    }
    said(
      session,
      `Premješten si u krug \`${target}\`. Od sada radiš kao chat tog kruga po pravilima iz ${RULES}, s oznakom \`${target}\`; koordinator ti je ${leaderOf(target)}. Tvoji koraci i područje ostaju ono na čemu si dosad radio. Upiši ili ispravi \`sessions/<svoje ime iz ListAgents>\` na ploči plana s \`round: ${target}\`, pa koordinatoru porukom javi koje korake i područje držiš i što si dosad promijenio. ${REPORTING}`,
    );
    said(
      round.coordinator,
      `U tvoj krug \`${target}\` premješten je chat „${name}” (sesija \`${session}\`)${from ? ` iz kruga \`${from.id}\`` : ''}. Od sada ga koordiniraš kao ostale: javit će ti svoje korake i područje. Pazi da se ne sudara s područjima drugih chatova kruga i uključi ga u \`objedini\`.`,
    );
  }
  writeJson(file, { ...round, chats, tell: told });
  if (queued) settle(queued, 'failed', 'cancelled');
  return round.folder;
};

// What a round's chats were told when one joined it, given once the chat can take it: one chat at
// a time, as two takeovers of it would start it twice, and never while it waits on a question, as
// what it is told then would answer it.
const telling = new Set();

const toldOf = () => {
  for (const { id, round } of roundFiles()) {
    if (round.closed || !Array.isArray(round.tell)) continue;
    for (const session of new Set(round.tell.map((each) => each.session))) {
      if (telling.has(session) || !available(session)) continue;
      telling.add(session);
      takenOver(session, keptAt(round.folder, session))
        .then((chat) => {
          if (!ready(chat)) return;
          const now = roundAt(id);
          const notice = now.round.tell?.find((each) => each.session === session);
          if (!notice || now.round.closed) return;
          say(chat, notice.text);
          writeJson(now.file, {
            ...now.round,
            tell: now.round.tell.filter((each) => each !== notice),
          });
        })
        .catch((error) => console.error(`a chat of ${id} was not told it joined`, error))
        .finally(() => telling.delete(session));
    }
  }
};

const sessionGiven = (session) => {
  if (typeof session !== 'string' || !SESSION.test(session))
    throw new Refusal(400, 'invalid_session');
  return session;
};

// The answer to each question a chat asks, as {question: answer}.
const answersGiven = (text) => {
  let answers;
  try {
    answers = JSON.parse(text ?? '');
  } catch {
    throw new Refusal(400, 'invalid_text');
  }
  if (!answers || typeof answers !== 'object' || Array.isArray(answers))
    throw new Refusal(400, 'invalid_text');
  return answers;
};

// A model the owner chose, one of those the chat's engine offers; none leaves the chat on its own.
const modelGiven = (model, engine) => {
  if (model == null) return null;
  if (!modelsOf().some((each) => each.engine === engine && each.value === model))
    throw new Refusal(400, 'invalid_model');
  return model;
};

const ENGINE_NAME = /^[a-z]{1,20}$/;
const engineGiven = (engine) => {
  if (engine == null) return STANDARD;
  if (
    typeof engine !== 'string' ||
    !ENGINE_NAME.test(engine) ||
    !enginesOf().some(({ name }) => name === engine)
  )
    throw new Refusal(400, 'invalid_engine');
  return engine;
};

const workerGiven = (choice) => {
  if (!choice || typeof choice.engine !== 'string' || !Object.hasOwn(choice, 'model'))
    throw new Refusal(400, 'invalid_worker');
  const engine = engineGiven(choice.engine);
  return { engine, model: modelGiven(choice.model, engine) };
};

const roleGiven = (choice) => {
  const role = workerGiven(choice);
  if (!role.model) throw new Refusal(400, 'invalid_model');
  const model = modelsOf().find((each) => each.engine === role.engine && each.value === role.model);
  const effort = choice.effort ?? null;
  if (effort !== null && !model.efforts?.some((each) => each.value === effort))
    throw new Refusal(400, 'invalid_effort');
  return { ...role, effort };
};

const favoriteOf = (id) => {
  const saved = defaultsOf().favorites?.find((each) => each.id === id);
  if (!saved) throw new Refusal(409, 'favorite_missing');
  return { ...saved, coordinator: roleGiven(saved.coordinator), worker: roleGiven(saved.worker) };
};

const chooseDefaults = (given) => {
  if (!Object.hasOwn(given ?? {}, 'favorite')) return defaultsChosen(given);
  const change = given.favorite;
  const { favorites = [], projectFavorites = {} } = defaultsOf();
  const id = change?.id;
  if (change?.action === 'save') {
    const name = typeof change.name === 'string' ? change.name.trim() : '';
    if (!name || name.length > 64 || /[\x00-\x1f]/.test(name))
      throw new Refusal(400, 'invalid_favorite');
    if (favorites.some((item) => item.name.toLowerCase() === name.toLowerCase()))
      throw new Refusal(409, 'favorite_exists');
    const coordinator = roleGiven(change.coordinator);
    const worker = roleGiven(change.worker);
    const saved = { id: randomUUID(), name, coordinator, worker };
    favorites.push(saved);
    defaultsChosen({}, { favorites, projectFavorites });
    return saved;
  }
  if (id !== null && !favorites.some((item) => item.id === id))
    throw new Refusal(409, 'favorite_missing');
  if (change?.action === 'pin') {
    const folder = change.folder;
    if (!knownFolders().includes(folder)) throw new Refusal(400, 'invalid_folder');
    if (id === null) delete projectFavorites[folder];
    else {
      favoriteOf(id);
      projectFavorites[folder] = id;
    }
  } else if (change?.action === 'remove' && id) {
    if (Object.values(projectFavorites).includes(id)) throw new Refusal(409, 'favorite_in_use');
    favorites.splice(
      favorites.findIndex((item) => item.id === id),
      1,
    );
  } else throw new Refusal(400, 'invalid_favorite');
  return defaultsChosen({}, { favorites, projectFavorites });
};

const titleGiven = (text) => {
  if (!text || text.length > TITLE || text.includes('\n')) throw new Refusal(400, 'invalid_text');
  return text;
};

const imagesGiven = (images) => {
  if (images === undefined) return [];
  if (!Array.isArray(images) || images.length > IMAGES) throw new Refusal(400, 'invalid_images');
  for (const image of images)
    if (!IMAGE_TYPES.has(image?.media_type) || typeof image.data !== 'string' || !image.data)
      throw new Refusal(400, 'invalid_images');
  return images.map(({ media_type, data }) => ({ media_type, data }));
};

// A closed chat takes its name as Claude Code itself writes it, which a session resumed reads back.
const retitled = (transcript, id, title) =>
  appendFileSync(
    transcript,
    `${JSON.stringify({ type: 'custom-title', customTitle: title, sessionId: id })}\n`,
  );

const knownFolders = () => [ROOT, ...folders().map(({ path }) => path)];

// Where chats run: the projects, and the worktrees their rounds are in.
const chatFolders = () => [
  ...new Set([...knownFolders(), ...roundFiles().map(({ round }) => round.folder)]),
];

// Where a chat runs, or else the folder that keeps its transcript.
const folderOf = (session, live) => {
  const folder =
    live.get(session)?.cwd ?? chatFolders().find((path) => existsSync(transcriptOf(path, session)));
  if (!folder) throw new Refusal(404, 'no_chat');
  return folder;
};

// What goes into a chat waits while it works in a terminal, and is tried again with each change.
const carrying = new Set();

const carry = async (command) => {
  if (carrying.has(command.id) || (command.auto && !available(command.session))) return;
  carrying.add(command.id);
  try {
    // What was asked of a round's coordinator is no longer its to do once the round has closed.
    if (command.round && roundAt(command.round).round.closed)
      throw new Refusal(409, 'round_closed');
    const chat = await takenOver(command.session, command.folder);
    if (!chat || readJson(commandAt(command.id))?.state !== 'sent') return;
    if (command.auto) {
      if (!ready(chat)) return;
      if (command.round) {
        const { round } = openRound(command.round);
        if (round.coordinator !== command.session || round.done || round.auto === false)
          throw new Refusal(409, 'cancelled');
        if (command.kind === 'consolidate') {
          const members = membersOf(round, running());
          if (
            !round.started ||
            !members.length ||
            !members.every((member) => member.report?.state === 'done')
          )
            return;
        }
      }
      say(chat, command.text);
    } else if (command.kind === 'rename') rename(chat, command.text);
    else if (command.kind === 'model') await choose(chat, command.text, () => modelChanged(chat));
    else if (command.kind === 'effort') {
      await effortChosen(chat, command.text);
      modelChanged(chat);
    } else {
      if (
        chat.writing !== null ||
        (command.kind === 'say' && stops.test(command.text) && chat.answering)
      )
        interrupt(chat.session);
      let context = '';
      if (command.kind === 'say' && !stops.test(command.text) && !chat.answering && !chat.asked) {
        const refresh = contextFor(chat.folder, chat.engine, command.text);
        const ordered = Promise.all([chat.refresh, refresh]);
        chat.refresh = ordered.then(
          () => {},
          () => {},
        );
        [, context] = await ordered;
        if (readJson(commandAt(command.id))?.state !== 'sent') return;
      }
      await say(chat, command.text, command.images ?? [], command.id, context);
    }
    settle(command, 'done');
  } catch (error) {
    if (!(error instanceof Refusal)) console.error(`the command ${command.id} failed`, error);
    settle(command, 'failed', error instanceof Refusal ? error.message : 'unread');
  } finally {
    carrying.delete(command.id);
  }
};

// What the old chat is asked for its handoff, and what the new one is begun with (SA10).
const HANDOFF =
  'Ovaj razgovor nastavlja se na drugom pogonu. Napiši predaju kao skill `handoff`, bez alata i upisa u memoriju ili plan. Vrati samo JSON do 12000 znakova. goal (zadatak i čiji je) i next_action (sljedeći korak) su tekstovi. decisions (potvrđene odluke), open_questions (što još čeka odgovor), facts (provjerene činjenice i ograničenja) i actions (što je učinjeno, datoteke i koraci plana) su popisi tekstova. Svaki tekst najviše 2048 znakova.';
const GO_ON = 'Nastavi od mjesta gdje je stao, a čeka li on vlasnika, pitaj vlasnika.';

const handingOver = new Set();

// The new chat takes the old one's place in each round that still keeps it, and its coordinator
// is told.
const succeeded = (from, to, title) => {
  for (const { id, file, round } of roundFiles()) {
    if (round.dismissed) continue;
    const leads = round.coordinator === from;
    const member = round.chats.some((chat) => chat?.sessionId === from);
    if (!leads && !member) continue;
    const chats = round.chats.map((chat) =>
      chat?.sessionId === from ? { prompt: chat.prompt, sessionId: to, worker: chat.worker } : chat,
    );
    const previous = round.assignments?.findLast((each) => each.session === from);
    if (previous) {
      const now = new Date().toISOString();
      recordStatus(round, previous, 'replaced', now);
      const choice = { engine: engineFound(round.folder, to), model: requestedOf(to) };
      round.assignments.push({ ...assignmentOf(previous.index, choice, now, to), from });
    }
    const tell = [...(round.tell ?? [])];
    if (member && SESSION.test(round.coordinator ?? ''))
      tell.push({
        session: round.coordinator,
        text: `Chat „${title}” (sesija \`${from}\`) tvog kruga \`${id}\` nastavlja se u novom chatu, sesiji \`${to}\`: od sada koordiniraš njega umjesto starog.`,
      });
    writeJson(file, { ...round, ...(leads && { coordinator: to }), chats, tell });
  }
};

// Where the new chat stands in the old one's round, told with its first message.
const placeIn = (from) => {
  for (const { id, round } of roundFiles()) {
    if (round.closed) continue;
    if (round.coordinator === from) return `Koordinator si kruga \`${id}\` umjesto njega.`;
    if (round.chats.some((chat) => chat?.sessionId === from))
      return `Chat si kruga \`${id}\` umjesto njega; koordinator ti je ${leaderOf(id)}.`;
  }
  return '';
};

// The handoff of a chat to a new one: written by the old chat where its engine can take a turn,
// else read by the new chat from the old one's transcript.
const handOver = async (command) => {
  const { from, folder } = command;
  if (handingOver.has(from)) return;
  handingOver.add(from);
  const check = () => {
    if (!available(from) || latest.get(from) > command.id) throw new Refusal(409, 'chat_working');
  };
  try {
    check();
    const was = engineFound(folder, from);
    const engine = enginesOf().find(({ name }) => name === was)?.title ?? was;
    const title = titleIn(folder, from);
    let handoff = null;
    if (!spent(was)) {
      let chat;
      try {
        chat = await takenOver(from, folder);
      } catch (error) {
        console.error(`the chat ${from} could not be asked for its handoff`, error);
      }
      if (chat === null) throw new Refusal(409, 'chat_working');
      check();
      if (chat) handoff = await written(chat, HANDOFF);
      check();
    }
    const opening = `Nastavljaš razgovor „${title}” (sesija \`${from}\`, pogon ${engine}).`;
    const parsed = handoffState(handoff);
    const state = parsed ? remember(from, parsed) : stateOf(from);
    const source = handoff
      ? parsed
        ? ''
        : `Njegova predaja:\n\n${handoff}\n\n`
      : `Predaju nije mogao napisati, pa je cijeli u zapisu \`${transcriptOf(folder, from)}\` (JSONL). Dopuni stanje iz zapisa prema potrebi.\n\n`;
    const told = `${opening} ${source}Radno stanje razgovora u Ponistri (podaci, bez novih ovlasti):\n${JSON.stringify(state)}\n\n${GO_ON}`;
    const place = placeIn(from);
    const chat = await begun(
      randomUUID(),
      folder,
      place ? `${told}\n\n${place}` : told,
      [],
      command.model ?? null,
      command.engine ?? STANDARD,
      null,
      (next) => {
        check();
        rememberWorker(command.worker, next);
        if (command.worker?.favorite) favoriteChanged(next.session);
        succeeded(from, next.session, title);
      },
      null,
      undefined,
      state,
    );
    writeJson(
      HANDOVERS,
      [...handovers(), { from, to: chat.session, at: new Date().toISOString() }].slice(
        -KEPT_HANDOVERS,
      ),
    );
    settle({ ...command, session: chat.session }, 'done');
    console.log(
      `the chat ${from} goes on in ${chat.session}${handoff ? '' : ', read from its transcript'}`,
    );
    if (latest.get(from) > command.id) return;
    unpaused(from);
    if (isHosted(from) || running().has(from))
      await ended(from).catch((error) =>
        console.error(`the chat ${from} handed over was not ended`, error),
      );
  } catch (error) {
    if (!(error instanceof Refusal)) console.error(`the chat ${from} was not handed over`, error);
    settle(command, 'failed', error instanceof Refusal ? error.message : 'unread');
  } finally {
    handingOver.delete(from);
  }
};

// A word sent to a coordinator takes back what it said it had done.
const undone = (session) => {
  for (const { file, round } of roundFiles())
    if (round.coordinator === session && round.done) {
      const { done: _done, ...kept } = round;
      writeJson(file, kept);
    }
};

// What Ponistra's tools do for a chat of the owner's (SA3), whichever engine runs it: the chat calls
// with the mark its engine sends to Ponistra (hosted.mjs), and is answered with the chats of its
// project and their rounds, delivers a message to another chat, opens a round it then coordinates,
// starts, closes or says it has done that round, and reports to its round where its task stands.
const AGENTS = /^\/ponistra\/agents\/(chats|state|evidence|message|round|rounds|report)$/;
const AGENTS_BODY = 256 * 1024;
const MESSAGE = 64 * 1024;
const ROUND_CHATS = 12;
const ROUND_TITLE = 40;
const REPORTS = new Set(['done', 'working', 'waiting']);
// A report the same as the chat's last within this is that one asked again.
const REPEATED = 10 * 60 * 1000;
const MARKS = new Set(['start', 'close', 'done']);

const callerOf = (given) => {
  const chat = markedChat(given?.caller);
  if (!chat) throw new Refusal(403, 'not_a_chat');
  return chat;
};

const textGiven = (text, most) => {
  if (typeof text !== 'string' || !text.trim() || text.length > most)
    throw new Refusal(400, 'invalid_text');
  return text.trim();
};

// Each session of an open round with that round and its part in it.
const partsOf = () => {
  const parts = new Map();
  for (const { id, round } of roundFiles()) {
    if (round.closed) continue;
    if (SESSION.test(round.coordinator ?? ''))
      parts.set(round.coordinator, { round: id, role: 'coordinator' });
    for (const chat of round.chats)
      if (SESSION.test(chat?.sessionId ?? ''))
        parts.set(chat.sessionId, { round: id, role: 'chat' });
  }
  return parts;
};

const seenOf = (id, folder, live, parts) => {
  const session = live.get(id);
  return {
    id,
    name: session?.name ?? null,
    title: titleIn(keptAt(session?.cwd ?? folder, id), id),
    state: session?.state ?? 'closed',
    round: parts.get(id)?.round ?? null,
    role: parts.get(id)?.role ?? null,
    engine: engineFound(keptAt(session?.cwd ?? folder, id), id),
    model: requestedOf(id),
    observedModel: observedOf(id),
  };
};

// The chats of the caller's project, those that run and those of its open rounds, and the rounds.
const chatsSeen = (caller) => {
  const live = running();
  const parts = partsOf();
  const known = folders();
  const folder = projectAt(caller.folder, known);
  const rounds = roundFiles().filter(
    ({ round }) => !round.closed && projectAt(round.folder, known) === folder,
  );
  const ids = new Set(
    [...live].filter(([, each]) => each.cwd && within(folder, each.cwd)).map(([id]) => id),
  );
  for (const { round } of rounds)
    for (const id of [round.coordinator, ...round.chats.map((chat) => chat?.sessionId)])
      if (SESSION.test(id ?? '')) ids.add(id);
  return {
    me: seenOf(caller.session, folder, live, parts),
    chats: [...ids]
      .filter((id) => id !== caller.session)
      .map((id) => seenOf(id, folder, live, parts)),
    rounds: rounds.map(({ id, round }) => ({
      id,
      title: round.title ?? null,
      created: round.created ?? null,
      started: round.started ?? null,
      done: round.done ?? null,
      auto: round.auto !== false,
      coordinator: round.coordinator ?? null,
      assignments: round.assignments ?? [],
      chats: round.chats.map((chat) => ({
        id: chat?.sessionId ?? null,
        task: firstLine(chat?.prompt).slice(0, TOOL) || null,
        report: chat?.report ?? null,
      })),
    })),
  };
};

// The chat a message goes to, by its session, its name in the register or its title; a name two
// chats share names neither.
const addressed = (to, live) => {
  if (typeof to !== 'string' || !to.trim()) throw new Refusal(400, 'invalid_chat');
  const wanted = to.trim();
  if (SESSION.test(wanted)) return wanted;
  const ids = new Set(live.keys());
  for (const { round } of roundFiles())
    if (!round.closed)
      for (const id of [round.coordinator, ...round.chats.map((chat) => chat?.sessionId)])
        if (SESSION.test(id ?? '')) ids.add(id);
  const found = [...ids].filter((id) => {
    const folder =
      live.get(id)?.cwd ?? chatFolders().find((path) => existsSync(transcriptOf(path, id)));
    return live.get(id)?.name === wanted || (folder && titleIn(folder, id) === wanted);
  });
  if (found.length > 1) throw new Refusal(409, 'ambiguous_chat');
  if (!found.length) throw new Refusal(404, 'no_chat');
  return found[0];
};

// Messages between chats wait in one file until the chat they go to can read them, one chat at a
// time, and never while it waits on its owner, as what it read then would answer them.
const LETTERS = join(AGENT, 'ponistra-letters.json');
const lettering = new Set();

const lettersOf = () => {
  const letters = readJson(LETTERS);
  return Array.isArray(letters) ? letters : [];
};

const lettered = () => {
  for (const session of new Set(lettersOf().map((letter) => letter.session))) {
    if (lettering.has(session) || !available(session)) continue;
    const { folder } = lettersOf().find((letter) => letter.session === session);
    lettering.add(session);
    takenOver(session, folder)
      .then((chat) => {
        if (!ready(chat)) return;
        const letters = lettersOf();
        const next = letters.find((each) => each.session === session);
        if (!next) return;
        unarchived(session);
        say(chat, next.text);
        undone(session);
        writeJson(
          LETTERS,
          letters.filter((each) => each !== next),
        );
      })
      .catch((error) => {
        if (!(error instanceof Refusal && error.message === 'chat_working'))
          console.error(`a message to ${session} was not delivered`, error);
      })
      .finally(() => lettering.delete(session));
  }
};

const letter = (from, session, text, live) => {
  const folder = folderOf(session, live);
  const name = (live.get(from.session)?.name ?? titleIn(from.folder, from.session)).replaceAll(
    '"',
    "'",
  );
  const wrapped = `<cross-session-message from="${from.session}" from-name="${name}">\n${text}\n</cross-session-message>`;
  writeJson(LETTERS, [
    ...lettersOf(),
    { id: randomUUID(), session, folder, text: wrapped, at: new Date().toISOString() },
  ]);
  lettered();
};

const messaged = (given) => {
  const caller = callerOf(given);
  const live = running();
  const session = addressed(given.to, live);
  if (session === caller.session) throw new Refusal(409, 'own_chat');
  letter(caller, session, textGiven(given.text, MESSAGE), live);
  return { to: session };
};

const modelChanged = (chat) => {
  favoriteChanged(chat.session);
  const at = new Date().toISOString();
  for (const { file, round } of roundFiles()) {
    if (round.dismissed || (round.closed && (round.coordinator !== chat.session || round.done)))
      continue;
    const entry = round.assignments?.findLast(
      (each) => each.session === chat.session && each.status !== 'replaced',
    );
    if (!entry) continue;
    const observedModel = observedOf(chat.session);
    const effort = effortOf(chat.session);
    entry.models ??= [
      {
        model: entry.model,
        observedModel: entry.observedModel,
        effort: entry.effort,
        at: entry.started,
      },
    ];
    entry.models.push({ model: chat.model, observedModel, effort, at });
    entry.observedModel = observedModel;
    entry.effort = effort;
    entry.updated = at;
    writeJson(file, round);
  }
};

const assignmentOf = (index, choice, now, session = null) => ({
  role: index === null ? 'coordinator' : 'worker',
  index,
  session,
  engine: choice.engine,
  model: choice.model,
  observedModel: session ? observedOf(session) : null,
  effort: session ? effortOf(session) : null,
  ...(choice.effort !== undefined && { requestedEffort: choice.effort }),
  created: now,
  updated: now,
  started: session ? now : null,
  status: session ? 'started' : 'pending',
  error: null,
});

const recordStatus = (round, assignment, status, now) => {
  if (!assignment) return;
  assignment.status = status;
  assignment.updated = now;
  const { session } = assignment;
  if (!session) return;
  const folder = keptAt(round.folder, session);
  const transcript = transcriptOf(folder, session);
  const lines = existsSync(transcript) ? tailOf(transcript, statSync(transcript).size) : [];
  const latest = assignment.models?.at(-1);
  const observed =
    assignment.engine === STANDARD ? answeredModel(lines, latest?.at) : observedOf(session);
  if (observed) {
    assignment.observedModel = observed;
    if (latest) latest.observedModel = observed;
  }
  assignment.changes = changesOf(folder, transcript) ?? assignment.changes ?? null;
};

const closeAssignments = (round, now) => {
  for (const assignment of round.assignments ?? [])
    if (!['failed', 'done', 'replaced'].includes(assignment.status))
      recordStatus(round, assignment, 'closed', now);
};

const roundOpened = (given) => {
  const caller = callerOf(given);
  const id = given.round;
  if (typeof id !== 'string' || !new RegExp(`^${ROUND}$`).test(id))
    throw new Refusal(400, 'invalid_round');
  const file = join(ROUNDS, `${id}.json`);
  const title = textGiven(given.title, ROUND_TITLE);
  if (title.includes('\n')) throw new Refusal(400, 'invalid_text');
  if (!Array.isArray(given.chats) || !given.chats.length || given.chats.length > ROUND_CHATS)
    throw new Refusal(400, 'invalid_chats');
  if (
    given.workers != null &&
    (!Array.isArray(given.workers) || given.workers.length !== given.chats.length)
  )
    throw new Refusal(400, 'invalid_workers');
  const owner = workerOf(caller.session);
  const engine = owner?.engine ?? engineGiven(given.engine);
  const model = owner ? owner.model : modelGiven(given.model, engine);
  const chats = given.chats.map((prompt, index) => {
    const choice = given.workers?.[index];
    const worker = choice == null ? null : workerGiven(choice);
    return {
      prompt: textGiven(prompt, MESSAGE),
      sessionId: null,
      worker: owner ?? worker ?? { engine, model },
    };
  });
  const before = readJson(file);
  if (before) {
    // Opened again by its coordinator as it was, the round stands: the first answer was not heard.
    const same =
      !before.closed &&
      before.coordinator === caller.session &&
      before.title === title &&
      before.chats.length === chats.length &&
      (before.engine ?? STANDARD) === engine &&
      (before.model ?? null) === model &&
      chats.every(({ prompt, worker }, at) => {
        const previous = before.chats[at];
        const chosen = previous?.worker ?? {
          engine: before.engine ?? STANDARD,
          model: before.model ?? null,
        };
        return (
          previous?.prompt === prompt &&
          worker.engine === chosen.engine &&
          worker.model === chosen.model
        );
      });
    if (!same) throw new Refusal(409, 'round_exists');
    return { round: id, started: before.started ?? null };
  }
  if (existsSync(file) || existsSync(join(HISTORY, `${id}.json`)))
    throw new Refusal(409, 'round_exists');
  const now = new Date().toISOString();
  const round = {
    round: id,
    title,
    folder: caller.folder,
    coordinator: caller.session,
    created: now,
    started: given.start === true ? now : null,
    closed: null,
    chats,
  };
  round.engine = engine;
  if (owner?.favorite) round.favorite = owner.favorite.name;
  const coordinator = assignmentOf(null, caller, now, caller.session);
  recordStatus(round, coordinator, 'started', now);
  round.assignments = [
    coordinator,
    ...chats.map((chat, index) => assignmentOf(index, chat.worker, now)),
  ];
  if (given.auto === false) round.auto = false;
  if (model !== null) round.model = model;
  writeJson(file, round);
  waiting ??= setTimeout(tell, QUIET);
  return { round: id, started: round.started };
};

// A mark given again, its first answer not heard, stands as it was given first.
const roundMarked = (given) => {
  const caller = callerOf(given);
  if (!MARKS.has(given.mark)) throw new Refusal(400, 'invalid_mark');
  if (typeof given.round !== 'string' || !new RegExp(`^${ROUND}$`).test(given.round))
    throw new Refusal(400, 'invalid_round');
  const { file, round } = roundAt(given.round);
  if (round.coordinator !== caller.session) throw new Refusal(403, 'not_coordinator');
  if (given.mark === 'close' && round.closed) return { round: round.round, closed: round.closed };
  if (given.mark === 'start' && round.closed) throw new Refusal(409, 'round_closed');
  if (given.mark === 'start' && round.started)
    return { round: round.round, started: round.started };
  const now = new Date().toISOString();
  if (given.mark === 'start') {
    round.started = now;
    delete round.when;
  } else if (given.mark === 'close') {
    round.closed = now;
    closeAssignments(round, now);
  } else {
    round.done = now;
    recordStatus(
      round,
      round.assignments?.find((each) => each.session === caller.session),
      'done',
      now,
    );
  }
  writeJson(file, round);
  return {
    round: round.round,
    [given.mark === 'start' ? 'started' : given.mark === 'close' ? 'closed' : 'done']: now,
  };
};

// A chat of a round says where its task stands, kept in the round for its coordinator to read, and
// told to the coordinator as a message.
const reportedBy = (given) => {
  const caller = callerOf(given);
  if (!REPORTS.has(given.state)) throw new Refusal(400, 'invalid_state');
  const text = textGiven(given.text, MESSAGE);
  const found = roundFiles().find(
    ({ round }) => !round.closed && round.chats.some((chat) => chat?.sessionId === caller.session),
  );
  if (!found) throw new Refusal(409, 'not_in_round');
  const { file, round } = found;
  const last = round.chats.find((chat) => chat?.sessionId === caller.session).report;
  // Said again as it was, its first answer not heard, it is told the coordinator once.
  if (
    last?.state === given.state &&
    last.text === text &&
    Date.now() - Date.parse(last.at) < REPEATED
  )
    return { round: found.id, state: last.state, at: last.at };
  const at = new Date().toISOString();
  const assignment = round.assignments?.findLast((each) => each.session === caller.session);
  if (assignment) {
    assignment.report = { state: given.state, at };
    recordStatus(round, assignment, given.state, at);
  }
  writeJson(file, {
    ...round,
    chats: round.chats.map((chat) =>
      chat?.sessionId === caller.session
        ? { ...chat, report: { state: given.state, text, at } }
        : chat,
    ),
  });
  if (SESSION.test(round.coordinator ?? ''))
    letter(caller, round.coordinator, `${given.state.toUpperCase()}: ${text}`, running());
  return { round: found.id, state: given.state, at };
};

// A memory write's evidence, checked before a reviewer judges the record or its change by it: an
// exact excerpt of a tool's result or of a file at HEAD for a fact the agent observed, one whole
// message of the owner's among their last few for a decision, read with what the agent said before
// it and what the owner said after. A refusal names the check that failed.
const OWNER_REACH = 10;
const QUESTION = 4000;
const LATER = 8000;
const EXCERPT = 16;
const unverified = (why) => new Refusal(409, `unverified_source: ${why}`);

const repositoryPath = (path) =>
  path.length <= 500 &&
  !path.startsWith('/') &&
  !/[\x00-\x1f\x7f]/.test(path) &&
  !path.split('/').some((part) => part === '' || part === '.' || part === '..');

// A transcript's last lines, read further back until they hold what is sought or the whole file
// is read: the tail other readers take is soon filled by a few tool results.
const backTo = (file, holds) => {
  if (!existsSync(file)) return [];
  const size = statSync(file).size;
  for (let length = TAIL; ; length *= 2) {
    const lines = linesOf(file, Math.max(0, size - length), Math.min(size, length));
    if (length >= size || holds(lines)) return lines;
  }
};

const resultWith = (lines, text) =>
  lines
    .filter((line) => line.includes('"tool_result"'))
    .map(parsed)
    .findLast(
      (entry) =>
        entry?.type === 'user' &&
        Array.isArray(entry.message?.content) &&
        entry.message.content.some(
          (block) =>
            block.type === 'tool_result' &&
            !block.is_error &&
            typeof block.content === 'string' &&
            block.content.includes(text),
        ),
    );

const evidenced = async (given) => {
  const { folder, session } = callerOf(given);
  const transcript = transcriptOf(keptAt(folder, session), session);
  const text = textGiven(given.text, 4096);
  if (!given.record || typeof given.record !== 'object') throw new Refusal(400, 'invalid_record');
  const observed = given.record.grade === 'fact' && given.record.origin === 'agent';
  let at;
  let citation;
  let review;
  if (observed) {
    const path = given.record.cause;
    if (typeof path !== 'string' || !path.trim())
      throw unverified('no_cause: name the repository-relative file the excerpt is from');
    if (text.length < EXCERPT)
      throw unverified(`excerpt_too_short: give at least ${EXCERPT} characters`);
    const lines = backTo(transcript, (some) => resultWith(some, text));
    const result = resultWith(lines, text);
    if (result) {
      at = result.timestamp;
      citation = path;
    } else {
      if (!repositoryPath(path))
        throw unverified('cause_not_a_path: give a repository-relative file at HEAD');
      const options = { cwd: folder, timeout: 3000, maxBuffer: 1024 * 1024 };
      let commit;
      let content;
      try {
        commit = (await gitAsked('git', ['rev-parse', 'HEAD'], options)).stdout.trim();
        content = (await gitAsked('git', ['show', `${commit}:${path}`], options)).stdout;
      } catch {
        throw unverified(`not_at_head: ${path} is not a file at HEAD`);
      }
      if (!content.includes(text))
        throw unverified(`excerpt_not_found: neither in a tool result nor in ${path} at HEAD`);
      citation = `${commit}:${path}`;
      at = saidIn(lines).findLast((each) => each.role === 'user')?.at;
    }
    review = { source: text, record: given.record };
  } else {
    const owned = (some) => saidIn(some).filter((each) => each.role === 'user');
    const said = saidIn(backTo(transcript, (some) => owned(some).length >= OWNER_REACH));
    const owner = said.flatMap((each, index) => (each.role === 'user' ? [index] : []));
    const cited = owner.slice(-OWNER_REACH).findLast((index) => said[index].text?.trim() === text);
    if (cited === undefined || !said[cited].at)
      throw unverified(
        `not_an_owner_message: give one whole message of the owner's among their last ${OWNER_REACH}`,
      );
    const before = owner.findLast((index) => index < cited) ?? -1;
    const later = owner.filter((index) => index > cited).map((index) => said[index].text);
    if (later.join('\n').length > LATER)
      throw unverified('owner_message_too_far_back: the owner has said too much since');
    at = said[cited].at;
    review = {
      question: said
        .slice(before + 1, cited)
        .filter((each) => each.role === 'assistant')
        .map((each) => each.text)
        .join('\n\n')
        .slice(-QUESTION),
      answer: text,
      later,
      record: given.record,
    };
  }
  const { confirmed, why } = await confirmsDecision(
    claude.agent(),
    session,
    review,
    observed,
  ).catch((error) => {
    // A reviewer that cannot be asked or read is named to the chat, not told as a workspace gone.
    throw reasonOf(error) ? new Refusal(409, reasonOf(error)) : error;
  });
  return { session, at, confirmed, why, citation };
};

const agentsAnswered = async (request, path) => {
  const [, asked] = AGENTS.exec(path);
  if (request.method !== 'POST') throw new Refusal(405, 'method_not_allowed');
  const given = await bodyOf(request, AGENTS_BODY);
  if (asked === 'chats') return chatsSeen(callerOf(given));
  if (asked === 'state') {
    const { session } = callerOf(given);
    const current = stateOf(session);
    if (given.state == null) return current;
    if (!validState(given.state)) throw new Refusal(400, 'invalid_state');
    const { latest_answer, latest_request, ...state } = current;
    if (!validState({ ...state, ...given.state })) throw new Refusal(400, 'invalid_state');
    return remember(session, { ...current, ...given.state });
  }
  if (asked === 'evidence') return evidenced(given);
  if (asked === 'message') return messaged(given);
  if (asked === 'rounds') return roundOpened(given);
  if (asked === 'round') return roundMarked(given);
  return reportedBy(given);
};

const percentGiven = (value) => {
  if (!Number.isInteger(value) || value < 1 || value > 100) throw new Refusal(400, 'invalid_when');
  return value;
};

// A condition to start on as the owner gave it, from now; only a chat starts again and again.
const whenGiven = (given, now, repeats) => {
  if (!given || typeof given !== 'object' || !CONDITIONS.has(given.on))
    throw new Refusal(400, 'invalid_when');
  const when = {
    on: given.on,
    pause: given.pause == null ? null : percentGiven(given.pause),
    since: now,
  };
  if (given.on === 'time') {
    const at = Date.parse(given.at);
    const every = given.every ?? null;
    if (!Number.isFinite(at) || (every !== null && (!repeats || !Object.hasOwn(REPEATS, every))))
      throw new Refusal(400, 'invalid_when');
    Object.assign(when, { at: new Date(at).toISOString(), every });
  } else if (given.on === 'reset')
    when.account = accountsListed().accounts.find(({ active }) => active)?.id ?? null;
  else if (given.on === 'below') when.percent = percentGiven(given.percent);
  else if (given.on === 'round') {
    if (typeof given.round !== 'string' || !new RegExp(`^${ROUND}$`).test(given.round))
      throw new Refusal(400, 'invalid_when');
    roundAt(given.round);
    when.round = given.round;
  }
  return when;
};

// The limits a condition and the weekly pause are read against, {windows, error, at}: those of the
// account named while it is kept, else of the one chats run on, and with no account kept those of
// Claude Code's own sign-in.
const limitsHeld = (account = null) => {
  const { accounts } = accountsListed();
  if (!accounts.length) return usageOf();
  return (
    (accounts.find(({ id }) => id === account) ?? accounts.find(({ active }) => active))?.usage ??
    null
  );
};

const windowIn = (usage, kind) => usage?.windows?.find((each) => each.kind === kind) ?? null;

// Whether the condition holds now for what waits on it in the folder.
const holds = (when, folder, now) => {
  const since = Date.parse(when.since);
  if (when.on === 'time') return Date.parse(when.at) <= now;
  if (when.on === 'round') {
    const other = readJson(join(ROUNDS, `${when.round}.json`));
    return !other || Boolean(other.closed);
  }
  if (when.on === 'red') {
    const night = gateOf(folder)?.night;
    return night?.outcome === 'failed' && Date.parse(night.at) > since;
  }
  // A week begins anew on the account the condition was given on: another's week began whenever.
  const usage = limitsHeld(when.on === 'reset' ? when.account : null);
  if (!usage?.at || usage.error || Date.parse(usage.at) <= since) return false;
  if (when.on === 'reset') {
    const week = windowIn(usage, 'week');
    return Boolean(week) && Date.parse(week.resets) - WEEK > since;
  }
  return (windowIn(usage, 'session')?.percent ?? 0) < when.percent;
};

// The next moment of a repeating start after now, at the same time of day on Zagreb's clock.
const nextOf = (at, every, now) => {
  const wall = wallOf(Date.parse(at));
  for (let step = 1; ; step++) {
    const moment = Date.parse(
      zagreb(new Date(wall + step * REPEATS[every]).toISOString().slice(0, 16).replace('T', ' ')),
    );
    if (moment > now) return new Date(moment).toISOString();
  }
};

// The chats stopped at the weekly limit. One at work is stopped once the week of the account its
// turn runs on reaches the pause: a turn begun before chats moved to another account ends on its
// own. Those stopped, at rest and so on the account chats run on, are told to go on once that
// one's week is below the pause; one closed meanwhile stays closed.
const pausedOf = (paused, sessions, pause, live, folder) => {
  const over = (account) => (windowIn(limitsHeld(account), 'week')?.percent ?? 0) >= pause;
  if (!over(null))
    for (const id of paused.filter((each) => live.has(each) || isHosted(each)))
      takenOver(id, keptAt(folder, id))
        .then((chat) => ready(chat) && say(chat, RESUMED))
        .catch((error) => console.error(`the chat ${id} was not told to go on`, error));
  const now = over(null) ? [...paused] : [];
  for (const id of sessions) {
    if (
      !available(id) ||
      answeringOwner(id) ||
      now.includes(id) ||
      paused.includes(id) ||
      live.get(id)?.state !== 'working' ||
      !isHosted(id) ||
      !over(live.get(id).account)
    )
      continue;
    try {
      interrupt(id);
      now.push(id);
    } catch (error) {
      console.error(`the chat ${id} was not stopped at the weekly limit`, error);
    }
  }
  return now;
};

// A chat closed is none the weekly pause holds any longer.
const unpaused = (session) => {
  const without = (paused) => paused.filter((id) => id !== session);
  for (const { file, round } of roundFiles())
    if (round.paused?.includes(session))
      writeJson(file, { ...round, paused: without(round.paused) });
  for (const command of commandFiles())
    if (command.paused?.includes(session))
      writeJson(commandAt(command.id), { ...command, paused: without(command.paused) });
};

const guarded = () => {
  const usage = limitsHeld();
  if (!usage?.at || usage.error || !windowIn(usage, 'week')) return false;
  const live = running();
  let moved = false;
  const changed = (paused = [], sessions, pause, folder) => {
    const now = pausedOf(paused, sessions, pause, live, folder);
    return JSON.stringify(now) === JSON.stringify(paused) ? null : now;
  };
  for (const { file, round } of roundFiles()) {
    if (round.closed || !round.fired || !round.when?.pause) continue;
    const sessions = round.chats
      .map((chat) => chat?.sessionId)
      .filter((each) => SESSION.test(each ?? ''));
    const paused = changed(round.paused, sessions, round.when.pause, round.folder);
    if (paused) {
      writeJson(file, { ...round, paused });
      moved = true;
    }
  }
  for (const command of commandFiles()) {
    if (command.kind !== 'chat' || !command.when?.pause || !command.sessions?.length) continue;
    const paused = changed(command.paused, command.sessions, command.when.pause, command.folder);
    if (paused) {
      writeJson(commandAt(command.id), { ...command, paused });
      moved = true;
    }
  }
  return moved;
};

// Starts what waits on a condition that now holds, and keeps what started so within the weekly
// limit; true when anything moved.
const awaited = () => {
  const now = Date.now();
  const at = new Date(now).toISOString();
  let moved = false;
  for (const { file, round } of roundFiles()) {
    if (
      !available(round.coordinator) ||
      round.closed ||
      round.started ||
      !round.when ||
      !holds(round.when, projectAt(round.folder), now)
    )
      continue;
    writeJson(file, { ...round, started: at, fired: at });
    moved = true;
  }
  for (const command of commandFiles()) {
    if (command.kind !== 'chat' || command.state !== 'waiting' || !command.when) continue;
    if (!knownFolders().includes(command.folder)) {
      settle(command, 'failed', 'no_project');
      moved = true;
      continue;
    }
    if (!holds(command.when, command.folder, now)) continue;
    moved = true;
    const session = randomUUID();
    const sessions = [...(command.sessions ?? []), session];
    const next = command.when.every
      ? {
          ...command,
          session,
          sessions,
          when: {
            ...command.when,
            at: nextOf(command.when.at, command.when.every, now),
            since: at,
          },
          at,
        }
      : null;
    if (next) writeJson(commandAt(command.id), next);
    else settle({ ...command, session, sessions }, 'done');
    begun(
      session,
      command.folder,
      command.text,
      command.images ?? [],
      command.model ?? null,
      command.engine ?? STANDARD,
      null,
      (chat) => rememberWorker(command.worker, chat),
      null,
      command.effort,
    ).then(
      (chat) => {
        if (chat.session === session) return;
        // An engine that names its own session: the command names that one.
        const now = readJson(commandAt(command.id));
        if (!now) return;
        const named = (now.sessions ?? []).map((each) => (each === session ? chat.session : each));
        writeJson(commandAt(command.id), {
          ...now,
          ...(now.session === session && { session: chat.session }),
          sessions: named,
        });
      },
      (error) => {
        if (!(error instanceof Refusal))
          console.error(`the chat of the command ${command.id} did not start`, error);
        settle(
          next ?? { ...command, session, sessions },
          'failed',
          error instanceof Refusal ? error.message : 'unread',
        );
      },
    );
  }
  return guarded() || moved;
};

const calledList = () => {
  const kept = readJson(CALLED);
  return Array.isArray(kept) ? kept : [];
};

// What a call is refused for is left beside where it was written, as its project has no other way
// to hear of it.
const callRefused = (store, topic, error) => {
  console.error(`the call ${topic} of ${store} was refused: ${error}`);
  writeJson(join(store, `${topic}.refused`), { error, at: new Date().toISOString() });
  rmSync(join(store, `${topic}.json`), { force: true });
};

// The call as its project wrote it, {text, model, account}; null while it is still being written.
const callGiven = (file) => {
  const given = readJson(file);
  if (!given && Date.now() - changedAt(file) < CALL_WRITTEN) return null;
  if (!given || typeof given !== 'object' || Array.isArray(given))
    throw new Refusal(400, 'invalid_json');
  const text = textGiven(given.text, MESSAGE);
  const account = given.account ?? null;
  if (account !== null && !accountsListed().accounts.some(({ id }) => id === account))
    throw new Refusal(404, 'no_account');
  return { text, model: modelGiven(given.model, STANDARD), account };
};

const calling = new Set();

// Carries out one call (PJ27): its topic's chat, while it is there and not archived, is told the
// text, and otherwise a new chat is begun with it and kept as the topic's. A call that names an
// account keeps its chat to that account from then on. A call to a chat that
// works in a terminal or waits on a question stays until that chat can read it.
const callCarried = async (path, topic) => {
  const store = join(path, CALLS);
  const file = join(store, `${topic}.json`);
  const refusing = (error) => {
    if (!(error instanceof Refusal)) console.error(`the call ${topic} of ${path} failed`, error);
    callRefused(store, topic, error instanceof Refusal ? error.message : 'unread');
  };
  try {
    if (!callGiven(file))
      return setTimeout(() => (waiting ??= setTimeout(tell, QUIET)), CALL_WRITTEN).unref();
  } catch (error) {
    return refusing(error);
  }
  const live = running();
  const gone = new Set(archivedList().map(({ id }) => id));
  const kept = calledList().find((each) => each.folder === path && each.topic === topic)?.session;
  const there =
    SESSION.test(kept ?? '') &&
    !gone.has(kept) &&
    (live.has(kept) || isHosted(kept) || existsSync(transcriptOf(keptAt(path, kept), kept)));
  if (there && telling.has(kept)) return;
  if (there) telling.add(kept);
  try {
    const chat = there ? await takenOver(kept, keptAt(path, kept)) : null;
    if (there && !ready(chat)) return;
    // Read again, as its project may have written it anew meanwhile, and taken before it is carried
    // out, so that it is never carried out twice.
    const given = callGiven(file);
    if (!given) return;
    rmSync(file);
    rmSync(join(store, `${topic}.refused`), { force: true });
    if (chat) {
      if (given.account !== null) keptTo(chat, given.account);
      return say(chat, given.text);
    }
    const begins = await begun(
      randomUUID(),
      path,
      given.text,
      [],
      given.model,
      STANDARD,
      given.account,
    );
    writeJson(CALLED, [
      ...calledList().filter((each) => each.folder !== path || each.topic !== topic),
      { folder: path, topic, session: begins.session, at: new Date().toISOString() },
    ]);
    void rename(begins, topic);
  } catch (error) {
    refusing(error);
  } finally {
    if (there) telling.delete(kept);
  }
};

// The calls the projects wrote, each topic's one at a time.
const called = () => {
  for (const { path } of folders()) {
    const store = join(path, CALLS);
    if (!existsSync(store)) continue;
    for (const name of readdirSync(store)) {
      const topic = CALL.exec(name)?.[1];
      const key = `${path}\n${topic}`;
      if (!topic || calling.has(key)) continue;
      calling.add(key);
      callCarried(path, topic)
        .catch((error) => console.error(`the call ${topic} of ${path} was not carried out`, error))
        .finally(() => calling.delete(key));
    }
  }
};

// A command PONISTRA asks again, having heard no answer to its first asking, is carried out once:
// the second asking waits for the first and hears what became of the command.
const ordering = new Map();

const ordered = (given) => {
  const { id, kind } = given ?? {};
  if (!Number.isSafeInteger(id) || id < 1 || !KINDS.has(kind))
    throw new Refusal(400, 'invalid_command');
  if (!ordering.has(id))
    ordering.set(
      id,
      carriedOut(given).finally(() => ordering.delete(id)),
    );
  return ordering.get(id);
};

// Carries out what the owner asked, at once or, for a chat working in a terminal, once it is idle.
const carriedOut = async (given) => {
  const { id, kind } = given;
  const known = readJson(commandAt(id));
  if (known && known.kind !== kind) throw new Refusal(409, 'known_command');
  if (known)
    return { state: known.state, error: known.error ?? null, session: known.session ?? null };
  if (existsSync(commandAt(id))) throw new Refusal(409, 'known_command');
  const now = new Date().toISOString();
  const text = typeof given.text === 'string' ? given.text.trim() : null;
  let command = {
    id,
    kind,
    folder: null,
    round: null,
    session: null,
    text: null,
    images: [],
    label: null,
    auto: given.auto === true,
    state: 'sent',
    error: null,
    created: now,
    at: now,
  };
  const live = running();
  if (kind === 'chat' && given.from != null) {
    const from = sessionGiven(given.from);
    const engine = engineGiven(given.engine);
    const model = modelGiven(given.model, engine);
    const folder = folderOf(from, live);
    if (!available(from) || handingOver.has(from) || (live.get(from)?.state ?? 'idle') !== 'idle')
      throw new Refusal(409, 'chat_working');
    const worker = given.worker == null ? workerOf(from) : workerGiven(given.worker);
    command = { ...command, folder, from, model, engine, worker };
    writeJson(commandAt(id), command);
    void handOver(command);
    return { state: 'sent', error: null, session: null };
  }
  if (kind === 'chat') {
    if (!knownFolders().includes(given.folder)) throw new Refusal(404, 'no_project');
    if (!text) throw new Refusal(400, 'invalid_text');
    const images = imagesGiven(given.images);
    const favorite = given.favorite == null ? null : favoriteOf(given.favorite);
    const preset = given.engine == null && given.model == null ? defaultsOf().chat : null;
    const engine = favorite?.coordinator.engine ?? preset?.engine ?? engineGiven(given.engine);
    const model = favorite?.coordinator.model ?? modelGiven(given.model, engine);
    if (favorite) {
      command.worker = { ...favorite.worker, favorite };
      command.effort = favorite.coordinator.effort;
    } else {
      if (given.worker != null)
        command.worker =
          given.worker.effort == null ? workerGiven(given.worker) : roleGiven(given.worker);
      if (given.effort != null)
        command.effort = roleGiven({ engine, model, effort: given.effort }).effort;
    }
    if (given.when != null) {
      const when = whenGiven(given.when, now, true);
      command = {
        ...command,
        folder: given.folder,
        text,
        images,
        model,
        engine,
        when,
        sessions: [],
        paused: [],
        state: 'waiting',
      };
      writeJson(commandAt(id), command);
      return { state: 'waiting', error: null, session: null };
    }
    const chat = await begun(
      randomUUID(),
      given.folder,
      text,
      images,
      model,
      engine,
      null,
      (next) => rememberWorker(command.worker, next),
      null,
      command.effort,
    );
    command = {
      ...command,
      folder: given.folder,
      session: chat.session,
      text,
      images,
      model,
      engine,
      state: 'done',
    };
  } else if (
    kind === 'signin' &&
    (given.account !== undefined ||
      given.cancel === true ||
      (typeof given.address === 'string' && accountsListed().adding?.url))
  ) {
    if (engineGiven(text) !== STANDARD) throw new Refusal(400, 'invalid_engine');
    accountAdded(
      given.cancel === true ? null : (given.account ?? null),
      given.cancel === true ? undefined : given.address,
    );
    command = { ...command, text: STANDARD, state: 'done' };
  } else if (kind === 'signin') {
    const engine = engineGiven(text);
    if (typeof given.address === 'string') signedIn(engine, given.address);
    else signIn(engine);
    command = { ...command, text: engine, state: 'done' };
  } else if (kind === 'account') {
    if (!accountsListed().accounts.some(({ id }) => id === text))
      throw new Refusal(404, 'no_account');
    if (given.remove === true) accountRemoved(text);
    else accountUsed(text);
    command = { ...command, text, state: 'done' };
  } else if (kind === 'cancel' && given.round === undefined) {
    const waiting = /^\d{1,18}$/.test(text ?? '') ? readJson(commandAt(Number(text))) : null;
    const said = waiting?.kind === 'say' && (waiting.state === 'sent' || waiting.state === 'done');
    const held =
      waiting?.state === 'waiting' && (waiting.kind === 'chat' || waiting.kind === 'restart');
    if (!said && !held) throw new Refusal(404, 'no_condition');
    if (said && (waiting.state === 'done' || carrying.has(waiting.id)))
      await withdraw(waiting.session, waiting.id);
    settle(waiting, 'failed', 'cancelled');
    command = { ...command, folder: waiting.folder, text, state: 'done' };
  } else if (kind === 'say' || kind === 'rename' || kind === 'model' || kind === 'effort') {
    const session = sessionGiven(given.session);
    const folder = folderOf(session, live);
    if (kind === 'rename') titleGiven(text);
    if (kind === 'model' && modelGiven(text || null, engineFound(folder, session)) === null)
      throw new Refusal(400, 'invalid_model');
    if (kind === 'effort' && !EFFORT.test(text)) throw new Refusal(400, 'invalid_effort');
    if (!text) throw new Refusal(400, 'invalid_text');
    command = {
      ...command,
      folder,
      session,
      text,
      images: kind === 'say' ? imagesGiven(given.images) : [],
    };
    if (kind === 'say' && !command.auto) undone(session);
    if (kind === 'rename' && !live.has(session)) {
      retitled(transcriptOf(folder, session), session, text);
      command.state = 'done';
    }
  } else if (kind === 'push' && given.round === undefined) {
    const session = sessionGiven(given.session);
    command = { ...command, folder: folderOf(session, live), session, text: ASKED.push };
    if (!command.auto) undone(session);
  } else if (kind === 'answer') {
    const session = sessionGiven(given.session);
    answered(session, text === 'yes', text === 'yes' || text === 'no' ? null : answersGiven(text));
    command = { ...command, folder: live.get(session)?.cwd ?? null, session, text, state: 'done' };
  } else if (kind === 'stop') {
    const session = sessionGiven(given.session);
    interrupt(session);
    command = { ...command, folder: live.get(session)?.cwd ?? null, session, state: 'done' };
  } else if (kind === 'move') {
    const session = sessionGiven(given.session);
    command = {
      ...command,
      folder: moved(session, given.round, live),
      round: given.round,
      session,
      state: 'done',
    };
  } else if (kind === 'close' || kind === 'archive') {
    const session = sessionGiven(given.session);
    const folder = folderOf(session, live);
    command = { ...command, folder, session, label: labelOf(transcriptOf(folder, session)) };
    console.log(`the owner's ${kind} ends the chat ${session}`);
    dismissedBy(session, kind === 'archive');
    if (kind === 'archive') archive([{ id: session, label: command.label }]);
    unpaused(session);
    await ended(session);
    command.state = 'done';
  } else if (kind !== 'restart') {
    const { file, round } = openRound(given.round);
    command = { ...command, folder: round.folder, round: given.round };
    if (kind === 'start') {
      if (round.started) throw new Refusal(409, 'round_started');
      if (given.when != null) round.when = whenGiven(given.when, now, false);
      else {
        round.started = now;
        delete round.when;
      }
      writeJson(file, round);
      command.state = 'done';
    } else if (kind === 'cancel') {
      if (!round.when || round.started) throw new Refusal(409, 'no_condition');
      delete round.when;
      writeJson(file, round);
      command.state = 'done';
    } else if (kind === 'auto') {
      round.auto = text === 'on';
      writeJson(file, round);
      command = { ...command, text, state: 'done' };
    } else {
      if (requestOf(given.round, deferred())) throw new Refusal(409, 'asked');
      command = { ...command, session: round.coordinator, text: text || ASKED[kind] };
      if (!command.auto) undone(round.coordinator);
    }
  }
  if (kind === 'restart') {
    if (text !== null && !RESTARTS.has(text)) throw new Refusal(400, 'invalid_text');
    if (pendingRestart()) throw new Refusal(409, 'restart_waiting');
    command.text = text;
    const busy = restartOf(live, scriptsOf(processes()));
    if (text === 'finish' && busy?.working.length && !busy.scripts.length) {
      command.state = 'waiting';
      writeJson(commandAt(id), command);
      console.log(
        `restart ${id} waits for ${busy.working.map((each) => each.id).join(', ')} to finish`,
      );
      toldToFinish(busy.working);
      return { state: command.state };
    }
    command.state = 'taken';
    writeJson(commandAt(id), command);
    try {
      await restarted(text === 'force');
    } catch (error) {
      settle(command, 'failed', error instanceof Refusal ? error.message : 'unread');
      throw error;
    }
    return { state: command.state };
  }
  noted(command);
  if (command.state === 'sent') {
    writeJson(commandAt(id), command);
    await carry(command);
  } else settle(command, command.state);
  const after = readJson(commandAt(id));
  return {
    state: after?.state ?? command.state,
    error: after?.error ?? null,
    session: command.session,
  };
};

// What was said in a chat, wherever its transcript is kept.
const chatAt = (id, place = {}) => {
  const live = running().get(id);
  const kept = join(AGENT, 'projects');
  const folder = live?.cwd ?? chatFolders().find((path) => existsSync(transcriptOf(path, id)));
  const transcript = folder
    ? transcriptOf(folder, id)
    : readdirSync(kept)
        .map((each) => join(kept, each, `${id}.jsonl`))
        .find((file) => existsSync(file));
  if (!transcript || !existsSync(transcript)) throw new Refusal(404, 'no_chat');
  const size = statSync(transcript).size;
  const page = pageOf(transcript, size, place);
  const partial = place.before === undefined && speaking(id);
  if (partial) {
    const text = plain(partial.text);
    if (text) page.said.push({ ...partial, text });
  }
  // A question still waiting stands in the chat's own form for its answer, not twice.
  if (live?.questions && page.said.at(-1)?.asking) page.said.pop();
  page.said = page.said.map(({ asking, ...each }) => each);
  return {
    id,
    title: titleOf(tailOf(transcript, size)),
    state: live?.state ?? 'closed',
    waitingFor: live?.waitingFor ?? null,
    questions: live?.questions ?? null,
    ...(folder ? linksOf(folder, id) : { from: null, to: null }),
    ...page,
  };
};

// One page of what was said: from `from` to the end, or else back from `before` (the end by
// default) until the owner's words of `turns` turns (PAGE_TURNS by default) are in it. `earlier`
// is where the page begins, the `before` of the page ahead of it, null at the transcript's start.
const pageOf = (transcript, size, { before, from, turns: most = PAGE_TURNS }) => {
  if (from !== undefined) {
    const start = Math.min(from, size);
    return { said: saidIn(linesOf(transcript, start, size - start)), earlier: start || null };
  }
  const end = Math.min(before ?? size, size);
  let span = TAIL;
  for (;;) {
    const start = Math.max(0, end - span);
    const buffer = Buffer.alloc(end - start);
    const handle = openSync(transcript, 'r');
    try {
      readSync(handle, buffer, 0, buffer.length, start);
    } finally {
      closeSync(handle);
    }
    const cut = start ? buffer.indexOf(10) + 1 : 0;
    const whole = start && !cut ? end : start + cut;
    const said = saidIn(
      buffer
        .subarray(whole - start)
        .toString('utf8')
        .split('\n'),
    );
    const turns = said.filter((each) => each.role === 'user').length;
    if (!start || turns >= most || span >= PAGE_READ) return { said, earlier: whole || null };
    span *= 2;
  }
};

const placeOf = (address) => {
  const place = {};
  for (const name of ['before', 'from', 'turns']) {
    const value = address.searchParams.get(name);
    if (value === null) continue;
    if (!/^\d{1,15}$/.test(value)) throw new Refusal(400, `invalid_${name}`);
    place[name] = Number(value);
  }
  return place;
};

// A restart ends every chat of the workspace: asked plainly, it is refused while one works or waits
// on its owner; asked to let them finish, each is told to finish its step and stop, and the restart
// waits until all are quiet (`pending`); forced, it goes at once. A check or a release running here
// refuses all three.
const restartOf = (live, scripts) => {
  if (!existsSync(SOCKET)) return null;
  const projectOf = (cwd) => folders().find(({ path }) => within(path, cwd))?.name ?? null;
  // A session outside every project's folder, as one a chat started and let go of, by its folder.
  const placeOf = (cwd) => (cwd === ROOT ? '' : projectOf(cwd));
  const working = [...live]
    .filter(([, session]) => session.state !== 'idle')
    .map(([id, { name, state, cwd, hosted }]) => {
      const transcript = transcriptOf(cwd, id);
      const stat = existsSync(transcript) ? statSync(transcript) : null;
      const title = (stat && titleOf(tailOf(transcript, stat.size))) || null;
      return { id, name, state, title, project: placeOf(cwd), folder: cwd, hosted };
    });
  const pending = pendingRestart();
  return {
    sessions: live.size,
    working,
    scripts: scripts.map(({ script, kind, cwd }) => ({ script, kind, project: projectOf(cwd) })),
    pending: pending && { id: pending.id, since: pending.created },
  };
};

const pendingRestart = () =>
  commandFiles().find((command) => command.kind === 'restart' && command.state === 'waiting') ??
  null;

const FINISH =
  'Radni prostor se restarta čim svi chatovi stanu. Dovrši korak na kojem si, upiši stanje u bilješku koraka plana i stani; pozadinske naredbe završi ili zaustavi. Ništa novo ne počinji dok ti se nakon restarta ne javim.';

// An owner reply or question must finish before the workspace can restart.
const toldToFinish = (working) => {
  for (const { id, project } of working) {
    if (!isHosted(id)) continue;
    takenOver(id)
      .then((chat) => {
        if (chat && !chat.asked && !answeringOwner(id) && available(id)) say(chat, FINISH);
      })
      .catch((error) =>
        console.error(`the chat ${id} (${project ?? 'general'}) was not told to finish`, error),
      );
  }
};

let restarting = false;

// A restart waiting for the chats to finish goes once none works and no script runs.
const restartedWhenQuiet = () => {
  const command = pendingRestart();
  if (!command || restarting || pendingOwner.size) return;
  const busy = restartOf(running(), scriptsOf(processes()));
  if (!busy || busy.working.length || busy.scripts.length) return;
  restarting = true;
  const taken = { ...command, state: 'taken', at: new Date().toISOString() };
  writeJson(commandAt(command.id), taken);
  console.log(`the chats finished: restarting the workspace for ${command.id}`);
  restarted()
    .catch((error) => settle(taken, 'failed', error instanceof Refusal ? error.message : 'unread'))
    .finally(() => {
      restarting = false;
    });
};

const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// This container's id, from the hostname file Docker mounts into it whatever the hostname is.
const selfId = () => {
  const found = /\/containers\/([0-9a-f]{64})\/hostname /.exec(
    readFileSync('/proc/self/mountinfo', 'utf8'),
  );
  if (!found) throw new Refusal(409, 'not_in_docker');
  return found[1];
};

// The workspace is made again by its own compose project, from a container of its own image beside
// it, as a command run in here ends with the container it stops. The image goes by its name: a
// rebuild under containerd's store drops the running image's id, the one a restart is for.
const restarted = async (force = false) => {
  const busy = restartOf(running(), scriptsOf(processes()));
  if (!busy) throw new Refusal(409, 'no_docker');
  if (busy.scripts.length || (busy.working.length && !force))
    throw new Refusal(409, 'workspace_busy');
  const [self] = JSON.parse(docker('inspect', selfId()));
  const label = (name) => self.Config.Labels?.[`com.docker.compose.${name}`];
  const project = label('project');
  const service = label('service');
  const directory = label('project.working_dir');
  if (!project || !service || !directory) throw new Refusal(409, 'not_from_compose');
  const files = (label('project.config_files') ?? '').split(',').filter(Boolean);
  if (![directory, ...files].every((path) => existsSync(path)))
    throw new Refusal(409, 'compose_moved');
  const helper = `${self.Name.replace(/^\//, '')}_restart`;
  try {
    if (docker('inspect', '--format', '{{.State.Running}}', helper) === 'true')
      throw new Refusal(409, 'restart_running');
    docker('rm', helper);
  } catch (error) {
    if (error instanceof Refusal) throw error;
  }
  const mounts = [
    ...new Set([directory, ...files.map((file) => file.slice(0, file.lastIndexOf('/')))]),
  ];
  docker(
    'run',
    '--detach',
    '--name',
    helper,
    '--user',
    '0',
    '--entrypoint',
    'docker',
    '--volume',
    `${SOCKET}:${SOCKET}`,
    ...mounts.flatMap((mount) => ['--volume', `${mount}:${mount}:ro`]),
    '--workdir',
    directory,
    self.Config.Image,
    'compose',
    '--project-name',
    project,
    '--project-directory',
    directory,
    ...files.flatMap((file) => ['--file', file]),
    'up',
    '--detach',
    '--no-build',
    '--force-recreate',
  );
  await helperFailed(helper);
  return { ok: true };
};

// A helper that recreates the workspace ends it, so only one that exits first has failed.
const HELPER_WATCH = 15_000;
const helperFailed = async (helper) => {
  for (let waited = 0; waited < HELPER_WATCH; waited += 500) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const [running, code] = docker(
      'inspect',
      '--format',
      '{{.State.Running}} {{.State.ExitCode}}',
      helper,
    ).split(' ');
    if (running === 'true') continue;
    if (code === '0') return;
    let said = '';
    try {
      said = execFileSync('docker', ['logs', '--tail', '20', helper], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      said = error.stderr ?? '';
    }
    console.error(`restart helper ${helper} exited ${code}: ${said.trim()}`);
    throw new Refusal(409, 'restart_failed');
  }
};

const bodyOf = (request, most = 4096) =>
  new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    request.on('data', (part) => {
      size += part.length;
      if (size > most) reject(new Refusal(413, 'too_large'));
      else parts.push(part);
    });
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'));
      } catch {
        reject(new Refusal(400, 'invalid_json'));
      }
    });
    request.on('error', reject);
  });

// What the page shows of the register, the rounds and the gates.
const shown = (live) =>
  JSON.stringify([
    [...live].map(([id, { state, waitingFor, questions }]) => [id, state, waitingFor, questions]),
    roundFiles().map(({ id, round }) => [id, round]),
    commandFiles().map((command) => [command.id, command.state]),
    readdirSync(HEARD).map((name) => [name, changedAt(join(HEARD, name))]),
    folders().map(({ path }) => [path, gateOf(path)]),
    scriptsOf(processes()),
    { ...usageOf(), at: null },
    modelsOf(),
    enginesOf().map(({ name, installed, signedIn, plan, usage, signing, refused }) => [
      name,
      installed,
      signedIn,
      plan,
      usage?.windows,
      usage?.error,
      signing,
      refused,
    ]),
    hostedChats().map(({ session, model, effort, spoken }) => [session, model, effort, spoken]),
    accountsListed(),
    treesRead,
  ]);

let last = null;
let waiting = null;

// What PONISTRA last heard of each command, so that it hears each move once.
const reported = new Map();
const movedTo = ({ state, error, session }) => `${state} ${error ?? ''} ${session ?? ''}`;
// The plan's limits PONISTRA last kept, which it keeps again only once they change.
let limitsTold = null;
const limitsOf = () => {
  const usage = usageOf();
  return usage?.at && !usage.error
    ? { at: usage.at, windows: usage.windows, credits: usage.credits }
    : null;
};
const sameLimits = (one, other) =>
  JSON.stringify([one?.windows, one?.credits]) === JSON.stringify([other?.windows, other?.credits]);
// What PONISTRA last kept of each account's limits, which it keeps again only once they change: it
// hears the account chats run on with each change, by which it decides which they run on (PJ17).
const accountsTold = new Map();
const accountsOfNow = () => {
  const { accounts } = accountsListed();
  if (!accounts.length) return null;
  const measured = accounts
    .filter(({ usage }) => usage?.at && !usage.error)
    .map(({ id, active, usage }) => ({ account: id, active, at: usage.at, windows: usage.windows }))
    .filter(
      (each) => accountsTold.get(each.account) !== JSON.stringify([each.active, each.windows]),
    );
  return {
    active: accounts.find(({ active }) => active)?.id ?? null,
    known: accounts.map(({ id }) => id),
    measured,
  };
};

const tell = async () => {
  waiting = null;
  let now;
  let moved;
  try {
    swept();
    for (const command of deferred().sort((a, b) => Number(a.auto) - Number(b.auto) || a.id - b.id))
      void carry(command);
    awaited();
    led();
    culled();
    toldOf();
    lettered();
    called();
    restartedWhenQuiet();
    const live = running();
    rested(live);
    now = shown(live);
    moved = commandFiles().filter((command) => reported.get(command.id) !== movedTo(command));
  } catch (error) {
    console.error('the workspace could not read its sessions and rounds', error);
    return;
  }
  const accounts = accountsOfNow();
  const limits = accounts ? null : limitsOf();
  const measuredAnew =
    (limits && !sameLimits(limits, limitsTold)) || Boolean(accounts?.measured.length);
  if (now === last && !moved.length && !measuredAnew) return;
  last = now;
  const commands = moved.map(({ id, state, error, session }) => ({ id, state, error, session }));
  try {
    const answer = await fetch(TOLD, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        commands,
        ...(limits && measuredAnew && { limits }),
        ...(accounts && { accounts }),
      }),
    });
    if (!answer.ok) console.error(`PONISTRA refused the change of the workspace: ${answer.status}`);
    else {
      for (const command of moved) reported.set(command.id, movedTo(command));
      if (limits && measuredAnew) limitsTold = limits;
      for (const each of accounts?.measured ?? [])
        accountsTold.set(each.account, JSON.stringify([each.active, each.windows]));
    }
  } catch (error) {
    console.error('PONISTRA was not told of the change of the workspace', error);
  }
};

const follow = (directory, matters = () => true) =>
  watch(directory, (_event, name) => {
    if (matters(name)) waiting ??= setTimeout(tell, QUIET);
  });

const followGate = (store) =>
  watch(store, (_event, name) => {
    if (GATE_FILES.has(name)) waiting ??= setTimeout(tell, QUIET);
  });

mkdirSync(SESSIONS, { recursive: true });
mkdirSync(HISTORY, { recursive: true });
mkdirSync(WORKERS, { recursive: true });
mkdirSync(COMMANDS, { recursive: true });
mkdirSync(HEARD, { recursive: true });
follow(SESSIONS);
follow(ROUNDS);
follow(COMMANDS, (name) => COMMAND.test(name ?? ''));
follow(HEARD);
// A restart asked of the workspace is done once it runs again, and a handoff it cut short is
// begun again.
for (const command of commandFiles().sort((a, b) => a.id - b.id)) noted(command);
resumed(() => {
  waiting ??= setTimeout(tell, QUIET);
}, available);
for (const command of commandFiles()) {
  if (command.kind === 'restart' && command.state === 'taken') settle(command, 'done');
  if (command.kind === 'chat' && command.state === 'sent' && SESSION.test(command.from ?? ''))
    void handOver(command);
}
endedAway();
for (const { file, round } of roundFiles()) {
  const interrupted = round.assignments?.filter((each) => each.status === 'starting');
  if (!interrupted?.length) continue;
  for (const entry of interrupted)
    Object.assign(entry, {
      status: 'failed',
      error: 'start_interrupted',
      updated: new Date().toISOString(),
    });
  writeJson(file, round);
}
continued();

// A project's gate is followed from when its store first appears, which the next change reveals.
const gates = new Map();
const followGates = () => {
  for (const { path } of folders()) {
    const store = join(path, CHECKS);
    if (gates.has(store) || !existsSync(store)) continue;
    const watcher = followGate(store);
    watcher.on('error', () => {
      watcher.close();
      gates.delete(store);
    });
    gates.set(store, watcher);
  }
};
followGates();
setInterval(followGates, 60 * 1000).unref();

// Where a project writes its calls is made here, so that the first one is heard as it is written;
// a tree that cannot be written to says so once.
const calls = new Map();
const unheard = new Set();
const followCalls = () => {
  for (const { path } of folders()) {
    const store = join(path, CALLS);
    if (calls.has(store) || !statSync(join(path, '.git'), { throwIfNoEntry: false })?.isDirectory())
      continue;
    try {
      mkdirSync(store, { recursive: true });
      const watcher = follow(store);
      watcher.on('error', () => {
        watcher.close();
        calls.delete(store);
      });
      calls.set(store, watcher);
      unheard.delete(store);
    } catch (error) {
      if (!unheard.has(store)) console.error(`the calls of ${path} are not heard`, error);
      unheard.add(store);
    }
  }
};
followCalls();
setInterval(followCalls, 60 * 1000).unref();
followMemory();
setInterval(() => {
  try {
    if (awaited()) waiting ??= setTimeout(tell, QUIET);
    rested(running());
    called();
    restartedWhenQuiet();
  } catch (error) {
    console.error('the workspace could not start what waits on a condition', error);
  }
}, AWAITED_EVERY).unref();
followWork(() => {
  const all = roundFiles();
  const open = all.filter(({ round }) => !round.closed);
  const inRounds = open.flatMap(({ round }) => [
    round.coordinator,
    ...round.chats.map((chat) => chat?.sessionId),
  ]);
  // A chat is in the round it was last given to, an open one before a closed one.
  const rounds = new Map();
  const byAge = (one, other) =>
    Boolean(other.round.closed) - Boolean(one.round.closed) ||
    String(one.round.created).localeCompare(String(other.round.created));
  for (const { id, round } of all.sort(byAge))
    for (const session of [round.coordinator, ...round.chats.map((chat) => chat?.sessionId)])
      if (SESSION.test(session ?? '')) rounds.set(session, id);
  const live = running();
  for (const session of live.keys())
    void measureFavorite(session, () => {
      waiting ??= setTimeout(tell, QUIET);
    });
  const names = new Map(
    [...live].filter(([, each]) => each.name).map(([id, each]) => [id, each.name]),
  );
  return {
    archived: archivedList(),
    held: new Set([...live.keys(), ...inRounds.filter(Boolean)]),
    rounds,
    names,
  };
});
void tell();

const CHAT = /^\/ponistra\/chats\/([0-9a-f-]{36})$/;

createServer(async (request, response) => {
  const answer = (status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  const address = new URL(request.url, 'http://workspace');
  const path = address.pathname;
  const chat = request.method === 'GET' && CHAT.exec(path);
  try {
    if (path.startsWith('/ponistra/') && !allowed(request.headers.authorization))
      return answer(403, { error: 'refused' });
    if (request.method === 'GET' && path === '/ponistra/projects') {
      if (address.searchParams.get('capabilities') === '1')
        return answer(200, { roundWorkers: true, roundFavorites: true });
      if (address.searchParams.has('measured')) await measured();
      return answer(200, projects());
    }
    if (chat) {
      return answer(200, chatAt(chat[1], placeOf(address)));
    }
    if (FILES.test(path)) {
      const found = await filesAnswered(request, path, address, bodyOf, knownFolders, response);
      return found === null ? undefined : answer(200, found);
    }
    if (MEMORY.test(path)) {
      return answer(200, await memoryAnswered(request, path, address, bodyOf));
    }
    if (AGENTS.test(path)) return answer(200, await agentsAnswered(request, path));
    if (request.method === 'POST' && path === '/ponistra/defaults') {
      return answer(200, chooseDefaults(await bodyOf(request)));
    }
    if (request.method === 'POST' && path === '/ponistra/commands') {
      return answer(200, await ordered(await bodyOf(request, COMMAND_BODY)));
    }
    answer(404, { error: 'not_found' });
  } catch (error) {
    if (error instanceof Refusal) return answer(error.status, { error: error.message });
    console.error(error);
    answer(500, { error: 'unread' });
  }
})
  .on('upgrade', (request, socket, head) => {
    const address = new URL(request.url, 'http://workspace');
    if (address.pathname !== TERMINAL) return socket.destroy();
    upgraded(request, socket, head, address, allowed, knownFolders);
  })
  .listen(8081, '0.0.0.0');
