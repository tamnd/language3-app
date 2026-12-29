// The exercises that the engine makes. Each one is plain data, so an app can store it.

import type { Line } from "../types.ts";

export const TYPES = [
  "show",
  "match",
  "script-pick",
  "script-type",
  "pair",
  "tone",
  "hear-pick",
  "dictation",
  "tiles",
  "gap",
  "change",
  "say-in",
  "echo",
  "answer-aloud",
  "role",
  "story-ask",
] as const;
export type Type = (typeof TYPES)[number];

/** The skills that the report of a unit counts. `sound` is the training of the ear and the mouth. */
export type Trains = "listening" | "reading" | "speaking" | "writing" | "sound";

/** The audio that an exercise needs. The module cannot know if the course has it. */
export interface Clip {
  /** The id of the word, the sentence or the sound. The id of a record is this id with the voice after it. */
  of: string;
  text: string;
}

export interface ShownWord {
  id: string;
  text: string;
  /** The readings that a learner of this unit sees. */
  readings: Record<string, string>;
  meanings: string[];
  clip: Clip;
}

export interface ShownSentence {
  id: string;
  who: string | null;
  text: string;
  meaning: string;
  words: string[];
  gloss: (string | null)[];
  /** The readings that a learner of this unit sees, with one text for each word. */
  readings: Record<string, string[]>;
  clip: Clip;
}

interface Base<T extends Type> {
  /** The unit, the type and what the exercise trains. The seed can change the sentence or the options, and not the id. */
  id: string;
  type: T;
  unit: string;
  trains: Trains[];
  /** The skill of the event in the log of progress. With null the exercise makes no event. */
  event: "hear" | "read" | "say" | "write" | null;
  /** The ids that get an event: words, a pattern, a sound or a question. */
  items: string[];
  /** What the learner must do. If the learner cannot do it now, the app skips the exercise, and nothing is lost. */
  needs: ("listen" | "speak" | "type")[];
  /** The number of tries. With 0 the learner judges alone, or there is nothing to judge. */
  tries: 0 | 1 | 2;
}

/** The learner picks one of `options`. `answer` is the place of the right one. */
interface Choice {
  options: string[];
  answer: number;
}

/** The learner writes a text. The function `check` compares it with these lines. */
interface Written {
  lines: Line[];
}

/** The learner meets a new word in a sentence. */
export interface Show extends Base<"show"> {
  word: ShownWord;
  sentence: ShownSentence;
  /** The place of the word in `sentence.words`. */
  at: number;
}

/** The learner joins words with their meanings, or sounds with their words. */
export interface Match extends Base<"match"> {
  by: "meaning" | "sound";
  left: ShownWord[];
  right: string[];
  /** For each word on the left, its place in `right`. */
  answer: number[];
}

/** An exercise about the script. `reading` is the name of a reading, and `ask` says which of the two the learner gives. */
interface Script {
  ask: "reading" | "text";
  reading: string;
  /** The app shows all of it after the answer. Before, it must not show a reading when the reading is the question. */
  word: ShownWord;
}

/** The learner sees a word and picks its reading, or sees the reading and picks the word. */
export interface ScriptPick extends Base<"script-pick">, Choice, Script {
  /** The ids of the new words in the options. */
  uses: string[];
}

/** The learner sees a word and types its reading, or sees the reading and the meaning and types the word. */
export interface ScriptType extends Base<"script-type">, Written, Script {}

/** The learner hears one of two near words. */
export interface Pair extends Base<"pair">, Choice {
  clip: Clip;
}

/** The learner hears a word and picks its tone or its pitch. */
export interface Tone extends Base<"tone">, Choice {
  clip: Clip;
}

/** The learner hears a sentence and picks its meaning. The app shows `sentence` after the answer. */
export interface HearPick extends Base<"hear-pick">, Choice {
  sentence: ShownSentence;
}

/** The learner hears a sentence, and types it or builds it. The app shows `sentence` after the answer. */
export interface Dictation extends Base<"dictation">, Written {
  sentence: ShownSentence;
  tiles: string[];
}

/** The learner puts the words of a sentence in order. */
export interface Tiles extends Base<"tiles">, Written {
  meaning: string;
  tiles: string[];
  /** The app plays it after the answer. */
  clip: Clip;
}

/** The learner types one word of a sentence. */
export interface Gap extends Base<"gap">, Written {
  before: string;
  after: string;
  meaning: string;
  /** The meaning of the missing word. */
  gloss: string;
  /** The form in the word list, when the sentence has another form of the word. */
  base: string | null;
  clip: Clip;
}

/** The learner says another thing with the same pattern. */
export interface Change extends Base<"change">, Written {
  from: ShownSentence;
  /** What the new sentence must say. */
  want: string;
  /** The words that go away and the meanings of the new ones. With null, `want` alone says what to do. */
  swap: { out: string; in: string[] } | null;
}

/** The learner reads a situation and types the sentence. */
export interface SayIn extends Base<"say-in">, Written {
  situation: string;
}

/** The learner listens, records and compares. */
export interface Echo extends Base<"echo"> {
  sentence: ShownSentence;
}

/** The learner hears a prompt, answers aloud, and then hears the model. */
export interface AnswerAloud extends Base<"answer-aloud"> {
  prompt: ShownSentence;
  model: ShownSentence;
}

/** The learner plays one person of a scene. The app plays the others. */
export interface Role extends Base<"role"> {
  who: string;
  turns: (ShownSentence & { mine: boolean })[];
}

/**
 * The learner hears or reads the story and answers a question. The app has the words of the question:
 * `who`: which person says `line`? The options are the ids of the people.
 * `next`: what does the next person say after `line`? The options are meanings.
 * `said`: which of these does a person say in the story? The options are meanings, and `line` is null.
 */
export interface StoryAsk extends Base<"story-ask">, Choice {
  ask: "who" | "next" | "said";
  story: ShownSentence[];
  line: ShownSentence | null;
}

export type Made =
  | Show
  | Match
  | ScriptPick
  | ScriptType
  | Pair
  | Tone
  | HearPick
  | Dictation
  | Tiles
  | Gap
  | Change
  | SayIn
  | Echo
  | AnswerAloud
  | Role
  | StoryAsk;

/** A type that a unit cannot have, and the reason for the people who write the course. */
export interface NotMade {
  type: Type;
  reason: string;
}
