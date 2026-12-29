import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkChoice,
  checkMatch,
  checkText,
  checkTiles,
  type FullCourse,
  type Made,
  make,
  TYPES,
  type Type,
} from "../src/exercises/index.ts";
import { Source } from "../src/exercises/unit.ts";

const folder = process.env.COURSES ?? fileURLToPath(new URL("courses/", import.meta.url));
const files = readdirSync(folder).filter((name) => name.endsWith(".json"));
const read = (file: string) => JSON.parse(readFileSync(join(folder, file), "utf8")) as FullCourse;

const SEEDS = [1, 2, 3, "2026-12-29"];
const SPEAKING = new Set<Type>(["gap", "change", "say-in", "echo", "answer-aloud", "role"]);

type One<T extends Type> = Extract<Made, { type: T }>;
const only = <T extends Type>(made: Made[], type: T) => made.filter((e): e is One<T> => e.type === type);

/** All values with this name, at each depth. */
function deep(value: unknown, name: string): unknown[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, v]) => [...(key === name ? [v] : []), ...deep(v, name)]);
}

assert.ok(files.length > 0, `no course in ${folder}`);

for (const file of files) {
  const course = read(file);
  const { language } = new Source(course, course.units[0]?.unit as string, 0);
  const same = (a: string, b: string) => language.normal(a) === language.normal(b);

  for (const unit of course.units) {
    const name = `${file} ${unit.unit}`;
    const sets = SEEDS.map((seed) => make(course, unit.unit, seed));
    const first = sets[0] as (typeof sets)[number];
    const each = (run: (made: Made[]) => void) => {
      for (const { exercises } of sets) run(exercises);
    };

    test(`${name}: a review has an exercise to hear, to read and to say each new word`, () => {
      const { exercises } = make(course, unit.unit, "review", { all: true });
      assert.equal(new Set(exercises.map((e) => e.id)).size, exercises.length);
      for (const { id } of unit.words.filter((w) => !w.unit && w.meanings.length)) {
        const events = new Set(exercises.filter((e) => e.items.includes(id)).map((e) => e.event));
        for (const skill of ["hear", "read", "say"] as const) assert.ok(events.has(skill), `${skill} ${id}`);
      }
    });

    test(`${name}: each type is made, or the reason is there`, () => {
      for (const { exercises, missing } of sets) {
        const made = new Set(exercises.map((e) => e.type));
        assert.deepEqual(
          TYPES.filter((type) => !made.has(type)),
          missing.map(({ type }) => type),
        );
        // Only a language with no tones and no pitch accent may miss a type.
        const tones = course.sounds?.some((s) => (s.kind === "tone" || s.kind === "pitch") && s.items.length > 1);
        assert.deepEqual(
          missing.map(({ type }) => type),
          tones ? [] : ["tone"],
        );
      }
    });

    test(`${name}: the same seed gives the same exercises, and another seed gives others`, () => {
      assert.deepEqual(make(read(file), unit.unit, 1), first);
      assert.notDeepEqual(sets[1], first);
    });

    test(`${name}: the exercises are plain data with ids that are there one time`, () => {
      each((made) => {
        assert.deepEqual(JSON.parse(JSON.stringify(made)), made);
        assert.equal(new Set(made.map((e) => e.id)).size, made.length);
        assert.deepEqual(
          made.map((e) => TYPES.indexOf(e.type)),
          made.map((e) => TYPES.indexOf(e.type)).toSorted((a, b) => a - b),
        );
      });
    });

    test(`${name}: each item and each clip is in the course`, () => {
      const texts = new Map<string, string[]>([
        ...unit.words.map((w): [string, string[]] => [w.id, [w.text]]),
        ...unit.sentences.map((s): [string, string[]] => [s.id, [s.text]]),
        ...(course.sounds ?? []).map((s): [string, string[]] => [s.id, s.examples.flat()]),
      ]);
      const ids = new Set([...texts.keys(), ...unit.questions.map((q) => q.id), ...unit.patterns.map((p) => p.id)]);
      each((made) => {
        for (const e of made) {
          for (const item of e.items) assert.ok(ids.has(item), `${e.id}: ${item}`);
          assert.equal(e.event === null, e.items.length === 0 || e.type === "show", e.id);
          const clips = deep(e, "clip") as { of: string; text: string }[];
          for (const clip of clips) assert.ok(texts.get(clip.of)?.includes(clip.text), `${e.id}: ${clip.of}`);
          if (e.needs.includes("listen")) assert.ok(clips.length, `${e.id} has no clip`);
        }
      });
    });

    test(`${name}: at least 30 per cent of the exercises make the learner write or speak`, () => {
      each((made) => {
        const count = made.filter((e) => SPEAKING.has(e.type)).length;
        assert.ok(count >= 0.3 * made.length, `${count} of ${made.length}`);
      });
    });

    test(`${name}: one option is right, and two options have no second try`, () => {
      each((made) => {
        for (const e of made) {
          if (!("options" in e)) continue;
          assert.ok(e.options.length > 1 && e.options.length <= 5, e.id);
          assert.equal(new Set(e.options).size, e.options.length, e.id);
          assert.equal(e.tries, e.options.length === 2 ? 1 : 2, e.id);
          const verdicts = e.options.map((_, i) => checkChoice(e, i).verdict);
          assert.deepEqual(
            verdicts,
            e.options.map((_, i) => (i === e.answer ? "right" : "wrong")),
          );
        }
        for (const e of only(made, "pair")) assert.equal(e.options[e.answer], e.clip.text);
        for (const e of only(made, "hear-pick")) assert.equal(e.options[e.answer], e.sentence.meaning);
      });
    });

    test(`${name}: a match has five pairs at most and one right way`, () => {
      each((made) => {
        for (const e of only(made, "match")) {
          assert.ok(e.left.length > 1 && e.left.length <= 5, e.id);
          assert.equal(new Set(e.right).size, e.right.length, e.id);
          for (const [i, at] of e.answer.entries()) {
            const word = e.left[i];
            assert.equal(e.right[at], e.by === "sound" ? word?.text : word?.meanings[0], e.id);
          }
          assert.deepEqual(checkMatch(e, e.answer), []);
          const crossed = [e.answer[1] as number, e.answer[0] as number, ...e.answer.slice(2)];
          assert.deepEqual(checkMatch(e, crossed), [0, 1]);
          assert.deepEqual(checkMatch(e, []), [...e.left.keys()]);
        }
      });
    });

    test(`${name}: each written exercise accepts its answers and refuses another text`, () => {
      for (const e of first.exercises) {
        if (!("lines" in e)) continue;
        const [model] = e.lines[0]?.answers ?? [];
        assert.equal(checkText(course, e, model as string).verdict, "right", e.id);
        assert.equal(checkText(course, e, "").verdict, "wrong", e.id);
        for (const line of e.lines.filter((l) => l.kind === "right")) {
          assert.equal(checkText(course, e, line.answers.at(-1) as string).verdict, "right", e.id);
        }
      }
    });

    test(`${name}: the tiles make the sentence, and they do not start in the right order`, () => {
      each((made) => {
        for (const e of [...only(made, "tiles"), ...only(made, "dictation")]) {
          const id = e.type === "tiles" ? e.clip.of : e.sentence.id;
          const words = unit.sentences.find((s) => s.id === id)?.words ?? [];
          const free = [...e.tiles.keys()];
          const order = words.map(
            (w) =>
              free.splice(
                free.findIndex((i) => e.tiles[i] === w),
                1,
              )[0] as number,
          );
          assert.deepEqual(free, []);
          assert.notEqual(checkTiles(course, e, order).verdict, "wrong", e.id);
          assert.equal(checkTiles(course, e, order.slice(1)).verdict, "wrong", e.id);
          assert.notDeepEqual(e.tiles, words, e.id);
        }
      });
    });

    test(`${name}: a gap and its answer make the sentence`, () => {
      each((made) => {
        for (const e of only(made, "gap")) {
          const answer = e.lines[0]?.answers[0] as string;
          assert.ok(same(e.before + answer + e.after, e.clip.text), e.id);
          assert.ok(e.before + e.after !== "", e.id);
          if (e.base) assert.ok(!same(e.base, answer), e.id);
        }
      });
    });

    test(`${name}: a change starts from another sentence and takes out words that are in it`, () => {
      for (const e of only(first.exercises, "change")) {
        assert.equal(checkText(course, e, e.from.text).verdict, "wrong", e.id);
      }
      each((made) => {
        for (const { id, from, swap } of only(made, "change")) {
          if (swap) assert.ok(swap.out && from.text.includes(swap.out) && swap.in.length, id);
        }
      });
    });

    test(`${name}: the learner is one person of the scene`, () => {
      each((made) => {
        for (const { who, turns } of only(made, "role")) {
          assert.ok(turns.some((t) => t.mine) && turns.some((t) => !t.mine));
          for (const turn of turns) assert.equal(turn.mine, turn.who === who);
          for (const e of only(made, "answer-aloud")) {
            assert.equal(e.model.who, who);
            assert.notEqual(e.prompt.who, who);
          }
        }
      });
    });

    test(`${name}: only one option answers a question about the story`, () => {
      each((made) => {
        for (const e of only(made, "story-ask")) {
          const answer = e.options[e.answer];
          const wrong = e.options.filter((_, i) => i !== e.answer);
          const at = e.story.findIndex((s) => s.id === e.line?.id);
          if (e.ask === "who") assert.equal(answer, e.story[at]?.who);
          if (e.ask === "next") assert.equal(answer, e.story[at + 1]?.meaning);
          if (e.ask === "said") {
            const said = e.story.map((s) => s.meaning);
            assert.ok(said.includes(answer as string));
            assert.ok(!wrong.some((text) => said.includes(text)));
          }
        }
      });
    });

    test(`${name}: the place of a word is right in each sentence`, () => {
      const source = new Source(course, unit.unit, 1);
      for (const sentence of unit.sentences) {
        for (const [i, word] of sentence.words.entries()) {
          const [before, after] = source.around(sentence, i) ?? [];
          assert.ok(before !== undefined && after !== undefined, `${sentence.id}: ${word}`);
          assert.ok(same(before + word + after, sentence.text), `${sentence.id}: ${word}`);
        }
      }
    });
  }
}

test("a unit with no data makes nothing, and each type says why", () => {
  const course = read(files[0] as string);
  const [unit] = course.units;
  const { scene, story, ...rest } = unit as FullCourse["units"][number];
  assert.ok(scene && story);
  const empty = { ...rest, words: [], patterns: [], sentences: [], questions: [] };
  const { exercises, missing } = make({ ...course, sounds: [], units: [empty] }, rest.unit, 1);
  assert.deepEqual(exercises, []);
  assert.deepEqual(
    missing.map(({ type }) => type),
    [...TYPES],
  );
  for (const { reason } of missing) assert.match(reason, /^(the|no|nobody) /);
});

test("the tone comes from the marks of the script, also when the columns are in another order", () => {
  const [low, high] = ["\u0300", "\u0301"];
  const rules = {
    spaces: "syllables",
    fold: "NFC",
    case: "ignore",
    typo_from: 0,
    marks: { tone: ["U+0300", "U+0301"] },
  };
  const unit = { unit: "a1-u01", words: [], patterns: [], sentences: [], questions: [] };
  const course = { rules, units: [unit], sounds: [] } as unknown as FullCourse;
  const source = new Source(course, "a1-u01", 1);
  const names = [`gra${low}ve`, `acu${high}te`];
  assert.deepEqual(source.tones([`ma${high}`, `ma${low}`], names), [1, 0]);
  assert.equal(source.tones(["ma", `ma${low}`], names), undefined);
  const plain = new Source({ ...course, rules: { ...course.rules, marks: {} } } as FullCourse, "a1-u01", 1);
  assert.deepEqual(plain.tones(["x", "y"], names), [0, 1]);
});

test("an unknown unit is an error", () => {
  assert.throws(() => make(read(files[0] as string), "z9-u99", 1), /no unit z9-u99/);
});
