#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["fonttools==4.63.0", "brotli==1.2.0"]
# ///
"""Make the fonts for the signs of the lessons, with only the signs that the lessons use.

usage: uv run scripts/lesson-fonts.py --units FOLDER --out FOLDER [--cache FOLDER]

--units has one folder for each book, with the files of `python -m press.web` of language3-handbook.
--cache has the full fonts. The script loads a font that is not there, and it checks the hash of each one.
"""

import argparse
import hashlib
import json
import re
import urllib.request
from pathlib import Path

from fontTools import subset

GOOGLE = "https://raw.githubusercontent.com/google/fonts/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl"
WENKAI = "https://raw.githubusercontent.com/lxgw/LxgwWenkaiGB/v1.530/OFL.txt"
FONTS = {
    "ja": (
        "KleeOne-Regular.ttf",
        f"{GOOGLE}/kleeone/KleeOne-Regular.ttf",
        "bf4063f030cc2ae6adf0a11424a1888e5c0eb4438f1f6d02f52294af868e9b3a",
        f"{GOOGLE}/kleeone/OFL.txt",
    ),
    "zh": (
        "LXGWWenKaiGB-Regular.ttf",
        "https://github.com/lxgw/LxgwWenkaiGB/releases/download/v1.530/LXGWWenKaiGB-Regular.ttf",
        "5561d48097d92e5ab99fe7b1459d381bbcdff533bfc479207b089c6860c3990e",
        WENKAI,
    ),
}
# Han, the two kana, their marks, and the wide marks between sentences.
SIGN = re.compile(r"[　-ヿ㐀-鿿豈-﫿！-･𠀀-𯿿]")


def load(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": "font-fetch/1.0"})
    with urllib.request.urlopen(request, timeout=120) as answer:
        return answer.read()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--units", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--cache", type=Path, default=Path("fonts-cache"))
    args = parser.parse_args()
    signs: dict[str, set[str]] = {target: set() for target in FONTS}
    for file in sorted(args.units.glob("*/*.json")):
        text = file.read_text(encoding="utf-8")
        target = json.loads(text)["book"]["target"]
        if target in signs:
            signs[target].update(SIGN.findall(json.dumps(json.loads(text), ensure_ascii=False)))
    args.out.mkdir(parents=True, exist_ok=True)
    args.cache.mkdir(parents=True, exist_ok=True)
    for target, (name, url, digest, licence) in FONTS.items():
        if not signs[target]:
            continue
        full = args.cache / name
        if not full.exists():
            full.write_bytes(load(url))
        if hashlib.sha256(full.read_bytes()).hexdigest() != digest:
            raise SystemExit(f"{full}: the hash is not right")
        note = args.out / f"signs-{target}-OFL.txt"
        note.write_bytes(load(licence))
        out = args.out / f"signs-{target}.woff2"
        options = subset.Options(flavor="woff2", layout_features=[], hinting=False, notdef_outline=True)
        font = subset.load_font(str(full), options)
        cutter = subset.Subsetter(options)
        cutter.populate(text="".join(sorted(signs[target])))
        cutter.subset(font)
        subset.save_font(font, str(out), options)
        missing = [x for x in sorted(signs[target]) if ord(x) not in font.getBestCmap()]
        print(f"{out}: {len(signs[target])} signs, {out.stat().st_size} bytes" + (f", not there: {missing}" if missing else ""))


if __name__ == "__main__":
    main()
