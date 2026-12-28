# Engines

The accounts of the engines that run the chats in Projects, Claude Code (Anthropic), Codex (OpenAI) and Antigravity (Google), and whether each one's usage stands in the side bar of Projects.

## How to use it

### Adding an engine

1. Open the account's settings and under {t:settings.ai} choose {t:settings.engines}.
2. In the menu {t:workspace.engines.add} right of the heading, choose the engine's company. The workspace then starts that engine's official sign-in; Codex and Antigravity are also installed the first time, which takes a minute or two.
3. When the link {t:workspace.engines.open} shows, open it, sign in and allow access.
4. Copy what the sign-in shows at its end: Anthropic and Google show a code, while Codex sends you to an address starting with `http://127.0.0.1:1455/`, which the browser does not open, so copy the whole address from the browser's bar.
5. Paste the code or the address into the field {t:workspace.engines.address} and press {t:workspace.engines.finish}. Once signed in, the engine stands in the list under {t:settings.engines}, with the engine's name and its plan when the engine reports it.

If the sign-in does not start, the reason stands below, and {t:workspace.engines.signIn} starts it again. {t:tree.cancel} closes the sign-in.

### Claude accounts

Claude Code can run on several plans, each on its own account, and the workspace chooses itself which one the chats run on.

The workspace verifies memory evidence with Claude Code on the subscription assigned to the chat or the active Claude account. The reviewer receives the proposed record, or for a change to a record already there only what it changes, and the cited passage in an isolated turn with no tools. The verification requires a signed-in Claude account. Without one, or when the reviewer's answer cannot be read, the agent hears that the review is unavailable and the record is not written.

1. Under {t:workspace.accounts} press {t:workspace.accounts.add}.
2. Type the {t:workspace.accounts.name}, for instance the plan's name, and press {t:workspace.engines.signIn}.
3. When {t:workspace.engines.open} shows, open it in a browser signed in to that account and allow access.
4. Paste the code the page shows into {t:workspace.engines.address} and press {t:workspace.engines.finish}. The account stands in the list.
5. In the row's menu ({t:tree.actions}), {t:workspace.accounts.makeStandard} sets the account the chats run on when there is no reason for another, and {t:workspace.accounts.remove} removes it once you answer the question {t:workspace.accounts.removeTitle} The account then {t:workspace.accounts.removeWarning} While no account has been added, it says {t:workspace.accounts.none} Beside an account stands {t:workspace.accounts.active} while the chats run on it and {t:workspace.accounts.standard} for the default.

Which accounts the chats may run on is set in the side bar of Projects: each account's name above its limits is a button that switches it off and on again, and the limits of one switched off stand faded. While all are on, the rule chooses; among several left on it chooses only among them, and the only one on holds every chat on it. The last account on cannot be switched off.

### Usage in the side bar

1. Find the engine in the list under {t:settings.engines}.
2. Tick or untick {t:workspace.engines.limits}. The choice is saved at once.

### Default models

1. Under {t:workspace.defaults} choose the {t:workspace.defaults.chat} and the {t:workspace.defaults.coordinator} among the models Claude Code offers. The choice is saved at once.
2. A new chat with no model chosen starts on the model for chats, and a new round's coordinator on the model for coordinators. The same holds for a round's chats whose coordinator named no model, for scheduled chats and for chats a project calls without a model.

### Default effort

1. Under {t:workspace.defaults.effort} every model of a signed-in engine that offers a choice stands with the efforts it may think at, by the names its engine gives them. Choose one, or {t:workspace.effort.own} to leave the model at what its engine chooses. The choice is saved at once.
2. A new chat, a round's coordinator, a handed-over chat and a chat given another model think at the default effort of the model they run on, unless the chat's own effort was chosen in its conversation and the model offers it.

### Personal favorites

Save both roles and their effort levels under one name in [Projects](help:agents/projects). Under {t:workspace.favorites}, each combination lists the projects that use it by default. To remove a favorite in use, open the new round form in each of those projects and press {t:workspace.unpinProject}. Then press the button to remove the favorite beside its name in the engine settings. The history and measured usage are retained.

## How it works

The engine keeps its sign-in itself in the workspace, with its official tool (`claude auth login`, Codex's sign-in, `agy acp --login`); Ponistra only carries the code or address you paste and holds none of the engine's tokens.

A Claude account signs in with the token `claude setup-token` issues for a year. The sign-in runs in a temporary folder of its own, so it leaves the owner's sign-in in the workspace alone, and the workspace keeps the token to itself, in a file only it reads, and gives it to a chat as it starts. A `claude` the chat starts in its shell, say a script's `claude -p`, runs on the chat's account too, not on the owner's own sign-in. Ponistra never sees the tokens.

With at least one account, Ponistra decides after every measure which one the chats run on, in this order:

1. The only account left on in the side bar, while it is the only one; accounts switched off are left out of the choice.
2. An account other than the default whose remaining weekly limit would not be spent by its reset at the pace the chats spend it, counting that the five-hour window allows no more than one window's spending in five hours. Such an account stays first until its weekly limit resets. Of several, the one whose weekly limit resets first.
3. The default account.
4. Any other account with room, the one resetting first.

An account has room while its weekly limit is below 100 % and its five-hour window below 95 %. So the chats move to another account when the default is full or another account's five-hour window nears its end, and come back once the window resets. An idle chat moves at once, a working one after its turn, going on in the same chat. A chat a limit stopped mid-task goes on by itself once the account it runs on has room, another account included. When no account has room, the chats wait for a reset. One model's full weekly limit, Fable's for instance, does not fill the account's: chats on other models go on on the same account.

A chat a project called for an account of its choosing (Projects, the call from a project's code) is left out of this choice: it stays on that account until a later call names another or you remove the account, and after a limit stopped it, it goes on once that account has room again.

The workspace reads each account's limits from the chats' own answers; an account whose measure is old, the active one after five minutes and the others after half an hour, it measures with one short question to the smallest model. A model's own limit, Fable's for instance, is told only in answers of that model, so the workspace keeps the last one it heard, through a restart too, until its reset.

The workspace keeps the default models, so they hold for the chats it starts with no page open as well. A model a round names, one chosen in the form and one in a project's call come first. Until a default model is chosen, a chat gets Claude Code's own default. The section stands only once Claude Code is at hand and has told its models.

The side bar of Projects shows the usage of every engine signed in for which you did not untick {t:workspace.engines.limits}, each under its company's name and in the same look. An engine not signed in does not stand in the side bar. The choice is your account's and reaches every open page of Projects at once.

## Limits

- Only the owner of the workspace has this page.
- There is no signing an engine out here; a sign-in lasts until the engine itself drops it.
- {t:workspace.refused.invalid_address} What was pasted is not an address or code of that sign-in; the sign-in stays open for another try.
- {t:workspace.refused.not_signing_in} The sign-in has ended meanwhile or the workspace was restarted; choose the engine again.
- {t:workspace.refused.not_started} The engine did not give a link in time; try again.
- {t:workspace.refused.timed_out} The sign-in took too long; start it again.
- {t:workspace.refused.not_installed} The engine could not be installed in the workspace.
- When no engine is signed in, it says: {t:workspace.engines.none}
- {t:workspace.refused.invalid_name} An account's name has 1 to 40 characters on one line.
- {t:workspace.refused.name_taken} Each account has a name of its own.
- {t:workspace.refused.code_refused} The account's page did not accept the code, for instance as it is incomplete or from an earlier sign-in.
- {t:workspace.refused.not_kept} The sign-in gave no token; start it again.
- {t:workspace.refused.no_account} and {t:workspace.refused.invalid_account} The account was removed meanwhile.
- An account's pace is known only once the chats on it have spent at least two per cent of its weekly limit; until then it counts as one to spend, so the chats move to it to measure it.

## Related

- [Projects](help:agents/projects)
- [Token spend](help:agents/spend)
