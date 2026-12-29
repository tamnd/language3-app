// The place of a learner in a unit. The app keeps it on the device, so that a learner who closes the page comes back to it.

import type { Trains } from "../exercises/index.ts";
import type { Verdict } from "../types.ts";

/** What an exercise can need from the learner. */
export type Need = "listen" | "speak" | "type";

/** `done` exercises, and how many of them were right at the first try. */
export type Report = Partial<Record<Trains, { done: number; right: number }>>;

export interface Place {
  schema: 1;
  /** The seed of the exercises. The same seed gives the same exercises. */
  seed: string;
  stage: "go" | "rest" | "wait" | "end";
  /** The exercises that are still to do, in parts. A part that is finished is empty. */
  parts: string[][];
  part: number;
  /** The exercises of this part that are done. */
  done: number;
  /** The attempts at the exercise that is open. */
  tried: Tried[];
  /** What the learner cannot do now. */
  cannot: Need[];
  /** The exercises that wait because of `cannot`. */
  waiting: string[];
  /** The exercises that have no sound on this device. */
  silent: string[];
  /** How often each exercise came back after a wrong answer. */
  back: Record<string, number>;
  report: Report;
}

/** One wrong attempt. The screen shows it again when the learner comes back. */
export interface Tried {
  verdict: Verdict;
  /** The text of the learner, or the places that the learner picked. */
  given: string | number[];
}

/** Where the place is kept. `set` must not throw. */
export interface Keeper {
  get(): string | null;
  set(text: string): void;
}

const isTexts = (x: unknown): x is string[] => Array.isArray(x) && x.every((y) => typeof y === "string");

/** Read a place. A text from another version of the app, or a damaged one, gives nothing, and the unit starts again. */
export function readPlace(text: string | null): Place | undefined {
  let found: Partial<Place> | null;
  try {
    found = JSON.parse(text ?? "null");
  } catch {
    return undefined;
  }
  if (typeof found !== "object" || found?.schema !== 1 || typeof found.seed !== "string") return undefined;
  const { parts, part, done, tried, cannot, waiting, silent, back, report, stage } = found;
  const good =
    ["go", "rest", "wait", "end"].includes(stage as string) &&
    Array.isArray(parts) &&
    parts.length > 0 &&
    parts.every(isTexts) &&
    Number.isInteger(part) &&
    parts[part as number] !== undefined &&
    Number.isInteger(done) &&
    Array.isArray(tried) &&
    isTexts(cannot) &&
    isTexts(waiting) &&
    isTexts(silent) &&
    [back, report].every((x) => typeof x === "object" && x !== null);
  return good ? (found as Place) : undefined;
}
