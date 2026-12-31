// The form of the units as `python -m press.web` of language3-handbook writes them. docs/lessons.md says where they come from.

export type Span =
  | string
  | { target: Text }
  | { strong: Text }
  | { em: Text }
  | { key: string }
  | { link: [text: string, url: string] }
  | { ruby: [base: string, reading: string] }
  | { blank: number };
export type Text = Span[];

export interface Gloss {
  text: Text;
  meaning: Text;
}

export interface TalkRow extends Gloss {
  who: string;
  glosses: Gloss[];
}

export interface WordRow extends Gloss {
  reading: Text;
  example: Text;
  picture: string;
}

export interface Answer {
  text: Text;
  /** Each way to answer, with one text for each gap. It is empty when only a person can compare the answer. */
  right: Text[][];
}

export interface ExerciseItem {
  text: Text;
  heard?: Text;
  answer?: Answer;
}

interface Kinds {
  step: { skill: Skill; picture: string };
  talk: { rows: TalkRow[] };
  story: { meaning: Text; picture: string; rows: { text: Text; glosses: Gloss[] }[] };
  words: { rows: WordRow[] };
  pattern: { parts: Text[]; meanings: Text[]; more: Text[][]; change: boolean[] };
  song: { meaning: Text; verses: Gloss[][]; by: Text };
  mistake: { no: Text; yes: Text; why: Text };
  ladder: { rows: (Gloss & { note: Text })[] };
  examples: { rows: Gloss[] };
  signs: { rows: (Gloss & { reading: Text; about: Text; words: Text })[] };
  strokes: {
    rows: (Gloss & { reading: Text; about: Text })[];
    words: (Gloss & { form: "word" | "hand"; reading: Text; letters: Text })[];
  };
  recall: { rows: { text: Text; answer: Text }[] };
  can: { rows: { goal: Text; text: Text }[] };
  tones: { rows: (Gloss & { name: Text; heights: number[] })[] };
  pitch: { rows: (Gloss & { beats: string[]; heights: number[] })[] };
  say: { text: Text[]; rows: Text[][] };
  role: { cards: { name: Text; items: Text[] }[] };
  real: { form: "sign" | "menu" | "chat" | "ticket" | "note"; rows: { text: Text; second?: Text; me?: true }[] };
  write: { text: Block[]; start: Text; example: Text[] };
  puzzle: { text: Text[]; rows: Gloss[] };
  picture: { rows: { picture: string; caption: Text }[] };
  pictures: { rows: { picture: string; caption: Text }[] };
  exercise: { text: Block[]; bank: Text[]; items: ExerciseItem[] };
  try: { text: Block[]; bank: Text[]; items: ExerciseItem[] };
  table: { rows: Text[][] };
  h2: { rows?: Text[] };
  h3: { rows?: Text[] };
  p: { rows: Text[] };
  ul: { rows: Text[] };
  ol: { rows: Text[] };
  big: { rows: Text[] };
  first: { blocks: Block[] };
  note: { blocks: Block[] };
  smile: { blocks: Block[] };
  culture: { blocks: Block[]; picture: string };
  task: { blocks: Block[] };
  next: { blocks: Block[] };
  sources: { blocks: Block[] };
}

export type Kind = keyof Kinds;
export type BlockOf<K extends Kind> = { kind: K; title?: Text; track?: string } & Kinds[K];
export type Block = { [K in Kind]: BlockOf<K> }[Kind];

export const SKILLS = ["listen", "words", "build", "speak", "read", "write"] as const;
export type Skill = (typeof SKILLS)[number];

export interface Picture {
  file: string;
  alt: string;
  title?: string;
  author?: string;
  source?: string;
  licence?: string;
  licence_url?: string;
  changes?: string;
  width?: number;
  height?: number;
  focus?: [number, number];
}

export type Times = [start: number, end: number][];

export interface Sound {
  file: string;
  times: Times;
  slow?: string;
  slow_times?: Times;
  credit: string[];
}

export interface Track {
  lines: { speaker: string; text: string; reading?: string }[];
  sound: Sound | null;
}

export interface Unit {
  form: 1;
  book: {
    name: string;
    target: string;
    learner: string;
    level: string;
    tag: string;
    own_name: string;
    title: string;
    subtitle: string;
    state: string;
  };
  unit: number;
  title: Text;
  subtitle: Text;
  goals: Text[];
  picture: string;
  people: Record<string, { name: Text; about?: Text; age?: number }>;
  blocks: Block[];
  tracks: Record<string, Track>;
  pictures: Record<string, Picture | null>;
}

/** The blocks of each step, and the blocks after the last step that belong to no skill. */
export interface Steps {
  step: Record<Skill, { title: Text; picture: string; blocks: Block[] }>;
  first: Block[];
  after: Block[];
}

const AFTER = new Set<Kind>(["culture", "task", "can", "next", "sources", "smile"]);

export function stepsOf(unit: Unit): Steps {
  const empty = () => ({ title: [], picture: "", blocks: [] as Block[] });
  const step = Object.fromEntries(SKILLS.map((skill) => [skill, empty()])) as unknown as Steps["step"];
  const out: Steps = { step, first: [], after: [] };
  let now: Skill | undefined;
  for (const block of unit.blocks) {
    if (block.kind === "step") {
      now = block.skill;
      step[now] = { title: block.title ?? [], picture: block.picture, blocks: [] };
    } else if (!now) out.first.push(block);
    else if (now === "write" && AFTER.has(block.kind)) out.after.push(block);
    else step[now].blocks.push(block);
  }
  return out;
}

/** A round can ask for items of so many units before its own unit. More of them make the first visit slow. */
const BEFORE = 10;

/** The units before one unit of a book, the nearest one first. */
export const beforeOf = (units: readonly Unit[], at: number): Unit[] =>
  units.slice(Math.max(0, at - BEFORE), at).reverse();

/** The blocks of one kind. */
export const of = <K extends Kind>(blocks: readonly Block[], kind: K): BlockOf<K>[] =>
  blocks.filter((b): b is BlockOf<K> & Block => b.kind === kind);
