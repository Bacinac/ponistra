#!/usr/bin/env sh
# scripts/check.sh hands itself here when `git config ponistra.checkHost` names a host:
#
#   scripts/check-remote.sh <host> [check.sh's arguments]
#
# The check runs on that host over the very tree check.sh would take here, with the host's own
# Docker and inside its systemd slice ponistra-check.slice. There one bare repository
# (~/ponistra-check/ponistra.git, seeded from GitHub) holds a worktree per worktree here, named the
# same so that the stack keeps its name, and a record of its own beside it (<name>.state), so that
# every tree's objects go over once. .git/ponistra-check here stays the only record: what a check
# reads is sent before it, what it notes comes back after it, and lines it appended are appended
# here, so that checks of other worktrees meanwhile keep theirs.
#
# The check runs there detached from the ssh session (<name>.log, <name>.exit) and is followed
# from here, again after a dropped connection: the tunnel to sx50 drops for seconds now and then,
# which would otherwise end a check of a quarter of an hour. What a check of this tree left running
# there when its caller here went (the workspace replaced) is stopped as the next one starts.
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

ssh="ssh -o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o ControlMaster=auto -o ControlPath=$HOME/.ssh/cm-check-$name-%C -o ControlPersist=120"
export GIT_SSH_COMMAND="$ssh"
place=ponistra-check
repo=$place/ponistra.git
state=$place/$name.state
shots=$place/$name.shots
appended="passed full browser corpus"

# tar over ssh, not rsync, which neither 210 nor the workspace container has.
bring_back() {
  $ssh "$host" "cd $state && find . -maxdepth 1 -type f | tar -cf - -T -" | tar -C "$run/back" -xf - || return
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
  for results in $($ssh "$host" "cd $state && find . -maxdepth 1 -type d -name '*-results'"); do
    rm -rf "${store:?}/$results"
    $ssh "$host" "cd $state && tar -cf - $results" | tar -C "$store" -xf - || return
  done
  $ssh "$host" "cd $shots && find . -name '*.webp' | tar -cf - -T -" | tar -C "${common%/.git}/help-shots" -xf -
}

seed=$(git remote get-url origin 2>/dev/null | sed -n 's#^git@github\.com:#https://github.com/#p')
$ssh "$host" "mkdir -p $place && { [ -d $repo ] || git clone -q --bare '$seed' $repo || git init -q --bare $repo; }
cd $place && if [ -f $name.group ] && kill -TERM -\$(cat $name.group) 2>/dev/null; then
  echo 'check: stopping the check of this tree its caller left running on $host' >&2
  while kill -0 -\$(cat $name.group) 2>/dev/null; do sleep 1; done
fi" || {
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
  $ssh "$host" "kill -TERM -\$(cat $place/$name.group) 2>/dev/null" || true
  exit 130
}
trap finish EXIT
trap stop INT TERM HUP PIPE

# The tree check.sh takes, as a commit whose parents carry the trees it may choose its base from,
# which only this repository holds. A fixed date keeps each the same commit, sent once.
export GIT_AUTHOR_NAME=check GIT_AUTHOR_EMAIL=check@localhost GIT_AUTHOR_DATE='@0 +0000'
export GIT_COMMITTER_NAME=check GIT_COMMITTER_EMAIL=check@localhost GIT_COMMITTER_DATE='@0 +0000'
cp "$(git rev-parse --git-path index)" "$run/index"
GIT_INDEX_FILE="$run/index" git add -A
tree=$(GIT_INDEX_FILE="$run/index" git write-tree)
parents=
for base in $(for file in passed full browser; do tail -n 30 "$store/$file" 2>/dev/null; done | cut -d ' ' -f 1 | sort -u); do
  if [ "$base" = "$tree" ] || ! git cat-file -e "$base^{tree}" 2>/dev/null; then continue; fi
  parents="$parents -p $(git commit-tree "$base" -m base </dev/null)"
done
# shellcheck disable=SC2086
commit=$(git commit-tree "$tree" $parents -m check </dev/null)
# The push carries a check, not a publication: the pre-push hook would start this check again.
git push -q --no-verify --force "$host:$repo" "$commit:refs/check/$name"
$ssh "$host" "set -e
cd $place
[ -e $name/.git ] || { rm -rf $name; git -C ponistra.git worktree prune; git -C ponistra.git worktree add -q --detach ../$name $commit; }
git -C $name checkout -q --force --detach $commit
git -C $name clean -q -fd
rm -rf $name.shots
mkdir -p $name.shots $name.state
rm -f $name.state/push.log"

# What check.sh reads, as it stood when sent: the lines it appends are those past it.
mkdir "$run/sent" "$run/back"
for file in $appended map.json failed.json; do
  [ ! -f "$store/$file" ] || cp "$store/$file" "$run/sent/$file"
done
tar -C "$run/sent" -cf - . | $ssh "$host" "find $state -maxdepth 1 -type f -delete && tar -C $state -xf -"

# The installation's settings without its secrets: the stack is thrown away after the check.
awk -F= '
/^(PONISTRA_SECRET_KEY|POSTGRES_PASSWORD|RESTIC_PASSWORD|PONISTRA_LIVEKIT_SECRET|PONISTRA_WORKSPACE_TOKEN)=/ {
  "openssl rand -hex 32" | getline secret
  close("openssl rand -hex 32")
  print $1 "=" secret
  next
}
{ print }' .env | $ssh "$host" "cat >$place/$name/.env"
[ ! -f backend/revision.json ] || $ssh "$host" "cat >$place/$name/backend/revision.json" <backend/revision.json

arguments=
for argument in "$@"; do
  arguments="$arguments '$argument'"
done
# The images are built from the tree each time (BuildKit keeps what did not change). Every service
# of the stack, the `run` ones too, lives in the slice, whose ceiling the host sets once and whose
# 16 processors the browser's workers and pytest's share. The browser keeps check.sh's four
# workers: the stack's one backend process serves them all, and eight failed a tenth of the tests
# on time (VR14, 5.12.2026).
# The networks have addresses of their own, 64 each of the check's 1024 in 172.16.0.0/16: Docker
# gives each 4096 and more, with no room for two checks beside the host's other stacks, and asked
# for fewer (0.0.0.0/26) takes them from the host's own LAN.
block=$(($(printf %s "$name" | cksum | cut -d' ' -f1) % 64 * 4))
$ssh "$host" "cat >$place/$name.run.sh" <<EOF
set -e
cd \$HOME/$place/$name
systemctl cat ponistra-check.slice >/dev/null 2>&1 || { echo 'check: $host has no ponistra-check.slice' >&2; exit 1; }
slice=\$HOME/$place/$name.slice.yml
export PONISTRA_RUN=/nonexistent COMPOSE_FILE=compose.yaml:compose.override.yaml:\$PWD/compose.check.yml
docker compose --profile check config --services |
  awk 'BEGIN { print "services:" } { print "  " \$0 ":"; print "    cgroup_parent: ponistra-check.slice" }' >\$slice
docker compose --profile check config --networks | sort |
  awk 'BEGIN { print "networks:" } { printf "  %s:\n    ipam: { config: [{ subnet: 172.16.%d.%d/26 }] }\n", \$0, $block + int((NR - 1) / 4), (NR - 1) % 4 * 64 }' >>\$slice
COMPOSE_FILE=\$COMPOSE_FILE:\$slice docker compose --profile check build -q
unset PONISTRA_RUN
exec env PONISTRA_APP_UID=\$(id -u) PONISTRA_APP_GID=\$(id -g) PONISTRA_CHECK_REMOTE=1 PONISTRA_CHECK_STORE=\$HOME/$state PONISTRA_CHECK_RECORD=$store PONISTRA_CHECK_SHOTS=\$HOME/$shots \\
  PONISTRA_CHECK_PYTEST=8 \\
  COMPOSE_FILE=compose.yaml:compose.override.yaml:\$slice sh scripts/check.sh$arguments
EOF
# Its own process group (<name>.group), which stop() and the next check end whole.
$ssh "$host" "cd $place && rm -f $name.exit $name.group && : >$name.log &&
  { setsid sh -c 'echo \$\$ >$name.group; sh $name.run.sh; echo \$? >$name.exit' >>$name.log 2>&1 </dev/null & } &&
  while [ ! -f $name.group ]; do sleep 0.2; done"
started=1

# What the check writes, from where the connection last dropped; a tee that cannot write any more
# has lost its caller. Given up after ten minutes away.
: >"$run/log"
away=0
while :; do
  # In the background: the shell runs its traps only once a foreground command ends, and wait
  # gives way to them at once.
  $ssh "$host" "cd $place && tail -c +\$(($(wc -c <"$run/log") + 1)) -F --pid=\$(cat $name.group) $name.log 2>/dev/null" |
    tee -a "$run/log" &
  wait $! || stop
  if outcome=$($ssh "$host" "cat $place/$name.exit 2>/dev/null || echo running"); then
    away=0
    [ "$outcome" = running ] || exit "$outcome"
  else
    away=$((away + 1))
    if [ "$away" -ge 60 ]; then
      echo "check: $host has been unreachable for ten minutes; the check there goes on alone" >&2
      exit 1
    fi
    sleep 10 &
    wait $!
  fi
done
