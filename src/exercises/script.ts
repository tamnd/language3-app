// The answers of the exercises about the script: a reading of a word, or the word in the script itself.

import { check, exerciseOf, prepare } from "../check.ts";
import type { Language } from "../language.ts";
import { LetterRow, rulesOf } from "../letters/index.ts";
import type { Course, Result } from "../types.ts";
import type { Made, ScriptType } from "./types.ts";

interface Known {
  /** For each reading, a course in which the readings are the texts. So the answer check compares them by its rules. */
  courses: Map<string, Course>;
  /** For each reading, and for the script itself: does the learner need another keyboard? */
  keyboards: Map<string | undefined, boolean>;
}
const known = new WeakMap<Course, Known>();

function of(course: Course): Known {
  let found = known.get(course);
  if (!found) {
    found = { courses: new Map(), keyboards: new Map() };
    known.set(course, found);
  }
  return found;
}

/** True when the learner needs another keyboard to type a reading, or to type the script when there is no name. */
export function needsKeyboard(course: Course, reading?: string): boolean {
  const { keyboards } = of(course);
  let needs = keyboards.get(reading);
  if (needs === undefined) {
    needs = new LetterRow(course, reading === undefined ? {} : { reading }).needsKeyboard;
    keyboards.set(reading, needs);
  }
  return needs;
}

function inReading(course: Course, name: string): Course {
  const { courses } = of(course);
  let found = courses.get(name);
  if (!found) {
    // The learner always may answer in the reading that the exercise asks for.
    const { accept_until: _, ...own } = course.rules.readings?.[name] ?? {};
    const units = course.units.map(({ unit, words }) => {
      const texts = words.flatMap((word) => word.readings?.[name] ?? []);
      return { unit, words: texts.map((text) => ({ text, readings: { [name]: text } })), sentences: [], questions: [] };
    });
    found = { rules: { ...rulesOf(course.rules, name), readings: { [name]: own } }, units };
    courses.set(name, found);
  }
  return found;
}

/** The rules of the text that the learner writes. */
export function languageOf(course: Course, e: Made): Language {
  return prepare(e.type === "script-type" && e.ask === "reading" ? inReading(course, e.reading) : course).language;
}

export function checkScript(course: Course, { ask, reading, unit, lines }: ScriptType, attempt: string): Result {
  if (ask === "reading") return check(exerciseOf(inReading(course, reading), unit, lines), attempt);
  const exercise = exerciseOf(course, unit, lines);
  const result = check({ ...exercise, readings: [] }, attempt);
  if (result.verdict !== "wrong" || check(exercise, attempt).verdict === "wrong") return result;
  // The word is right, and the learner wrote it in a reading.
  return { ...result, difference: [{ kind: "script", at: 0, got: attempt.trim(), want: result.answer }] };
}
