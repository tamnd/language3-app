#!/usr/bin/env bash
# Make dist/lessons.tar.gz, the file that the site takes from a release. docs/lessons.md says what is in it.
# usage: scripts/lessons-release.sh HANDBOOK
#
# HANDBOOK is a folder with language3-handbook. Its file audio.toml says which books have a sound.
# The script needs Node, uv and a network for the packages, the fonts and the sound.
set -euo pipefail
cd "$(dirname "$0")/.."

handbook=$(cd "$1" && pwd)
work=$PWD/build-lessons
audio=$work/audio
mkdir -p "$audio" dist

rm -rf "$work"/{units,fonts,lessons}
(cd "$handbook" && uv run -q --locked python scripts/audio.py --out "$audio")
# A book needs only its own folder, so the books come at the same time.
find "$handbook/books" -name book.yaml -printf '%h\0' | sort -z | (cd "$handbook" && uv run -q --locked \
  xargs -0 -n 4 -P "$(nproc)" python -m press.web --out "$work/units" --pictures pictures --audio "$audio" --)
uv run -q scripts/lesson-fonts.py --units "$work/units" --out "$work/fonts" --cache "$work/ttf"
npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
node scripts/lessons.mjs --units "$work/units" --pictures "$handbook/pictures" --audio "$audio" --fonts "$work/fonts" --out "$work/lessons"
tar -C "$work" -czf dist/lessons.tar.gz lessons
ls -l dist/lessons.tar.gz
