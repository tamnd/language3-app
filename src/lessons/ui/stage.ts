// What each part of the page needs: the unit, the words of the player, the sound and the record.

import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Course } from "../../types.ts";
import type { Source } from "../cards.ts";
import type { Gloss, Picture } from "../data.ts";
import type { RecordBook } from "../record.ts";
import type { Sounds } from "../sounds.ts";
import type { Texts } from "./texts.ts";

export interface Stage {
  source: Source;
  sounds: Sounds;
  record: RecordBook;
  t: Texts;
  /** The words and the rules of the language, for the answer check and for the row of letters. */
  course: Course;
  /** The round that is on the screen. */
  skill?: string;
  /** The language tag of the book, for the voice of a screen reader and for the fonts. */
  tag: string;
  learner: string;
  /** Words with a meaning, for a tap on a word. */
  glosses: readonly Gloss[];
  /** The address of a file of the unit. */
  media: (file: string) => string;
  picture: (name: string) => Picture | undefined;
  /** The other languages in which the same unit has explanations. */
  learners: readonly string[];
  /** The address of the next unit. */
  after: string | undefined;
  strokes: (() => Promise<StrokeFile>) | undefined;
}

/** The strokes of the signs of one unit. scripts/lessons.mjs takes them out of a pack. */
export interface StrokeFile {
  language: string;
  licence: string;
  notice: string;
  credit: string;
  draw: "stroke" | "fill";
  side: number;
  characters: { char: string; strokes: { d: string; line: [number, number][] }[] }[];
}

export const StageContext = createContext<Stage | undefined>(undefined);

export function useStage(): Stage {
  const stage = useContext(StageContext);
  if (!stage) throw new Error("no stage");
  return stage;
}
