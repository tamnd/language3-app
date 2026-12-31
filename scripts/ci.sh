#!/usr/bin/env bash
# All checks of this repository. The workflow ci.yml runs this script. Run it before you open a pull request.
# The checks that do not need each other run at the same time. Each one has its own log, and all of them run to the end.
set -euo pipefail
cd "$(dirname "$0")/.."

logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
names=() jobs=()

start() { # start NAME COMMAND...: run one check in the background
  local name=$1
  shift
  "$@" >"$logs/$name" 2>&1 &
  names+=("$name") jobs+=("$!")
}

finish() { # wait for each check, and print its log
  local i bad=0
  for i in "${!jobs[@]}"; do
    if wait "${jobs[$i]}"; then echo "ci: ${names[$i]}: good"; else echo "ci: ${names[$i]}: FAILED" && bad=1; fi
    sed 's/^/  /' "$logs/${names[$i]}"
  done
  names=() jobs=()
  return "$bad"
}

start changes python3 scripts/changes.py check ${CHANGES_BASE:+--base "$CHANGES_BASE"}
start style python3 scripts/style.py
start packages npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
finish

for name in check types test build lessons; do start $name npm run --silent $name; done
finish

# These four open the built app and the built lessons in Chrome.
for name in screen offline writing lessons-screen; do start $name npm run --silent $name; done
finish
echo "ci: all checks passed"
