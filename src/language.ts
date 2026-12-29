// Compare texts by the rules of a language. The rules are data, and no file of the engine names a language.

import type { Kind, Rules, Same } from "./types.ts";

const APOSTROPHES = /[\u2018\u2019\u02bc]/g;
const PUNCTUATION = /\p{P}/u;
const EACH_PUNCTUATION = /\p{P}/gu;
// The white space of `str.split` in Python, because the tool `lhb` normalizes the same texts.
// biome-ignore lint/suspicious/noControlCharactersInRegex: Python counts them as white space.
const SPACE = /[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u;

export const codePoint = (name: string) => String.fromCodePoint(Number.parseInt(name.slice(2), 16));

export const isPunctuation = (char: string) => PUNCTUATION.test(char);

export const isSpace = (char: string) => SPACE.test(char);

export const countLetters = (text: string) => text.match(/\p{L}/gu)?.length ?? 0;

/** Change parts of a text in the order of the rules. */
export function sameLetters(text: string, same: Same | undefined): string {
  let out = text;
  for (const [from, to] of Object.entries(same?.letters ?? {})) out = out.replaceAll(from, () => to);
  return out;
}

/** One letter is added, left out or changed, or two letters that stand together changed places. */
export function oneEdit(got: string, want: string): boolean {
  const a = [...got];
  const b = [...want];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  if (x.length + y.length === 0) return false;
  if (x.length <= 1 && y.length <= 1) return true;
  return x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0];
}

export class Language {
  readonly rules: Rules;
  /** What stands between two parts of a normal text. */
  readonly gap: string;
  /** Words that exist in the course. A wrong letter that makes one of them is not a typing error. */
  readonly known = new Set<string>();
  readonly #tone: Set<string>;
  readonly #marks: Set<string>;
  readonly #endings: string[];
  readonly #kinds = new Map<string, Map<string, Kind>>();
  readonly #normals = new Map<string, string>();

  constructor(rules: Rules) {
    this.rules = rules;
    this.gap = rules.spaces === "none" ? "" : " ";
    this.#tone = new Set(rules.marks?.tone?.map(codePoint));
    this.#marks = new Set([...this.#tone, ...(rules.marks?.mark?.map(codePoint) ?? [])]);
    this.#endings = ["", ...(rules.endings ?? []).map((e) => this.normal(e))];
  }

  /** The Unicode form and the small letters in which two texts are compared. */
  fold(text: string): string {
    const out = text.normalize(this.rules.fold).replace(APOSTROPHES, "'");
    return this.rules.case === "ignore" ? out.toLowerCase() : out;
  }

  /** The form of a text in which two equal answers are the same string. It is equal to `Rules.normal` in `lhb`. */
  normal(text: string): string {
    // The engine compares the texts of a course many times, and this form needs some work.
    let normal = this.#normals.get(text);
    if (normal === undefined) {
      normal = this.#normalize(text);
      this.#normals.set(text, normal);
    }
    return normal;
  }

  #normalize(text: string): string {
    const keep = this.rules.joined_by ?? "";
    const plain = this.fold(text).replace(EACH_PUNCTUATION, (c) => (keep.includes(c) ? c : this.gap));
    const words = sameLetters(plain, this.rules.same).split(SPACE).filter(Boolean);
    const same = this.rules.same?.words ?? {};
    return words.map((w) => (Object.hasOwn(same, w) ? same[w] : w)).join(this.gap);
  }

  /** The parts of a normal text: words, syllables, or single characters when the language has no spaces. */
  parts(normal: string): string[] {
    return this.gap ? normal.split(this.gap).filter(Boolean) : [...normal];
  }

  /** A normal text with no marks at all. */
  bare(normal: string): string {
    let out = this.#without(normal, this.#marks);
    for (const [from, to] of Object.entries(this.rules.plain ?? {})) out = out.replaceAll(from, () => to);
    return out;
  }

  /** The name of the difference between two parts that are not equal. */
  kind(got: string, want: string): Kind {
    let kinds = this.#kinds.get(want);
    if (!kinds) {
      kinds = new Map();
      this.#kinds.set(want, kinds);
    }
    let kind = kinds.get(got);
    if (!kind) {
      kind = this.#compare(got, want);
      kinds.set(got, kind);
    }
    return kind;
  }

  #compare(got: string, want: string): Kind {
    if (this.#without(got, this.#tone) === this.#without(want, this.#tone)) return "tone";
    if (this.bare(got) === this.bare(want)) return "mark";
    if (this.#otherEnding(got, want)) return "ending";
    const from = this.rules.typo_from;
    if (from > 0 && countLetters(want) >= from && !this.known.has(got) && oneEdit(got, want)) return "typo";
    return "word";
  }

  #without(text: string, marks: Set<string>): string {
    if (!marks.size) return text;
    const left = Array.from(text.normalize("NFD")).filter((c) => !marks.has(c));
    return left.join("").normalize("NFC");
  }

  #otherEnding(got: string, want: string): boolean {
    return this.#endings.some((ending) => {
      const stem = want.slice(0, want.length - ending.length);
      if (!want.endsWith(ending) || countLetters(stem) < 2) return false;
      return this.#endings.some((other) => other !== ending && got === stem + other);
    });
  }
}
