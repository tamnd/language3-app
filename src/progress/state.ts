// The state comes from the log and from nothing else. So the same log gives the same state on each device.

import { type AnswerEvent, dayOf, type Event, type Grade, type SettingEvent, type Skill } from "./event.ts";
import { union } from "./log.ts";

export interface Answer {
  at: number;
  /** The local day of the learner. */
  day: number;
  grade: Grade;
}
export type Item = Partial<Record<Skill, Answer[]>>;
export interface Day {
  /** Seconds of all answers. */
  seconds: number;
  /** Seconds of the answers in the review. */
  review: number;
  /** The number of answers in the review, and how many of them were right. */
  answers: number;
  right: number;
}
export interface State {
  items: Map<string, Item>;
  /** The units that the learner finished, with the time of the first finish. */
  units: Map<string, number>;
  settings: Map<string, SettingEvent["value"]>;
  days: Map<number, Day>;
  /** The seconds of the last answers in each skill. */
  pace: Partial<Record<Skill, number[]>>;
}

export const LAST = 50;

/** The state after all events. The events can come in any order, and an event can come two times. */
export function fold(events: Iterable<Event>): State {
  const state: State = { items: new Map(), units: new Map(), settings: new Map(), days: new Map(), pace: {} };
  for (const event of union(events)) {
    if (event.kind === "answer") answer(state, event);
    else if (event.kind === "unit") {
      if (!state.units.has(event.unit)) state.units.set(event.unit, event.at);
    } else if (event.kind === "setting") state.settings.set(event.name, event.value);
    // A newer version of the app can write other kinds. The log keeps them, and the state does not need them.
  }
  return state;
}

function answer(state: State, event: AnswerEvent) {
  const { item, skill, grade, at, seconds } = event;
  const day = dayOf(at, event.zone);
  const skills = state.items.get(item) ?? {};
  state.items.set(item, skills);
  skills[skill] ??= [];
  skills[skill].push({ at, day, grade });
  const total = state.days.get(day) ?? { seconds: 0, review: 0, answers: 0, right: 0 };
  state.days.set(day, total);
  total.seconds += seconds;
  if (event.part === "review") {
    total.review += seconds;
    total.answers += 1;
    if (grade !== "again") total.right += 1;
  }
  state.pace[skill] ??= [];
  state.pace[skill].push(seconds);
  if (state.pace[skill].length > LAST) state.pace[skill].shift();
}

export const LEVELS = ["new", "met", "practised", "known", "solid"] as const;
export type Level = (typeof LEVELS)[number];

/** How well the learner knows an item. A right answer is an answer with a grade other than `again`. */
export function level(item: Item | undefined): Level {
  if (!item) return "new";
  let right = 0;
  let any = false;
  const days = new Set<number>();
  const gap = { understand: 0, produce: 0 }; // the longest gap before a right answer, for understanding and for producing
  for (const [skill, answers] of Object.entries(item) as [Skill, Answer[]][]) {
    const side = skill === "hear" || skill === "read" ? "understand" : "produce";
    for (const [i, now] of answers.entries()) {
      any = true;
      if (now.grade === "again") continue;
      right += 1;
      days.add(now.day);
      const before = answers[i - 1];
      if (before) gap[side] = Math.max(gap[side], now.day - before.day);
    }
  }
  if (gap.understand >= 7 && gap.produce >= 7) return Math.max(gap.understand, gap.produce) >= 60 ? "solid" : "known";
  if (right >= 3 && days.size >= 2) return "practised";
  return any ? "met" : "new";
}
