#!/usr/bin/env sh
# Every test (scripts/check.sh --full) over main, or the commit named, in a worktree of its own
# (.worktrees/full), so that no tree in use is read: each night from cron. Runs wait for each
# other; the output is kept in .git/ponistra-check/full.log. The audit of known vulnerabilities
# runs each night even over a tree that has passed, as advisories appear without a commit.
#
#   scripts/check-full.sh [commit]
set -eu
cd "$(git rev-parse --show-toplevel)"

common=$(git rev-parse --path-format=absolute --git-common-dir)
store=$common/ponistra-check
full=${common%/.git}/.worktrees/full
mkdir -p "$store"

# A Python advisory with no fixed release yet is listed without failing the night, which turns
# red the day its fix is published.
pip_audit='timeout 600 uvx -q pip-audit==2.10.1 --disable-pip -r requirements.lock --progress-spinner off \
    -f markdown --desc off >/tmp/audit.md
found=$?
cat /tmp/audit.md
[ "$found" = 0 ] && exit 0
grep -q "^Name | Version | ID | Fix Versions" /tmp/audit.md || exit 1
awk -F"|" "/^--- /{rows = 1; next} rows && \$4 ~ /[0-9]/ {fixable = 1} END {exit fixable}" /tmp/audit.md'

# Known vulnerabilities in what production runs: the Python locks, the npm packages of the
# frontend and printer without their tools, the Go the recorder and tunnel call. Each has a
# deadline, as a hung advisory database would otherwise hold the night's lock.
audit() {
  failed=0
  for package in backend ocr; do
    echo "audit: $package"
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/$package:/w:ro" -w /w \
      ghcr.io/astral-sh/uv:0.13.12-python3.14-trixie-slim sh -c "$pip_audit" || failed=1
  done
  node=$(docker build -q --target node frontend) || failed=1
  for package in frontend printer; do
    echo "audit: $package"
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/$package:/w:ro" -w /w "$node" \
      timeout 600 npm audit --omit=dev --no-update-notifier || failed=1
  done
  go=$(sed -nE 's/^FROM[[:space:]]+(golang:[^[:space:]]+).*/\1/p' recorder/Dockerfile)
  docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e GOPATH=/tmp/go -e GOCACHE=/tmp/cache \
    -v "$PWD:/w:ro" -w /w "$go" sh -c '
      timeout 900 go install golang.org/x/vuln/cmd/govulncheck@v1.11.0 || exit 1
      failed=0
      for package in recorder tunnel; do
        echo "audit: $package"
        (cd "$package" && timeout 600 /tmp/go/bin/govulncheck ./...) || failed=1
      done
      exit "$failed"' || failed=1
  return "$failed"
}

# The audit's outcome as a stage of the night that the Projects page and a push read: `audit` in
# failed.json, and the tree's line in `full` turned red by it, or green again once it passes over
# a tree whose tests have passed.
night_audit() {
  docker run --rm -i -u "$(id -u):$(id -g)" -v "$store:/store" \
    ghcr.io/astral-sh/uv:0.13.12-python3.14-trixie-slim python3 - "$tree" "$1" <<'PY'
import json, pathlib, sys

tree, failed = sys.argv[1], sys.argv[2] != "0"
path = pathlib.Path("/store/failed.json")
night = json.loads(path.read_text()) if path.exists() else {}
if night.get("tree") != tree:
    if not failed:
        sys.exit()
    night = {"tree": tree, "stages": [], "pytest": [], "e2e": [], "flaky": []}
night["stages"] = [each for each in night["stages"] if each != "audit"] + ["audit"] * failed
path.write_text(json.dumps(night, indent=1) + "\n")
PY
  now=$(TZ=Europe/Zagreb date '+%Y-%m-%d %H:%M')
  if [ "$1" != 0 ]; then
    echo "$tree failed $now" >>"$store/full"
  elif [ "$(tail -n 1 "$store/full" 2>/dev/null | cut -d ' ' -f 1,2)" = "$tree failed" ] &&
    grep -q "^$tree passed " "$store/full"; then
    echo "$tree passed $now" >>"$store/full"
  fi
}

exec 9>"$store/full.lock"
flock 9
commit=$(git rev-parse --verify "${1:-main}^{commit}")
tree=$(git rev-parse "$commit^{tree}")

status=$(mktemp)
trap 'rm -f "$status"' EXIT
(
  trap 'echo "$?" >"$status"' EXIT
  echo "check-full: $(git log -1 --format='%h %s' "$commit" | cut -c 1-100), $(TZ=Europe/Zagreb date '+%Y-%m-%d %H:%M')"
  [ -d "$full" ] || git worktree add -q --detach "$full" "$commit"
  cd "$full"
  git checkout -q --force --detach "$commit"
  git clean -q -fd
  audited=0
  audit || audited=1
  tested=0
  if grep -q "^$tree passed " "$store/full" 2>/dev/null; then
    echo "check-full: $(git rev-parse --short "$commit") has passed in full already"
  else
    ln -sfn ../../.env .env
    scripts/gen-revision.sh
    scripts/check.sh --full || tested=1
  fi
  night_audit "$audited"
  [ "$audited" = 0 ] || echo "check-full: the audit found a known vulnerability with a fix" >&2
  exit $((audited | tested))
) 2>&1 | tee "$store/full.log"
exit "$(cat "$status")"
