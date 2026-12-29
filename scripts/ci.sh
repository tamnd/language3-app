#!/usr/bin/env bash
# All checks of this repository. The workflow ci.yml runs this script. Run it before you open a pull request.
set -euo pipefail
cd "$(dirname "$0")/.."

python3 scripts/changes.py check ${CHANGES_BASE:+--base "$CHANGES_BASE"}
python3 scripts/style.py
npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
npm run --silent check
npm run --silent types
npm test --silent
npm run --silent build
npm run --silent screen
npm run --silent offline
npm run --silent writing
echo "ci: all checks passed"
