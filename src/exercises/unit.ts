// One unit with the questions that the makers ask about it. No file here names a language.

import { prepare } from "../check.ts";
import { codePoint, type Language } from "../language.ts";
import type { Line } from "../types.ts";
import type { Contrast, FullCourse, FullSentence, FullUnit, FullWord } from "./course.ts";
import { Random } from "./random.ts";
import type { ShownSentence, ShownWord, Type } from "./types.ts";

export const right = (...answers: string[]): Line => ({ kind: "right", note: null, answers });

/** Only the letters and the numbers of a text, so that "Thank you." is a part of "Oh, thank you!" */
const core = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** True when one text says all that the other says. Then both can be the right choice. */
export const near = (a: string, b: string) => core(a).includes(core(b)) || core(b).includes(core(a));

/** A meaning without its explanation in brackets. */
export const short = (meaning: string) => meaning.replace(/\s*[(\uff08][^)\uff09]*[)\uff09]/gu, "").trim();

/** Say if a learner of this unit sees a reading. */
export function isShown({ rules }: FullCourse, unit: string, reading: string): boolean {
  const until = rules.readings?.[reading]?.show_until;
  return until === undefined || unit <= until;
}

export class Source {
  readonly course: FullCourse;
  readonly unit: FullUnit;
  readonly language: Language;
  /** The words that this unit teaches. A name has no meaning, so it is not here. */
  readonly fresh: FullWord[];
  /** True for a review. It needs an exercise for each item, so the limits of a lesson are not there. */
  readonly all: boolean;
  readonly #seed: string;
  readonly #sentences: Map<string, FullSentence>;
  readonly #words = new Map<string, FullWord[]>();

  constructor(course: FullCourse, id: string, seed: string | number, all = false) {
    const unit = course.units.find((u) => u.unit === id);
    if (!unit) throw new Error(`the course has no unit ${id}`);
    this.course = course;
    this.unit = unit;
    this.all = all;
    this.language = prepare(course).language;
    this.fresh = unit.words.filter((word) => !word.unit && word.meanings.length);
    this.#seed = `${seed}/${id}`;
    this.#sentences = new Map(unit.sentences.map((s) => [s.id, s]));
    for (const word of unit.words) {
      for (const text of new Set([word.text, ...(word.forms ?? [])].map((t) => this.language.normal(t)))) {
        this.#words.set(text, [...(this.#words.get(text) ?? []), word]);
      }
    }
  }

  /** Each type has its own numbers, so a change of one type does not change the others. */
  random(type: Type): Random {
    return new Random(`${this.#seed}/${type}`);
  }

  sentences(ids: readonly string[] | undefined): FullSentence[] {
    return (ids ?? []).flatMap((id) => this.#sentences.get(id) ?? []);
  }

  /** The sentences that are not only in the story. A learner meets the story at the end of the unit. */
  get lesson(): FullSentence[] {
    const story = new Set(this.unit.story?.lines);
    return this.unit.sentences.filter((s) => !story.has(s.id));
  }

  /** The entry of the word list for one word of a sentence. */
  word(sentence: FullSentence, at: number): FullWord | undefined {
    const found = this.#words.get(this.language.normal(sentence.words[at] ?? "")) ?? [];
    const gloss = sentence.gloss[at];
    return found.find((word) => word.meanings.some((m) => short(m) === gloss)) ?? found[0];
  }

  /** The new words of a sentence, or all its words when none is new. Names have no memory to train. */
  items(...sentences: FullSentence[]): string[] {
    const all = sentences.flatMap((s) => s.words.map((_, i) => this.word(s, i)));
    const words = all.filter((word) => word?.meanings.length) as FullWord[];
    const fresh = words.filter((word) => !word.unit);
    return [...new Set((fresh.length ? fresh : words).map((word) => word.id))];
  }

  showWord({ id, text, readings, meanings }: FullWord): ShownWord {
    return { id, text, readings: this.#readings(readings), meanings, clip: { of: id, text } };
  }

  show(sentence: FullSentence): ShownSentence {
    const { id, who, text, meaning, words, gloss, readings } = sentence;
    const clip = { of: id, text };
    return { id, who: who ?? null, text, meaning, words, gloss, readings: this.#readings(readings), clip };
  }

  /** The first reading that the learner sees and that is another text than the word. With it, the learner learns the script. */
  readingOf({ text, readings }: FullWord): string | undefined {
    const own = this.language.normal(text);
    return Object.entries(this.#readings(readings)).find(([, reading]) => this.language.normal(reading) !== own)?.[0];
  }

  /** The learner stops seeing a reading after the unit that its rules name. */
  #readings<T>(readings: Record<string, T> | undefined): Record<string, T> {
    const shown = Object.entries(readings ?? {}).filter(([name]) => isShown(this.course, this.unit.unit, name));
    return Object.fromEntries(shown);
  }

  /** The text before and after one word of a sentence. */
  around({ text, words }: FullSentence, at: number): [before: string, after: string] | undefined {
    const small = text.toLowerCase();
    const whole = small.length === text.length ? small : text;
    let end = 0;
    for (const [i, word] of words.entries()) {
      const start = whole.indexOf(whole === text ? word : word.toLowerCase(), end);
      if (start < 0) return undefined;
      end = start + word.length;
      if (i === at) return [text.slice(0, start), text.slice(end)];
    }
    return undefined;
  }

  /** The contrast of the unit comes first, then the ones that are hard for this learner. One sound alone is no contrast. */
  contrasts(fits: (contrast: Contrast) => boolean): Contrast[] {
    const order = (c: Contrast) => (c.id === this.unit.sound ? 0 : c.hard ? 1 : 2);
    const found = (this.course.sounds ?? []).filter((c) => c.items.length > 1 && fits(c));
    return found.sort((a, b) => order(a) - order(b));
  }

  /**
   * For each word of a row, the place of its tone in `items`.
   *
   * When the script writes the tones, the names of the tones carry them too, and the marks decide. The columns of a row
   * are not always in the order of `items`. In a script without tones, only the order can decide.
   */
  tones(row: readonly string[], items: readonly string[]): number[] | undefined {
    const marks = new Set(this.course.rules.marks?.tone?.map(codePoint));
    const tone = (text: string) => Array.from(text.normalize("NFD"), (c) => (marks.has(c) ? c : "")).join("");
    const names = items.map(tone);
    if (marks.size && new Set(names).size === items.length) {
      const places = row.map((text) => names.indexOf(tone(text)));
      return places.includes(-1) ? undefined : places;
    }
    return !marks.size && row.length === items.length ? row.map((_, i) => i) : undefined;
  }
}
