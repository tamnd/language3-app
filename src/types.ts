// The parts of a joined course that the engine reads. `lhb join` writes them.

export interface Same {
  letters?: Record<string, string>;
  words?: Record<string, string>;
}

/** Marks that carry meaning, as names of code points: "U+0301". */
export interface Marks {
  tone?: string[];
  mark?: string[];
}

export interface ReadingRules {
  marks?: Marks;
  digits?: Record<string, string>;
  same?: Same;
  accept_until?: string;
}

/** The fields of `language.yaml` that decide how two texts are compared. */
export interface Rules {
  spaces: "words" | "syllables" | "none";
  fold: "NFC" | "NFKC";
  case: "ignore" | "count";
  typo_from: number;
  same?: Same;
  joined_by?: string;
  marks?: Marks;
  plain?: Record<string, string>;
  marks_missing?: { verdict: "almost" | "wrong"; until: string };
  endings?: string[];
  readings?: Record<string, ReadingRules>;
}

export interface Line {
  kind: "right" | "noted" | "mistake";
  note: string | null;
  text?: string | null;
  answers: string[];
}

export interface Question {
  id: string;
  lines: Line[];
}

export interface Word {
  text: string;
  forms?: string[];
  readings?: Record<string, string>;
}

export interface Sentence {
  words: string[];
  readings?: Record<string, string[]>;
}

export interface Unit {
  unit: string;
  words: Word[];
  sentences: Sentence[];
  questions: Question[];
}

export interface Course {
  rules: Rules;
  units: Unit[];
}

export type Verdict = "right" | "right-with-note" | "almost" | "wrong";
export type Kind = "typo" | "tone" | "mark" | "missing" | "extra" | "ending" | "order" | "word" | "script";

export interface Difference {
  kind: Kind;
  /** The place in the answer of the course: the number of the part, from 0. */
  at: number;
  got: string;
  want: string;
}

export interface Result {
  verdict: Verdict;
  difference: Difference[];
  /** The answer of the course that is nearest to the attempt. */
  answer: string;
  note?: { id: string | null; text: string | null };
}
