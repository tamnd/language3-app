#!/usr/bin/env python3
"""Make the test vectors of the engine with the Python code of the tool `lhb`.

usage: python scripts/vectors.py COURSES [--check]

COURSES is a copy of language3-courses. Run it in an environment that has `lhb`, as `uv run --with lhb@URL`.
A person writes test/cases/<code>.yaml: a small course and what the engine must say. This script adds to it:
- `rules`: the fields of languages/<code>/language.yaml that the engine reads
- `lines`: each answer grammar as the list of its answers
- `normal`: the normal form of each text of the file, and of 200 texts of random letters
With --check it changes nothing, and it fails when a file in test/vectors/ is old.
"""

import json
import pathlib
import random
import sys

import yaml
from lhb.grammar import read
from lhb.text import Rules

FIELDS = ("spaces", "fold", "case", "typo_from", "same", "joined_by", "marks", "plain", "marks_missing", "endings",
          "readings")
ODD = " \u3000\t.,!?\u2019'\u00b7-\u3002\uff0c\uff1f\uff21"
HERE = pathlib.Path(__file__).parent.parent / "test"


def load(path):
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def noise(code, letters, same):
    """Texts of random letters, spaces and punctuation. The seed is fixed, so each run gives the same texts."""
    dice = random.Random(code)
    parts = [*letters, *letters.upper(), *same, *ODD]
    return ["".join(dice.choices(parts, k=dice.randint(1, 24))) for _ in range(200)]


def vectors(code, courses):
    case, language = load(HERE / f"cases/{code}.yaml"), load(courses / f"languages/{code}/language.yaml")
    rules, texts = Rules(language), list(case.get("texts", ()))
    for unit in case["units"]:
        unit.setdefault("words", [])
        unit.setdefault("sentences", [])
        for question in unit["questions"]:
            lines = read(question.pop("answers"), {})
            question["lines"] = [{"kind": x.kind, "note": x.note, "text": x.note and f"About {x.note}.",
                                  "answers": x.answers} for x in lines]
            texts += [a for x in lines for a in x.answers[:20]]
    texts += [str(c["attempt"]) for c in case["cases"]]
    texts += noise(code, "".join(sorted({c for t in texts for c in t if c.isalpha()})), rules.same_letters)
    return {
        "language": language["name"]["en"],
        "course": {"rules": {f: language[f] for f in FIELDS if f in language}, "units": case["units"]},
        "normal": [[t, rules.normal(t)] for t in dict.fromkeys(texts)],
        "cases": case["cases"],
    }


def main(courses, check=False):
    old = []
    for path in sorted((HERE / "cases").glob("*.yaml")):
        file = HERE / f"vectors/{path.stem}.json"
        text = json.dumps(vectors(path.stem, pathlib.Path(courses)), ensure_ascii=False, indent=1) + "\n"
        if not check:
            file.parent.mkdir(exist_ok=True)
            file.write_text(text, encoding="utf-8")
        elif not file.exists() or file.read_text(encoding="utf-8") != text:
            old.append(file.name)
    if old:
        print(f"vectors: old files: {', '.join(old)}: run `python scripts/vectors.py COURSES`")
    return 1 if old else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], "--check" in sys.argv[2:]))
