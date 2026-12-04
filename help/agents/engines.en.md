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

### Usage in the side bar

1. Find the engine in the list under {t:settings.engines}.
2. Tick or untick {t:workspace.engines.limits}. The choice is saved at once.

## How it works

The engine keeps its sign-in itself in the workspace, with its official tool (`claude auth login`, Codex's sign-in, `agy acp --login`); Ponistra only carries the code or address you paste and holds none of the engine's tokens.

The side bar of Projects shows the usage of every engine signed in for which you did not untick {t:workspace.engines.limits}, each under its company's name and in the same look. An engine not signed in does not stand in the side bar. The choice is your account's and reaches every open page of Projects at once.

## Limits

- Only the owner of the workspace has this page.
- Antigravity reports no plan limits, so the side bar has nothing to show for it.
- There is no signing an engine out here; a sign-in lasts until the engine itself drops it.
- {t:workspace.refused.invalid_address} What was pasted is not an address or code of that sign-in; the sign-in stays open for another try.
- {t:workspace.refused.not_signing_in} The sign-in has ended meanwhile or the workspace was restarted; choose the engine again.
- {t:workspace.refused.not_started} The engine did not give a link in time; try again.
- {t:workspace.refused.timed_out} The sign-in took too long; start it again.
- {t:workspace.refused.not_installed} The engine could not be installed in the workspace.
- When no engine is signed in, it says: {t:workspace.engines.none}

## Related

- [Projects](help:agents/projects)
- [Token spend](help:agents/spend)
