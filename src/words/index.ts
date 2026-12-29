// The words of a course as one list, and the search in it. The list is on the device, so the search needs no network.

import { prepare } from "../check.ts";
import type { FullCourse, FullSentence, FullWord } from "../exercises/course.ts";
import { Source } from "../exercises/unit.ts";
import { Language } from "../language.ts";
import { rulesOf } from "../letters/index.ts";
import type { Item, State } from "../progress/index.ts";

export interface Entry {
  word: FullWord;
  /** The unit that teaches the word. */
  unit: string;
  /** The first sentence of the course that uses the word. */
  sentence?: FullSentence;
}

/** One kind of text of a word: the word itself, one of its readings, or its meanings. */
interface Field {
  /** The form in which two equal texts are the same string. */
  normal: (text: string) => string;
  /** The same form without marks, for a learner who cannot type them. */
  bare: (normal: string) => string;
  of: (word: FullWord) => (string | undefined)[];
}

interface Key {
  entry: number;
  text: string;
  bare: string;
}

/** Letters that Unicode does not take apart. The first character is the letter, and the others take its place. */
const LETTERS = "\u0111d \u0142l \u00f8o \u0131i \u00dfss \u00e6ae \u0153oe \u00f0d \u00feth";
const PLAIN = new Map(LETTERS.split(" ").map((pair) => [pair.slice(0, 1), pair.slice(1)]));

const spaced = (text: string) => text.split(/\s+/u).filter(Boolean).join(" ");
const joined = (text: string) => text.replaceAll(" ", "");

/** Small letters and numbers, with one space between two words. */
const simple = (text: string) =>
  spaced(
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, " "),
  );

/** A text with no marks at all. The marks of all languages go away, also the ones that carry meaning. */
function noMarks(text: string): string {
  const letters = Array.from(text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, ""), (c) => PLAIN.get(c) ?? c);
  return simple(letters.join(""));
}

/** How near a text is to the query. 0 is equal. With no number, the query is not in the text. */
function rank(text: string, query: string): number | undefined {
  // A learner can leave out the spaces between syllables, or write them at another place.
  const [all, part] = [joined(text), joined(query)];
  if (all === part) return 0;
  if (all.startsWith(part)) return 1;
  if (` ${text}`.includes(` ${query}`)) return 2;
  // One letter is in nearly all words. One character of a script without capitals can be a whole word.
  const letter = query.length === 1 && query.toUpperCase() !== query;
  return !letter && text.includes(query) ? 3 : undefined;
}

export class WordList {
  /** Each word of the course one time, in the order of the units. A name of a person has no meaning, so it is not here. */
  readonly entries: readonly Entry[];
  readonly #fields: Field[];
  #keys: Key[][] | undefined;

  constructor(course: FullCourse) {
    const entries = new Map<string, Entry>();
    for (const { unit, words, sentences } of course.units) {
      for (const word of words) {
        if (word.meanings.length && !entries.has(word.id)) entries.set(word.id, { word, unit: word.unit ?? unit });
      }
      const source = new Source(course, unit, 0);
      for (const sentence of sentences) {
        for (const at of sentence.words.keys()) {
          const entry = entries.get(source.word(sentence, at)?.id ?? "");
          if (entry) entry.sentence ??= sentence;
        }
      }
    }
    this.entries = [...entries.values()];

    const { language } = prepare(course);
    const readings = Object.entries(course.rules.readings ?? {}).map(([name, { digits }]): Field => {
      const own = new Language(rulesOf(course.rules, name));
      return {
        normal: (text) => own.normal(text),
        // A number after a syllable is a tone, so it is a mark too.
        bare: (text) => noMarks(digits ? text.replace(/\p{N}/gu, " ") : text),
        of: (word) => [word.readings?.[name]],
      };
    });
    this.#fields = [
      {
        normal: (text) => language.normal(text),
        bare: noMarks,
        of: ({ text, forms = [], varieties = {} }) => [text, ...forms, ...Object.values(varieties)],
      },
      ...readings,
      { normal: simple, bare: noMarks, of: (word) => word.meanings },
    ];
  }

  /** The words that the learner met. The word of the last exercise comes first. */
  met({ items }: State): Entry[] {
    const last = (item: Item | undefined) =>
      Object.values(item ?? {}).reduce((time, answers) => Math.max(time, answers.at(-1)?.at ?? 0), 0);
    const times = new Map(this.entries.map((entry) => [entry, last(items.get(entry.word.id))]));
    const time = (entry: Entry) => times.get(entry) ?? 0;
    return this.entries.filter(time).sort((a, b) => time(b) - time(a));
  }

  /**
   * Find words by their text, their readings and their meanings. The nearest word comes first.
   *
   * A query with no marks also finds words that have marks. A query with marks finds only words with the same marks.
   * When there are none, the marks do not count.
   */
  find(query: string): Entry[] {
    this.#keys ??= this.#fields.map(({ normal, bare, of }) =>
      this.entries.flatMap(({ word }, entry) =>
        of(word).flatMap((text) => (text ? { entry, text: normal(text), bare: bare(normal(text)) } : [])),
      ),
    );
    const found = new Map<number, number>();
    const search = (keys: Key[], form: "text" | "bare", wanted: string) => {
      if (!wanted) return;
      for (const key of keys) {
        const near = rank(key[form], wanted);
        if (near === undefined) continue;
        const place = near * 2 + (form === "bare" ? 1 : 0);
        found.set(key.entry, Math.min(place, found.get(key.entry) ?? place));
      }
    };
    const wanted = this.#fields.map(({ normal, bare }) => {
      const text = normal(query);
      return { text, bare: bare(text) };
    });
    for (const [i, { text, bare }] of wanted.entries()) {
      search(this.#keys[i] ?? [], "text", text);
      if (bare === spaced(text)) search(this.#keys[i] ?? [], "bare", bare);
    }
    if (!found.size) for (const [i, { bare }] of wanted.entries()) search(this.#keys[i] ?? [], "bare", bare);
    return [...found].sort(([a, x], [b, y]) => x - y || a - b).map(([entry]) => this.entries[entry] as Entry);
  }
}
