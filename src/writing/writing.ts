// The steps of writing one character: check a stroke, give a hint, show a stroke. This file knows no screen.

import { checkStroke, type Fault, type Point, type Stroke } from "./check.ts";

/** What happened last. A fault is the reason why a stroke does not count. */
export type Last = "start" | "right" | "shown" | "clear" | Fault;

export interface WritingView {
  phase: "write" | "done";
  /** How many strokes are in the field, and how many the character has. */
  count: number;
  total: number;
  /** The help for the next stroke: nothing, the place where it starts, or the whole stroke. */
  hint: "none" | "start" | "stroke";
  last: Last;
}

export interface Written {
  char: string;
  strokes: number;
  /** How many strokes were right at the first try, with no hint and not shown by the app. */
  first: number;
  /** How many strokes the app wrote, because the learner asked for it. */
  shown: number;
  /** The learner looked at the character while writing. */
  looked: boolean;
  /** The learner went on before the last stroke. */
  skipped: boolean;
}

export class Writing {
  readonly char: string;
  readonly strokes: readonly Stroke[];
  readonly side: number;
  /** What the screen shows now. Each change makes a new object. */
  view: WritingView;
  readonly #done: (written: Written) => void;
  /** The strokes that needed help. `clear` does not empty them, so a second start does not hide a mistake. */
  readonly #helped = new Set<number>();
  readonly #shown = new Set<number>();
  #tries = 0;
  #looked = false;

  /** `done` is called one time: after the last stroke, or when the learner goes on. */
  constructor(char: string, strokes: readonly Stroke[], side: number, done: (written: Written) => void) {
    this.char = char;
    this.strokes = strokes;
    this.side = side;
    this.#done = done;
    this.view = { phase: "write", count: 0, total: strokes.length, hint: "none", last: "start" };
  }

  /** Check a line of the learner. The first mistake shows where the stroke starts, and the next one the stroke. */
  draw(line: readonly Point[]): void {
    const { phase, count } = this.view;
    if (phase === "done") return;
    const fault = checkStroke(line, this.strokes, count, this.side);
    if (!fault) {
      this.#write("right");
      return;
    }
    // A tap can be an accident, so it is not a mistake.
    if (fault === "tap") {
      this.view = { ...this.view, last: fault };
      return;
    }
    this.#helped.add(count);
    this.#tries += 1;
    this.view = { ...this.view, hint: this.#tries > 1 ? "stroke" : "start", last: fault };
  }

  /** Write the next stroke for the learner. */
  show(): void {
    if (this.view.phase === "done") return;
    this.#helped.add(this.view.count);
    this.#shown.add(this.view.count);
    this.#write("shown");
  }

  /** The learner sees the character under the field. */
  look(): void {
    this.#looked = true;
  }

  /** Remove all strokes from the field. */
  clear(): void {
    if (this.view.phase === "done") return;
    this.#tries = 0;
    this.view = { ...this.view, count: 0, hint: "none", last: "clear" };
  }

  /** Go on with no more strokes. */
  skip(): void {
    if (this.view.phase === "done") return;
    this.view = { ...this.view, phase: "done", hint: "none" };
    this.#end(true);
  }

  #write(last: "right" | "shown"): void {
    const count = this.view.count + 1;
    const phase = count === this.strokes.length ? "done" : "write";
    this.#tries = 0;
    this.view = { ...this.view, phase, count, hint: "none", last };
    if (phase === "done") this.#end(false);
  }

  #end(skipped: boolean): void {
    const [strokes, shown] = [this.strokes.length, this.#shown.size];
    const first = this.view.count - [...this.#helped].filter((n) => n < this.view.count).length;
    this.#done({ char: this.char, strokes, first, shown, looked: this.#looked, skipped });
  }
}
