# Projects

The desk of your code workspace: projects with their rounds and chats, a conversation with the agent right on the page, and the activity of everything you asked of the workspace.

## How to use it

### Signing in an engine

The chats run on Claude Code (Anthropic), Codex (OpenAI) or Antigravity (Google). Each signs in once, in the settings under {t:settings.engines} ([Engines](help:agents/engines)).

### A new chat

1. On the bar of modules press {t:rail.projects}. On Ponistra OS Desktop, use {t:rail.projects} on the taskbar when pinned there.
2. Find the project. {t:workspace.general} is the workspace as a whole, for chats that belong to no single project.
3. Press the {t:workspace.newChat} icon right of the project's name (its name shows when the mouse rests on it).
4. The form opens in the chat's place (on a phone in place of the list), the cursor already in its field. In the field {t:workspace.newChatText} type the first message, or press {t:speech.dictate} and say it. Images are added as in a message on the page.
5. Below the field stands the {t:workspace.model} the chat will start on, the one it would get anyway: the {t:workspace.defaults.chat} from [Engines](help:agents/engines). To start it on another, press it and choose one; the chat answers on it from its first message, and a model chosen with {t:workspace.startWhen} waits with the command until it starts. When Codex or Antigravity is signed in besides Claude Code, the menu offers the engines: point at an engine and choose its model, and the button then bears the engine's and the model's name.
6. Press {t:workspace.startChat} or Enter, as in a message on the page; until the workspace answers, the button spins and another press sends nothing. The chat starts in the workspace and shows in the form's place. To start it later, press {t:workspace.startWhen} (the section Starting on a condition).

### Back to a chat

1. On the {t:rail.projects} page find the chat under its project. Closed chats stand behind the project's name: press the name.
2. Press the title of a closed chat. It shows beside the list, as a chat in use does.
3. Send it a message and the workspace carries on with it. To carry on with it in the project's terminal instead, type `claude --resume` there and choose it.

### Talking to the agent on the page

1. On the {t:rail.projects} page press a chat. On a phone {t:workspace.view.chat} then opens (icons in the header, which stays in place as the page scrolls, switch between {t:workspace.view.overview} and {t:workspace.view.chat}, each named in its tooltip, and the {t:workspace.view.more} menu beside them offers [{t:workspace.view.memory}](help:agents/memory), {t:workspace.view.hours}, [{t:workspace.view.spend}](help:agents/spend), the terminal and the files); on a computer the list stands in the left column, like the folders beside documents, and the chat to its right, until the {t:workspace.view.memory} button in the row with {t:workspace.view.chat}, replaces it with the agent's memory. Each scrolls on its own, and the list is widened or narrowed by dragging the thin line between the list and the chat. Until you pick one, the coordinator of the latest round is shown.
2. In the field {t:workspace.say} type a message, or press {t:speech.dictate} and say it.
3. For an image, paste it into the field (Ctrl+V), drag it onto the field or press {t:workspace.addImage}. It shows small below the field; {t:workspace.removeImage} takes it off before sending. A right click in the field pastes the clipboard's text where the caret stands, or its image when it holds no text. If the browser does not let the clipboard be read, below the field it says: {t:error.clipboard_refused}
4. Press {t:workspace.send} or Enter; Shift+Enter starts a new line, and on a phone Enter starts a new line, so the button sends; there it and {t:workspace.stop} show by their icons alone, and the frequent words below stand on a row of their own. Until the workspace answers, the button spins and another press sends nothing. For frequent words press {t:workspace.quick.catchup}, {t:workspace.quick.continue} or {t:workspace.quick.handoff}; each is sent at once. A message you send stands at the foot of the conversation at once. Until the agent reads it, it is framed and below it says {t:workspace.unread}. The message joins the conversation when the engine takes it: Claude Code and Codex take it before their next step, and when Codex cannot take it while it works, its work is stopped and the message starts the next; Antigravity takes it when it finishes. Until then {t:workspace.withdraw} (the X in the message) puts it back into the field, before what you had begun to write, so that you can join it to a new one and send it once; images sent with it do not come back. If the agent took it in the meantime, below it says {t:error.already_read} If delivery fails, the reason appears below the message. The notice disappears when the conversation shows a message you sent more than a minute after the failure.
5. For the text of the agent's answer press {t:workspace.copy} below it; a code block has a {t:workspace.copy} of its own in its top right corner, which copies the code alone. The button shows {t:workspace.copied} for a moment, or {t:workspace.copyFailed} if the browser does not allow writing to the clipboard. The start of the agent's answer to your latest message stays in sight as it is written, also when questions open below the conversation or another chat's message or a finished background task starts a turn after it. Once you scroll the conversation yourself, it stays where you leave it; scrolled to its foot, it follows what is written.
6. The {t:workspace.model} the chat runs on stands beside {t:workspace.send}. Press it and choose another; it holds from the next answer. If the chat runs in a terminal, the change waits until it is idle, and the workspace then takes it over. The models offered are those of the engine the chat runs on, and the model stays when the workspace restarts.
7. Beside the model stands the {t:workspace.effort} the chat thinks at, by the name its engine gives it (Low, High, Max). Press it and choose another of those its model offers; it holds from the next answer and stays when the workspace restarts. A chat given another model keeps its effort where that model offers it, and otherwise thinks at {t:workspace.effort.own}, the effort its engine chooses. A model that offers no choice shows no effort.
8. While the agent works or waits for you, {t:workspace.stop} stands beside {t:workspace.send}. Press it and the agent breaks off what it does, as Esc does in the terminal's `claude`; a permission it waited for is refused, and the chat stays open for your next message. A message you sent that it had not read yet is not lost: it starts its next step. A chat working in a terminal is stopped there, so the button is disabled. Pressing the button or typing “stop” pauses automation for this chat, even across a workspace restart. To resume, send “continue” yourself, alone, ahead of an order (“continue and fix this”) or after a short lead-in (“ok, continue”, “ignore the previous message and continue”). The stop holds when the word is negated (“do not continue”), asked as a question (“continue?”) or only cited in quotation marks. The round of a stopped coordinator then starts the chats that waited, each once. Other chats cannot resume it. While it rests so, beside the chat, and in its round, it says {t:workspace.state.stopped}, and in the conversation the place it was stopped says {t:workspace.harness.stopped}.

### Answering a chat that waits

1. On the {t:rail.projects} page, while a chat waits, {t:workspace.waitingForYou} stands at the top of the list (on a phone in {t:workspace.view.overview}, the number beside that button saying how many chats wait).
2. There stands every chat waiting for your answer or permission, with what it asks.
3. To a permission, press {t:workspace.yes} or {t:workspace.no}.
4. A chat asking you questions with offered answers has no buttons there, but a red mark with the number of its questions (Questions for you: 2). Click the chat or the mark and the questions appear in the conversation, each on its own: a heading, the question and a button for each offered answer, its description below it.
5. Press an answer to each question. Where more than one answer may be chosen, each press turns one on or off. Instead of an offered answer you can type your own into the field {t:workspace.ownAnswer} below the question.
6. Once every question that needs one has an answer, press {t:workspace.sendAnswers}. A question the engine leaves optional, as Codex leaves its field for a further answer or note, may stay unanswered. The question then stays in the conversation as the agent's words, with its heading and the offered answers, and your answer below it.
7. To ask a follow-up, type it in the chat and press {t:workspace.send}. Your message leaves the answers blank. If the engine accepts messages during its turn, the form stays open. Otherwise the chat closes the form to take your message.

The same {t:workspace.yes} and {t:workspace.no}, or the same questions, also stand in the conversation when a waiting chat is selected. On a computer the conversation above the questions keeps at least a third of the height, and longer questions scroll within their frame.

### The chat's menu

1. On the {t:rail.projects} page right-click any chat.
2. Choose what it needs:
   - {t:tree.rename} gives the chat a new name of up to 100 characters; `claude --resume` in a terminal lists it under the same name.
   - {t:workspace.handOver} continues the chat in a new one, on the engine and model you choose from the same menu as for a new chat. It is offered while the chat is at rest. {t:workspace.handingOver} stands under the chat while the old engine writes the handoff, and then the new chat opens with the handoff as its first message. The old one is closed and stays in history. A link to the earlier chat stands atop the new one and a link to the continuation atop the old one, so a chain of handoffs is followed both ways. Sending a message while the agent writes the handoff cancels the transfer and keeps the conversation here.
   - {t:workspace.moveUnder} moves the chat under the coordinator of another round of the same project.
   - {t:workspace.auto}, in the coordinator's menu, turns on and off whether the coordinator brings the round's work together by itself.
   - {t:workspace.close} stops a chat in use, in the workspace and in a terminal. A chat of a round stays in the round; any other chat that does not run leaves the project's list and is archived by itself, wherever it was stopped.
   - {t:workspace.archive} takes the chat off the project's list; one in use is closed first, as with {t:workspace.close}. Archiving a round's coordinator ends the whole round, closed or not, and archives its chats with it. An archived chat comes back to the list only once you write to it again, say after `claude --resume` in a terminal, or another chat sends it a message.

### Several chats at once

1. Long-press a chat in a project's list, or click it with {k:Mod}; after that a tap or click adds a chat to the choice or removes it, and {k:Shift} chooses all up to it. The choice bar shows {t:explorer.selected} with the number chosen. {k:Escape} clears the choice and {k:Mod-a} chooses all the project's chats.
2. On the choice bar {t:workspace.close} stops those chosen that are in use and {t:workspace.archive} takes them off the project's list; {k:Delete} archives them too. A right click on a chosen chat offers the same.
3. The chats of a round not yet started are not chosen.
4. The chats of an open round are not chosen one by one either, and the box beside them is disabled: a round is chosen, closed and archived through its coordinator's row, and archiving the coordinator ends all its rounds, in other projects too. Until a round is merged, its chats' work waits in their branches, so a chat closed by hand could stay out of the merge. In the chat itself {t:workspace.stop} and the message field remain, and its menu still offers renaming, handing over and moving into another round.
5. Choosing is open in one project: a choice begun in another project clears the one before.

### A new round

1. On the {t:rail.projects} page press the {t:workspace.newRound} icon right of the project's name.
2. Type the task in {t:workspace.newRoundText} or press {t:speech.dictate} and say it. Leave the field empty to start from the project plan.
3. Under {t:workspace.coordinator}, choose the engine and {t:workspace.model} for the chat that divides the work. The initial choice comes from {t:workspace.defaults.coordinator} in [Engines](help:agents/engines).
4. Under {t:workspace.workers}, choose {t:workspace.sameModel} or select an engine and model for all workers. With {t:workspace.coordinatorChooses}, the coordinator can choose for each task. If it leaves the choice open, the workspace uses its defaults.
5. Press {t:workspace.openRound} or Enter. The coordinator opens in place of the form and divides the work into chats. Press a chat that has yet to start to read its task.

### Favorites by project

1. In {t:workspace.newRound}, choose a model for each role. Choose {t:workspace.sameModel} for a shared model. Choose {t:workspace.coordinatorEffort} and {t:workspace.workerEffort} from the levels the engine offers.
2. Press {t:workspace.saveFavorite}, enter a name and press {t:tree.save}. The favorite is available to you across projects in this workspace.
3. Select an entry under {t:workspace.favorites}. Press {t:workspace.useForProject} to preselect it for new rounds in this project. Press {t:workspace.unpinProject} to return to the workspace defaults. Open chats and scheduled rounds keep their selections.
4. Changing a model or effort switches this round to {t:workspace.customRoles}. Save the new combination under another name to keep it. If you see “{t:workspace.refused.effort_unconfirmed}” the chat stops before its first message.

In {t:workspace.roundHistory}, {t:workspace.favoriteTokens} shows usage for chats started with each favorite in this project. Each session counts once. Input includes cached tokens. Totals cover measured sessions only. The table flags sessions missing a reading and sessions whose settings changed during use.

### Models in a round

1. Press {t:workspace.roundHistory} beside the project name.
2. Open a round. Match {t:workspace.coordinator} and each numbered {t:workspace.worker} to the session, engine, time and state. A worker goes from {t:workspace.state.new} to {t:workspace.assignment.starting} and {t:workspace.assignment.started}. {t:workspace.assignment.replaced} marks a handoff. {t:workspace.assignment.failed} comes with the reason.
3. Compare {t:workspace.requested} with {t:workspace.observed}. {t:workspace.unconfirmed} means the engine has yet to identify the model. The history shows {t:workspace.effort} when the engine reports it and records changes with their times.

### A round of chats

1. On the {t:rail.projects} page find the round under its project. The round begins with the row of {t:workspace.coordinator}, the chat that opened the round and bears its name, and below the coordinator, indented, stand the round's chats.
2. If the chats have not started yet, press {t:workspace.start}. The workspace starts each chat of the round with the task written for it.
3. Press a chat of the round to read it in the conversation on the page.
4. When every chat of the round is done, the coordinator brings the round's work together by itself as soon as it is idle, while {t:workspace.auto} is on in its menu. With it off, write “objedini” to the coordinator when you want it.

5. Once the work is brought together, the check found it green and no push has carried it yet, {t:workspace.push} stands below the coordinator's row instead; when the coordinator has already closed the round, the button stands below its row in the project's list of chats. Press it. The coordinator then pushes the work; a release to production still needs your explicit word in the chat.
6. Once the coordinator says everything is finished (consolidation, plan, memory and the push if you asked for it) and is idle, {t:workspace.close} stands below its row. Press it and the coordinator stops.

### Starting on a condition

1. On the {t:rail.projects} page press the clock ({t:workspace.startWhen}) beside {t:workspace.start} below the coordinator of a round not yet started, or {t:workspace.startWhen} beside {t:workspace.startChat} in the new chat form, once you have written the first message.
2. In the {t:workspace.when.on} field choose when:
   - {t:workspace.when.time}: a day and an hour. For a chat, the {t:workspace.when.repeat} field offers {t:workspace.when.once}, {t:workspace.when.daily} or {t:workspace.when.weekly}.
   - {t:workspace.when.reset}: when the plan's weekly limit resets.
   - {t:workspace.when.below}: when the five-hour window is below the percent in the {t:workspace.when.percent} field.
   - {t:workspace.when.round}: when the round you choose in the {t:workspace.when.which} field closes; offered while another round is open.
   - {t:workspace.when.red}: when the nightly run of all of that project's tests fails.
3. So that the work does not eat the week, turn on {t:workspace.when.pausing} and enter {t:workspace.when.pause}.
4. Press {t:workspace.when.set}. The round or the chat then waits below its project or coordinator, with the condition in words; {t:workspace.cancelWhen} calls it off.

### Moving to another round

1. On the {t:rail.projects} page drag a chat with the mouse onto a round of the same project and let it go. A frame around the round shows that it takes the chat. {t:workspace.moveUnder} in the chat's menu does the same, on a phone too.
2. The chat joins the round. If it was in another round, that round's coordinator is told the chat is no longer its own.
3. The chat and its new coordinator are told of the move as soon as they can read it: once they finish the step they are working on and do not wait for your answer. The chat tells the coordinator its steps and area, and the coordinator leads it like the others and includes it when consolidating.

You can add a chat to a round while its coordinator has an automatic consolidation command waiting. Ponistra withdraws the command and sends it again when all chats, including the new one, have finished and the coordinator is free. If you requested consolidation or {t:workspace.push} yourself, wait for the coordinator to take the command before adding a chat.

When you drag a coordinator onto another round, it joins that round along with all its chats. The previous round disappears from the list and its coordinator sends a status report to the new coordinator. If the previous coordinator has a consolidation or {t:workspace.push} command waiting, let it take the command first. You can move individual chats between different folders of the same project, but both rounds must work in the same folder to merge. You can only move chats within the same project.

### Restarting the workspace

1. On the {t:rail.projects} page press {t:workspace.restart} in the header. On a phone the button shows the restart icon.
2. If no chat is working, the dialog {t:workspace.restartTitle} asks you to confirm: press {t:workspace.restart}. The button then reads {t:workspace.restarting}, and the page comes back once the workspace answers again.
3. If chats are busy, click a chat in the dialog to open it. With {t:workspace.restartFinish} the button reads {t:workspace.restartWaiting} until all chats are idle. The workspace then restarts. {t:workspace.restartForce} interrupts them immediately.
4. While the restart waits, pressing the button again shows the chats still working; {t:workspace.restartCancel} cancels it, and {t:workspace.restartForce} waits no longer.

### Projects beside your work in Ponistra

1. On a computer press {t:rail.projects} on the bar of modules, or pick that command in the search box.
2. The page opens in a window of its own without the bar of modules, placed as a meeting's: over the whole of the largest other screen when the computer has more than one and you allowed window management, otherwise over Ponistra's window. Go on working in Ponistra.

Going to {t:rail.projects} again brings that same window forward rather than opening another. {t:meeting.nextScreen} in the window's header moves it to the next screen and fills it, when the computer has more than one; this needs permission to manage windows in the site's settings. A narrow window has the buttons for the chat and the memory as on a phone, a wide one the list and the chat side by side, the list as wide as you drag its separator, as in Ponistra's tab. A notification of the workspace opens in that window while it is open. The window takes a new version of Ponistra once you put it out of sight or leave it untouched for a minute, and then opens again on the chat or terminal it showed. It waits while the terminal is in front, a message is unsent or a change to a file is unsaved. If the browser does not allow a window of its own, the page opens in Ponistra's tab and says so; pop-ups are allowed in the browser's settings for the site, and the {t:workspace.beside} icon in the header then tries again. On a phone the page opens in the tab. The page can have a theme other than the rest of Ponistra's, in the tab and in its own window: {t:frame.theme.projects} in the account menu ([Theme and language](help:start/appearance)).

### Terminal

1. On the {t:rail.projects} page press the {t:workspace.terminal.open} icon to the right of the project's name.
2. If you have not confirmed who you are in the last 8 hours, confirm it.
3. The terminal opens in the chat's place, in the project's folder. Once you pick a chat of another project, the terminal is that project's. Type commands as in any terminal; Ctrl+C stops a command and Ctrl+V pastes. A right click also pastes the clipboard's text, and when something in the terminal is selected, copies the selection.
4. The {t:workspace.view.terminal} button at the top (on a phone in the {t:workspace.view.more} menu) brings the terminal back while you look at a chat or the memory; a command in it keeps running meanwhile.
5. {t:workspace.terminal.close} at the right above the terminal closes it and ends the shell with everything started in it.

When the connection is lost, say while Ponistra updates, the network stalls or the phone sleeps, below the terminal it says {t:workspace.terminal.lost} The shell keeps running meanwhile, and as soon as the connection is back, the terminal shows everything it wrote in between. When the shell ends (the `exit` command), the terminal closes by itself; the {t:workspace.terminal.open} icon opens a new shell. If you open the same terminal on another device or in another window, it carries on there, and here it says {t:workspace.terminal.taken} {t:workspace.terminal.reopen} brings it back here. If the terminal cannot be opened, below it says: {t:workspace.terminal.unopened} {t:workspace.terminal.reopen} tries again.

### A guest's Docker

A command in the terminal, in a chat or in a script started from them reaches the Docker of a guest on a Ponistra OS machine you manage through Ponistra, without SSH into the guest:

1. `export DOCKER_HOST=$(ponistra-docker office/web)` names the guest by the machine's hostname and the guest's name; `docker` and `docker compose` then work there as on their own Docker, a pipe into `docker run -i` included. `ponistra-docker office/web ps` runs a single `docker` command there.
2. When it cannot, `ponistra-docker` says why and ends with an error: you do not manage the machine, there is no such machine or guest, the guest is not running, the machine is not connected, or its Ponistra OS is older than 0.2.215 and needs an update.

Each connection of `docker` goes over the machine's link to Ponistra and runs in the guest as root, in your name, so every one that changes something is among the machine's tasks. A guest with an owner of its own opens only for that owner. A refusal after that reads as `Error response from daemon: ponistra: …`, and a command whose link falls while it runs ends with an error. The address holds until the workspace restarts, so a script asks `ponistra-docker` for it each time it starts.

### Files

1. On the {t:rail.projects} page press the {t:workspace.files.open} icon to the right of the project's name.
2. The project's folder opens on the [{t:rail.files}](help:files/manager) page, where it also stands in the tree under the guest the workspace runs in, or under {t:files.workspace} while it runs on no computer you manage. When {t:rail.projects} are open in a window of their own beside the app, the folder opens in a new browser tab.
3. Press a file. Text opens in an editor with line numbers and colours by the kind of file; {k:Mod-f} searches it, {k:Mod-z} undoes a change. A PDF, a picture, sound and video open in a new browser tab. An archive, an email message (EML, MSG), contacts (VCF), a calendar (ICS) and a picture the browser does not show (BMP, ICO, TIFF, PSD) open in place of the list with what they hold; other files offer only {t:file.download}.
4. Edit the text. Beside the name stands the warning icon {t:workspace.files.unsaved}.
5. Press {t:workspace.files.save} or {k:Mod-s}. Once the file is written, the icon is {t:workspace.files.saved}.
6. {t:workspace.files.back} returns to the folder.

Making folders, uploading, renaming, copying, moving, deleting, properties and ZIP work as on every source of [{t:rail.files}](help:files/manager).

A file that is not text or is larger than 1 MB does not open in the editor: beside its size it says {t:workspace.files.binary} or {t:workspace.files.large} A folder with nothing in it says {t:workspace.files.empty}

If you changed a file and then go back to the folder or go to another, Ponistra asks {t:workspace.files.discard} with the note {t:workspace.files.discardBody} {t:workspace.files.discardConfirm} drops the changes, and cancelling keeps you in the file.

### Time worked

1. On the {t:rail.projects} page press {t:workspace.view.hours} in the row with {t:workspace.view.chat} (on a phone in the {t:workspace.view.more} menu).
2. The latest month shows the time by project, {t:workspace.hours.total} and {t:workspace.hours.wall}, and below, under {t:workspace.hours.days}, the same by day, each project in a column of its own.
3. For another month pick it in the {t:workspace.hours.month} field.
4. Writing to Clockify or TaskStreamer and removing transcripts are set up with {t:workspace.hours.settings} ([Writing the time worked](help:agents/hours)).

## How it works

The list is put together from the workspace itself: a project is every folder with Git at the workspace's root and in its folders whose name starts with an underscore (`_tools/public-gate`), but for the archive `_archive`, so a new folder appears by itself. A project bears the name of its plan (“Plan DIDA” → DIDA), without one its folder's name with a capital first letter. Projects stand in alphabetical order and keep their place while they are worked on, and beside each stand the chats in use; a chat of an open round stands only in its round, and once the round is closed under its coordinator, indented. To the right of the project's name, on the same line, are the small buttons {t:workspace.newRound}, {t:workspace.newChat}, {t:workspace.terminal.open} and {t:workspace.files.open}. The project's plan opens with {t:workspace.openPlan} from the project's menu (right-click or a long press on its name). A project not being worked on is moved with {t:workspace.others.put} from the project's menu (right-click or a long press on its name): it stands at the bottom under {t:workspace.others}, with the number of such projects, and opens on a click. As soon as a chat or a round starts in it, it returns to the main list by itself and stays there; {t:workspace.others.back} brings it back by hand. The choice is kept with the account, the same on every device. {t:workspace.general} is always at the top. Clicking a project's name shows the rest of its 5 latest chats too, each with the rest of its round, the number beside the name saying how many. The page follows the workspace: when a chat starts or stops working, stops at a question, a round changes or a project's check ends, the page updates by itself, on every device it is open on.

Each of your messages and each of the agent's answers in a chat bears at its top the time it was written, your pinned latest question left of its text, and where the day changes, a line naming the day stands above its first message.

The workspace installs Claude Code on its first start with Claude Code's own installer, into the workspace's home, and from there Claude Code updates itself. The chats and the terminal run the same program with the same sign-in, kept in the workspace, so signing in once serves both. It reaches Ponistra with a key the workspace gets by itself when it starts, so Ponistra's MCP server needs no sign-in ([Connecting an outside agent](help:agents/connecting)).

The workspace runs the chats itself: it holds one Claude Code process for each, and the page is where you talk to them. The chat is kept in the workspace, so `claude --resume` in its terminal carries on with the same chat; the workspace then lets its process go, as one chat never runs in two processes. Should it run in two all the same, the workspace stops the older one as soon as it is idle. A message to a chat working in a terminal waits until it finishes its step, and the workspace then takes it over. After a restart the workspace carries on with the chats it ran by itself. A chat of an open round and its coordinator, cut short by the restart in the middle of a step, are told to go on from where they stopped; one you stopped yourself waits for you.

The workspace runs a chat on Codex or Antigravity the same way, over the Agent Client Protocol: Codex through the adapter `codex-acp`, Antigravity through `agy acp`. A Codex chat starts in its auto review mode, where it changes the project's files and runs commands, asking only about what Codex's own review finds unsafe; an Antigravity chat in its auto mode, where it changes the project's files and runs commands in a sandbox of its own without asking, and asks only before a command that must leave that sandbox. Ponistra's own tools run on either without asking, as on Claude Code. The engine keeps the chat itself; the workspace records beside it what was said, so the chat is read, counted and named in the list like one of Claude Code, and when the workspace starts it again, the engine tells all of it anew, including what was said in a terminal meanwhile. Codex takes a follow-up question during a turn when its adapter supports steering. The answer appears as it arrives. If the engine cannot take a message during a turn, the message waits for the next turn. The workspace updates Codex and its adapter at every start, and Antigravity updates itself. Coordinators and workers can start on different engines.

Ponistra keeps the goal, confirmed decisions, open questions, facts, actions and next step for each chat. The agent can update them with `working_state`. When you change engines, Ponistra asks the old engine to summarise the work without using tools or editing the plan or shared memory. The new engine receives the working state automatically. If the old engine cannot answer, the new one receives the saved state and a path to the transcript for any missing details. It takes the same role in the round and the coordinator is told. An interrupted handoff starts again after a workspace restart.

At the start of a chat and when you send a new task to an idle chat, Ponistra looks for relevant project memory. It sends a matching supplement with your message when the selection changes.

The conversation on the page shows your last two questions and everything after them; {t:workspace.earlier} at the top brings the ones before, and your latest question stays pinned at the top while you read below it; {t:frame.expand} beside a long one shows it whole, {t:frame.collapse} folds it to one line. Your messages stand on the right, those sent while the agent worked included, the agent's on the left with its formatting (bold, code, lists, tables), what the tool itself told the agent (a background task finished, a message from another session arrived, the conversation was compacted) as a short line in the middle, and consecutive tool calls folded into one line with the number of tools, which opens on a click; the conversation then scrolls so the opened list is in view, its start kept at the top. While the agent works the conversation is read again every five seconds, otherwise when the agent finishes a step. A message does not go through Ponistra's AI: each is a row in Ponistra's database, and the workspace hands it to that chat's process, as if you had typed it. Images go with the message; beside a message with images the conversation on the page shows how many. An image larger than 1568 pixels on its longer side is scaled down before it is sent. {t:workspace.yes} and {t:workspace.no} answer a permission, and questions with offered answers get an answer each: the chat receives them as if you had chosen them in the terminal's `claude`. A notification on the phone of such a chat bears its first question and has no buttons, but opens the chat.

Every chat has two lines. The first holds its title, state and the time of its last change; state and time each keep a column of their own, the same down the whole list, so a title too long is cut short with an ellipsis before them. The second, smaller, holds {t:workspace.coordinator} for a round's coordinator, the session's name where it differs from the title, and two measures:

- {t:workspace.changes}: how many files this chat changed that hold uncommitted changes, with the lines added and removed. The files counted are those the agent wrote with its editing tools; a change made by a command in the terminal is not seen there. The chats of a round work in the same tree, so the measure says how much uncommitted work stands in that chat's files. The workspace reads the tree beside the page, at most every fifteen seconds, so the measure appears a moment after the chat does and may trail a change by that long.
- {t:workspace.context}: how many tokens the agent read last, in thousands. Above 300,000 the number is marked ({t:workspace.contextLarge}), as every next step then costs several times a step in a fresh chat.

At the top of the list, under the heading {t:workspace.host}, stands the state of the server the workspace runs on, each value beside its icon and as a share: {t:workspace.host.cpu} (the load over the last minute against the server's processor threads), {t:workspace.host.memory}, {t:workspace.host.swap} (when the server has it) and the {t:workspace.host.disk} the projects are on. From 90% a value is red. Hold the pointer on a value to see how much of the whole is in use, and on the processor its load and number of threads. The workspace measures the server each time the page reads it: when it opens, at every change the page shows and when you return to it. A click on the values ({t:workspace.host.measure}) measures at once; while a measure is under way it is greyed out.

Below it stand the plan limits of every engine signed in for which you did not untick {t:workspace.engines.limits} in the settings under {t:settings.engines}, each under its company's name (Anthropic, OpenAI) and in the same look, each limit as a bar with the share spent: {t:workspace.limits.session} (the five-hour window, when there is one), {t:workspace.limits.week} and the weekly limit of a single model, such as Fable. From 80% the bar is red. Right of the share stands when the limit resets: the hour alone when it is today, the date as well otherwise. When Claude Code runs on several accounts (see [Engines](help:agents/engines)), every account stands under Anthropic, each under its name with its own limits, and the one the chats run on now is in bold and marked with a dot. An account's name is a button that switches it off and on: chats run only on those left on, the limits of one switched off stand faded, and while all are on the rule chooses. When credits paid apart from the plan are on, {t:workspace.limits.credits} stands below with the amount, and when a model past its limit runs on credits, {t:workspace.limits.spending} in red instead, with the amount. The workspace measures the limits itself, every five minutes and after a step of a chat it runs, with the engine's own program, spending no token and with no sign-in outside it, and the page refreshes itself after each measure. On the right of the heading's line stands {t:workspace.limits.measured} with the time of the last measure. A click on the bars or on the time ({t:workspace.limits.measure}) measures at once and shows the new state within a second or two. Codex reports the five-hour and weekly limits of its ChatGPT plan. An engine not signed in does not stand there.

The rest of the weekly limit that regular work would not spend before the reset is spent by the workspace itself, on an audit of one project. When the account the chats run on measures its limits, Ponistra estimates how much of the week will be left: the rest of the week less the spending so far per hour until the reset. If at least what one audit costs is left and no chat runs on another account, it starts a chat on the strongest model the account offers (Fable, and Opus when Fable's weekly limit is nearly full) on a project worked on in the last seven days that has no open round and no other work in its plan; the project whose score is oldest, or that has none, comes first. That chat only measures: it writes the project's score into its plan and the findings as steps, changing no code. Ponistra closes it as soon as it has spent the estimated rest, when the chats move to another account or when the weekly limit resets. A project whose audit finished that week does not come up again, and after an audit that was cut or failed the next one waits an hour.

A project's plan is the board titled “Plan <name>” you can read. The plan “Plan OPUS” also belongs to the folders `opus-library` and `opus-player`, as a project's name also matches the beginning of a folder; such a project bears its folder's name.

A project with checks (the folder `.git/ponistra-check`) shows below its name, in red, a nightly run of every test that failed: {t:workspace.gate.night} {t:workspace.gate.failed}, the number of tests that failed and its time. A push waits for the tests its change reaches, the browser's among them, so what it lets through has passed them. A failure for a tree that is not the last one pushed carries {t:workspace.gate.older}. A push runs the tests the night failed again; once a check has passed them all, the nightly failure no longer stands in red. The night also looks for known vulnerabilities in the dependencies production runs, those with a fixed release; such a failure stays red until a later night finds none. While everything passes, nothing stands there.

A round is a set of chats in one project that the coordinator opened at once, each with its own task. The coordinator is given the round's name by itself, the round's goal in a few words it chose while dividing the work (“Kod: limiti i memorija”), in its round and in the list of sessions; a round without a name calls its coordinator {t:workspace.coordinator}. A chat whose task has not been sent yet bears the title from its task's first line. Beside each chat of the round stand its state and the time of its last change:

- {t:workspace.state.new}: the task is written in but not sent yet. Pressing such a chat shows its whole task.
- {t:workspace.state.working}: the agent is working.
- {t:workspace.state.compacting}: the agent is compacting a chat that reached the edge of its context, and goes on from the summary. Under the row, and in the open conversation, a bar shows how far it has come on the usual length, the middle of the last compactions in the workspace, and beside it both times in minutes and seconds (0:40 / 1:14). When a compaction takes longer, the bar stays near its end and reads {t:workspace.compacting.over}; before the first compaction has ended, the bar only pulses, beside the time gone by.
- {t:workspace.state.background}: the agent finished its turn, but a command it started in the background, such as a check or another Claude Code, still runs.
- {t:workspace.state.waiting}: the agent waits for your answer or permission. Hold the pointer over the mark to see what it waits for.
- {t:workspace.state.idle}: the agent has finished and waits for the next message.
- {t:workspace.state.done}: a chat of a round at rest said with Ponistra's tool `report_to_round` that its task is done. What it reported stands under its row. Two minutes after it reported and went quiet the workspace stops it, so a round that takes long holds no chat that only waits, and a restart of the workspace does not start it again; it stays in its round, and a message from you or its coordinator starts it anew.
- {t:workspace.state.unreported}: a chat of a round at rest has not said where its task stands. Each chat of a round is told with its task to report when it is done or needs your decision, whichever engine runs it; one that reported it waits for your decision shows {t:workspace.state.waiting}, with what it waits for under its row. Once it works again, it shows its work until it rests.
- {t:workspace.state.closed}: the chat runs neither in the workspace nor in a terminal.
- {t:workspace.state.cut}: the chat stopped before it answered, as a restart of the workspace, an error or {t:workspace.stop} cut its step short. It is not done until it answers.

{t:workspace.push} sends your instruction to the coordinator. Automatic consolidation, messages from other chats and notices wait until the agent has finished answering you. Until the coordinator has taken it, a line under the round's line names the word sent to it, and {t:workspace.push} is not offered. {t:workspace.push}, {t:workspace.restart}, the terminal and saving a file ask you to confirm who you are first if you have not in the last 8 hours.

{t:workspace.auto} is on for every new round. When every chat of the round is done and the coordinator is not working, the coordinator gets “objedini sam od sebe” and brings the round together without asking; if it was still working then, it gets it as soon as it stops. A chat is done once it has reported so and rests ({t:workspace.state.done}); a chat that has not reported, one that works again and one cut short ({t:workspace.state.cut}) are not, and a coordinator cut short does not get the word either. A word the coordinator had not taken before the round closed is no longer handed over. Should it meet a question, an error or a chat still working, it stops and tells you; the round then waits for you. A push never goes by itself. Once the round closes, its chats and the coordinator stay on the list until you close the coordinator with {t:workspace.close}, even once they no longer run; a message starts any of them again. Only then are the round's chats closed and archived, together with the coordinator. An archived chat you open again later stays on the list.

A command sent to a chat (a message, an answer, a new name, {t:workspace.close}, consolidation, {t:workspace.push}, {t:workspace.archive} or {t:workspace.stop}) stands at the foot of that chat with its state until it is carried out: {t:workspace.progress.sent}, {t:workspace.progress.taken} (the workspace received it) or {t:workspace.progress.failed} with the reason; once {t:workspace.progress.done}, it goes. When archiving fails, the reason also shows below the project's heading. The state changes by itself, on every device.

While the workspace does not answer, for example while its server restarts, the top of the page says so, with the time the page is from. The page then shows the projects, the rounds and the last 30 of your messages in each listed chat, with the answers, as they were at that time, and the memory can be read and edited. A message and a new chat you send then are marked {t:workspace.held} and go by themselves, in the order you wrote them, once the workspace answers; until then you can withdraw them. The terminal, the files and the other commands are available only once it answers.

When the workspace's server fails, its standby copy on the other server takes over at the same address, and the workspace answers again from that copy, as it was when it was last taken, a few minutes before the failure. What was said after that is not in the copy: those messages and answers stay in their chats, marked {t:workspace.state.lost} and greyed, and a chat begun after it stays on the list with that state, read-only. Your messages that waited for the workspace go to it all the same, and one to a chat the copy does not have fails with the reason. A chat of a round that was working carries on from the copy by itself; another chat cut off shows {t:workspace.state.cut} and carries on with a message. What the copy lacks stays on the page for a week.

The worker choice belongs to the coordinator you opened. It takes precedence over a different choice in the task and leaves other projects and chats unchanged. Choosing the same model leaves the effort for each chat independent. The history shows open rounds and the 30 most recently closed rounds of this project. The saved assignment details omit the task text and report text.

While the round holds unsent chats that were not started, the {t:workspace.start} button stands below the coordinator's row. When the coordinator closes the round, the round leaves the page and its chats stand indented under the coordinator. The workspace stops neither them nor the coordinator by itself, as after bringing the round together it still updates the plan and the memory, pushes, releases and restarts: once all is finished, it writes so into the round's file, and the page then offers it {t:workspace.close} while it is idle, which closes it and its round's chats. A new word you send it from the page ({t:workspace.push}, consolidation or a message) withdraws that offer until it says it is finished again. A coordinator stopped carries on with a message from the page or in a terminal.

A restart makes the workspace again from its Docker Compose definition, with its newest image, and with it everything else that definition holds. It cuts off every chat; those the workspace runs it carries on with by itself, and the others carry on with a message or in a terminal. So a restart does not go by itself while a chat works or waits for you, but asks you. Only a chat the workspace runs is told to finish; a chat open in a terminal would get the message only once it stops, so the restart just waits for it. The workspace waits for pending decisions and for agents to finish answering your messages. While a {t:workspace.check} (the nightly run) or a {t:workspace.release} runs in the workspace, the dialog names them and offers no restart, forced or not. A run going outside the workspace, such as the nightly one on the server, is not cut off by a restart. A Claude Code process a chat started (`claude -p` from its command, a helper) is not a chat of its own to the workspace but that chat's work: while it runs, that chat stands as {t:workspace.state.background}, and the restart's dialog names it.

The terminal is the workspace owner's bash shell: it sees the same files, Git, Docker and tools. Each project has a shell of its own in the workspace. It lives until it ends by itself or you close it with {t:workspace.terminal.close}; going to another page, another project's terminal, closing the browser or a lost connection leave it running, and the {t:workspace.terminal.open} icon takes you back into it with everything it wrote in between. Restarting the workspace ends every shell. Docker Compose in it refuses to start, stop or recreate the workspace's own project, as that would stop the shell running the command halfway and leave the workspace down; {t:workspace.restart} does it from outside. What the shell writes goes through Ponistra to the browser; the workspace remembers only the last two megabytes of each shell's output, in memory, for coming back to it. The terminal's colours follow the interface's theme. On a computer the terminal is as tall as the page, on a phone three fifths of the screen. At most eight terminals can be open at once.

The workspace itself reads and writes the files; Ponistra only carries them and stores nothing. Every path holds only within the project's folder: a symbolic link leading out, one leading nowhere and an item that is neither a file nor a folder are listed but do not open. What is renamed, moved or deleted is the item itself, a link and never what it points at. The `.git` folder at the project's root is not shown and nothing changes in it. Saving writes the whole file at once, with the same permissions, and only while the disk still holds what the editor loaded: a chat or another session may write to the same tree. If the file changed meanwhile, it says {t:workspace.files.changed} {t:workspace.files.reload} loads what is on the disk now and drops your changes, and {t:workspace.files.overwrite} writes yours over it. While a change is unsaved and the file changes on the disk, the editor keeps your text; otherwise it shows the new content when the page reads it again. An uploaded file appears whole or not at all, and one by a name already in the folder is refused. Deleting is permanent: Ponistra's trash does not keep it, and a folder goes with everything in it.

The workspace measures the time worked by itself from the chats' transcripts it already reads: every chat's, those run in a terminal too, each moment a chat wrote down, a message, an answer or a tool. The moments of one project, from all its chats, make a block of work until more than 15 minutes pass between two; a block lasts at least 2 minutes and counts on the day it began, by Croatian time. Projects worked on at once each count in full, so a day's {t:workspace.hours.total} may pass 24 hours; {t:workspace.hours.wall} is the time any project was worked on, without overlap. The project is the folder in the workspace's root the chat began in, also when it began in a subfolder of it; a chat in the root itself counts under {t:workspace.general}. Every minute the workspace reads what is new in the transcripts and tells Ponistra, which keeps the time in its database with a mark of how far each transcript was read; what was once kept stays when a chat's transcript is deleted, and reading the same transcript again counts nothing twice. The page refreshes by itself when new time arrives.

The workspace checks the condition every minute and on every change it reports to the page. Time is Croatian time, so a repeating chat starts at the same hour after the clocks change too. After each start a repeating chat waits for the next time, and every start is a new chat; any other condition starts once. The weekly reset, the five-hour threshold and a red nightly run count only from the moment you set the condition, so a state from before does not meet it. With several Claude accounts the five-hour threshold reads the account chats run on at the time, and the weekly reset the account they ran on when you set the condition, so moving to an account whose week began later is no reset. With {t:workspace.when.pause} set, the workspace stops the chats the condition started as soon as the weekly limit of the account they run on reaches that percent, and {t:workspace.paused} shows below the round; once the weekly window of the account chats run on is below it again, also because they moved to another account, each stopped chat is told to finish its work. A chat you closed meanwhile stays closed. The command of a repeating chat stands at the foot of its latest chat as {t:workspace.progress.waiting}.

A project can also call a chat of its own, with no one at the page: its code writes a file `<topic>.json` into the folder `.git/ponistra-call` of its tree, with the words for the chat as `text` and, if it wishes, a `model` and an `account`, one of your Claude accounts by its id. The topic is a short name in lower-case letters, digits and hyphens, such as `run-tests`. Each topic of a project has one chat. While that chat is on the page, the words go to it as a message, also while it works; once it is closed or archived, the next call starts a new chat, named after the topic, in the project's folder. A call that names an account keeps its chat on that account from then on, whichever account the other chats run on, until you remove the account. A call to a chat that waits for your answer or works in a terminal waits until the chat can read it. The workspace removes each call it carried out. One it cannot carry out it removes too and leaves `<topic>.refused` beside it with the reason: no words, a model the chats do not offer, or an `account` the workspace does not keep.

A change in the workspace also sends its owner a push notification: a chat waits for a decision, a round is ready, a round was consolidated, the browser's or the nightly run failed, and the round's coordinator finished a step with a message or waits for your input. It also tells you when the plan's weekly limit or a model's own limit passes 80%, and when a model past its limit starts spending credits, each once per week of the limit. A chat of a round that reported it waits for your decision is told by what it reported, and its notification opens the chat. The notification of a chat or coordinator that waits for an answer or permission carries the buttons {t:workspace.yes} and {t:workspace.no}, which answer as in the chat on the page, without opening Ponistra; if the answer does not go through, the Projects page opens. Which notifications arrive is set in [Notifications](help:account/notifications).

## Limits

- {t:workspace.refused.round_workers_unavailable} Check the workspace version. The worker menu appears once the workspace supports it.
- {t:workspace.refused.invalid_worker} {t:workspace.refused.invalid_workers} Select an engine and model together. The coordinator must supply one entry per task.
- {t:workspace.refused.invalid_engine} {t:workspace.refused.model_unconfirmed} Check the engine's sign-in and the available models.
- {t:workspace.refused.start_failed} {t:workspace.refused.start_interrupted} Check the round history for tasks that started before you repeat a task.
- {t:workspace.refused.prompt_failed} Open the worker's conversation and check what it completed before sending the task again.

The page exists only for the owner of the code workspace.

- {t:error.not_the_owner} Only the user it was assigned to sees the workspace.
- {t:error.workspace_not_linked} The installation has no workspace token. The installation's administrator links the workspace on the server, as the installation guide describes.
- {t:error.workspace_unreachable} The workspace is not running, or its token differs from the installation's. It also shows for a few seconds during a restart.
- {t:error.workspace_slow} The workspace took the command but, under load, did not answer in time. The command's line shows what became of it as soon as the workspace says; a message to a chat and a new chat wait until then and are handed on once.
- {t:error.no_round} The round was closed and removed meanwhile. The page updates by itself.
- {t:error.round_closed} The coordinator has already closed the round, so it is no longer started or brought together.
- {t:error.round_started} The round has already started, so it takes no condition any more.
- {t:error.no_condition} The round or the chat has started meanwhile, or its condition was called off.
- {t:error.invalid_when} The time has passed or carries no time zone, the percent is not between 1 and 100, or the round waited on does not exist.
- {t:error.no_chat} The chat no longer exists in the workspace.
- {t:error.no_project} The folder is not a project of the workspace.
- {t:error.unknown_folder} The project is no longer in the workspace. Close the files and open them from the project in the list.
- {t:error.outside} The path leads out of the project's folder through a symbolic link; open files outside the project in the workspace's terminal.
- {t:error.invalid_path} The path is not valid.
- {t:error.not_found} {t:error.file_missing} The file or folder was deleted or renamed meanwhile; refresh the list.
- {t:error.file_exists} An item by that name already stands in the folder.
- {t:error.invalid_file_name} A name holds no slash and is at most 255 bytes long.
- {t:error.not_permitted} The user the workspace runs as may not read or write that file or folder.
- {t:error.too_large} The text grew past 1 MB, so it is not saved from the editor.
- {t:error.asked} The coordinator was already sent a word it has not taken yet.
- {t:error.not_waiting} The chat got its answer meanwhile.
- {t:error.chat_working} The chat is in the middle of a step, and its agent takes no new message until the step ends.
- {t:error.chat_busy} A command such as renaming a busy chat can expire after an hour. Your messages stay in the queue.
- {t:error.no_agent} Claude Code, which runs the chats, is not installed in the workspace. The workspace installs it when it starts and tries again at every start while it is missing, so {t:workspace.restart} tries again.
- {t:error.not_ended} The chat's process did not stop.
- {t:workspace.refused.not_signed_in} Codex or Antigravity is not signed in in the workspace, or its sign-in did not succeed, so a chat on it does not start; sign it in in the settings under {t:settings.engines}.
- {t:workspace.refused.not_installed} The engine is not installed yet; the workspace installs it at the first sign-in.
- {t:workspace.refused.not_signing_in} The sign-in has ended meanwhile or the workspace was restarted, so the address or code has nowhere to go; start the sign-in again.
- {t:workspace.refused.invalid_address} Codex takes only the address the browser sent you to, `http://127.0.0.1:1455/auth/callback?…`, and Antigravity a code without spaces.
- {t:workspace.refused.timed_out} More than 15 minutes passed since the sign-in to Codex began.
- {t:workspace.refused.not_started} The engine did not start its sign-in; what it said is in the workspace's log.
- {t:error.too_many_images} A message takes at most four images; the rest are not added.
- {t:error.image_type} The image is not PNG, JPEG, GIF or WebP.
- {t:error.image_too_large} The image is larger than 3.75 MB even scaled down. A GIF is not scaled down.
- {t:error.image_unread} The browser could not scale the image down.
- {t:error.invalid_images} A message takes only images you uploaded yourself, of an allowed kind and size.
- {t:error.known_command} The workspace has already received the same command.
- {t:error.invalid_command} The workspace does not know that command.
- {t:error.invalid_session} The command carries no valid chat id.
- {t:error.invalid_round} The command carries no valid round id.
- {t:error.workspace_busy} Something started running between opening the page and confirming.
- {t:error.restart_running} The previous restart is still going.
- {t:error.restart_waiting} A restart already waits for the chats to finish; press the button to cancel or force it.
- {t:error.no_docker} The workspace has no access to Docker, so the restart button is not shown; an installation gets it only when the agent was given Docker.
- {t:error.not_in_docker} The workspace was not started as a Docker container.
- {t:error.not_from_compose} The workspace was not started through Docker Compose, so there is no definition to make it again from.
- {t:error.compose_moved} The folder holding the workspace's definition was moved after it started. Start it once from the new folder on the machine that runs it, outside the workspace (`docker compose up -d --force-recreate`), and the button works by itself again.
- {t:error.restart_failed} Docker Compose could not make the workspace again; what it said stands in the workspace's log, and the workspace goes on running as before.

A chat without a title, such as one with no answer yet, is not on the list. Each engine's limits are those of one plan, the one it is signed in with in the workspace, so chats outside it spend them too; the page shows the last measure, at most five minutes old. Claude Code gives this as an experimental figure, so a shape the workspace does not know shows as {t:workspace.limits.unread} rather than as a zero. When the workspace cannot read the server's state, {t:workspace.host.unread} stands in place of the values. Antigravity takes Ponistra's tools only through a program the workspace starts beside it, which carries them to Ponistra; a chat on it reaches them as the others do. Antigravity keeps its limits per group of models: Gemini gives the session and the week, as Claude Code does, and the Claude and GPT models Antigravity also offers stand in one row under that name, at the fuller of their five-hour and weekly windows, once one of them has been used.

## Related

- [Writing the time worked](help:agents/hours)
- [Token spend](help:agents/spend)
- [Engines](help:agents/engines)
- [Agent's memory](help:agents/memory)
- [Connecting an outside agent](help:agents/connecting)
- [Spoken commands](help:start/voice)
- [Notifications](help:account/notifications)
- [The application frame](help:start/overview)
