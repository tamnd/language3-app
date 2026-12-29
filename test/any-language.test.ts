// The rules of a language are data. So no source file names a language, and a new language needs no change of code.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url);
const names = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
const letters = Array.from("abcdefghijklmnopqrstuvwxyz");
const codes = letters.flatMap((a) => letters.map((b) => a + b)).filter((code) => names.of(code));

function faults(source: string): string[] {
  // A value of the browser for a request. It looks like a code of a language.
  const text = source.replaceAll('"no-cache"', "");
  const words = new Set(text.match(/[\p{L}\p{M}]+/gu));
  const strings = new Set(Array.from(text.matchAll(/["'`]([a-z]{2,3})(-[A-Za-z]+)*["'`]/g), (m) => m[1]));
  return [
    ...codes.map((code) => names.of(code) as string).filter((name) => words.has(name)),
    ...codes.filter((code) => strings.has(code)),
    ...(text.match(/[^\p{ASCII}]/gu) ?? []),
  ];
}

test("the scan finds a name, a code and a letter of a language", () => {
  assert.ok(codes.length > 150);
  assert.deepEqual(faults("// Only for Swahili."), ["Swahili"]);
  assert.deepEqual(faults('if (code === "sw") return;'), ["sw"]);
  assert.deepEqual(faults('fetch(name, { cache: "no-cache" }); if (code === "no") return;'), ["no"]);
  assert.deepEqual(faults('text.replace("\u0111", "d")'), ["\u0111"]);
});

for (const file of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((name) => /\.tsx?$/.test(name))) {
  test(`src/${file} names no language`, () => {
    assert.deepEqual(faults(readFileSync(new URL(file, src), "utf8")), []);
  });
}
