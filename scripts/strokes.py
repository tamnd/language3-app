#!/usr/bin/env python3
"""Make a pack with strokes from a folder of language3-data. The packs in test/strokes come from this script.

usage: python3 -I scripts/strokes.py LANGUAGE FOLDER OUT
       python3 -I scripts/strokes.py ja ../language3-data/strokes/kanjivg test/strokes

docs/writing.md describes the pack. `lhb pack` must write the same bytes, and then this script can go.
"""

import hashlib
import json
import pathlib
import sys


def strokes_pack(folder, language):
    """The bytes of the pack and its licence. The pack has the full text of the licence and the credit."""
    source = json.loads((folder / "source.json").read_text(encoding="utf-8"))
    about, *characters = map(json.loads, (folder / "strokes.jsonl").read_text(encoding="utf-8").splitlines())
    notice = (folder / source["licence_file"]).read_text(encoding="utf-8")
    pack = {"schema": 1, "language": language, "licence": about["licence"], "notice": notice, "about": about,
            "characters": characters}
    return (json.dumps(pack, ensure_ascii=False, separators=(",", ":")) + "\n").encode(), about["licence"]


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    language, folder, out = sys.argv[1], *map(pathlib.Path, sys.argv[2:])
    data, _ = strokes_pack(folder, language)
    path = out / f"{language}-strokes.{hashlib.sha256(data).hexdigest()[:16]}.json"
    path.write_bytes(data)
    print(f"{path}: {len(data)} bytes")
