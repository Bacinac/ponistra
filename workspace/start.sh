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
[ $# -gt 0 ] || set -- "$HOME"
for root; do :; done
export PONISTRA_ROOT="$root"
exec node /etc/ponistra/projects.mjs
