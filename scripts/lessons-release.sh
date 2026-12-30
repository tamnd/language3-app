#!/usr/bin/env bash
# Make dist/lessons.tar.gz, the file that the site takes from a release. docs/lessons.md says what is in it.
# usage: scripts/lessons-release.sh HANDBOOK [AUDIO]
#
# HANDBOOK is a folder with language3-handbook. AUDIO has a folder with the sound of each book, and it can be missing.
# The script needs Node, uv and a network for the packages and the fonts.
set -euo pipefail
cd "$(dirname "$0")/.."

handbook=$(cd "$1" && pwd)
audio=${2:-$handbook/audio}
mkdir -p "$audio" build-lessons dist
audio=$(cd "$audio" && pwd)
work=$PWD/build-lessons

rm -rf "$work"/{units,fonts,lessons}
(cd "$handbook" && uv run -q --locked python -m press.web books --out "$work/units" --pictures pictures --audio "$audio")
uv run -q scripts/lesson-fonts.py --units "$work/units" --out "$work/fonts" --cache "$work/ttf"
npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
node scripts/lessons.mjs --units "$work/units" --pictures "$handbook/pictures" --audio "$audio" --fonts "$work/fonts" --out "$work/lessons"
tar -C "$work" -czf dist/lessons.tar.gz lessons
ls -l dist/lessons.tar.gz
