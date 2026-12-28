# Memory in the database

The agents' memory records are kept in Ponistra, and the project's instruction files and the prompt an agent starts from are made from them.

## How to use it

### Instructions at the start

1. Connect the agent to Ponistra (see [Connecting an outside agent](help:agents/connecting)).
2. An agent that reads files, such as Claude Code, Codex or Antigravity, finds the project's instructions in the project's folder and asks for nothing.
3. An agent that does not read the project's folder asks for its instructions with the `memory_prompt` tool, giving the project's key, the tool they are written for (`claude`, `codex` or `antigravity`) and how many tokens they may take. With task keywords in `query`, the index shows only matching topics and facts, in order of relevance. Always-on rules stay complete. It then gets the rules of each topic as a list of hooks and reads them with the `memory_read` tool. The `selection` field explains each included or omitted record visible to the agent. Preparation alone does not confirm that the engine loaded the text.

### Skills

1. A skill is a rule of the kind `skill`, loaded by topic: a way of doing one kind of task, such as opening a round of chats or writing a project's plan. Its summary is the skill's description, which tells the agent when it holds, its text the steps, and beside them it can carry files of text, such as the page a skill writes onto a board.
2. Claude Code, Codex and Antigravity find the skills for everything in their own folder in the home and load one when a task comes to its topic; in Claude Code the owner also calls one by its name, such as `/plan`.
3. Any other agent lists the skills with the `list_skills` tool, for everything or, with a project's key, also those of the project and its host. It reads one whole with `memory_read`, and one of its files with `memory_read` and `file`.
4. The agent proposes a change of a skill with `memory_write`, with `kind` `skill`, `load` `topic` and the files it changes in `files`, `null` removing one. As for every rule, the owner accepts or rejects the proposal, which shows the files too.
5. On the {t:workspace.view.memory} tab a skill's row says {t:memory.records.skill} instead of its grade, and the opened row lists {t:memory.records.files} with their size. The form of a skill leaves out the grade and the way of loading, which do not change.

### Finding and reading records

1. The agent finds records by their words with the `memory_search` tool, in the whole memory or in one project. The `memory_health` tool checks for missing or duplicate hooks, conflicting skill names and unresolved links in active records the agent can read for the project, its host and general instructions. It leaves records and their ranking unchanged. Search combines exact names, text, related Croatian and English terms and links. The `related` field accepts up to five translations or paraphrases.
2. Each hit carries its project, its name, its line in the index and the passage where the words were found.
3. The agent reads a whole record with the `memory_read` tool, by project and name. A link can use a record name, `project/name` or the published name of a skill in the same project. Double square brackets written as code are no link. The target is visible only to an agent that can read it.

### Records on the Memory tab

1. On the module rail press {t:rail.projects}, then {t:workspace.view.memory} at the top of the page.
2. Under {t:memory.records} choose the {t:memory.records.scope}: {t:workspace.general}, a host or a project. Each shows how many records it holds.
3. The records stand in the order they reach agents. A row shows the grade, the name, the summary and how often agents used the record in the last 90 days with the day it was last used, or {t:memory.records.unused}; pressing it opens the text, the reason and the origin. A record the memory files still keep is marked {t:memory.records.fromFiles} and cannot be changed.
4. {t:memory.records.edit} opens the record in the form, and {t:memory.records.remove} deletes it after the question {t:memory.records.removeHeading} Its revision stays.
5. {t:memory.records.new} opens the same form for a new record in the chosen scope. Your record, a rule too, is written at once, and a published scope's instruction files are written again. Where the scope holds nothing, it says {t:memory.records.none}
6. {t:memory.records.published} beside the chosen scope turns publishing on: its instruction files are written from the records from then on, and the import no longer reads them. It turns on only once no instructions imported whole stand in the scope and its rules fit their budget; the files are written at once. For a project, Claude Code's own memory is turned off as well (`autoMemoryEnabled: false` in `.claude/settings.local.json`). Turned off, the files stay as they are, kept again by whoever edits them, and the next import reads them.

The form has the fields:

- {t:memory.records.name}: lower-case letters, digits and hyphens; it does not change once written.
- {t:memory.records.grade}: {t:memory.grade.rule} or {t:memory.grade.fact}.
- {t:memory.records.load}, for a rule only: {t:memory.load.always}, {t:memory.load.topic} or {t:memory.load.demand}.
- {t:memory.records.sensitivity}: {t:memory.sensitivity.public} (reaches `CLAUDE.md` in git), {t:memory.sensitivity.internal} or {t:memory.sensitivity.secret} (never in the files).
- {t:memory.records.hook}: one line of at most 300 characters, a skill's of at most 1,024.
- {t:memory.records.body}, {t:memory.records.why} and {t:memory.records.how}. A rule is written in the imperative and needs a reason; a skill does not.
- {t:memory.records.origin} ({t:memory.origin.owner}, {t:memory.origin.agent}, or {t:memory.origin.import} for an imported record), {t:memory.records.saidOn} and {t:memory.records.cause}: who decided the record, on which day and after what (an incident, a session).
- {t:memory.records.priority} can be {t:memory.level.mandatory}, {t:memory.level.standard} or {t:memory.level.preference}.
- {t:memory.records.kind} can be {t:memory.kind.reference}, {t:memory.kind.trap}, {t:memory.kind.decision} or {t:memory.kind.measurement}.
- A {t:memory.state.verified} record is available to its readers. Records marked {t:memory.state.unverified} or {t:memory.state.obsolete} are excluded from search and instructions.

### Writing a record

1. The agent writes in English with `memory_write`. Ponistra checks the title, hook, body, rationale and instructions separately, including when a proposal is submitted and applied. Keep commands in backticks and put literal examples in quotation marks. For a fact, it supplies the source in `cause` and the exact passage from a file at HEAD or a tool result in `evidence`. A new fact without evidence stays unverified and is withheld from agents.
2. A record of the same name is changed, and its state before stays as a revision.
3. Ponistra refreshes published instructions for verified records.
4. For an explicit decision, the agent supplies one whole owner message from among the owner's last ten in `evidence`. The workspace finds it in the conversation, and Claude Code independently compares its meaning, read with what the agent said just before it and what the owner said after it. A change to a record already there is compared by the fields and lines it changes, not by the whole record. A refused write names the check that failed, with the reviewer's reason when the meaning did not match. Confirmed standard rules and preferences without conflicts apply automatically. Mandatory rules, replacements, file changes and unresolved decisions appear on the [Agent’s memory](help:agents/memory) tab.

### Removing a record

1. The agent removes a record with the `memory_remove` tool, by project and name, with a reason.
2. A fact is removed at once, and its revision stays.
3. A rule is removed only once the owner accepts the proposal.

### Taking instructions apart

Instructions imported whole are taken apart into records of their own with the command `manage.py propose_records <file>` (or `-` for standard input) on the server. The JSON file names groups, each with a title, a reason and a recommendation, and in them records with their scope, name and record fields. Each record becomes a proposal and passes the same check as every other entry; if any is refused, nothing is proposed and the message names the scope and the record. The groups are added beside those already waiting, and the owner gets one notification. A record carrying `replaces` stands, once accepted, in place of the named records, most often the instructions imported whole: a name alone is a record of the same scope, `scope/name` one of any scope (`general/name` for everything), and a list names several, so that a rule repeated across projects becomes one general rule. Taking the proposal back returns each replaced record to its place, and every scope touched is published again.

### The owner's preview

The owner of the code workspace sees what the records would give a project at `/api/memory/published?scope=<key>`, with the bytes and tokens of each file, and the prompt for their own agent over the API at `/api/memory/prompt?scope=<key>&tool=claude&budget=<tokens>`.

## How it works

A record has a grade. A fact stands as one line in the index. The course of a session is not written into the memory: its state goes to the plan's step, what was built to the commit message, a decision to a rule's proposal, and into the memory only a fact or trap the code does not show. A rule has a hook, a whole text and a way it is loaded:

- Always: the agent gets the hook in every session, with the name in square brackets by which it reads the whole text.
- By topic: the rule is published as a skill. The agent sees only the hook at the start, which says when the rule holds, and loads the whole text when a task comes to that topic.
- When asked: the rule stands only in the index.

Instructions imported from a `CLAUDE.md` file stay one record and are published whole until they are taken apart into rules of their own. The order within each layer follows the priority, the grade, how often agents used the record in the last 90 days and the day it was last found true, so the text stays the same while nothing changes. A use is the record among the hits of `memory_search` or read whole with `memory_read`; files and prompts every session reads count nothing. Use counts by powers of two, so one more use rarely moves a record, and it never lifts a record above a higher priority or grade. Where a layer's rules fall into more than one tier of priority, each tier stands under its own heading: Hard limits, Working rules and Further rules.

Each layer has a budget of tokens: the general instructions 4,000, the host 2,500, the project 7,500, and the index 1,500. Rules over their budget are never cut; publishing is refused until they are shortened. The index takes as many lines as fit and ends by saying how many more there are.

The general instructions are published as two files beside the workspace's global `CLAUDE.md`: `CLAUDE.md` for Claude and `AGENTS.md` for Codex and Antigravity, Google's CLI, the same records in each tool's words. The workspace points `~/.codex/AGENTS.md` and `~/.gemini/AGENTS.md` at that `AGENTS.md`, unless a file of the owner's already stands there.

A project gets five files, each saying it was published from the database and is never edited by hand:

- `CLAUDE.md` and `AGENTS.md` in git carry only the project's public rules.
- `CLAUDE.local.md` carries the internal rules, the index of facts and where the plan stands.
- `AGENTS.override.md` gives Codex the host and project rules, the plan link and the index in up to 32 KiB. It includes general instructions only when Ponistra does not publish them in the home folder.
- `.agents/rules/memory.md` carries for Antigravity, beside the project's `AGENTS.md`, the host's rules, the project's internal rules, where the plan stands and the index of facts, in one file of at most 24,000 bytes, as Antigravity cuts each rule file there and reads nothing above the project's folder.
- `.claude/skills/memory-<name>/SKILL.md` and `.agents/skills/memory-<name>/SKILL.md` carry each rule of a topic of the project and its host, the same text for Claude and for Codex, whose skills Antigravity reads too. The skill of a rule no longer of a topic is removed.

The rules of a topic for everything, skills among them, are published once into the home, into the folders the workspace names, where each engine reads the skills of every folder: `~/.claude/skills` for Claude Code, `~/.agents/skills` for Codex and `~/.gemini/config/skills` for Antigravity's CLI. Each folder gets the words of the instructions its engine reads: Claude's for an engine that reads `CLAUDE.md`, those of `AGENTS.md` for the rest. An engine the workspace adds gets the skills without a change in Ponistra. A skill keeps its own name, every other rule the prefix `memory-`; a skill's files stand beside its `SKILL.md`, those of Markdown in the tool's words too. A folder there is Ponistra's while its `SKILL.md` says it was published from the database, and only such a folder or its files are ever changed or removed. A folder of the owner's own of the same name stays as it is and publishing then names it with `skills_kept`, unless the import took it and it has not changed since: then it is replaced.

The import takes the owner's own skills from those three folders as well, while the general instructions are published from the database too, since a folder of the owner's is no file Ponistra writes. It takes each name once, from Claude's folder first, then Codex's, then Antigravity's: one record a skill, with its `SKILL.md` and its files, compared with them to the byte. A folder without a `SKILL.md` is no skill. A skill holding a file that is not text stops the import with its name, as a record keeps only text.

Each folder the {t:rail.projects} page lists has its scope: the workspace's root is the host, and each project folder a project of its own under the folder's name, with its plan board and the host whose folder holds it. A project begun since gets its scope the first time the {t:workspace.view.memory} tab lists the scopes or an agent names it, unpublished until publishing is switched on.

A project without a folder in the workspace, one archived, gets no files: switched on, its records stand in the database alone.

Of the plan the files carry only the title and address of the project's plan board, and that its status, steps and open decisions are read there. Nothing of the board is copied into them, as a file written when the memory changes would go on saying what the board no longer does.

Secret records never reach the files. A record given to some agents reaches only those agents, and only through the tools. A replaced record and one whose validity ended reach nothing.

Every record enters the same way, whether an agent writes it, the owner in the form or the taking apart of imported instructions, and passes the same check. Its origin, who decided it, on which day and after what, stands only in its fields. A date in the summary or in a rule's text is refused, and so is a sentence saying who said or asked for what anywhere in the text (such as "Ivo said", "the user asked", "(Ivo 12.11.)"). Text within code marks is not checked.

A write through `memory_write` checks whether a record with a similar index line exists. If one does, the write is refused with the names of the similar records, so the agent changes the existing one or says outright that the record is new. A record can carry the key of the plan step it belongs to and the name of the record it replaces, as `scope/name` when it stands in another scope, or a list of such names when it replaces several.

## Limits

Changes requiring a decision become proposals. The proposal shows the record as it would be, with its grade and the way it is loaded, and its sensitivity, priority and origin where they are not the usual (internal, 0, owner). An accepted proposal is written only while the record has not changed since; otherwise it goes stale. Taking it back returns the state before the proposal, again only while the record is as the proposal left it. A new record can be written into any scope, one whose instructions are not yet published from the database too; it is then found by search and waits until publishing is switched on. A record imported from a file in such a scope is not changed or removed while files keep it, as the next import would overwrite it. Instructions imported whole are not changed as a record until they are taken apart. The files and skills that stay on the machine are written only where the project's `.gitignore` names them. A skill's name has at most 64 characters, and its files are at most 64 texts of together at most 1 MB, each at most four folders deep within the skill's folder.

Messages an agent can get:

- `memory_dated`: a date stands in the summary or a rule's text; it goes in `said_on`.
- `memory_attributed`: the text says who said what; that goes in `origin` and `cause`.
- `memory_why`: a rule has no reason (`why`).
- `invalid_record_name`, `invalid_record_hook`, `invalid_record_origin`, `invalid_said_on`, `invalid_cause`, `invalid_priority`: the name is not lower-case letters, digits and hyphens, the summary is not one line of up to 300 characters (a skill's 1,024), the origin is not `owner` or `agent`, the day is not a date up to today, the cause is not one line, or the rule level is invalid.
- `invalid_skill`: a skill is not a rule loaded by topic, or its name is longer than 64 characters.
- `invalid_skill_files`: files on a record that is no skill, or a file's path leaves the skill's folder, names `SKILL.md` or is not text.
- `skill_too_large`: the skill's files together exceed 1 MB.
- `no_file`: the skill has no file of that path.
- `skills_kept`: a skill's folder in the home is the owner's own and was not taken by the import as it is now; the rest is published, that folder stays.
- `workspace_outdated`: the workspace is a release behind and does not name the folders of the skills; the skills for everything are published once it is updated.
- `kept_whole`: instructions imported whole are not changed as a record.
- `invalid_reason`: a proposed rule has no reason.
- `unchanged`: the proposal changes nothing.
- `kept_in_files`: the record was imported and files still keep it.
- `alike`: a similar record exists; change it or write the record as new.
- `no_scope`, `no_record`: no project or record of that name exists, or the agent may not see it.
- `over_budget`: the rules do not fit their budget of tokens; shorten them or raise the prompt's budget.
- `not_decomposed`: instructions imported whole still stand in the scope; publishing turns on once they are taken apart.
- `not_ignored`: the project's `.gitignore` does not name `CLAUDE.local.md`, `AGENTS.override.md`, `.agents/rules/memory.md`, `.claude/skills/memory-*` or `.agents/skills/memory-*`.

## Related

- [Agent's memory](help:agents/memory)
- [Connecting an outside agent](help:agents/connecting)
