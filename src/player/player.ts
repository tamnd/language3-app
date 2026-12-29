// Lead a learner through one unit or one review, one exercise after the other. This file knows no screen.
// docs/player.md describes it.

import { checkChoice, checkMatch, checkText, checkTiles, languageOf, type Made, make } from "../exercises/index.ts";
import type { Clip, ShownWord } from "../exercises/types.ts";
import { isShown } from "../exercises/unit.ts";
import { fold, type Grade, type Journal } from "../progress/index.ts";
import { fsrs7, grade } from "../review/index.ts";
import type { Result, Verdict } from "../types.ts";
import { clipsBefore, type PlayedCourse, type PlayedUnit } from "./course.ts";
import { path, whole } from "./path.ts";
import { type Piece, pieces } from "./pieces.ts";
import { type Keeper, type Need, type Place, type Report, readPlace, type Tried } from "./place.ts";
import { idInLog } from "./review.ts";

/** A wrong exercise comes back after this number of other exercises, and not more often than `RETURNS`. */
const AFTER = 4;
const RETURNS = 2;
/** The most seconds of one exercise. A learner who goes away with the page open does not learn for an hour. */
const LONGEST = 300;

/**
 * `ask`: there is no answer yet. `again`: the first answer was wrong, and the learner has a hint and one more try.
 * `done`: the exercise is finished, and the learner sees the answer.
 */
export type Phase = "ask" | "again" | "done";

interface Base {
  /** What the learner cannot do now. */
  cannot: readonly Need[];
}

export interface StepView extends Base {
  kind: "step";
  /** Another number for each exercise that opens. */
  key: number;
  exercise: Made;
  phase: Phase;
  /** The parts of the unit and the exercises of this part, from 1. */
  part: number;
  parts: number;
  number: number;
  total: number;
  /** True when the exercise is here again after a wrong answer. */
  back: boolean;
  /** The result of the last attempt. It is not there when the learner asked for the answer with no attempt. */
  result?: Result;
  /** What the course says about this mistake, when it does not say the answer. */
  hint: string;
  /** The attempt in pieces, with a mark on each piece that is different. */
  got: Piece[];
  /** The right answer in pieces, when the exercise is finished and the attempt was not right. */
  want: Piece[];
  /** The options that are not right, or the places on the left with a wrong pair. */
  wrong: number[];
  /** The last places that the learner gave: one option, the order of the tiles, or the pairs. */
  given: number[];
}

/** The end of a part that is not the last one. */
export interface RestView extends Base {
  kind: "rest";
  part: number;
  parts: number;
}

/** The unit is done, and some exercises wait because the learner could not listen, speak or type. */
export interface WaitView extends Base {
  kind: "wait";
  count: number;
}

export interface EndView extends Base {
  kind: "end";
  /** What the learner can do after the unit. */
  goal: string;
  report: Report;
  /** The exercises that the unit has and that this device has no sound for. */
  silent: number;
}

export type View = StepView | RestView | WaitView | EndView;

export interface Settings {
  course: PlayedCourse;
  /** The id of the unit, or the exercises of a review. */
  unit: string | readonly Made[];
  journal: Journal;
  keeper: Keeper;
  /** Milliseconds from any start. */
  now?: () => number;
  /** A new seed for each time that the learner starts the unit. */
  seed?: () => string;
}

/** The model that chose the reviews. */
const MODEL = fsrs7().name;

const isRight = (verdict: Verdict | undefined) => verdict === "right" || verdict === "right-with-note";

export class Player {
  readonly course: PlayedCourse;
  /** The unit. In a review it is not there. */
  readonly unit: PlayedUnit | undefined;
  /** What the screen shows now. Each change makes a new object. */
  view!: View;
  readonly #review: readonly Made[] | undefined;
  /** The names of the readings that a learner of this unit or this review can see. The learner can hide each one. */
  readonly readings: readonly string[];
  readonly #hidden: Set<string>;
  readonly #journal: Journal;
  readonly #keeper: Keeper;
  readonly #now: () => number;
  readonly #seed: () => string;
  #place!: Place;
  #made!: Map<string, Made>;
  /** Says if the app has a clip. It is not there before the app knows its clips. */
  #has?: (clip: Clip) => boolean;
  #key = 0;
  #start = 0;

  constructor({ course, unit, journal, keeper, now = () => performance.now(), seed = newSeed }: Settings) {
    this.course = course;
    this.#review = typeof unit === "string" ? undefined : unit;
    this.unit = course.units.find((u) => u.unit === unit);
    if (!this.unit && !this.#review) throw new Error(`the course has no unit ${unit}`);
    this.#journal = journal;
    const units = typeof unit === "string" ? [unit] : unit.map((e) => e.unit);
    this.readings = Object.keys(course.rules.readings ?? {}).filter((name) =>
      units.some((id) => isShown(course, id, name)),
    );
    const { settings } = fold(journal.events);
    this.#hidden = new Set(this.readings.filter((name) => settings.get(this.#setting(name)) === false));
    this.#keeper = keeper;
    this.#now = now;
    this.#seed = seed;
    const place = readPlace(keeper.get());
    try {
      this.#begin(place ?? this.#fresh());
      // The page can load the unit again, so an event that is not saved here is not important.
      this.#open().catch(() => {});
    } catch {
      // The place does not fit the course, for example after an update of the course.
      this.restart();
    }
  }

  /** The exercises with this seed, and their parts. A review has one part, and the seed does not change it. */
  #make(seed: string): { exercises: readonly Made[]; parts: string[][] } {
    if (!this.unit) return { exercises: this.#review ?? [], parts: [(this.#review ?? []).map((e) => e.id)] };
    const { exercises } = make(this.course, this.unit.unit, seed);
    return { exercises, parts: path(this.course, this.unit.unit, exercises) };
  }

  /** The learner has the same choice in each unit of the language. */
  #setting(reading: string): string {
    return `reading/${this.course.target}/${reading}`;
  }

  /** Say if the learner wants to see a reading with the words. */
  shows(reading: string): boolean {
    return !this.#hidden.has(reading);
  }

  /** Show a reading with the words, or hide it. The log keeps the choice. */
  async showReading(reading: string, on: boolean): Promise<void> {
    if (!this.readings.includes(reading) || this.shows(reading) === on) return;
    if (on) this.#hidden.delete(reading);
    else this.#hidden.add(reading);
    this.view = { ...this.view };
    await this.#journal.record({ kind: "setting", name: this.#setting(reading), value: on });
  }

  /** The new words of the part that is done, or of the whole unit at its end. Their order is the order of the unit. */
  get met(): readonly ShownWord[] {
    const { seed, stage, part } = this.#place;
    // The place has only the exercises that are still to do, so this makes the parts again.
    const { exercises, parts } = this.#make(seed);
    const ids = stage === "end" ? parts.flat() : (parts[part] ?? []);
    const byId = new Map(exercises.map((e) => [e.id, e]));
    return ids.flatMap((id) => {
      const e = byId.get(id);
      return e?.type === "show" ? [e.word] : [];
    });
  }

  /** Start the unit from its first exercise, with new sentences and a new order. */
  restart(): void {
    this.#begin(this.#fresh());
    this.#open().catch(() => {});
  }

  #fresh(): Place {
    const seed = this.#seed();
    const { parts } = this.#make(seed);
    const lists = { tried: [], cannot: [], waiting: [], silent: [] };
    return { schema: 1, seed, stage: "go", parts, part: 0, done: 0, ...lists, back: {}, report: {} };
  }

  #begin(place: Place): void {
    const { exercises } = this.#make(place.seed);
    const made = new Map(exercises.map((e) => [e.id, e]));
    // The course can be another one than at the last visit.
    const keep = (list: string[]) => list.filter((id) => made.has(id));
    this.#made = made;
    const lists = { parts: place.parts.map(keep), waiting: keep(place.waiting), silent: keep(place.silent) };
    // The attempts belong to one exercise. They go away with it.
    const same = lists.parts[place.part]?.[0] === place.parts[place.part]?.[0];
    this.#place = { ...place, ...lists, tried: same ? place.tried : [] };
  }

  #save(): void {
    this.#keeper.set(JSON.stringify(this.#place));
  }

  /**
   * Show what comes next. Exercises that are not possible now go to another list, and this is no mistake. The event at
   * the end of the unit comes after the events that `before` writes.
   */
  #open(before = Promise.resolve()): Promise<void> {
    const place = this.#place;
    let saved = Promise.resolve();
    if (place.stage === "go") {
      for (; ; place.part++) {
        const queue = place.parts[place.part] as string[];
        const first = queue.findIndex((id) => this.#possible(id));
        queue.splice(0, first < 0 ? queue.length : first);
        if (first >= 0) break;
        const last = place.part === place.parts.length - 1;
        if (!last && !place.done) continue;
        place.stage = !last ? "rest" : place.waiting.length ? "wait" : "end";
        place.tried = [];
        if (place.stage === "end") saved = before.catch(() => {}).then(() => this.#finished());
        break;
      }
    }
    this.view = this.#show();
    this.#start = this.#now();
    this.#save();
    return saved;
  }

  /** Say if an exercise can open now. If not, put it on the list where it waits. */
  #possible(id: string): boolean {
    const e = this.#made.get(id) as Made;
    const list = e.needs.some((need) => this.#place.cannot.includes(need))
      ? this.#place.waiting
      : this.#has && !clipsBefore(e).every(this.#has)
        ? this.#place.silent
        : undefined;
    if (list && !list.includes(id)) list.push(id);
    return !list;
  }

  #show(): View {
    const { stage, parts, part, done, cannot, waiting, silent, report, tried, back } = this.#place;
    const base = { cannot: [...cannot] };
    if (stage === "rest") return { ...base, kind: "rest", part: part + 1, parts: parts.length };
    if (stage === "wait") return { ...base, kind: "wait", count: waiting.length };
    if (stage === "end") {
      return { ...base, kind: "end", goal: this.unit?.can_do ?? "", report: { ...report }, silent: silent.length };
    }
    const queue = parts[part] as string[];
    const exercise = this.#made.get(queue[0] as string) as Made;
    const view: StepView = {
      ...base,
      kind: "step",
      key: ++this.#key,
      exercise,
      phase: "ask",
      part: part + 1,
      parts: parts.length,
      number: done + 1,
      total: done + queue.length,
      back: exercise.id in back,
      hint: "",
      got: [],
      want: [],
      wrong: [],
      given: [],
    };
    const last = tried.at(-1);
    return last ? { ...view, ...this.#judge(exercise, last.given).view, phase: "again", want: [] } : view;
  }

  /** The step that waits for an answer. */
  get #asked(): StepView | undefined {
    return this.view.kind === "step" && this.view.phase !== "done" ? this.view : undefined;
  }

  /** Compare an attempt with the exercise. */
  #judge(e: Made, given: Tried["given"]): { verdict: Verdict; view: Partial<StepView> } {
    const language = languageOf(this.course, e);
    if (typeof given !== "string" && "options" in e) {
      const result = checkChoice(e, given[0] as number);
      const wrong = isRight(result.verdict) ? [] : [given[0] as number];
      return { verdict: result.verdict, view: { result, wrong, given } };
    }
    if (typeof given !== "string" && e.type === "match") {
      const wrong = checkMatch(e, given);
      return { verdict: wrong.length ? "wrong" : "right", view: { wrong, given } };
    }
    if (!("lines" in e)) throw new Error(`${e.type} has no answer to check`);
    const byTiles = typeof given !== "string" && "tiles" in e;
    const text = typeof given === "string" ? given : byTiles ? given.map((i) => e.tiles[i]).join(language.gap) : "";
    const result =
      typeof given !== "string" && byTiles ? checkTiles(this.course, e, given) : checkText(this.course, e, text);
    const note = whole(language, result.note?.text ?? "");
    // A note that names a word of the answer waits until the end.
    const spoils =
      !result.difference.length || result.difference.some(({ want }) => want && note.includes(whole(language, want)));
    const hint = spoils ? "" : (result.note?.text ?? "");
    const order = typeof given === "string" ? [] : given;
    return { verdict: result.verdict, view: { result, hint, ...pieces(language, text, result), given: order } };
  }

  /** Check a text. An empty text, and the text that was just wrong, change nothing. */
  write(text: string): Promise<void> {
    const step = this.#asked;
    return step && "lines" in step.exercise && text.trim() ? this.#attempt(step, text) : Promise.resolve();
  }

  /** Check the tiles. The numbers are places in `tiles`, in the order of the learner. */
  build(order: number[]): Promise<void> {
    const step = this.#asked;
    return step && "tiles" in step.exercise && order.length ? this.#attempt(step, order) : Promise.resolve();
  }

  /** Check an option. The number is its place in `options`. */
  pick(option: number): Promise<void> {
    const step = this.#asked;
    return step && "options" in step.exercise ? this.#attempt(step, [option]) : Promise.resolve();
  }

  /** Check the pairs. For each word on the left, the number is a place on the right. */
  join(pairs: number[]): Promise<void> {
    const step = this.#asked;
    const e = step?.exercise;
    const full = e?.type === "match" && pairs.length === e.left.length && pairs.every((at) => at in e.right);
    return step && full ? this.#attempt(step, pairs) : Promise.resolve();
  }

  #attempt(step: StepView, given: Tried["given"]): Promise<void> {
    const { tried } = this.#place;
    if (JSON.stringify(tried.at(-1)?.given) === JSON.stringify(given)) return Promise.resolve();
    const { verdict, view } = this.#judge(step.exercise, given);
    tried.push({ verdict, given });
    const again = verdict === "wrong" && tried.length < step.exercise.tries;
    const right = isRight(verdict);
    const next: StepView = { ...step, ...view, phase: again ? "again" : "done" };
    if (again || right) next.want = [];
    if ("options" in step.exercise) next.wrong = [...step.wrong, ...next.wrong];
    this.view = next;
    if (!again) return this.#done(step.exercise);
    this.#save();
    return Promise.resolve();
  }

  /** Show the answer. It counts as an answer that the learner did not know. */
  show(): Promise<void> {
    const step = this.#asked;
    const e = step?.exercise;
    if (!step || !e?.tries) return Promise.resolve();
    const last = this.#place.tried.at(-1);
    this.#place.tried.push({ verdict: "wrong", given: [] });
    let { want } = step;
    if ("lines" in e) {
      const answer = e.lines.find((line) => line.kind !== "mistake")?.answers[0] as string;
      const none: Result = { verdict: "wrong", difference: [], answer };
      want = last ? (this.#judge(e, last.given).view.want ?? []) : pieces(languageOf(this.course, e), "", none).want;
    }
    this.view = { ...step, phase: "done", want };
    return this.#done(e);
  }

  /** The learner spoke, and says how it was. The next exercise opens at once. */
  speak(well: boolean): Promise<void> {
    const step = this.#asked;
    if (!step?.exercise.needs.includes("speak")) return Promise.resolve();
    this.#place.tried.push({ verdict: well ? "right" : "wrong", given: [] });
    const saved = this.#done(step.exercise);
    return Promise.all([saved, this.#open(saved)]).then(() => {});
  }

  /** Go on: from an exercise that is done, from a new word, and from the end of a part. */
  next(): Promise<void> {
    const place = this.#place;
    const { view } = this;
    if (view.kind === "rest") {
      Object.assign(place, { stage: "go", part: place.part + 1, done: 0 });
    } else if (view.kind !== "step") return Promise.resolve();
    else if (view.phase !== "done") {
      if (view.exercise.type !== "show") return Promise.resolve();
      place.parts[place.part]?.shift();
      place.done++;
    }
    return this.#open();
  }

  /** The learner cannot listen, speak or type now. The exercises that need it wait, and nothing is lost. */
  cannot(need: Need): Promise<void> {
    const place = this.#place;
    if (!place.cannot.includes(need)) place.cannot.push(need);
    if (this.#asked?.exercise.needs.includes(need)) {
      place.tried = [];
      return this.#open();
    }
    this.#refresh();
    return Promise.resolve();
  }

  /** The learner can do it again. The exercises that wait come at the end of the unit. */
  can(need: Need): void {
    this.#place.cannot = this.#place.cannot.filter((n) => n !== need);
    this.#refresh();
  }

  #refresh(): void {
    this.view = { ...this.view, cannot: [...this.#place.cannot] };
    this.#save();
  }

  /** Do the exercises that wait. They make one more part. */
  resume(): Promise<void> {
    const place = this.#place;
    if (place.stage !== "wait") return Promise.resolve();
    place.parts.push(place.waiting);
    Object.assign(place, { stage: "go", part: place.parts.length - 1, done: 0, waiting: [], cannot: [] });
    return this.#open();
  }

  /** End the unit without the exercises that wait. */
  finish(): Promise<void> {
    if (this.#place.stage !== "wait") return Promise.resolve();
    this.#place.stage = "end";
    this.view = this.#show();
    this.#save();
    return this.#finished();
  }

  /** The app knows its clips now. An exercise with no clip goes away, and it does not count. */
  hear(has: (clip: Clip) => boolean): Promise<void> {
    this.#has = has;
    const place = this.#place;
    if (place.stage !== "end") {
      const found = place.silent.filter((id) => clipsBefore(this.#made.get(id) as Made).every(has));
      place.silent = place.silent.filter((id) => !found.includes(id));
      place.waiting.push(...found);
    }
    if (this.view.kind === "wait") this.view = this.#show();
    const step = this.#asked;
    const silent = step && !place.tried.length && !clipsBefore(step.exercise).every(has);
    return silent ? this.#open() : Promise.resolve();
  }

  /** Write the events of an exercise, and put it back into the queue when the learner did not know it. */
  #done(e: Made): Promise<void> {
    const place = this.#place;
    const verdicts = place.tried.map(({ verdict }) => verdict) as [Verdict, ...Verdict[]];
    const known = verdicts.at(-1) !== "wrong";
    const seen = place.back[e.id];
    if (seen === undefined) {
      for (const skill of e.trains) {
        const { done, right } = place.report[skill] ?? { done: 0, right: 0 };
        place.report[skill] = { done: done + 1, right: right + Number(isRight(verdicts[0])) };
      }
    }
    const grades = this.#grades(e, verdicts);
    place.tried = [];
    place.done++;
    place.parts[place.part]?.shift();
    if (!known && (seen ?? 0) < RETURNS) {
      place.back[e.id] = (seen ?? 0) + 1;
      this.#return(e.id);
    }
    const seconds = Math.min(LONGEST, (this.#now() - this.#start) / 1000) / (grades.length || 1);
    return this.#write(e, grades, Math.round(seconds * 10) / 10).finally(() => this.#save());
  }

  /** Put an exercise into the queue again, after some others. */
  #return(id: string): void {
    const { parts, part } = this.#place;
    const queue = parts[part] as string[];
    const next = parts[part + 1];
    if (queue.length >= AFTER || !next) queue.splice(AFTER, 0, id);
    else next.splice(AFTER - queue.length, 0, id);
  }

  /** One grade for each item. In `match`, each word has its own answer. */
  #grades(e: Made, verdicts: [Verdict, ...Verdict[]]): [item: string, grade: Grade][] {
    if (e.type !== "match") return e.items.map((item) => [item, grade(verdicts)]);
    const wrong = this.#place.tried.map(({ given }) => (given.length ? checkMatch(e, given as number[]) : undefined));
    return e.left.map(({ id }, at) => {
      const [first, ...more] = wrong.map(
        (list): Verdict => ((list ?? wrong[0] ?? [at]).includes(at) ? "wrong" : "right"),
      );
      return [id, grade([first ?? "wrong", ...more])];
    });
  }

  async #write(e: Made, grades: [item: string, grade: Grade][], seconds: number): Promise<void> {
    if (!e.event) return;
    const part = this.#review ? ({ part: "review", model: MODEL } as const) : ({ part: "lesson" } as const);
    const same = { kind: "answer", skill: e.event, ...part, seconds, exercise: e.type } as const;
    // One write for all items: the next exercise is open already, and its events must come after these.
    await this.#journal.recordAll(grades.map(([item, grade]) => ({ ...same, item, grade })));
  }

  /** Write the event of the unit. A review is no unit, so it has no event of its own. */
  async #finished(): Promise<void> {
    if (this.unit) await this.#journal.record({ kind: "unit", unit: idInLog(this.course, this.unit.unit) });
  }
}

const newSeed = () => crypto.randomUUID().slice(0, 8);
