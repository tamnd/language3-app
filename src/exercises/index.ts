// Make the exercises of a unit from the data of a course. docs/exercises.md describes them.

import { check, exerciseOf, prepare } from "../check.ts";
import type { Course, Result } from "../types.ts";
import type { FullCourse } from "./course.ts";
import { makers } from "./makers.ts";
import { checkScript } from "./script.ts";
import type { Made, NotMade } from "./types.ts";
import { TYPES } from "./types.ts";
import { Source } from "./unit.ts";

export type { FullCourse } from "./course.ts";
export { languageOf } from "./script.ts";
export * from "./types.ts";

/**
 * Make the exercises of a unit, in the order of `TYPES`. The same course, unit and seed give the same exercises. A
 * lesson has a few of each type. With `all` there is no such limit, so that a review finds one for each item.
 */
export function make(
  course: FullCourse,
  unit: string,
  seed: string | number,
  { all = false } = {},
): { exercises: Made[]; missing: NotMade[] } {
  const source = new Source(course, unit, seed, all);
  const exercises: Made[] = [];
  const missing: NotMade[] = [];
  for (const type of TYPES) {
    const made = makers[type](source, source.random(type));
    if (typeof made === "string") missing.push({ type, reason: made });
    else exercises.push(...made);
  }
  return { exercises, missing };
}

type With<K extends string> = Extract<Made, Record<K, unknown>>;

/** Check a text that the learner wrote. */
export function checkText(course: Course, exercise: With<"lines">, attempt: string): Result {
  if (exercise.type === "script-type") return checkScript(course, exercise, attempt);
  return check(exerciseOf(course, exercise.unit, exercise.lines), attempt);
}

/** Check tiles in the order in which the learner put them. The numbers are places in `tiles`. */
export function checkTiles(course: Course, exercise: With<"tiles">, order: readonly number[]): Result {
  const { gap } = prepare(course).language;
  return checkText(course, exercise, order.map((i) => exercise.tiles[i] ?? "").join(gap));
}

/** Check the option that the learner picked. The number is its place in `options`. */
export function checkChoice(exercise: With<"options">, picked: number): Result {
  const right = picked === exercise.answer;
  return { verdict: right ? "right" : "wrong", difference: [], answer: exercise.options[exercise.answer] as string };
}

/** The places on the left that the learner joined with a wrong text. An empty list means that all is right. */
export function checkMatch(exercise: With<"left">, joined: readonly number[]): number[] {
  // Two words can have the same text on the right, and then both places are right.
  return exercise.answer.flatMap((want, i) => (exercise.right[joined[i] ?? -1] === exercise.right[want] ? [] : [i]));
}
