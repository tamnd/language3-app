// Answers in a reading: a second way to write the language, for a learner who cannot write its characters yet.

import { align, distance } from "./align.ts";
import { codePoint, isPunctuation, isSpace, type Language, sameLetters } from "./language.ts";
import type { Difference, ReadingRules } from "./types.ts";

/** A text in letters without tones. `tones` and `source` have one item for each letter. */
interface Form {
  letters: string[];
  tones: string[];
  source: string[];
}

/** A word of an answer. All answers with the same word share it. */
interface Word {
  /** The text itself and all its readings. */
  options: Form[];
  /** The reading that the learner sees in a correction. */
  best: Form;
}

interface Part extends Word {
  at: number;
}

const same = (a: string, b: string) => (a === b ? 0 : 1);

export class Reading {
  readonly rules: ReadingRules;
  readonly #language: Language;
  readonly #tones: Set<string>;
  readonly #words = new Map<string, Form[]>();
  readonly #letters = new Set<string>();
  readonly #characters = new Set<string>();
  readonly #parts = new Map<string, Part[]>();
  readonly #cut = new Map<string, Word>();
  /** For each first character, the length of the longest word that starts with it. */
  readonly #longest = new Map<string, number>();

  constructor(language: Language, rules: ReadingRules, words: Iterable<[text: string, reading: string]>) {
    this.#language = language;
    this.rules = rules;
    this.#tones = new Set(rules.marks?.tone?.map(codePoint));
    for (const [text, reading] of words) {
      const word = language.normal(text);
      const form = this.form(reading);
      const forms = this.#words.get(word) ?? [];
      if (!forms.some((f) => f.letters.join() === form.letters.join() && f.tones.join() === form.tones.join())) {
        forms.push(form);
      }
      this.#words.set(word, forms);
      const [first = "", ...rest] = word;
      this.#longest.set(first, Math.max(this.#longest.get(first) ?? 1, rest.length + 1));
      for (const letter of form.letters) this.#letters.add(letter);
    }
    for (const word of this.#words.keys()) {
      for (const char of word) if (!this.#letters.has(char)) this.#characters.add(char);
    }
  }

  /** Read a text as letters and tones. A tone is a mark on a letter, or a number after the letters. */
  form(text: string): Form {
    const out: Form = { letters: [], tones: [], source: [] };
    const digits = this.rules.digits ?? {};
    let open = false;
    const add = (list: string[], more: string) => {
      list[list.length - 1] += more;
    };
    for (const c of sameLetters(this.#language.fold(text), this.rules.same).normalize("NFD")) {
      if (open && this.#tones.has(c)) {
        add(out.tones, c);
        add(out.source, c);
      } else if (open && Object.hasOwn(digits, c) && this.#isLetter(out.letters.at(-1))) {
        add(out.tones, digits[c] ? codePoint(digits[c]) : "");
        add(out.source, c);
      } else if (open && /\p{M}/u.test(c)) {
        add(out.letters, c);
        add(out.source, c);
      } else if (isSpace(c) || isPunctuation(c)) {
        open = false;
      } else {
        out.letters.push(c);
        out.tones.push("");
        out.source.push(c);
        open = true;
      }
    }
    out.letters = out.letters.map((l) => l.normalize("NFC"));
    return out;
  }

  /** A number is a tone only after a letter of the reading. The list of letters is empty when the class reads the words. */
  #isLetter(letter = ""): boolean {
    return this.#letters.size === 0 || this.#letters.has(letter.normalize("NFC"));
  }

  /** True when each word of the answer stands in the attempt as text or as one of its readings. */
  matches(attempt: Form, answer: string): boolean {
    let places = new Set([0]);
    for (const part of this.#split(answer)) {
      const next = new Set<number>();
      for (const place of places) {
        for (const option of part.options) {
          const end = place + option.letters.length;
          if (option.letters.every((l, i) => attempt.letters[place + i] === l) && equalTones(attempt, place, option)) {
            next.add(end);
          }
        }
      }
      places = next;
      if (!places.size) return false;
    }
    return places.has(attempt.letters.length);
  }

  /** The part of the attempt that is in the letters of this reading, from 0 to 1. It is 0 for a text in characters. */
  share(attempt: Form): number {
    if (!attempt.letters.length || attempt.letters.some((l) => this.#characters.has(l))) return 0;
    return attempt.letters.filter((l) => this.#letters.has(l)).length / attempt.letters.length;
  }

  distance(attempt: Form, answer: string, limit: number): number {
    return distance(attempt.letters, this.#best(answer), same, limit);
  }

  /** Name each word that is different. */
  differences(attempt: Form, answer: string): Difference[] {
    const parts = this.#split(answer);
    const owner = parts.flatMap((part, i) => part.best.letters.map(() => i));
    const taken: number[][] = parts.map(() => []);
    let last = 0;
    for (const step of align(attempt.letters, this.#best(answer), same)) {
      if (step.want >= 0) last = owner[step.want] as number;
      if (step.got >= 0) taken[last]?.push(step.got);
    }
    return parts.flatMap(({ at, best, options }, i): Difference[] => {
      const places = taken[i] as number[];
      const take = (list: string[]) => places.map((p) => list[p]).join("");
      const got = take(attempt.source).normalize("NFC");
      const want = best.source.join("").normalize("NFC");
      if (!places.length) return best.letters.length ? [{ kind: "missing", at, got, want }] : [];
      const near = options.filter((o) => o.letters.join("") === take(attempt.letters));
      if (!near.length) return [{ kind: "word", at, got, want }];
      return near.some((o) => o.tones.join("") === take(attempt.tones)) ? [] : [{ kind: "tone", at, got, want }];
    });
  }

  #best(answer: string): string[] {
    return this.#split(answer).flatMap((part) => part.best.letters);
  }

  #word(text: string): Word {
    let word = this.#cut.get(text);
    if (!word) {
      const own = this.form(text);
      const readings = this.#words.get(text) ?? [];
      word = { options: [own, ...readings], best: readings[0] ?? own };
      this.#cut.set(text, word);
    }
    return word;
  }

  /** Cut an answer into the longest words that the course knows. */
  #split(answer: string): Part[] {
    let parts = this.#parts.get(answer);
    if (parts) return parts;
    parts = [];
    const chars = [...answer];
    for (let at = 0; at < chars.length; ) {
      let size = Math.min(this.#longest.get(chars[at] as string) ?? 1, chars.length - at);
      let text = chars.slice(at, at + size).join("");
      while (size > 1 && !this.#words.has(text)) text = chars.slice(at, at + --size).join("");
      parts.push({ at, ...this.#word(text) });
      at += size;
    }
    this.#parts.set(answer, parts);
    return parts;
  }
}

/** A mark stands on a vowel and a number stands after the last letter, so only the order of the tones counts. */
function equalTones(attempt: Form, place: number, option: Form): boolean {
  if (option.tones.every((tone, i) => tone === attempt.tones[place + i])) return true;
  return attempt.tones.slice(place, place + option.letters.length).join("") === option.tones.join("");
}
