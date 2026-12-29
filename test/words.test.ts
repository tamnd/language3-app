// The list of words and its search, in each course of the tests.
// To look at other courses, give a folder with the output of `lhb join`: COURSES=/tmp/courses node --test test/words.test.ts

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { FullCourse } from "../src/exercises/course.ts";
import { type Event, fold } from "../src/progress/index.ts";
import { WordList } from "../src/words/index.ts";

const folder = process.env.COURSES ?? fileURLToPath(new URL("courses/", import.meta.url));
const read = (name: string): FullCourse => JSON.parse(readFileSync(join(folder, name), "utf8"));
const names = readdirSync(folder).filter((f) => f.endsWith(".json"));
const texts = (name: string, query: string) => new WordList(read(name)).find(query).map(({ word }) => word.text);
const noMarks = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");

for (const name of names) {
  const list = new WordList(read(name));

  test(`${name}: each word with a meaning is in the list one time, and its sentence uses it`, () => {
    const ids = new Set(read(name).units.flatMap((u) => u.words.filter((w) => w.meanings.length).map((w) => w.id)));
    assert.deepEqual(new Set(list.entries.map((e) => e.word.id)), ids);
    assert.equal(list.entries.length, ids.size);
    const all = list.entries.filter((e) => !e.sentence).map((e) => e.word.text);
    assert.ok(all.length < list.entries.length / 5, `no sentence for ${all.join(", ")}`);
  });

  test(`${name}: the search finds each word by its text, its readings and its meanings`, () => {
    for (const { word } of list.entries) {
      for (const text of [word.text, ...(word.forms ?? []), ...Object.values(word.readings ?? {}), ...word.meanings]) {
        const found = list.find(text);
        assert.ok(
          found.some((e) => e.word.id === word.id),
          `${text} does not find ${word.text}`,
        );
      }
      assert.ok(
        list
          .find(word.text)
          .slice(0, 4)
          .some((e) => e.word.id === word.id),
        `${word.text} is not at the top`,
      );
    }
  });

  test(`${name}: the search finds each word with no marks`, () => {
    for (const { word } of list.entries) {
      for (const text of [word.text, ...Object.values(word.readings ?? {}), ...word.meanings]) {
        const found = list.find(noMarks(text));
        assert.ok(
          found.some((e) => e.word.id === word.id),
          `${noMarks(text)} does not find ${text}`,
        );
      }
    }
  });
}

test("a query with marks finds only the same marks, and a query with no marks finds all of them", () => {
  assert.deepEqual(texts("vi-from-zh.json", "đá"), ["đá"]);
  assert.deepEqual(texts("vi-from-zh.json", "da").slice(0, 2).sort(), ["dạ", "đá"].sort());
  assert.deepEqual(texts("vi-from-zh.json", "CA PHE"), ["cà phê"]);
  // No word has these marks, so the marks do not count.
  assert.deepEqual(texts("vi-from-zh.json", "cá phé"), ["cà phê"]);
});

test("a reading works with marks, with numbers, with no marks and with no spaces", () => {
  for (const query of ["nǐ hǎo", "nǐhǎo", "ni3 hao3", "ni3hao3", "ni hao", "nihao", "Nihao"]) {
    assert.equal(texts("zh-from-en.json", query)[0], "你好", query);
  }
  assert.deepEqual(texts("zh-from-en.json", "好").slice(0, 2), ["好", "你好"]);
  for (const query of ["kōhī", "kouhii", "koohii", "kohi", "コーヒー"]) {
    assert.equal(texts("ja-from-en.json", query)[0], "コーヒー", query);
  }
  assert.equal(texts("ja-from-en.json", "みず")[0], "水");
});

test("the nearest word comes first, and an empty query finds nothing", () => {
  assert.equal(texts("eo-from-en.json", "coffee")[0], "kafo");
  assert.equal(texts("eo-from-en.json", "kaf")[0], "kafo");
  assert.equal(texts("eo-from-en.json", "sandvicxon")[0], "sandviĉo");
  assert.equal(texts("en-from-vi.json", "ca phe")[0], "coffee");
  for (const query of ["", "  ", "?", "\u0301", "qqqq"]) assert.deepEqual(texts("eo-from-en.json", query), [], query);
});

test("the words of the log are there, and the last one comes first", () => {
  const course = read("eo-from-en.json");
  const [a, b, c] = (course.units[0]?.words ?? []).map((w) => w.id) as [string, string, string];
  const answer = (id: string, item: string, at: number) =>
    ({
      device: "a",
      n: at,
      kind: "answer",
      id,
      at,
      zone: 0,
      item,
      skill: "read",
      grade: "good",
      seconds: 5,
      part: "lesson",
    }) as Event;
  const list = new WordList(course);
  assert.deepEqual(list.met(fold([])), []);
  const state = fold([answer("1", a, 1000), answer("2", c, 2000), answer("3", b, 3000), answer("4", a, 4000)]);
  assert.deepEqual(
    list.met(state).map((e) => e.word.id),
    [a, b, c],
  );
});
