// The time worked (VT1): the chats' transcripts read as they grow, and each stretch of work found
// in them told to PONISTRA, which keeps it with how far each transcript was read and counts the
// time by project, day and month. A stretch is a transcript's moments no two of which lie further
// apart than IDLE; PONISTRA joins the stretches of a project's chats into its blocks of work.
// A transcript is a folder's `<session>.jsonl` under `~/.claude/projects`, the folder named after
// the path the chat ran in; the project is the folder of the root it lies in, none for the root.
//
// Run by itself, it brings in what the workspace no longer holds (PONISTRA_ROOT, PONISTRA_PUBLIC_URL
// and PONISTRA_WORKSPACE_TOKEN set as for the workspace):
//   worked.mjs <folder>                    the transcripts of a copy of `~/.claude/projects`
//   worked.mjs clockify <env> <map> <day>  Clockify's entries before that day, on the projects
//                                          the map names (`{"project": "<Clockify project id>"}`),
//                                          with the key `CLOCKIFY_API_KEY` from the env file
// Either is added to what PONISTRA holds, never counted twice, and moves no mark of a transcript.
//
// An archived chat's transcript, with the folder of what it keeps beside it, is removed as many days
// after archiving as PONISTRA says (VT3), never while it runs or belongs to a round still open, and
// only once PONISTRA holds the time worked read from it to its last line.
//
// The same reading counts the tokens each answer took (PJ3), by hour, model and the round its chat
// was in, from the chat's own transcript and those of its agents (`<session>/subagents/agent-*.jsonl`,
// which count toward its tokens but not its time). Claude Code writes an answer as one line per
// block, each with the answer's whole usage, so an answer counts once by its id, the last counted
// one kept with the mark so that an answer split across two readings counts once too.
//
// It counts the shape of the spend as well (PJ14): how many answers of each hour read a context
// of each size, in buckets, the prompts the chat's owner gave in each hour, the context its first
// answer read, and the chat's session name, by which PONISTRA finds the steps of its plan the chat
// works on. Each project's commits on the line its tree follows are told as they come, by which
// the spend reads as what each commit cost.

import { execFileSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ENGINES } from './engines.mjs';

const KEPT = join(homedir(), '.claude', 'projects');
const IDLE = 15 * 60 * 1000;
const EVERY = 60 * 1000;
const CHUNK = 16 * 1024 * 1024;
// Half of what PONISTRA takes in one request.
const SENT = 50;
const TRANSCRIPT = /^([0-9a-f-]{36})\.jsonl$/;
const AGENT = /^agent-([0-9a-z]{1,27})\.jsonl$/;
const STAMP = Buffer.from('"timestamp"');
const TITLED = Buffer.from('-title"');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const STARTING = 60 * 60 * 1000;
// How many passes go by between asking PONISTRA again what it holds and what it removes.
const ASKED_EVERY = 10;
// The commits read from a project's line in one pass, the oldest first.
const COMMITS = 1000;
// A context's bucket: one for each quarter of a doubling from 1024 tokens up (`worked.BUCKETS`).
const BUCKETS = 64;
const CLOCKIFY = 'https://api.clockify.me/api/v1';
const ENTRIES = 1000;

const namespaceOf = (path) => path.replace(/[^a-zA-Z0-9]/g, '-');
const settled = () => new Promise((resolve) => setImmediate(resolve));

const projectsOf = (root) => {
  const own = namespaceOf(root);
  const names = readdirSync(root, { withFileTypes: true })
    .filter((each) => each.isDirectory())
    .map((each) => [each.name, namespaceOf(each.name)]);
  return (namespace) => {
    if (!namespace.startsWith(`${own}-`)) return '';
    const rest = namespace.slice(own.length + 1);
    const found = names.filter(([, kept]) => rest === kept || rest.startsWith(`${kept}-`));
    if (found.length)
      return found.reduce((one, other) => (other[1].length > one[1].length ? other : one))[0];
    // A folder gone since keeps the name its chats ran under, up to the first dash.
    return rest.split('-').find(Boolean) ?? '';
  };
};

const parsedOf = (line) => {
  try {
    return JSON.parse(line.toString('utf8'));
  } catch {
    return null;
  }
};

const momentOf = (entry) => {
  if (typeof entry?.timestamp !== 'string') return null;
  const moment = Date.parse(entry.timestamp);
  return Number.isNaN(moment) ? null : moment;
};

export const bucketOf = (context) =>
  context < 1024 ? 0 : Math.min(BUCKETS - 1, 1 + Math.floor(4 * Math.log2(context / 1024)));

// A prompt the chat's owner typed, not a tool's result, a notice or the summary of a compaction.
const prompted = (entry) =>
  entry.type === 'user' &&
  entry.origin?.kind === 'human' &&
  !entry.isMeta &&
  !entry.isCompactSummary &&
  !(
    Array.isArray(entry.message?.content) &&
    entry.message.content.some((block) => block?.type === 'tool_result')
  );

// What one reading of a transcript found: its moments, the tokens of each answer by hour and
// model with the contexts they read, the owner's prompts by hour, the context of the first answer
// when read from the start (`opening`), the id of the last answer counted and the chat's title,
// the one its owner gave first.
const finding = (last, start) => {
  const moments = [];
  const spent = new Map();
  const prompts = new Map();
  const found = { last, custom: null, made: null, opening: null };
  const take = (entry) => {
    const moment = momentOf(entry);
    if (moment !== null) moments.push(moment);
    if (entry.type === 'custom-title' && entry.customTitle)
      found.custom = String(entry.customTitle);
    if (entry.type === 'ai-title' && entry.aiTitle) found.made = String(entry.aiTitle);
    if (moment !== null && prompted(entry)) {
      const hour = Math.floor(moment / HOUR) * HOUR;
      prompts.set(hour, (prompts.get(hour) ?? 0) + 1);
    }
    const { id, model, usage } = entry.message ?? {};
    if (entry.type !== 'assistant' || !usage || typeof id !== 'string' || id === found.last) return;
    found.last = id;
    if (moment === null || typeof model !== 'string' || model.startsWith('<')) return;
    const hour = Math.floor(moment / HOUR) * HOUR;
    const key = `${hour} ${model}`;
    const each = spent.get(key) ?? {
      hour,
      model,
      turns: 0,
      input: 0,
      output: 0,
      cache_read: 0,
      cache_write: 0,
      contexts: {},
    };
    const input = usage.input_tokens ?? 0;
    const read = usage.cache_read_input_tokens ?? 0;
    const written = usage.cache_creation_input_tokens ?? 0;
    each.turns += 1;
    each.input += input;
    each.output += usage.output_tokens ?? 0;
    each.cache_read += read;
    each.cache_write += written;
    const bucket = bucketOf(input + read + written);
    each.contexts[bucket] = (each.contexts[bucket] ?? 0) + 1;
    if (start && found.opening === null) found.opening = input + read + written;
    spent.set(key, each);
  };
  const result = () => ({
    moments,
    spent: [...spent.values()],
    prompts: [...prompts.entries()],
    opening: found.opening,
    last: found.last,
    title: (found.custom ?? found.made)?.slice(0, 200) ?? null,
  });
  return { take, result };
};

export const stretchesOf = (moments) => {
  const stretches = [];
  for (const moment of moments.sort((one, other) => one - other)) {
    const last = stretches.at(-1);
    if (last && moment - last[1] <= IDLE) last[1] = moment;
    else stretches.push([moment, moment]);
  }
  return stretches;
};

// What the whole lines from a place in a transcript hold, and where the last of them ends; `last`
// is the answer counted last before that place.
export const readFrom = async (file, from, size, last = null, reading = null) => {
  const { take, result } = reading ?? finding(last, from === 0);
  const descriptor = openSync(file, 'r');
  let at = from;
  let read = from;
  let carried = Buffer.alloc(0);
  try {
    while (at < size) {
      const chunk = Buffer.allocUnsafe(Math.min(CHUNK, size - at));
      const got = readSync(descriptor, chunk, 0, chunk.length, at);
      if (!got) break;
      at += got;
      const buffer = carried.length
        ? Buffer.concat([carried, chunk.subarray(0, got)])
        : chunk.subarray(0, got);
      let start = 0;
      for (let end = buffer.indexOf(10, start); end !== -1; end = buffer.indexOf(10, start)) {
        const line = buffer.subarray(start, end);
        if (
          reading ? line.includes('"token_count"') : line.includes(STAMP) || line.includes(TITLED)
        ) {
          const entry = parsedOf(line);
          if (entry) take(entry);
        }
        start = end + 1;
      }
      read = at - (buffer.length - start);
      carried = Buffer.from(buffer.subarray(start));
      await settled();
    }
  } finally {
    closeSync(descriptor);
  }
  return { read, ...result() };
};

// The commits of each project's line since the latest PONISTRA holds of it (`since`, by project,
// in milliseconds), each with its moment and subject; a folder that is not a tree's top has none.
export const commitsOf = (root, since = {}) => {
  const found = [];
  for (const folder of readdirSync(root, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const path = join(root, folder.name);
    let listed;
    try {
      if (
        execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim() !== path
      )
        continue;
      const after = since[folder.name];
      listed = execFileSync(
        'git',
        [
          '-C',
          path,
          'log',
          '--first-parent',
          `--max-count=${COMMITS}`,
          '--format=%H%x09%ct%x09%s',
          ...(after ? [`--since=@${Math.floor(after / 1000) + 1}`] : []),
          'HEAD',
        ],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
      );
    } catch {
      continue;
    }
    for (const line of listed.split('\n').reverse()) {
      const [hash, at, ...subject] = line.split('\t');
      if (!/^[0-9a-f]{40}$/.test(hash ?? '')) continue;
      found.push({
        project: folder.name,
        hash,
        at: Number(at) * 1000,
        subject: subject.join('\t').slice(0, 200),
      });
    }
  }
  return found;
};

const told = async (method, payload) => {
  const answer = await fetch(new URL('/api/workspace/worked', process.env.PONISTRA_PUBLIC_URL), {
    method,
    headers: {
      authorization: `Bearer ${process.env.PONISTRA_WORKSPACE_TOKEN}`,
      'content-type': 'application/json',
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  if (!answer.ok)
    throw new Error(`PONISTRA refused the time worked: ${answer.status} ${await answer.text()}`);
  return method === 'GET' ? answer.json() : null;
};

// A folder's transcripts: each chat's own, and its agents', which belong to it.
const transcriptsIn = (folder, only = null) => {
  const found = [];
  for (const name of only ? [only + '.jsonl'] : readdirSync(folder)) {
    if (only && !existsSync(join(folder, name))) continue;
    const session = name.match(TRANSCRIPT)?.[1];
    if (session) found.push({ session, chat: session, file: join(folder, name), own: true });
  }
  for (const { chat } of [...found]) {
    const agents = join(folder, chat, 'subagents');
    let names;
    try {
      names = readdirSync(agents);
    } catch {
      continue;
    }
    for (const name of names) {
      const agent = name.match(AGENT)?.[1];
      if (agent)
        found.push({ session: `${chat}-${agent}`, chat, file: join(agents, name), own: false });
    }
  }
  return found;
};

// A session can take part in several rounds. Count its native meter once and keep
// the original selection, even after its project switches to another favorite.
const USAGE = join(homedir(), '.claude', 'ponistra-favorite-usage.json');
const meters = new Map(existsSync(USAGE) ? JSON.parse(readFileSync(USAGE, 'utf8')) : []);
const saveMeters = () => {
  const temp = `${USAGE}.${process.pid}`;
  writeFileSync(temp, JSON.stringify([...meters]), { mode: 0o600 });
  renameSync(temp, USAGE);
};

export const trackFavorite = (chat, favorite, role, project) => {
  const { session, folder, engine } = chat;
  if (meters.has(session)) throw new Error('session already metered');
  meters.set(session, { favorite, project, folder, engine, role, files: {}, tokens: null });
  saveMeters();
};

const nativeTokens = async (session, meter) => {
  const { files, engine, folder } = meter;
  const kind = ENGINES.get(engine);
  if (kind?.tokenLog) {
    const file = kind.tokenLog.file(session);
    if (!file || !existsSync(file)) return meter.tokens;
    const size = statSync(file).size;
    const from = files.read <= size ? files.read : 0;
    let tokens = from ? meter.tokens : null;
    const reading = {
      take: (event) => {
        tokens = kind.tokenLog.tokens(event) ?? tokens;
      },
      result: () => ({}),
    };
    if (size > from) files.read = (await readFrom(file, from, size, null, reading)).read;
    return tokens;
  }
  // Only an engine whose transcript stands where Claude Code keeps it is counted from there.
  if (!kind || kind.recorded) return null;
  const directory = join(KEPT, namespaceOf(folder));
  if (!existsSync(directory)) return meter.tokens;
  for (const item of transcriptsIn(directory, session)) {
    const size = statSync(item.file).size;
    const previous = files[item.session];
    const totals =
      previous && previous.read <= size
        ? previous
        : { read: 0, input: 0, cached: 0, output: 0, counted: false };
    if (size === totals.read) continue;
    const { read, spent, last } = await readFrom(item.file, totals.read, size, totals.last);
    for (const each of spent) {
      totals.input += each.input + each.cache_read + each.cache_write;
      totals.cached += each.cache_read;
      totals.output += each.output;
      totals.counted = true;
    }
    files[item.session] = { ...totals, read, last };
  }
  const sources = Object.values(files).filter((each) => each.counted);
  return sources.length ? sources.reduce(addTokens, emptyTokens()) : null;
};

const emptyTokens = () => ({ input: 0, cached: 0, output: 0 });
const addTokens = (to, from) => {
  for (const key of ['input', 'cached', 'output']) to[key] += from[key];
  return to;
};

const measuring = new Map();
export const measureFavorite = (session, changed) => {
  const meter = meters.get(session);
  if (!meter) return;
  const pending = measuring.get(session) ?? Promise.resolve();
  const next = pending
    .then(async () => {
      const before = JSON.stringify(meter);
      try {
        meter.tokens = await nativeTokens(session, meter);
        delete meter.error;
      } catch (error) {
        meter.error = true;
        console.error(`the token count for ${session} could not be read`, error);
      }
      if (before !== JSON.stringify(meter)) {
        saveMeters();
        changed();
      }
    })
    .catch((error) => console.error(`the token count for ${session} could not be stored`, error))
    .finally(() => {
      if (measuring.get(session) === next) measuring.delete(session);
    });
  measuring.set(session, next);
  return next;
};

export const favoriteRole = (session) => {
  const meter = meters.get(session);
  return meter && !meter.changed ? meter.favorite[meter.role] : null;
};

export const favoriteChanged = (session) => {
  const meter = meters.get(session);
  if (meter && !meter.changed) {
    meter.changed = true;
    saveMeters();
  }
};

export const favoriteUsage = () => {
  const projects = new Map();
  for (const meter of meters.values()) {
    const { project, favorite, role, tokens } = meter;
    if (!projects.has(project)) projects.set(project, new Map());
    const groups = projects.get(project);
    if (!groups.has(favorite.id))
      groups.set(favorite.id, {
        favorite,
        sessions: 0,
        missing: 0,
        changed: 0,
        coordinator: null,
        worker: null,
        total: 0,
        ...emptyTokens(),
      });
    const usage = groups.get(favorite.id);
    usage.sessions++;
    if (meter.changed) usage.changed++;
    if (!tokens || meter.error) usage.missing++;
    else {
      addTokens(usage, tokens);
      usage[role] = (usage[role] ?? 0) + tokens.input + tokens.output;
      usage.total += tokens.input + tokens.output;
    }
  }
  return new Map([...projects].map(([project, groups]) => [project, [...groups.values()]]));
};

// The folders of transcripts Claude Code keeps, none in a home where it has not run yet.
const spacesIn = (kept) => {
  try {
    return readdirSync(kept, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
};

// Reads each transcript on from its mark, or a copy's from the start, and tells PONISTRA what it
// found, the marks moving only once PONISTRA has it. `marks` holds {read, last} by transcript;
// `roundOf` names the round a chat is in now, `nameOf` its session.
export const measure = async (kept, marks = null, roundOf = () => '', nameOf = () => '') => {
  const projectOf = projectsOf(process.env.PONISTRA_ROOT);
  const batch = [];
  const send = async () => {
    const sending = batch.splice(0);
    await told('POST', { transcripts: sending });
    if (marks)
      for (const each of sending)
        marks.set(`${each.namespace}/${each.session}`, { read: each.read, last: each.last });
  };
  for (const space of spacesIn(kept)) {
    // Another name of a folder holds the same transcripts.
    if (!space.isDirectory()) continue;
    for (const { session, chat, file, own } of transcriptsIn(join(kept, space.name))) {
      let size;
      try {
        size = statSync(file).size;
      } catch {
        continue;
      }
      const mark = marks?.get(`${space.name}/${session}`);
      let from = mark?.read ?? 0;
      let last = mark?.last ?? null;
      // Written anew from the start: what was found in it stays, and it is read once more.
      if (from > size) {
        from = 0;
        last = null;
      }
      if (from === size) continue;
      const found = await readFrom(file, from, size, last);
      if (marks && found.read === from) continue;
      batch.push({
        namespace: space.name,
        session,
        chat,
        project: projectOf(space.name),
        round: roundOf(chat),
        from,
        read: marks ? found.read : null,
        last: found.last,
        title: found.title,
        stretches: own ? stretchesOf(found.moments) : [],
        spent: found.spent,
        prompts: own ? found.prompts : [],
        opening: found.opening,
        name: own ? nameOf(chat) || null : null,
      });
      if (batch.length === SENT) await send();
    }
  }
  if (batch.length) await send();
};

// The archived chats' transcripts PONISTRA holds read to their last line, removed once `after` days
// have gone by since each was archived; none while `after` is null or a chat is `held`. A chat the
// list of the archived no longer names, or never named, counts as archived when its transcript
// last changed, and not before STARTING has gone by, as one not yet running may be starting.
export const removed = (kept, marks, after, archived, held, now = Date.now()) => {
  if (!Number.isInteger(after) || after < 0) return [];
  const since = new Map(archived.map(({ id, at }) => [id, at]));
  const gone = [];
  for (const space of spacesIn(kept)) {
    if (!space.isDirectory()) continue;
    for (const name of readdirSync(join(kept, space.name))) {
      const id = name.match(TRANSCRIPT)?.[1];
      if (!id || held.has(id)) continue;
      const file = join(kept, space.name, name);
      let stat;
      try {
        stat = statSync(file);
      } catch {
        continue;
      }
      const at = since.get(id) ?? stat.mtimeMs;
      const wait = since.has(id) ? after * DAY : Math.max(after * DAY, STARTING);
      if (
        now - Math.max(at, stat.mtimeMs) < wait ||
        marks.get(`${space.name}/${id}`)?.read !== stat.size
      )
        continue;
      rmSync(file, { force: true });
      rmSync(join(kept, space.name, id), { recursive: true, force: true });
      gone.push(`${space.name}/${id}`);
    }
  }
  return gone;
};

// `chats` says which chats are archived ({id, at}), which are held: running or in a round still
// open, the round each chat is in (`rounds`, by session) and the name of each running (`names`).
export const followWork = (chats) => {
  let marks = null;
  let measuring = false;
  let passes = 0;
  const pass = async () => {
    if (measuring) return;
    measuring = true;
    try {
      const asking = passes % ASKED_EVERY === 0;
      passes += 1;
      const held = asking ? await told('GET') : null;
      const marked =
        held &&
        new Map(
          Object.entries(held.read).map(([key, read]) => [
            key,
            { read, last: held.last[key] ?? null },
          ]),
        );
      marks ??= marked;
      const { archived, held: running, rounds, names } = chats();
      await measure(
        KEPT,
        marks,
        (chat) => rounds.get(chat) ?? '',
        (chat) => names.get(chat) ?? '',
      );
      if (held) {
        const commits = commitsOf(process.env.PONISTRA_ROOT, held.commits);
        for (let at = 0; at < commits.length; at += COMMITS)
          await told('POST', { transcripts: [], commits: commits.slice(at, at + COMMITS) });
        const gone = removed(KEPT, marked, held.removal, archived, running);
        if (gone.length)
          console.log(
            `removed the transcripts of ${gone.length} archived chats: ${gone.join(', ')}`,
          );
      }
    } catch (error) {
      console.error('the time worked was not measured', error);
    } finally {
      measuring = false;
    }
  };
  void pass();
  setInterval(pass, EVERY).unref();
};

// Midnight of a day in Zagreb, where the time sheets' days begin.
const midnight = (day) => {
  const wall = Date.parse(`${day}T00:00:00Z`);
  const offset = (moment) => {
    const part = Object.fromEntries(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Zagreb',
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
        .formatToParts(moment)
        .map(({ type, value }) => [type, Number(value)]),
    );
    return (
      Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second) - moment
    );
  };
  return new Date(wall - offset(wall - offset(wall)));
};

const clockified = async (env, map, before) => {
  const key = readFileSync(env, 'utf8')
    .match(/^CLOCKIFY_API_KEY=(.+)$/m)?.[1]
    .trim();
  if (!key) throw new Error(`no CLOCKIFY_API_KEY in ${env}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(before)) throw new Error(`not a day: ${before}`);
  const projects = new Map(
    Object.entries(JSON.parse(readFileSync(map, 'utf8'))).map(([name, id]) => [id, name]),
  );
  const asked = async (path) => {
    const answer = await fetch(`${CLOCKIFY}${path}`, { headers: { 'x-api-key': key } });
    if (!answer.ok)
      throw new Error(`Clockify refused ${path}: ${answer.status} ${await answer.text()}`);
    return answer.json();
  };
  const user = await asked('/user');
  const end = midnight(before).toISOString();
  const entries = [];
  for (let page = 1; ; page += 1) {
    const found = await asked(
      `/workspaces/${user.activeWorkspace}/user/${user.id}/time-entries?start=2000-01-01T00:00:00Z&end=${end}&page-size=${ENTRIES}&page=${page}`,
    );
    entries.push(...found);
    if (found.length < ENTRIES) break;
  }
  const transcripts = [];
  for (const entry of entries) {
    const { start, end: ended } = entry.timeInterval ?? {};
    if (!projects.has(entry.projectId) || !start || !ended || Date.parse(start) >= Date.parse(end))
      continue;
    // The entries the time sheets wrote name the folders they counted after a dash.
    const named = (entry.description ?? '').split(' — ')[1]?.split('/')[0]?.trim();
    transcripts.push({
      namespace: 'clockify',
      session: entry.id,
      project: named || projects.get(entry.projectId),
      read: null,
      stretches: [[Date.parse(start), Date.parse(ended)]],
    });
  }
  for (let at = 0; at < transcripts.length; at += SENT)
    await told('POST', { transcripts: transcripts.slice(at, at + SENT) });
  return transcripts.length;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const [what, ...rest] = process.argv.slice(2);
  if (!process.env.PONISTRA_ROOT || !what) {
    console.error('usage: PONISTRA_ROOT=<root> worked.mjs <folder> | clockify <env> <map> <day>');
    process.exit(2);
  }
  if (what === 'clockify') console.log(`brought ${await clockified(...rest)} Clockify entries`);
  else {
    await measure(what);
    console.log(`measured the transcripts in ${what}`);
  }
}
