// The row of letters that the keyboard of a learner does not have. The letters come from the joined course.

import { codePoint, Language, sameLetters } from "../language.ts";
import type { Course, Rules } from "../types.ts";

export interface LetterKey {
  kind: "letter";
  small: string;
  /** The same letter as a capital. It is equal to `small` when the letter has no capital of its own. */
  capital: string;
  /** What the learner can type in the place of the letter. The answer check counts it as equal. */
  ways: string[];
}

export interface ToneKey {
  kind: "tone";
  /** The mark on a dotted circle, for the face of the key. */
  small: string;
  mark: string;
  /** The digits that the learner can type after the letters in the place of the mark. */
  ways: string[];
}

export type Key = LetterKey | ToneKey;

export interface Options {
  /** The letters that the keyboard of the learner has. */
  has?: string;
  /** The name of a reading. The row is then for an answer in this reading. */
  reading?: string;
}

/** The text of an input field and its selection, as `value`, `selectionStart` and `selectionEnd`. */
export interface Field {
  text: string;
  start: number;
  end: number;
}

const KEYBOARD = "abcdefghijklmnopqrstuvwxyz";
/** The part of the letters that the keyboard must have, with or without their marks. Below it, a row cannot help. */
const ENOUGH = 0.5;
const LETTER = /\p{L}\p{M}*/gu;
const WORD_BEFORE = /[\p{L}\p{M}]*$/u;
const WORD_AFTER = /^[\p{L}\p{M}]*/u;
const CIRCLE = "\u25cc";

const lettersOf = (text: string): string[] => text.match(LETTER) ?? [];

/** The texts of the course that a learner can have to type. */
function* textsOf(course: Course, reading: string | undefined): Generator<string> {
  for (const unit of course.units) {
    if (reading !== undefined) {
      for (const word of unit.words) yield word.readings?.[reading] ?? "";
      for (const sentence of unit.sentences) yield* sentence.readings?.[reading] ?? [];
      continue;
    }
    for (const word of unit.words) yield* [word.text, ...(word.forms ?? [])];
    for (const sentence of unit.sentences) yield* sentence.words;
    for (const question of unit.questions) for (const line of question.lines) yield* line.answers;
  }
}

/** The rules for a text in a reading: its own marks and its own equal letters. */
export function rulesOf(rules: Rules, name: string | undefined): Rules {
  if (name === undefined) return rules;
  const own = rules.readings?.[name];
  if (!own) throw new Error(`the course has no reading ${name}`);
  const { spaces: _, same: _same, marks: _marks, plain: _plain, ...rest } = rules;
  return {
    ...rest,
    spaces: "words",
    ...(own.same && { same: own.same }),
    ...(own.marks && { marks: own.marks }),
  };
}

export class LetterRow {
  /** The letters in the order of the alphabet, and then the tones in the order of the rules. */
  readonly keys: Key[] = [];
  /** True when most letters are not on the keyboard. The row is then empty, and the learner needs another keyboard. */
  readonly needsKeyboard: boolean;
  readonly #language: Language;
  readonly #tones: string[];
  /** The letters that have a tone in the course. */
  readonly #carriers = new Set<string>();
  readonly #known = new Set<string>();

  constructor(course: Course, { has = KEYBOARD, reading }: Options = {}) {
    const rules = rulesOf(course.rules, reading);
    const language = new Language(rules);
    this.#language = language;
    this.#tones = (rules.marks?.tone ?? []).map(codePoint);
    const keyboard = new Set(lettersOf(has.normalize("NFC").toLowerCase()));
    const letters = new Set<string>();
    /** The letter with no mark at all, as it stands in the alphabet. */
    const place = (letter: string) => language.bare(letter).normalize("NFD").replace(/\p{M}/gu, "");
    const counts = new Map<string, number>();
    const count = (text: string, more: number) => {
      for (const letter of lettersOf(this.#small(text))) counts.set(letter, (counts.get(letter) ?? 0) + more);
    };
    // The answers have the same words many times, so each word is read one time.
    const words = new Set<string>();
    for (const text of textsOf(course, reading)) for (const word of text.split(/\s+/u)) words.add(word);
    for (const word of words) {
      count(word, 1);
      if (this.#tones.length) for (const part of language.parts(language.normal(word))) this.#known.add(part);
    }
    const same = Object.entries(rules.same?.letters ?? {});
    for (const text of [...Object.keys(rules.plain ?? {}), ...same.flat()]) count(text, 0);

    let all = 0;
    let typed = 0;
    for (const [letter, times] of counts) {
      const plain = this.#toneless(letter);
      if (plain !== letter) this.#carriers.add(plain);
      all += times;
      if (keyboard.has(plain) || keyboard.has(place(plain))) typed += times;
      if (!keyboard.has(plain)) letters.add(plain);
    }
    this.needsKeyboard = typed < all * ENOUGH;
    if (this.needsKeyboard) return;
    const equal = (text: string) => sameLetters(this.#small(text), rules.same);
    const order = [...letters].map((letter) => ({ letter, place: place(letter) }));
    order.sort((a, b) => compare(a.place, b.place) || compare(a.letter, b.letter));
    for (const { letter } of order) {
      const capital = letter.toUpperCase().normalize("NFC");
      const plain = equal(letter);
      const others = same.map(([from]) => from).filter((from) => equal(from) === plain);
      const ways = (plain === letter ? others : [plain]).filter((way) => lettersOf(way).every((l) => keyboard.has(l)));
      this.keys.push({
        kind: "letter",
        small: letter,
        capital: lettersOf(capital).length === 1 ? capital : letter,
        ways,
      });
    }
    const digits = Object.entries((reading !== undefined && course.rules.readings?.[reading]?.digits) || {});
    for (const mark of this.#tones) {
      const ways = digits.filter(([, name]) => name && codePoint(name) === mark).map(([digit]) => digit);
      this.keys.push({ kind: "tone", small: CIRCLE + mark, mark, ways });
    }
  }

  /** The field after the learner pressed a key. A letter takes the place of the selection. */
  press({ text, start, end }: Field, key: Key, capital = false): Field {
    if (key.kind === "tone") return this.#tone(text, end, key.mark);
    const before = text.slice(0, start) + (capital ? key.capital : key.small);
    return { text: before + text.slice(end), start: before.length, end: before.length };
  }

  /** Put a tone on a letter of the word at the cursor, or remove it when the letter has it. */
  #tone(text: string, cursor: number, mark: string): Field {
    const before = text.slice(0, cursor).match(WORD_BEFORE)?.[0] ?? "";
    const after = text.slice(cursor).match(WORD_AFTER)?.[0] ?? "";
    const head = lettersOf(before.normalize("NFC"));
    const tail = lettersOf(after.normalize("NFC"));
    // A syllable has one tone. A word can have more than one.
    const one = this.#language.rules.spaces === "syllables";
    const make = (at: number) => {
      const letter = head[at] as string;
      const plain = this.#toneless(letter);
      const marked = (plain + mark).normalize("NFC");
      const rest = (list: string[]) => (one ? list.map((l) => this.#toneless(l)) : [...list]);
      const now = rest(head);
      now[at] = letter === marked ? plain : marked;
      const known = [...now];
      known[at] = marked;
      const end = rest(tail).join("");
      return { now: now.join(""), end, known: this.#known.has(this.#language.normal(known.join("") + end)) };
    };
    const places = head
      .map((_, at) => at)
      .filter((at) => this.#carriers.has(this.#small(this.#toneless(head[at] as string))))
      .reverse()
      .map(make);
    // The course knows on which letter of a syllable the tone stands. For another word it is the nearest letter.
    const found = places.find((p) => p.known) ?? places[0];
    if (!found) return { text, start: cursor, end: cursor };
    const left = text.slice(0, cursor - before.length) + found.now;
    return { text: left + found.end + text.slice(cursor + after.length), start: left.length, end: left.length };
  }

  #small(text: string): string {
    return this.#language.fold(text).toLowerCase().normalize("NFC");
  }

  #toneless(letter: string): string {
    const left = Array.from(letter.normalize("NFD")).filter((char) => !this.#tones.includes(char));
    return left.join("").normalize("NFC");
  }
}

/** The order of the code points. It does not change with the language of the device. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
