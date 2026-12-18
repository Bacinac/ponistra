#!/bin/sh
set -eu
: "${PONISTRA_PUBLIC_URL:?not set: where the installation is reached from outside}"
: "${PONISTRA_WORKSPACE_TOKEN:?not set: what the installation asks for the projects with}"
# ssh and ssh-keygen take the home from the user's entry, not from HOME, which compose sets to
# the same path as on the host.
sed "s|^owner:.*|owner:x:$(id -u):$(id -g):Owner:$HOME:/bin/bash|" /etc/passwd.base > /tmp/passwd
export PATH="$HOME/.local/bin:$PATH"
node /etc/ponistra/agent.mjs &
# Claude Code's own installer puts it into the home once, before the service that measures its
# plan starts, and from there it updates itself.
if [ ! -x "$HOME/.local/bin/claude" ]; then
	{ curl -fsSL https://claude.ai/install.sh | bash >/dev/null; } \
		|| echo "start: Claude Code did not install; chats are refused with no_agent until the next start installs it" >&2
fi
# Codex and its ACP adapter do not update themselves: once the owner has signed in to Codex, each
# start brings them to their latest releases before any chat of theirs starts again.
# Zed's adapter, deprecated for ACP's own, holds the same command name, so it leaves first.
if [ -x "$HOME/.local/bin/codex-acp" ]; then
	if [ -d "$HOME/.local/lib/node_modules/@zed-industries/codex-acp" ]; then
		npm uninstall --global --prefix "$HOME/.local" --no-audit --no-fund @zed-industries/codex-acp >/dev/null
	fi
	npm install --global --prefix "$HOME/.local" --no-audit --no-fund @openai/codex@latest @agentclientprotocol/codex-acp@latest >/dev/null \
		|| echo "start: Codex did not update; its chats run on the release already installed" >&2
fi
[ $# -gt 0 ] || set -- "$HOME"
for root; do :; done
export PONISTRA_ROOT="$root"
exec node /etc/ponistra/projects.mjs
