# Token spend

How many tokens the workspace's chats took, by project, model, round, chat, day and week, beside the plan's limits and what Ponistra's own AI cost, and for each project why it spent what it did and on what.

## How to use it

1. On the {t:rail.projects} page press {t:workspace.view.spend}, far right in the row with {t:workspace.view.chat} (on a phone with {t:workspace.view.overview}).
2. The latest month stands on top: {t:workspace.spend.input}, {t:workspace.spend.output}, {t:workspace.spend.cacheRead} and {t:workspace.spend.cacheWrite} in tokens, {t:workspace.spend.worth} and {t:workspace.spend.api}.
3. Under {t:workspace.spend.weeks} (column {t:workspace.spend.weekOf}) each of the last 12 weeks of the weekly window shows {t:workspace.spend.worth}, {t:workspace.limits.week} as measured at the week's end and, for the projects that spent the most, their share of the weekly window. A week that rose above the average of those before it shows in {t:workspace.spend.above} how far above it is and what carried most of the difference: a chat, a round or a project.
4. Below are the same columns {t:workspace.spend.projects} (column {t:workspace.spend.project}), {t:workspace.spend.models} ({t:workspace.spend.model}), {t:workspace.spend.rounds} ({t:workspace.spend.round}) and {t:workspace.spend.chats} ({t:workspace.spend.chat}), each row with a {t:workspace.spend.week} column. Hold the pointer on a chat to see its session id.
5. Under {t:workspace.hours.days} each day shows {t:workspace.spend.turns}, {t:workspace.spend.worth}, {t:workspace.spend.session} and {t:workspace.limits.week} as measured that day, and {t:workspace.spend.api}.
6. At the bottom, under {t:workspace.spend.actions}, stands each Ponistra action that used AI in the month, with its number of runs and its cost.
7. For another month choose it in the {t:workspace.hours.month} field.
8. Press a project's name under {t:workspace.spend.projects} or in the heading of {t:workspace.spend.weeks} to open its analysis, and {t:workspace.spend.back} to return.

In a project's analysis:

- {t:workspace.spend.weeks}: for each week {t:workspace.spend.worth}, {t:workspace.spend.week}, {t:workspace.spend.median} and {t:workspace.spend.p90} (how much context one call of the model read), {t:workspace.spend.perPrompt} (how many calls, helper agents included, went to one prompt of yours), {t:workspace.spend.opening} (what the first call of the chats begun that week read, the median) and {t:workspace.spend.chatsCount}.
- {t:workspace.spend.steps} (column {t:workspace.spend.step}, with {t:workspace.spend.time}): what each step of the project's plan cost, in dollars at the API's prices and in time, and {t:workspace.spend.withoutStep} for the chats that were on no step.
- {t:workspace.spend.commits} (column {t:workspace.spend.commit}): what each of the last 30 commits cost since the commit before it, and on top {t:workspace.spend.uncommitted} since the last commit.

While nothing has been measured, it says {t:workspace.spend.none}

### Usage by favorite

In [Projects](help:agents/projects), open {t:workspace.roundHistory} beside a project. Usage by favorite comes from cumulative Codex session counters and Claude Code answer records. Input includes cached reads. Check {t:workspace.roleCounts} for the number of chats started. {t:workspace.tokenTotal} adds input and output. {t:workspace.missingCounts} shows how many chats the total omits. {t:workspace.changedRoles} flags changes of model or effort during a chat. Its usage stays with the original favorite. Context size and subscription limits are separate measures.

## How it works

The workspace counts the tokens from the same chat transcripts it measures the [time worked](help:agents/projects) from, every minute: for each answer of the model how much it read as new input, how much it wrote, how much it read from the cache and how much it wrote into it. Claude Code writes one answer in several lines carrying the same numbers, so each counts once; an answer the transcript cut in half counts once too. Helper agents a chat started count under that chat. A chat in a round counts under that round as well, from the moment it is in it. Ponistra keeps the tokens in its database by hour and model, with a mark of how far each transcript was read, so reading again counts nothing twice, and what was counted stays when the transcript is deleted. The first time, the workspace reads every transcript it still has from the start, so the spend shows for earlier chats too.

A plan is not paid by the token, so {t:workspace.spend.worth} says what the same tokens would cost at the API's prices in dollars: cache writes at 1.25 times the input price, cache reads at their own price. That weight roughly follows how the plan's limits count them, so it is a measure to compare by, not a bill. Models Ponistra has no price for stay out of the amount; the amount then carries an asterisk, and below the month it says which models they are. {t:workspace.spend.week} divides the row's amount by what has been spent since the current weekly window began and says roughly what share of the weekly limit it is.

The weeks follow the plan's weekly window: a week ends when the window reset, as the measures of the limits said, and without any measure it runs from Monday to Monday. When Claude Code runs on several accounts, the weeks and percents are the default account's, and the other accounts' measures do not enter them. A project's share of the weekly window is its part of the week's amount times the percent measured. A week is marked when it is at least 20% above the average of up to four weeks before it that had any spend, of which there must be at least two. The cause shown is a chat when it carries at least half of the difference, otherwise a round when it carries at least half, otherwise the project that carries the most.

For the analysis the workspace counts the shape of the spend beside the tokens: how much context each call read (in classes that grow by a quarter of a doubling, so the median and p90 are right to about ten percent), how many prompts you typed yourself in each hour and what the first call of a chat read. The first time after the upgrade the workspace therefore reads every transcript it still has once more from the start and counts its tokens afresh in place of what it counted before. Each hour stays under the round it was under. A chat that the `nastavi` skill opened writes itself on its project's plan board in the row `sessions/<name>`, with its round and the steps it works on. Ponistra finds it in that row by the session's name and the round and remembers the steps, so the link stays when the row is removed at the round's end. A chat on several steps shares its amount and time among them evenly. A step's time is the time worked in its chats, and a commit's the time worked on the project between two commits, as the [time worked](help:agents/projects) counts it. The workspace reads the commits from each project's git history, only from the main line of the branch the project's folder is on.

The workspace reports the limits to Ponistra on every change of the five-hour or the weekly window, and Ponistra keeps every measure; a day shows the highest five-hour window measured and the weekly one measured last. {t:workspace.spend.api} and {t:workspace.spend.actions} are what Ponistra paid with its own AI key, from the cost of each action. At most 50 chats stand, those with the largest amount. The page refreshes by itself when new tokens or a new measure arrive.

## Limits

Only the workspace's owner sees the page ({t:error.not_the_owner}). Only chats whose transcripts are in the workspace count, those started on the page and those started in its terminal; chats of the same plan on other computers use up the limits but do not show here. The tokens of a chat whose transcript was deleted before the workspace read it are not counted. Days are in Croatian time. Without a board `Plan <project name>` the analysis shows no steps, only commits and time. When a session is named anew in the middle of a round, it keeps the steps of the name it was first found under; a chat never found stands under {t:workspace.spend.withoutStep}. Chats outside the workspace's transcripts are not in the weeks either, so the share of the weekly window is an upper estimate. Transcripts removed before the upgrade keep their tokens, but without the shape of the spend.

## Related

- [Projects](help:agents/projects)
- [Writing the time worked](help:agents/hours)
