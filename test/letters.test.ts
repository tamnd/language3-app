import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { check, exercise } from "../src/index.ts";
import { type Key, LetterRow } from "../src/letters/index.ts";
import type { Course, Rules } from "../src/types.ts";

const read = (code: string): Course =>
  JSON.parse(readFileSync(new URL(`vectors/${code}.json`, import.meta.url), "utf8")).course;
const face = (keys: Key[]) => keys.map((key) => (key.kind === "tone" ? key.mark : key.small)).join("");
const ways = (row: LetterRow) => Object.fromEntries(row.keys.map((key) => [key.small, key.ways]));
const key = (row: LetterRow, small: string) => {
  const found = row.keys.find((k) => k.small === small || (k.kind === "tone" && k.mark === small));
  assert.ok(found, `no key ${small}`);
  return found;
};
const at = (text: string, start = text.length, end = start) => ({ text, start, end });
const TONES = "\u0300\u0301\u0303\u0309\u0323";

/** A small course with words and nothing else. */
const course = (words: string[], rules: Partial<Rules> = {}): Course => ({
  rules: { spaces: "words", fold: "NFC", case: "ignore", typo_from: 5, ...rules },
  units: [{ unit: "a1-u01", words: words.map((text) => ({ text })), sentences: [], questions: [] }],
});

/** Type a text with the keys a to z, the space, the marks of punctuation and the row. */
function type(row: LetterRow, text: string): string {
  const tones = row.keys.flatMap((k) => (k.kind === "tone" ? [k.mark] : []));
  let field = at("");
  for (const char of text.normalize("NFC")) {
    const parts = Array.from(char.normalize("NFD"));
    const plain = parts
      .filter((c) => !tones.includes(c))
      .join("")
      .normalize("NFC");
    const small = plain.toLowerCase();
    field = /\p{ASCII}/u.test(plain) ? at(field.text + plain) : row.press(field, key(row, small), small !== plain);
    for (const tone of parts.filter((c) => tones.includes(c))) field = row.press(field, key(row, tone));
  }
  return field.text;
}

const answers = (c: Course) =>
  c.units.flatMap((u) =>
    u.questions.flatMap((q) =>
      q.lines.filter((l) => l.kind !== "mistake").flatMap((l) => l.answers.map((text) => ({ id: q.id, text }))),
    ),
  );

test("the letters come from the rules and the texts of the course", () => {
  assert.equal(face(new LetterRow(read("eo")).keys), "ĉĝĥĵŝŭ");
  assert.equal(face(new LetterRow(read("la")).keys), "āēīōūȳ");
  assert.match(face(new LetterRow(read("vi")).keys), new RegExp(`^[ăâđêôơư]+${TONES}$`));
  assert.deepEqual(new LetterRow(read("en")).keys, []);
  assert.equal(new LetterRow(read("en")).needsKeyboard, false);
});

test("the course of a pack gives a row", () => {
  const folder = new URL("packs/", import.meta.url);
  const name = readdirSync(folder).find((n) => /^vi-from-en\.\w{16}\.json$/.test(n)) as string;
  const row = new LetterRow(JSON.parse(readFileSync(new URL(name, folder), "utf8")).course);
  assert.ok(face(row.keys).includes("đ"));
  assert.ok(face(row.keys).endsWith(TONES));
});

test("a script that is not on the keyboard gets no row", () => {
  for (const code of ["zh", "ja"]) {
    const row = new LetterRow(read(code));
    assert.deepEqual([row.keys, row.needsKeyboard], [[], true]);
  }
  const words = ["привіт", "їжа", "є", "ґанок"];
  assert.equal(new LetterRow(course(words)).needsKeyboard, true);
  const row = new LetterRow(course(words), { has: "абвгдеёжзийклмнопрстуфхцчшщъыьэюя" });
  assert.deepEqual([...face(row.keys)].sort(), [..."єіїґ"].sort());
  assert.equal(new LetterRow(course([])).needsKeyboard, false);
});

test("a key names the other ways to type its letter", () => {
  assert.deepEqual(ways(new LetterRow(read("eo"))), {
    ĉ: ["cx", "ch"],
    ĝ: ["gx", "gh"],
    ĥ: ["hx", "hh"],
    ĵ: ["jx", "jh"],
    ŝ: ["sx", "sh"],
    ŭ: ["ux"],
  });
  assert.deepEqual(ways(new LetterRow(read("la"))), {
    ā: ["a"],
    ē: ["e"],
    ī: ["i"],
    ō: ["o"],
    ū: ["u"],
    ȳ: ["y"],
  });
});

test("the answer check accepts each way", () => {
  for (const code of ["eo", "la"]) {
    const c = read(code);
    const row = new LetterRow(c);
    let tried = 0;
    for (const { id, text } of answers(c)) {
      const question = exercise(c, id);
      const want = check(question, text).verdict;
      for (const k of row.keys) {
        for (const way of k.ways) {
          const typed = text.normalize("NFC").toLowerCase().replaceAll(k.small, way);
          if (typed === text.normalize("NFC").toLowerCase()) continue;
          assert.equal(check(question, typed).verdict, want, `${typed} for ${text}`);
          tried++;
        }
      }
    }
    assert.ok(tried > 3, code);
  }
});

test("each answer can be typed with the letters a to z and the row", () => {
  for (const code of ["eo", "la", "vi", "en"]) {
    const c = read(code);
    const row = new LetterRow(c);
    for (const { text } of answers(c)) assert.equal(type(row, text), text.normalize("NFC"));
  }
});

test("a letter takes the place of the selection", () => {
  const row = new LetterRow(read("eo"));
  assert.deepEqual(row.press(at("mi atas", 3), key(row, "ŝ")), at("mi ŝatas", 4));
  assert.deepEqual(row.press(at("mi satas", 3, 4), key(row, "ŝ")), at("mi ŝatas", 4));
  assert.deepEqual(row.press(at(""), key(row, "ĉ"), true), at("Ĉ"));
});

test("a letter with no capital of its own stays small", () => {
  const [sharp] = new LetterRow(course(["straße"])).keys;
  assert.equal(sharp?.kind === "letter" && sharp.capital, "ß");
});

test("a tone goes on the letter where the course has it", () => {
  const c = course(["của", "hoà", "bán", "nước", "đậu"], {
    ...read("vi").rules,
  });
  const row = new LetterRow(c);
  const press = (text: string, tone: string, cursor?: number) => row.press(at(text, cursor), key(row, tone)).text;
  assert.equal(press("cua", "\u0309"), "của");
  assert.equal(press("Cua", "\u0309"), "Của");
  assert.equal(press("cua", "\u0309", 2), "của");
  assert.equal(press("hoa", "\u0300"), "hoà");
  assert.equal(press("ban", "\u0301"), "bán");
  assert.equal(press("nươc", "\u0301"), "nước");
  assert.equal(press("đâu", "\u0323"), "đậu");
  // The word is not in the course, so the tone goes on the nearest letter that can have one.
  assert.equal(press("lan", "\u0300"), "làn");
});

test("a syllable keeps one tone, and the same key removes it", () => {
  const row = new LetterRow(read("vi"));
  const press = (text: string, tone: string) => row.press(at(text), key(row, tone));
  assert.deepEqual(press("cho cà", "\u0301"), at("cho cá"));
  assert.deepEqual(press("cho cà", "\u0300"), at("cho ca"));
  assert.deepEqual(press("cà".normalize("NFD"), "\u0323"), at("cạ"));
  assert.deepEqual(press("cho ", "\u0300"), at("cho "));
  assert.deepEqual(press("", "\u0300"), at(""));
});

test("a reading has its own row", () => {
  const c = read("zh");
  const row = new LetterRow(c, { reading: "pinyin" });
  assert.equal(face(row.keys), "ü\u0304\u0301\u030c\u0300");
  assert.deepEqual(Object.values(ways(row)), [["v", "u:"], ["1"], ["2"], ["3"], ["4"]]);
  assert.equal(row.press(at("cha"), key(row, "\u0301")).text, "chá");
  assert.throws(() => new LetterRow(c, { reading: "none" }), /no reading none/);
  assert.equal(new LetterRow(read("ja"), { reading: "kana" }).needsKeyboard, true);
});

test("a letter can have more marks than Unicode has in one character", () => {
  const row = new LetterRow(course(["ọjọ́", "ẹ̀kọ́"], { marks: { tone: ["U+0300", "U+0301"], mark: ["U+0323"] } }));
  assert.equal(face(row.keys), "ẹọ\u0300\u0301");
  assert.deepEqual(row.press(at("ọjọ"), key(row, "\u0301")), at("ọjọ́"));
});
