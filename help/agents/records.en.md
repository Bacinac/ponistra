# Memory in the database

The agents' memory records are kept in Ponistra, and the project's instruction files and the prompt an agent starts from are made from them.

## How to use it

### Instructions at the start

1. Connect the agent to Ponistra (see [Connecting an outside agent](help:agents/connecting)).
2. An agent that reads files, such as Claude Code or Codex, finds the project's instructions in the project's folder and asks for nothing.
3. An agent that does not read the project's folder asks for its instructions with the `memory_prompt` tool, giving the project's key, the tool they are written for (`claude` or `codex`) and how many tokens they may take. It then gets the rules of each topic as a list of hooks and reads them with the `memory_read` tool.

### Finding and reading records

1. The agent finds records by their words with the `memory_search` tool, in the whole memory or in one project.
2. Each hit carries its project, its name, its line in the index and the passage where the words were found.
3. The agent reads a whole record with the `memory_read` tool, by project and name.

### Writing a record

1. The agent writes a fact or a record of history into a project with the `memory_write` tool, with a name, a line for the index and the text.
2. A record of the same name is changed, and its state before stays as a revision.
3. That project's instruction files are written again at once.
4. The agent writes a rule with the same tool, with a reason and a way it is loaded, but it is not written at once: it becomes a proposal on the [Agent's memory](help:agents/memory) tab, and the owner gets a notification with buttons to accept or reject it.

### Removing a record

1. The agent removes a record with the `memory_remove` tool, by project and name, with a reason.
2. A fact or a record of history is removed at once, and its revision stays.
3. A rule is removed only once the owner accepts the proposal.

### The owner's preview

The owner of the code workspace sees what the records would give a project at `/api/memory/published?scope=<key>`, with the bytes and tokens of each file, and the prompt for their own agent over the API at `/api/memory/prompt?scope=<key>&tool=claude&budget=<tokens>`.

## How it works

A record has a grade. A fact stands as one line in the index, and history is found only by search. A rule has a hook, a whole text and a way it is loaded:

- Always: the agent gets the hook in every session, with the name in square brackets by which it reads the whole text.
- By topic: the rule is published as a skill. The agent sees only the hook at the start, which says when the rule holds, and loads the whole text when a task comes to that topic.
- When asked: the rule stands only in the index.

Instructions imported from a `CLAUDE.md` file stay one record and are published whole until they are taken apart into rules of their own. The order within each layer follows the priority, the grade and the day the record was last found true, so the text stays the same while nothing changes.

Each layer has a budget of tokens: the general instructions 4,000, the host 2,500, the project 7,500, the index 1,500 and the excerpt of the plan 800. Rules over their budget are never cut; publishing is refused until they are shortened. The index takes as many lines as fit and ends by saying how many more there are.

A project gets four files, each saying it was published from the database and is never edited by hand:

- `CLAUDE.md` and `AGENTS.md` in git carry only the project's public rules.
- `CLAUDE.local.md` carries the internal rules, the index of facts and the excerpt of the plan.
- `AGENTS.override.md` carries every layer in one file of at most 32 KiB, as Codex reads one file a folder.
- `.claude/skills/memory-<name>/SKILL.md` and `.agents/skills/memory-<name>/SKILL.md` carry each rule of a topic, the project's, its host's and the general ones, the same text for Claude and for Codex. The skill of a rule no longer of a topic is removed.

The excerpt of the plan is read from the project's plan board: what is under way, the next steps and the decisions waiting for the owner. The state stays on the board and is not copied into the memory.

Secret records never reach the files. A record given to some agents reaches only those agents, and only through the tools. A replaced record and one whose validity ended reach nothing.

A write through `memory_write` checks whether a record with a similar index line exists. If one does, the write is refused with the names of the similar records, so the agent changes the existing one or says outright that the record is new. A record can carry the key of the plan step it belongs to and the name of the record it replaces.

## Limits

A rule, new, changed or removed, reaches the database only once the owner accepts the proposal. The proposal shows the record as it would be, with its grade, the way it is loaded and its sensitivity. An accepted proposal is written only while the record has not changed since; otherwise it goes stale. Taking it back returns the state before the proposal, again only while the record is as the proposal left it. A rule can be proposed for a project whose instructions are not yet published from the database, and then waits until publishing is switched on. Imported instructions of such a project cannot be removed while files keep them. Writing works only in a project whose instructions are published from the database; while files keep a project's memory, the next import would overwrite the write, so it is refused. The files and skills that stay on the machine are written only where the project's `.gitignore` names them.

Messages an agent can get:

- `invalid_reason`: a proposed rule has no reason.
- `unchanged`: the proposal changes nothing.
- `kept_in_files`: files still keep that project's memory.
- `alike`: a similar record exists; change it or write the record as new.
- `no_scope`, `no_record`: no project or record of that name exists, or the agent may not see it.
- `over_budget`: the rules do not fit their budget of tokens; shorten them or raise the prompt's budget.
- `not_ignored`: the project's `.gitignore` does not name `CLAUDE.local.md`, `AGENTS.override.md`, `.claude/skills/memory-*` or `.agents/skills/memory-*`.

## Related

- [Agent's memory](help:agents/memory)
- [Connecting an outside agent](help:agents/connecting)
