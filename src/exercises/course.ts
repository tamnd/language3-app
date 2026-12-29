// The parts of a joined course that the exercises are made from. `lhb join` writes them.
// The engine reads fewer fields, so its types are the base of these.

import type { Course, Question, ReadingRules, Rules, Sentence, Unit, Word } from "../types.ts";

export interface FullWord extends Word {
  id: string;
  kind: string;
  /** Texts in the language of the learner. A name has none. */
  meanings: string[];
  /** The earlier unit that taught the word. A new word has none. */
  unit?: string;
  varieties?: Record<string, string>;
}

export interface FullSentence extends Sentence {
  id: string;
  /** The id of the person who says it. */
  who?: string;
  text: string;
  meaning: string;
  /** One short meaning for each word, or null for a name. */
  gloss: (string | null)[];
}

export interface FullQuestion extends Question {
  /** The sentence that this question asks for. */
  of?: string | null;
  situation: string;
}

export interface Pattern {
  id: string;
  examples: string[];
}

/** Two or more sounds that a learner can mix up. Each row of `examples` has words that differ only in the sound. */
export interface Contrast {
  id: string;
  kind: string;
  items: string[];
  examples: string[][];
  /** True when the language of the learner does not have the difference. */
  hard?: boolean;
}

export interface FullUnit extends Unit {
  words: FullWord[];
  sentences: FullSentence[];
  questions: FullQuestion[];
  patterns: Pattern[];
  scene?: { lines: string[] };
  story?: { lines: string[] };
  /** The contrast that the unit teaches. */
  sound?: string;
}

export interface FullCourse extends Course {
  rules: Rules & { readings?: Record<string, ReadingRules & { show_until?: string }> };
  sounds?: Contrast[];
  units: FullUnit[];
}
