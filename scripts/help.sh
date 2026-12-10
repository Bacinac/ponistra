#!/usr/bin/env sh
# scripts/help.py in the backend's image, the tree at /tree and Ponistra OS's beside it at /os
# (check, seen, gaps, sync); `check ponistra-os` is what Ponistra OS's gate runs from its own tree.
set -eu
cd "$(dirname "$0")"
cd "$(git rev-parse --show-toplevel)"
OS="$(dirname "$PWD")/ponistra-os"
if [ -d "$OS" ]; then set -- -v "$OS:/os:ro" backend /tree/scripts/help.py "$@"; else set -- backend /tree/scripts/help.py "$@"; fi
exec docker compose run --rm --no-deps -T --user "$(id -u):$(id -g)" --entrypoint python \
	-e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/tree" "$@"
