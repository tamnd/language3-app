// Find exercises for the reviews of a day. docs/reviews.md describes the rules.

import { type Made, make, type Type } from "../exercises/index.ts";
import type { Clip } from "../exercises/types.ts";
import type { Skill, State } from "../progress/index.ts";
import type { Review } from "../review/index.ts";
import { clipsBefore, type PlayedCourse, type PlayedUnit } from "./course.ts";
import { wordsOf } from "./path.ts";

/** The most reviews of one session. After it, the app makes the plan again, because the learner can need more time. */
export const SESSION = 30;

/** These exercises are long, so they come only when no other one trains the item. */
const LONG: readonly Type[] = ["role"];

export interface Known {
  state: State;
  /** Another seed gives other sentences. The plan and the session must have the same seed. */
  seed: string;
  /** Says if the app has a clip. Without it, the app has all of them. */
  has?: (clip: Clip) => boolean;
}

/** The id of a unit in the log. All languages have a unit `a1-u03`, so the language is in front. */
export const idInLog = (course: PlayedCourse, unit: string): string => `${course.target}-${unit}`;

export class Reviews {
  readonly #course: PlayedCourse;
  readonly #known: Known;
  /** The units that teach or train each item. */
  readonly #units = new Map<string, PlayedUnit[]>();
  /** The exercises of a unit that the learner can do now. */
  readonly #ready = new Map<PlayedUnit, Made[]>();

  constructor(course: PlayedCourse, known: Known) {
    this.#course = course;
    this.#known = known;
    const { state } = known;
    const add = (item: string, unit: PlayedUnit) => {
      if (state.items.has(item)) this.#units.set(item, [...(this.#units.get(item) ?? []), unit]);
    };
    for (const unit of course.units) {
      const fresh = unit.words.filter((word) => !word.unit);
      for (const { id } of [...fresh, ...unit.patterns, ...unit.questions]) add(id, unit);
      // Each unit that the learner began can train each sound. The unit that teaches the sound comes first.
      if (!fresh.some(({ id }) => state.items.has(id))) continue;
      for (const { id } of course.sounds ?? []) {
        if (id === unit.sound) this.#units.set(id, [unit, ...(this.#units.get(id) ?? [])]);
        else add(id, unit);
      }
    }
  }

  /** The exercises that renew one skill of an item. They use only words that the learner has met. */
  find(item: string, skill: Skill): Made[] {
    for (const unit of this.#units.get(item) ?? []) {
      const found = this.#of(unit).filter((e) => e.event === skill && e.items.includes(item));
      const short = found.filter((e) => !LONG.includes(e.type));
      if (found.length) return short.length ? short : found;
    }
    return [];
  }

  /** Say if there is an exercise for a review. The function `plan` asks this. */
  readonly can = (item: string, skill: Skill): boolean => this.find(item, skill).length > 0;

  /** Exercises for the first reviews of a plan. One exercise can renew many items, so there are fewer of them. */
  pick(reviews: readonly Review[]): Made[] {
    const now = reviews.slice(0, SESSION);
    const key = (item: string, skill: Skill) => `${skill} ${item}`;
    const due = new Set(now.map((r) => key(r.item, r.skill)));
    const picked: Made[] = [];
    const times = new Map<Type, number>();
    for (const { item, skill } of now) {
      if (!due.has(key(item, skill))) continue;
      const before = picked.at(-1)?.type;
      const news = (e: Made) => e.items.filter((id) => due.has(key(id, skill))).length;
      const order = (a: Made, b: Made) =>
        Number(a.type === before) - Number(b.type === before) ||
        news(b) - news(a) ||
        (times.get(a.type) ?? 0) - (times.get(b.type) ?? 0);
      const [best] = this.find(item, skill).sort(order);
      if (!best) continue;
      for (const id of best.items) due.delete(key(id, skill));
      times.set(best.type, (times.get(best.type) ?? 0) + 1);
      picked.push(best);
    }
    return picked;
  }

  #of(unit: PlayedUnit): Made[] {
    const known = this.#ready.get(unit);
    if (known) return known;
    const { state, seed, has = () => true } = this.#known;
    const { exercises } = make(this.#course, unit.unit, seed, { all: true });
    const words = wordsOf(this.#course, unit.unit, exercises);
    const done = state.units.has(idInLog(this.#course, unit.unit));
    const met = (e: Made) => done || [...(words.get(e) ?? []), ...e.items].every((id) => state.items.has(id));
    const ready = exercises.filter((e) => e.event && met(e) && clipsBefore(e).every(has));
    this.#ready.set(unit, ready);
    return ready;
  }
}
