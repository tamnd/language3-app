// Work with the texts of a unit: plain text, readings, parts of a sentence, and the places of known words in it.

import type { Gloss, Text } from "./data.ts";

/** The text without marks and without readings. A gap is one low line. */
export function plain(text: Text): string {
  return text.map((x) => (typeof x === "string" ? x : bare(x))).join("");
}

function bare(x: Exclude<Text[number], string>): string {
  if ("ruby" in x) return x.ruby[0];
  if ("link" in x) return x.link[0];
  if ("key" in x) return x.key;
  if ("blank" in x) return "_";
  return plain(inner(x));
}

const inner = (x: Exclude<Text[number], string>): Text =>
  "target" in x ? x.target : "strong" in x ? x.strong : "em" in x ? x.em : [];

/** The same text in its reading: the signs go, and the small letters above them stay. */
export function reading(text: Text): string {
  return text
    .map((x) => (typeof x === "string" ? x : "ruby" in x ? x.ruby[1] : inner(x).length ? reading(inner(x)) : bare(x)))
    .join("");
}

/** The parts in the language that the book teaches. */
export function targets(text: Text): Text[] {
  return text.flatMap((x) => (typeof x === "string" ? [] : "target" in x ? [x.target] : targets(inner(x))));
}

export const hasTarget = (text: Text): boolean => targets(text).length > 0;

const END =
  /(?<!\b(?:Mr|Mrs|Ms|Dr|St|e\.g|i\.e|etc|\.\.|\.|\u2026))[.!?](?=["\u201d\u2019)]*(?:\s|$))["\u201d\u2019)]*|[\u3002\uff01\uff1f]["\u201d\u2019\uff09]*/u;

/** The first sentence of a text. A point in a part of the target language does not end it. */
export function sentence(text: Text): Text {
  const out: Text = [];
  for (const [i, x] of text.entries()) {
    if (typeof x !== "string") {
      out.push(x);
      continue;
    }
    const m = END.exec(x);
    if (m && (m.index > 0 || i > 0)) return [...out, x.slice(0, m.index + m[0].length)];
    out.push(x);
  }
  return out;
}

/** The text until the first of these marks. */
export function until(text: Text, mark: RegExp): Text {
  const out: Text = [];
  for (const x of text) {
    const at = typeof x === "string" ? x.search(mark) : -1;
    if (at >= 0) return [...out, (x as string).slice(0, at)];
    out.push(x);
  }
  return out;
}

const LETTER = /[\p{L}\p{M}\p{N}]/u;
/** Scripts with no spaces between the words. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export const fold = (text: string): string => text.normalize("NFC").toLowerCase().replaceAll("\u2019", "'");

/** The first place of a word in a text, at the edges of words. */
export function find(text: string, word: string, from = 0): number {
  const [t, w] = [fold(text), fold(word)];
  if (!w || t.length !== text.length) return -1;
  for (let at = t.indexOf(w, from); at >= 0; at = t.indexOf(w, at + 1)) {
    const edge = (inside: string, outside: string | undefined) =>
      !outside || !LETTER.test(outside) || !LETTER.test(inside) || NO_SPACES.test(inside) || NO_SPACES.test(outside);
    if (edge(w[0] as string, t[at - 1]) && edge(w.at(-1) as string, t[at + w.length])) return at;
  }
  return -1;
}

export interface Piece {
  text: Text;
  gloss?: Gloss;
}

/** The part of a text between two places. A sign with its reading stays whole, so the part can start earlier or end later. */
export function slice(text: Text, from: number, to: number): Text {
  const out: Text = [];
  let at = 0;
  for (const x of text) {
    const size = plain([x]).length;
    const [start, end] = [Math.max(from - at, 0), Math.min(to - at, size)];
    if (start < end) out.push(typeof x === "string" ? x.slice(start, end) : x);
    at += size;
  }
  return out;
}

/** The places at which a text can be cut. */
function cuts(text: Text): Set<number> {
  const out = new Set([0]);
  let at = 0;
  for (const x of text) {
    const size = plain([x]).length;
    if (typeof x === "string") for (let i = 1; i < size; i++) out.add(at + i);
    at += size;
    out.add(at);
  }
  return out;
}

/** A sentence in pieces. A piece with a gloss is a word that the learner can tap. The longest words come first. */
export function pieces(text: Text, glosses: readonly Gloss[]): Piece[] {
  const flat = plain(text);
  const good = cuts(text);
  const found: { at: number; end: number; gloss: Gloss }[] = [];
  const sorted = glosses.map((gloss) => ({ gloss, word: plain(gloss.text) })).filter(({ word }) => word);
  sorted.sort((a, b) => b.word.length - a.word.length);
  for (const { gloss, word } of sorted) {
    for (let at = find(flat, word); at >= 0; at = find(flat, word, at + 1)) {
      const end = at + word.length;
      if (good.has(at) && good.has(end) && !found.some((f) => at < f.end && f.at < end)) found.push({ at, end, gloss });
    }
  }
  found.sort((a, b) => a.at - b.at);
  const out: Piece[] = [];
  let at = 0;
  for (const f of found) {
    if (f.at > at) out.push({ text: slice(text, at, f.at) });
    out.push({ text: slice(text, f.at, f.end), gloss: f.gloss });
    at = f.end;
  }
  if (at < flat.length) out.push({ text: slice(text, at, flat.length) });
  return out;
}

const OPENING = /[\u201c\u2018\u00ab\u300c\u300e\uff08(\u00bf\u00a1]+$/u;
const CLOSING = /^[^\s\p{L}\p{M}\p{N}\u201c\u2018\u00ab\u300c\u300e\uff08(\u00bf\u00a1]+/u;

/** A piece with the marks that must stay on its line. */
export interface Bound extends Piece {
  lead: string;
  tail: string;
}

/** Give each word the marks that touch it, so that a line never ends with an opening quote and never starts with '!'. */
export function bound(parts: readonly Piece[]): Bound[] {
  const out = parts.map((part): Bound => ({ ...part, lead: "", tail: "" }));
  for (const [i, part] of out.entries()) {
    if (part.gloss) continue;
    const [before, after] = [out[i - 1], out[i + 1]];
    const tail = before?.gloss ? (plain(part.text).match(CLOSING)?.[0] ?? "") : "";
    if (before?.gloss) before.tail = tail;
    const rest = slice(part.text, tail.length, plain(part.text).length);
    const lead = after?.gloss ? (plain(rest).match(OPENING)?.[0] ?? "") : "";
    if (after?.gloss) after.lead = lead;
    part.text = slice(rest, 0, plain(rest).length - lead.length);
  }
  return out;
}

const TERMINAL = /[\s.!?\u2026\u3002\uff01\uff1f,\uff0c\u3001:\uff1a;"\u201c\u201d\u201e\u300c\u300d]+$/u;

export interface Tokens {
  tokens: Text[];
  /** The mark at the end of the sentence. */
  end: string;
}

/**
 * The words of a sentence for an exercise with their order, or nothing when the sentence has a comma, two sentences
 * or a script with no known words. With `alone`, the parts that are no word of the book stay together, as the two syllables of one word.
 */
export function tokens(text: Text, compounds: readonly string[], alone?: ReadonlySet<string>): Tokens | undefined {
  const flat = plain(text);
  const end = flat.match(TERMINAL)?.[0] ?? "";
  const body = flat.slice(0, flat.length - end.length);
  if (!body || /[.!?\u2026\u3002\uff01\uff1f,\uff0c\u3001:\uff1a;"\u201c\u201d\u300c\u300d()]/u.test(body))
    return undefined;
  if (NO_SPACES.test(body)) {
    // In some books each word has its own reading. In others the text does not say where its words end.
    if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(body)) return undefined;
    const cut = slice(text, 0, body.length);
    if (cut.some((x) => typeof x === "string" && x.trim())) return undefined;
    return { tokens: cut.filter((x) => typeof x !== "string").map((x) => [x]), end: end.trim() };
  }
  const words = body.split(/\s+/u);
  const known = new Set(compounds.map(fold));
  const out: Text[] = [];
  for (let i = 0; i < words.length; ) {
    let size = Math.min(4, words.length - i);
    while (size > 1 && !known.has(fold(words.slice(i, i + size).join(" ")))) size--;
    if (alone && size === 1) {
      const isPart = (x: string | undefined) => x !== undefined && !alone.has(fold(x));
      while (isPart(words[i]) && isPart(words[i + size])) size++;
    }
    out.push([words.slice(i, i + size).join(" ")]);
    i += size;
  }
  return { tokens: out, end: end.trim() };
}

/** A text for a comparison: small letters, one space, no marks between words. */
export const simple = (text: string): string =>
  fold(text)
    .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ")
    .trim();
