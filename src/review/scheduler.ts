import { FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS, FSRS7Algorithm } from "ts-fsrs/models/fsrs-7";
import type { Answer } from "../progress/index.ts";

export const DAY = 86_400_000;

/** One memory: one skill of one item. */
export interface Memory {
  /** The time at which the recall falls to the target. */
  due: number;
  /** The chance, from 0 to 1, that the learner still knows the item at this time. */
  recall(at: number): number;
}

/** A model of memory. It reads the answers again each time, so a new model needs no change of old data. */
export interface Scheduler {
  /** An answer in the log carries this name. */
  readonly name: string;
  /** The memory after these answers, from the oldest to the latest. There is at least one answer. */
  replay(answers: readonly Pick<Answer, "at" | "grade">[], target: number): Memory;
}

const RATING = { again: 1, hard: 2, good: 3, easy: 4 } as const;

/** FSRS-7 of the package ts-fsrs, with its default weights. */
export function fsrs7(): Scheduler {
  const model = new FSRS7Algorithm(FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS);
  return {
    name: "fsrs-7",
    replay(answers, target) {
      const [first, ...rest] = answers;
      if (!first) throw new RangeError("a memory needs one answer or more");
      let state = model.next_state(null, 0, RATING[first.grade]);
      let last = first.at;
      for (const { at, grade } of rest) {
        state = model.next_state(state, (at - last) / DAY, RATING[grade]);
        last = at;
      }
      return {
        due: last + model.next_interval(state, target) * DAY,
        // A device with a wrong clock can write a time after now.
        recall: (at) => model.curve(Math.max(0, at - last) / DAY, state).retrievability,
      };
    },
  };
}
