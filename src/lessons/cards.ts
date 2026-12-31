// One card is one thing on the screen. rounds.ts makes the cards, and ui/ draws them.

import type { Block, BlockOf, Gloss, Skill, TalkRow, Text, Unit } from "./data.ts";

/** An item that comes back on a later day: a word (`w:tea`) or a sentence (`s:Who are you?`) of a unit. */
export type ItemId = `${"w" | "s"}:${string}`;

/** The task above a card. ui/texts.ts has the words for each one. */
export type Ask =
  | "meaning"
  | "word"
  | "line"
  | "heard"
  | "missing"
  | "better"
  | "order"
  | "pairs"
  | "type"
  | "dictation"
  | "book"
  | "think"
  | "recall"
  | "can";

interface Graded {
  ask: Ask;
  /** The record of the item, when a review can ask for it again. */
  item?: ItemId;
  /** The title and the instruction of an exercise of the book. */
  title?: Text;
  about?: Text[];
  /** What the learner reads. */
  prompt?: Text;
  /** A second line below the prompt: the meaning of a sentence. */
  help?: Text;
  /** The meaning of the missing word. */
  clue?: Text;
  /** What the learner hears. Then the text is on the screen only after the answer. */
  heard?: string;
  /** The book wants the learner to listen, but there is no sound. The text is on the screen instead. */
  mute?: true;
  /** One short reason after the answer. */
  reason?: Text;
}

export interface Choose extends Graded {
  kind: "choose";
  options: Text[];
  right: number;
  /** The options are in the language that the book teaches. */
  target: boolean;
}

export interface Order extends Graded {
  kind: "order";
  /** The words in a mixed order. */
  tiles: Text[];
  /** The usual sentence, as the places of the tiles. */
  right: number[];
  /** Other orders that are right too, as plain texts. */
  also: string[];
  /** The mark at the end. */
  end: string;
  full: Text;
}

export interface TypeIn extends Graded {
  kind: "type";
  answers: string[];
  full: Text;
}

export interface Match {
  kind: "match";
  ask: "pairs";
  pairs: { item: ItemId; left: Text; right: Text }[];
}

/** The learner says the answer, then looks, and says if it was right. No program can check these answers. */
export interface Think extends Graded {
  kind: "think";
  answer: Text;
  /** The thing or the story that the question is about. */
  see?: Block;
}

export interface Scene {
  kind: "first" | "tip" | "show" | "read" | "after";
  title?: Text;
  blocks: Block[];
}

export interface Chat {
  kind: "chat";
  title: Text;
  about: Text[];
  rows: TalkRow[];
}

/** The learner plays one person of a dialogue. */
export interface Play {
  kind: "play";
  me: string;
  rows: TalkRow[];
}

export interface NewWord {
  kind: "new";
  item: ItemId;
  text: Text;
  reading: Text;
  meaning: Text;
  example: Text;
  picture: string;
}

export interface Tune {
  kind: "tune";
  row: { text: Text; meaning: Text; name?: Text; heights: number[]; beats?: string[] };
}

export interface SayPair {
  kind: "say";
  texts: Text[];
  about: Text[];
}

export interface Story {
  kind: "story";
  title: Text;
  meaning: Text;
  rows: { text: Text; glosses: Gloss[] }[];
}

export interface Sign {
  kind: "sign";
  row: BlockOf<"strokes">["rows"][number];
}

export interface Free {
  kind: "free";
  block: BlockOf<"write">;
}

export type Quiz = Choose | Order | TypeIn | Match | Think;
export type Card = Quiz | Scene | Chat | Play | NewWord | Tune | SayPair | Story | Sign | Free;

export interface Round {
  skill: Skill | "review";
  cards: Card[];
  /** Sentences for the end of the round: what the learner can say now. */
  now: Gloss[];
}

/** Cards that count: the learner answers, and a wrong one comes back. */
export const isQuiz = (card: Card): card is Quiz => "ask" in card;

/** What a round needs besides the unit. */
export interface Source {
  unit: Unit;
  /** The units before it in the same book. */
  before: readonly Unit[];
  /** The signs for which strokes exist. */
  strokes: ReadonlySet<string>;
}
