#!/usr/bin/env sh
# Every test (scripts/check.sh --full) over main, or the commit named, in a worktree of its own
# (.worktrees/full), so that no tree in use is read: each night from cron. Runs wait for each
# other; the output is kept in .git/ponistra-check/full.log.
#
#   scripts/check-full.sh [commit]
set -eu
cd "$(git rev-parse --show-toplevel)"

common=$(git rev-parse --path-format=absolute --git-common-dir)
store=$common/ponistra-check
full=${common%/.git}/.worktrees/full
mkdir -p "$store"

exec 9>"$store/full.lock"
flock 9
commit=$(git rev-parse --verify "${1:-main}^{commit}")
if grep -q "^$(git rev-parse "$commit^{tree}") passed " "$store/full" 2>/dev/null; then
  echo "check-full: $(git rev-parse --short "$commit") has passed in full already"
  exit 0
fi

status=$(mktemp)
trap 'rm -f "$status"' EXIT
(
  trap 'echo "$?" >"$status"' EXIT
  echo "check-full: $(git log -1 --format='%h %s' "$commit" | cut -c 1-100), $(TZ=Europe/Zagreb date '+%Y-%m-%d %H:%M')"
  [ -d "$full" ] || git worktree add -q --detach "$full" "$commit"
  cd "$full"
  git checkout -q --force --detach "$commit"
  git clean -q -fd
  ln -sfn ../../.env .env
  scripts/gen-revision.sh
  scripts/check.sh --full
) 2>&1 | tee "$store/full.log"
exit "$(cat "$status")"
