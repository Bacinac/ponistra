# Memory in the database

The agents' memory records are kept in Ponistra, and the project's instruction files and the prompt an agent starts from are made from them.

## How to use it

### Instructions at the start

1. Connect the agent to Ponistra (see [Connecting an outside agent](help:agents/connecting)).
2. An agent that reads files, such as Claude Code or Codex, finds the project's instructions in the project's folder and asks for nothing.
3. An agent that does not read the project's folder asks for its instructions with the `memory_prompt` tool, giving the project's key, the tool they are written for (`claude` or `codex`) and how many tokens they may take.

### Finding and reading records

1. The agent finds records by their words with the `memory_search` tool, in the whole memory or in one project.
2. Each hit carries its project, its name, its line in the index and the passage where the words were found.
3. The agent reads a whole record with the `memory_read` tool, by project and name.

### Writing a record

1. The agent writes a fact or a record of history into a project with the `memory_write` tool, with a name, a line for the index and the text.
2. A record of the same name is changed, and its state before stays as a revision.
3. That project's instruction files are written again at once.

### The owner's preview

The owner of the code workspace sees what the records would give a project at `/api/memory/published?scope=<key>`, with the bytes and tokens of each file, and the prompt for their own agent over the API at `/api/memory/prompt?scope=<key>&tool=claude&budget=<tokens>`.

## How it works

A record has a grade. A rule reaches the agent in every session, a fact stands as one line in the index, and history is found only by search. The order within each layer follows the priority, the grade and the day the record was last found true, so the text stays the same while nothing changes.

Each layer has a budget of tokens: the general instructions 4,000, the host 2,500, the project 7,500, the index 1,500 and the excerpt of the plan 800. Rules over their budget are never cut; publishing is refused until they are shortened. The index takes as many lines as fit and ends by saying how many more there are.

A project gets four files, each saying it was published from the database and is never edited by hand:

- `CLAUDE.md` and `AGENTS.md` in git carry only the project's public rules.
- `CLAUDE.local.md` carries the internal rules, the index of facts and the excerpt of the plan.
- `AGENTS.override.md` carries every layer in one file of at most 32 KiB, as Codex reads one file a folder.

The excerpt of the plan is read from the project's plan board: what is under way, the next steps and the decisions waiting for the owner. The state stays on the board and is not copied into the memory.

Secret records never reach the files. A record given to some agents reaches only those agents, and only through the tools. A replaced record and one whose validity ended reach nothing.

A write through `memory_write` checks whether a record with a similar index line exists. If one does, the write is refused with the names of the similar records, so the agent changes the existing one or says outright that the record is new. A record can carry the key of the plan step it belongs to and the name of the record it replaces.

## Limits

An agent does not write rules: a rule waits for the owner's approval. Writing works only in a project whose instructions are published from the database; while files keep a project's memory, the next import would overwrite the write, so it is refused. The files that stay on the machine are written only where the project's `.gitignore` names them.

Messages an agent can get:

- `rules_need_approval`: a rule was written.
- `kept_in_files`: files still keep that project's memory.
- `alike`: a similar record exists; change it or write the record as new.
- `no_scope`, `no_record`: no project or record of that name exists, or the agent may not see it.
- `over_budget`: the rules do not fit their budget of tokens; shorten them or raise the prompt's budget.
- `not_ignored`: the project's `.gitignore` does not name `CLAUDE.local.md` or `AGENTS.override.md`.

## Related

- [Agent's memory](help:agents/memory)
- [Connecting an outside agent](help:agents/connecting)
