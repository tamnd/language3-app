// The words and the sentences of a unit, and the rule that says when a wrong answer is really wrong.
// An exercise that a program makes must have one right answer. So when two things are too near, they do not meet.

import type { ItemId } from "./cards.ts";
import { type Gloss, of, type Text, type Unit } from "./data.ts";
import { fold, plain, reading, simple, slice, targets } from "./text.ts";

export interface Entry {
  id: ItemId;
  text: Text;
  reading: Text;
  /** The meaning without its sound script. */
  meaning: Text;
  /** The first part of the meaning, for a button. */
  short: Text;
  example: Text;
  picture: string;
  /** Words of one group stand together in the book. */
  group: string;
  unit: number;
  who?: string;
  glosses: Gloss[];
}

const SCRIPT = /^\s*\/[^/]+\/\s*|^\s*\*\s+/u;
/** A sound script at the start, or the star of a form that nobody wrote down, is not a part of the meaning. */
export function meaningOf(text: Text): Text {
  const m = typeof text[0] === "string" ? SCRIPT.exec(text[0]) : null;
  return m ? [(text[0] as string).slice(m[0].length), ...text.slice(1)] : text;
}

/** The meaning until the first mark that starts something else. */
export function shortOf(text: Text): Text {
  const meaning = meaningOf(text);
  const flat = plain(meaning);
  const at = flat.slice(1).search(/[;；]| ?[(（]/u);
  return at < 0 ? meaning : slice(meaning, 0, at + 1);
}

export function wordsOf(unit: Unit): Entry[] {
  return of(unit.blocks, "words").flatMap((block, i) =>
    block.rows.map((row) => ({
      ...row,
      id: `w:${plain(row.text)}` as ItemId,
      meaning: meaningOf(row.meaning),
      short: shortOf(row.meaning),
      group: `${unit.unit}/${i}`,
      unit: unit.unit,
      glosses: [],
    })),
  );
}

export function linesOf(unit: Unit): Entry[] {
  const talk = of(unit.blocks, "talk").flatMap((block, i) => block.rows.map((row) => ({ ...row, group: `talk${i}` })));
  const examples = of(unit.blocks, "examples").flatMap((block, i) =>
    block.rows.map((row) => ({ ...row, group: `examples${i}`, who: "", glosses: [] })),
  );
  return [...talk, ...examples].map((row) => ({
    ...row,
    id: `s:${plain(row.text)}` as ItemId,
    reading: [],
    short: row.meaning,
    example: [],
    picture: "",
    unit: unit.unit,
  }));
}

const SMALL = new Set(
  `a an the of to in on at is are am be you i me my your it and or for with that this not no do does one somebody
   dạ ạ ơi vâng nhé của là có một cái con các và hay ở cho với không này đó thì được bạn tôi anh chị em
   的 是 在 一 个 你 我 啊 吧 呢`.split(/\s+/),
);

/** A round compares the same texts many times, so the answer for each text stays here. */
function cached<T>(make: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    let found = known.get(text);
    if (found === undefined) {
      found = make(text);
      known.set(text, found);
    }
    return found;
  };
}

/** The words of a meaning or of a sentence. A text with no spaces gives its signs. */
export const tokensOf = cached((text: string): ReadonlySet<string> => {
  const flat = simple(text).replace(/'(?:s|re|m|ll|d)\b/gu, "");
  const parts = flat
    .split(" ")
    .flatMap(
      (x) =>
        x.match(
          /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu,
        ) ?? [],
    );
  const words = parts.filter((x) => !SMALL.has(x));
  return new Set(words.length ? words : parts);
});

const within = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].every((x) => b.has(x));

/** Two texts say nearly the same: one has all words of the other, or more than half of all words are in both. */
export function near(a: string, b: string): boolean {
  const [x, y] = [tokensOf(a), tokensOf(b)];
  if (!x.size || !y.size) return true;
  if (within(x, y) || within(y, x)) return true;
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both) > 0.5;
}

/** Each sense of a meaning: 'good; OK' has two. */
export const sensesOf = (meaning: Text): readonly string[] => senses(plain(meaning));

const senses = cached((meaning: string): readonly string[] =>
  meaning
    .replace(/[(（][^)）]*[)）]/gu, "")
    .split(/[;,/；，、]|\s+or\s+|\s+hoặc\s+/u)
    .map(simple)
    .filter(Boolean),
);

/** The two words can stand for each other: they look or sound the same, or they share a sense. */
export function sameWord(a: Entry, b: Entry): boolean {
  const [x, y] = [plain(a.text), plain(b.text)];
  if (fold(x) === fold(y) || simple(plain(a.short)) === simple(plain(b.short))) return true;
  const mine = new Set(sensesOf(a.meaning));
  return sensesOf(b.meaning).some((s) => mine.has(s));
}

/** The meaning of a word speaks about the other word: 'dạ' is 'also yes'. Then the other is no fair wrong answer. */
const names = (a: Entry, b: Entry) => targets(a.meaning).some((x) => fold(plain(x)) === fold(plain(b.text)));

/** The two entries can both be right for one question. */
export function mixed(a: Entry, b: Entry): boolean {
  if (sameWord(a, b) || names(a, b) || names(b, a)) return true;
  const read = (e: Entry) => simple(e.reading.length ? plain(e.reading) : reading(e.text));
  if (read(a) === read(b)) return true;
  const word = a.id.startsWith("w");
  if (word) return sensesOf(a.meaning).some((x) => sensesOf(b.meaning).some((y) => nearSense(x, y)));
  return near(plain(a.meaning), plain(b.meaning)) || near(plain(a.text), plain(b.text));
}

/** 'man' and 'a man a little older' are near. 'a woman a little older' and 'a man a little older' are not. */
function nearSense(a: string, b: string): boolean {
  const [x, y] = [tokensOf(a), tokensOf(b)];
  return within(x, y) || within(y, x);
}

/** Words that look the same but are not: 'anh' and 'Anh'. Their place in a sentence does not say which one it is. */
export function twins(words: readonly Entry[]): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const { text } of words) {
    const key = fold(plain(text));
    (seen.has(key) ? out : seen).add(key);
  }
  return out;
}
