// Compare the answer of a learner with the answers of the course, and name each difference.

import { align, distance } from "./align.ts";
import { Language } from "./language.ts";
import { Reading } from "./reading.ts";
import type { Course, Difference, Kind, Line, Result, Unit } from "./types.ts";

interface Answer {
  text: string;
  normal: string;
  parts: string[];
  line: Line;
}

export interface Exercise {
  unit: string;
  language: Language;
  readings: Reading[];
  /** The answers that are right, with or without a note. */
  accepted: Answer[];
  /** Mistakes that the course knows and explains. */
  mistakes: Answer[];
}

const prepared = new WeakMap<Course, { language: Language; readings: Reading[] }>();

/** The rules and the readings of a course. The first call makes them, and each later call gives the same ones. */
export function prepare(course: Course) {
  let found = prepared.get(course);
  if (!found) {
    const language = new Language(course.rules);
    const add = (text: string) => {
      for (const part of language.parts(language.normal(text))) language.known.add(part);
    };
    for (const unit of course.units) {
      for (const word of unit.words) for (const text of [word.text, ...(word.forms ?? [])]) add(text);
      for (const sentence of unit.sentences) sentence.words.forEach(add);
    }
    const readings = Object.entries(course.rules.readings ?? {}).map(
      ([name, rules]) => new Reading(language, rules, pairs(course.units, name)),
    );
    found = { language, readings };
    prepared.set(course, found);
  }
  return found;
}

/** Each word with a reading: the words of the units, and the words as they are read in a sentence. */
function* pairs(units: Unit[], name: string): Generator<[string, string]> {
  for (const unit of units) {
    for (const word of unit.words) if (word.readings?.[name]) yield [word.text, word.readings[name]];
    for (const sentence of unit.sentences) {
      for (const [i, reading] of (sentence.readings?.[name] ?? []).entries()) {
        if (sentence.words[i]) yield [sentence.words[i], reading];
      }
    }
  }
}

/** Prepare one question of a joined course. */
export function exercise(course: Course, id: string): Exercise {
  const unit = course.units.find((u) => u.questions.some((q) => q.id === id));
  const question = unit?.questions.find((q) => q.id === id);
  if (!unit || !question) throw new Error(`the course has no question ${id}`);
  if (!question.lines.some((line) => line.kind !== "mistake" && line.answers.length)) {
    throw new Error(`the question ${id} has no accepted answer`);
  }
  return exerciseOf(course, unit.unit, question.lines);
}

/** Prepare a list of answers that is not a question of the course. The other exercises use it. */
export function exerciseOf(course: Course, unit: string, lines: Line[]): Exercise {
  const { language, readings } = prepare(course);
  const answers = lines.flatMap((line) =>
    line.answers.map((text): Answer => {
      const normal = language.normal(text);
      return { text, normal, parts: language.parts(normal), line };
    }),
  );
  const accepted = answers.filter((a) => a.line.kind !== "mistake");
  // A right answer comes before an answer with a note when both have the same normal form.
  accepted.sort((a, b) => Number(a.line.kind === "noted") - Number(b.line.kind === "noted"));
  if (!accepted.length) throw new Error("there is no accepted answer");
  return { unit, language, readings, accepted, mistakes: answers.filter((a) => a.line.kind === "mistake") };
}

function result(verdict: Result["verdict"], answer: Answer, difference: Difference[] = []): Result {
  const { note, text } = answer.line;
  const out: Result = { verdict, difference, answer: answer.text };
  if (answer.line.kind !== "right") out.note = { id: note, text: text ?? null };
  return out;
}

const accept = (answer: Answer) => result(answer.line.kind === "noted" ? "right-with-note" : "right", answer);

/** A rule with no last unit has no end. */
const holds = (unit: string, until: string | undefined) => until === undefined || unit <= until;

/** The answers with the lowest cost, in their order. `cost` can stop when the cost is above `limit`. */
function nearest(answers: Answer[], cost: (answer: Answer, limit: number) => number): Answer[] {
  let best: Answer[] = [];
  let low = Number.POSITIVE_INFINITY;
  for (const answer of answers) {
    const now = cost(answer, low);
    if (now < low) {
      best = [answer];
      low = now;
    } else if (now === low) {
      best.push(answer);
    }
  }
  return best;
}

export function check(exercise: Exercise, attempt: string): Result {
  const { language, accepted, mistakes, unit } = exercise;
  const first = accepted[0] as Answer;
  const normal = language.normal(attempt);
  const parts = language.parts(normal);
  if (!parts.length) return result("wrong", { ...first, line: { ...first.line, kind: "right" } });

  const equal = accepted.find((a) => a.normal === normal);
  if (equal) return accept(equal);
  const mistake = mistakes.find((a) => a.normal === normal);
  if (mistake) return wrong(exercise, parts, mistake);

  const missing = language.rules.marks_missing;
  if (missing && holds(unit, missing.until) && language.bare(normal) === normal) {
    const found = accepted.find((a) => language.bare(a.normal) === normal);
    if (found) return result(missing.verdict, found, compare(language, parts, found.parts));
    const known = mistakes.find((a) => language.bare(a.normal) === normal);
    if (known) return wrong(exercise, parts, known);
  }
  return inReading(exercise, attempt) ?? wrong(exercise, parts);
}

/** Check an attempt that is written in a reading, and not in the characters of the language. */
function inReading({ readings, accepted, mistakes, unit }: Exercise, attempt: string): Result | undefined {
  const forms = readings.map((reading) => ({ reading, form: reading.form(attempt) }));
  for (const { reading, form } of forms) {
    const found = accepted.find((a) => reading.matches(form, a.normal));
    if (found && holds(unit, reading.rules.accept_until)) return accept(found);
    if (found) return result("almost", found, [{ kind: "script", at: 0, got: attempt.trim(), want: found.text }]);
    const known = mistakes.find((a) => reading.matches(form, a.normal));
    if (known) return { ...result("wrong", known), answer: (accepted[0] as Answer).text };
  }
  const shares = forms.map(({ reading, form }) => reading.share(form));
  const share = Math.max(0, ...shares);
  const best = forms[shares.indexOf(share)];
  if (!best || share < 0.5 || tooLong(best.form.letters, accepted, 8)) return undefined;
  const { reading, form } = best;
  // The number of letters decides. The tones decide only between two answers with the same letters.
  const equal = nearest(accepted, (a, limit) => reading.distance(form, a.normal, limit));
  const near = nearest(equal, (a) => reading.differences(form, a.normal).length)[0] as Answer;
  return result("wrong", near, reading.differences(form, near.normal));
}

/** A text that is much longer than each answer has no useful list of differences. */
function tooLong(parts: string[], answers: Answer[], factor: number): boolean {
  return parts.length > 20 + factor * Math.max(...answers.map((a) => a.parts.length));
}

function wrong({ language, accepted }: Exercise, parts: string[], mistake?: Answer): Result {
  const finish = (verdict: Result["verdict"], near: Answer, difference: Difference[]): Result =>
    mistake ? { ...result("wrong", mistake, difference), answer: near.text } : result(verdict, near, difference);
  if (tooLong(parts, accepted, 4)) return finish("wrong", accepted[0] as Answer, []);
  const cost = costOf(language);
  const sorted = parts.toSorted().join("\n");
  const moved = accepted.filter((a) => a.parts.length === parts.length && a.parts.toSorted().join("\n") === sorted);
  // The answers have few different words, so the costs of each word are found one time for all answers.
  const rows = new Map<string, number[]>();
  const row = (want: string) => {
    let found = rows.get(want);
    if (!found) {
      found = parts.map((got) => cost(got, want));
      rows.set(want, found);
    }
    return found;
  };
  const places = [...parts.keys()];
  const near = nearest(moved.length ? moved : accepted, (a, limit) =>
    distance(places, a.parts.map(row), (at, costs) => costs[at] as number, limit),
  )[0] as Answer;
  if (moved.length) return finish("wrong", near, [otherOrder(language, parts, near.parts)]);
  const difference = compare(language, parts, near.parts);
  return finish(difference.length === 1 && difference[0]?.kind === "typo" ? "almost" : "wrong", near, difference);
}

/** A small slip costs half of another word, so the answer with the same words is the nearest one. */
function costOf(language: Language) {
  return (got: string, want: string) => (got === want ? 0 : language.kind(got, want) === "word" ? 1 : 0.5);
}

function otherOrder(language: Language, got: string[], want: string[]): Difference {
  let at = 0;
  while (got[at] === want[at]) at++;
  let end = want.length;
  while (got[end - 1] === want[end - 1]) end--;
  const piece = (list: string[]) => list.slice(at, end).join(language.gap);
  return { kind: "order", at, got: piece(got), want: piece(want) };
}

/** The differences that are not a slip in one part. */
const WHOLE = new Set<Kind>(["missing", "extra", "word"]);

function compare(language: Language, got: string[], want: string[]): Difference[] {
  const out: Difference[] = [];
  let place = 0;
  let near = false;
  for (const step of align(got, want, costOf(language))) {
    const g = got[step.got] ?? "";
    const w = want[step.want] ?? "";
    if (g !== w) {
      const kind = !g ? "missing" : !w ? "extra" : language.kind(g, w);
      const last = out.at(-1);
      // Characters that stand together make one difference, because one character is often not a word.
      if (near && !language.gap && last && WHOLE.has(last.kind) && WHOLE.has(kind)) {
        last.got += g;
        last.want += w;
        if (last.kind !== kind) last.kind = "word";
      } else {
        out.push({ kind, at: place, got: g, want: w });
      }
    }
    near = g !== w;
    if (step.want >= 0) place++;
  }
  return out;
}
