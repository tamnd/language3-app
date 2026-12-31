// What the exercises must know about a language. It is data, so it stands in words.json, and a new language needs no change of the code.

import data from "./words.json" with { type: "json" };

interface Rules {
  /** The order of the words is fixed, so an exercise can ask for it. */
  fixedOrder?: boolean;
  /** A word can have more than one syllable with a space between them. */
  syllables?: boolean;
  /** The words of a sentence stand together, with no space. */
  noSpaces?: boolean;
  /** The signs have readings. The answer check knows them, so the learner can write the sound. */
  readings?: boolean;
}

interface Lists {
  /** Words that can stand at more than one place. A sentence with one of them is no exercise for the order. */
  moves?: string[];
  /** Words for a person, such as "you". */
  persons?: string[];
  /** Words between two things that can change their places. */
  choices?: string[];
  /** Small words that always stand alone. */
  alone?: string[];
  /** Words that show a thing, such as "this". */
  these?: string[];
  /** Words between two names of the same thing. */
  links?: string[];
  /** Words at the end of a question. */
  tails?: string[];
  /** First words of a sentence that have a capital only because they are first. */
  starts?: string[];
  /** Words that say little about what a sentence means. */
  small?: string[];
  /** Words between two things of which one is right. */
  either?: string[];
  /** The same in a list. In other places these words mean something else. */
  eitherInList?: string[];
  /** Words between two parts of one answer. */
  joins?: string[];
  /** First words of a goal that needs a sound. */
  hear?: string[];
  /** The word before a name. */
  name?: string[];
  greet?: string[];
}

const all: Record<string, Rules & Lists> = data;

export const rulesOf = (target: string): Rules => all[target] ?? {};

/** The words of one kind, of all languages. A text of a book has words of two languages. */
export const wordList = (kind: keyof Lists): string[] => Object.values(all).flatMap((x) => x[kind] ?? []);

export const wordSet = (kind: keyof Lists): ReadonlySet<string> => new Set(wordList(kind));
