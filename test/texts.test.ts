// The words of the screen in each language of learners.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { NAMES, t, use } from "../src/ui/words.ts";

const folder = new URL("../src/ui/texts/", import.meta.url);
const read = (file: string): Record<string, string> => JSON.parse(readFileSync(new URL(file, folder), "utf8"));
const files = readdirSync(folder);
const places = (text = "") => (text.match(/\{\w+\}/g) ?? []).sort();
const page = readFileSync(new URL("../src/ui/index.html", import.meta.url), "utf8");
const usual = read(`${page.match(/<html lang="([a-z]+)"/)?.[1]}.json`);

test("each course for the tests has words for its learners", () => {
  for (const course of readdirSync(new URL("courses/", import.meta.url)).filter((f) => f.endsWith(".json"))) {
    assert.ok(files.includes(course.split("-from-")[1] as string), course);
  }
});

for (const file of files) {
  test(`texts/${file} has the same names and the same places as the usual file`, () => {
    const texts = read(file);
    assert.deepEqual(Object.keys(texts).sort(), [...NAMES].sort());
    for (const name of NAMES) {
      assert.ok(texts[name]?.trim(), `${name} is empty`);
      assert.deepEqual(places(texts[name]), places(usual[name]), name);
    }
  });
}

test("a file with a missing name is refused, and a name in braces gets its value", () => {
  assert.throws(() => use({ ...usual, next: undefined }), /next/);
  use(usual);
  assert.equal(t("wait", { count: 3 }), "Exercises that wait: 3");
});
