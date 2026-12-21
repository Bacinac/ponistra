// The engines a chat may run on, by name, each an adapter that says all the rest of the workspace
// needs of it: `name`, `title`, `vendor`, the ACP `mode` its chats run in, `skills` (the folder in
// the home it reads every project's skills from), `agents` (where it reads the global AGENTS.md,
// linked to the one beside ~/.claude/CLAUDE.md, null for an engine that reads CLAUDE.md), whether
// its chats are `recorded` by this service (hosted.mjs) rather than read where the engine keeps
// them, `tokenLog` {file(session), tokens(entry)} where its own log counts a session's tokens, and
// its install, connection, sign-in and limits. The first is the one a chat runs on unless its owner
// chooses another.
import { antigravity } from './antigravity.mjs';
import { claude } from './chats.mjs';
import { codex } from './codex.mjs';

export const ENGINES = new Map([claude, codex, antigravity].map((kind) => [kind.name, kind]));
export const STANDARD = claude.name;
