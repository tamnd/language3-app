// The questions of one unit, one after the other: "read a situation and write the sentence". This file knows no screen.

import { check, type Exercise, exercise } from "../check.ts";
import type { Journal } from "../progress/index.ts";
import { grade } from "../review/index.ts";
import type { Course, Question, Result, Verdict } from "../types.ts";
import { type Piece, pieces } from "./pieces.ts";

/** The fields of a joined course that only the screen needs. */
export interface ShownCourse extends Course {
  pair: string;
  /** The language that the learner knows, and the language that the learner learns. */
  source: string;
  target: string;
  /** The name of the target language in the source language. */
  name: string;
}

/**
 * `ask`: there is no answer yet. `again`: the first answer was wrong, and the learner has one more try. `done`: the
 * question is finished. `end`: there are no more questions.
 */
export type Phase = "ask" | "again" | "done" | "end";

export interface View {
  phase: Phase;
  /** The number of the question, from 1. */
  number: number;
  total: number;
  situation: string;
  /** The id of the sentence that the question is about. */
  of: string;
  /** The result of the last attempt. It is not there when the learner asked for the answer with no attempt. */
  result?: Result;
  /** The attempt in pieces, with a mark on each piece that is different. */
  got: Piece[];
  /** The right answer in pieces, when the question is finished and the attempt was not right. */
  want: Piece[];
  /** How many questions were right at the first try. */
  first: number;
}

export class Lesson {
  readonly course: ShownCourse;
  /** What the screen shows now. Each change makes a new object. */
  view: View;
  readonly #journal: Journal;
  readonly #now: () => number;
  readonly #questions: { unit: string; question: Question & { situation?: string; of?: string } }[];
  #exercise!: Exercise;
  #verdicts: Verdict[] = [];
  #want: Piece[] = [];
  #start = 0;

  constructor(course: ShownCourse, journal: Journal, now: () => number = () => performance.now()) {
    this.course = course;
    this.#journal = journal;
    this.#now = now;
    this.#questions = course.units.flatMap(({ unit, questions }) => questions.map((question) => ({ unit, question })));
    this.view = this.#open(1, 0);
  }

  #open(number: number, first: number): View {
    const total = this.#questions.length;
    const question = this.#questions[number - 1]?.question;
    const view = { number, total, first, got: [], want: [] };
    if (!question) return { ...view, phase: "end", situation: "", of: "" };
    this.#exercise = exercise(this.course, question.id);
    this.#verdicts = [];
    this.#start = this.#now();
    return { ...view, phase: "ask", situation: question.situation ?? "", of: question.of ?? "" };
  }

  /** Check an attempt. An empty attempt and an attempt after the end of the question change nothing. */
  check(attempt: string): Promise<void> {
    const { phase } = this.view;
    if ((phase !== "ask" && phase !== "again") || !attempt.trim()) return Promise.resolve();
    const result = check(this.#exercise, attempt);
    this.#verdicts.push(result.verdict);
    const again = result.verdict === "wrong" && phase === "ask";
    const right = result.verdict === "right" || result.verdict === "right-with-note";
    const { got, want } = pieces(this.#exercise.language, attempt, result);
    this.#want = want;
    this.view = {
      ...this.view,
      phase: again ? "again" : "done",
      result,
      got,
      want: again || right ? [] : want,
      first: this.view.first + Number(right && phase === "ask"),
    };
    return again ? Promise.resolve() : this.#record();
  }

  /** Show the answer. It counts as an answer that the learner did not know. */
  show(): Promise<void> {
    const { phase, result } = this.view;
    if (phase !== "ask" && phase !== "again") return Promise.resolve();
    this.#verdicts.push("wrong");
    const answer = this.#exercise.accepted[0]?.text as string;
    const none: Result = { verdict: "wrong", difference: [], answer };
    const want = result ? this.#want : pieces(this.#exercise.language, "", none).want;
    this.view = { ...this.view, phase: "done", want };
    return this.#record();
  }

  /** Go to the next question, or from the end to the first one. */
  next(): void {
    const { phase, number, first } = this.view;
    if (phase === "done") this.view = this.#open(number + 1, first);
    else if (phase === "end") this.view = this.#open(1, 0);
  }

  async #record(): Promise<void> {
    const item = this.#questions[this.view.number - 1]?.question.id as string;
    const [first = "wrong", ...more] = this.#verdicts;
    const seconds = Math.round((this.#now() - this.#start) / 100) / 10;
    await this.#journal.record({
      kind: "answer",
      item,
      skill: "write",
      grade: grade([first, ...more]),
      part: "lesson",
      seconds,
      exercise: "say-in",
    });
  }
}
