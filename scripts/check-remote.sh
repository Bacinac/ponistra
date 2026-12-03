#!/usr/bin/env sh
# scripts/check.sh hands itself here when `git config ponistra.checkHost` names a host:
#
#   scripts/check-remote.sh <host> [check.sh's arguments]
#
# The check runs on that host over the very tree check.sh would take here, in a clone of its own
# per worktree (~/ponistra-check/<worktree>/<worktree>, so that the stack keeps its name), with the
# host's own Docker and inside its systemd slice ponistra-check.slice. .git/ponistra-check here stays
# the only record: what a check reads is sent before it, what it notes comes back after it, and
# lines it appended are appended here, so that checks of other worktrees meanwhile keep theirs.
set -eu
host=$1
shift
cd "$(git rev-parse --show-toplevel)"
name=$(basename "$PWD")
common=$(git rev-parse --path-format=absolute --git-common-dir)
store=$common/ponistra-check
mkdir -p "$store"
exec 9>"$store/tree-$name.lock"
flock -n 9 || {
  echo "check: another check of this tree is running; waiting for it" >&2
  flock 9
}

ssh="ssh -o BatchMode=yes -o ControlMaster=auto -o ControlPath=$HOME/.ssh/cm-%C -o ControlPersist=120"
export GIT_SSH_COMMAND="$ssh"
place=ponistra-check/$name
clone=$place/$name
remote=$clone/.git/ponistra-check
appended="passed full browser corpus"

bring_back() {
  rsync -a -e "$ssh" --include='/*' --exclude='*/' "$host:$remote/" "$run/back/" || return
  for file in $appended; do
    [ -f "$run/back/$file" ] || continue
    sent=0
    [ ! -f "$run/sent/$file" ] || sent=$(wc -l <"$run/sent/$file")
    tail -n "+$((sent + 1))" "$run/back/$file" >>"$store/$file"
  done
  [ ! -f "$run/back/push.log" ] || cat "$run/back/push.log" >>"$store/push.log"
  for file in map.json failed.json; do
    [ -f "$run/back/$file" ] || continue
    cmp -s "$run/back/$file" "$run/sent/$file" 2>/dev/null || mv "$run/back/$file" "$store/$file"
  done
  for file in "$run/back/"*-servers.log; do
    [ ! -f "$file" ] || mv "$file" "$store/"
  done
  rsync -a --delete -e "$ssh" --include='/*-results/***' --exclude='*' "$host:$remote/" "$store/" || return
  rsync -a -e "$ssh" --include='*.webp' --exclude='*' "$host:$clone/help-shots/" "${common%/.git}/help-shots/"
}

$ssh "$host" "mkdir -p $place && { [ -d $clone/.git ] || git init -q $clone; } && mkdir -p $remote" || {
  echo "check: $host cannot be reached; PONISTRA_CHECK_HERE=1 scripts/check.sh runs this check here" >&2
  exit 1
}

run=$(mktemp -d "$store/remote.XXXXXX")
started=
finish() {
  status=$?
  trap - EXIT INT TERM HUP
  [ -z "$started" ] || bring_back || status=1
  rm -rf "$run"
  exit "$status"
}
stop() {
  $ssh "$host" "kill -TERM \$(cat $place/pid) 2>/dev/null" || true
  exit 130
}
trap finish EXIT
trap stop INT TERM HUP

# The tree check.sh takes, and main, whose trees are the bases it chooses from.
cp "$(git rev-parse --git-path index)" "$run/index"
GIT_INDEX_FILE="$run/index" git add -A
tree=$(GIT_INDEX_FILE="$run/index" git write-tree)
commit=$(GIT_AUTHOR_NAME=check GIT_AUTHOR_EMAIL=check@localhost GIT_COMMITTER_NAME=check \
  GIT_COMMITTER_EMAIL=check@localhost git commit-tree "$tree" -m check </dev/null)
git push -q --force "$host:$clone" "$commit:refs/check/tree" "main:refs/check/main"
$ssh "$host" "cd $clone && git checkout -q --force --detach refs/check/tree && git clean -q -fd &&
  rm -f help-shots/*.webp .git/ponistra-check/push.log"

# What check.sh reads, as it stood when sent: the lines it appends are those past it.
mkdir "$run/sent" "$run/back"
for file in $appended map.json failed.json; do
  [ ! -f "$store/$file" ] || cp "$store/$file" "$run/sent/$file"
done
rsync -a --delete --include='/*' --exclude='*/' -e "$ssh" "$run/sent/" "$host:$remote/"

# The installation's settings without its secrets: the stack is thrown away after the check.
awk -F= '
/^(PONISTRA_SECRET_KEY|POSTGRES_PASSWORD|RESTIC_PASSWORD|PONISTRA_LIVEKIT_SECRET|PONISTRA_WORKSPACE_TOKEN)=/ {
  "openssl rand -hex 32" | getline secret
  close("openssl rand -hex 32")
  print $1 "=" secret
  next
}
{ print }' .env | $ssh "$host" "cat >$clone/.env"
[ ! -f backend/revision.json ] || $ssh "$host" "cat >$clone/backend/revision.json" <backend/revision.json

arguments=
for argument in "$@"; do
  arguments="$arguments '$argument'"
done
started=1
# The images are built from the tree each time (BuildKit keeps what did not change). Every service
# of the stack, the `run` ones too, lives in the slice, whose ceiling the host sets once.
$ssh "$host" "set -e
cd $clone
systemctl cat ponistra-check.slice >/dev/null 2>&1 || { echo 'check: $host has no ponistra-check.slice' >&2; exit 1; }
export PONISTRA_RUN=/nonexistent COMPOSE_FILE=compose.yaml:compose.override.yaml:\$PWD/compose.check.yml
docker compose --profile check config --services |
  awk 'BEGIN { print \"services:\" } { print \"  \" \$0 \":\"; print \"    cgroup_parent: ponistra-check.slice\" }' >../slice.yml
COMPOSE_FILE=\$COMPOSE_FILE:\$HOME/$place/slice.yml docker compose --profile check build -q
unset PONISTRA_RUN
echo \$\$ >../pid
exec env PONISTRA_CHECK_REMOTE=1 COMPOSE_FILE=compose.yaml:compose.override.yaml:\$HOME/$place/slice.yml sh scripts/check.sh$arguments"
