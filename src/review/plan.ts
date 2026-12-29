// The plan of one day. It comes from the state and the time, so each device makes the same plan.

import { type Answer, dayOf, type Item, type Skill, type State } from "../progress/index.ts";
import { DAY, fsrs7, type Scheduler } from "./scheduler.ts";

export interface Review {
  item: string;
  skill: Skill;
  /** The chance, from 0 to 1, that the learner knows it now. */
  recall: number;
}
export interface Plan {
  /** The time that the learner gave for the day. */
  minutes: number;
  /** The reviews that this day still needs, the most fragile first. */
  reviews: Review[];
  /** The time that the reviews need. */
  seconds: number;
  /** False on a day that is better without a new lesson. */
  lesson: boolean;
  /** True on the first day after a pause of a week or more. */
  back: boolean;
}
export interface Options {
  /** Milliseconds since 1970, in UTC. */
  now: number;
  /** The minutes that the local time is ahead of UTC. */
  zone: number;
  scheduler?: Scheduler;
  /** False for a review that is not possible now: the course does not have the item, or the learner cannot speak now. */
  can?: (item: string, skill: Skill) => boolean;
}

/** The most that the review takes of a day. */
export const SHARE = 0.6;
/** A skill opens after this number of right answers of the item. */
const OPENS: Record<Skill, number> = { hear: 0, read: 0, say: 2, write: 3 };
const PAUSE = 7;
const SPREAD = 14;
const FIRST = 10;

export function plan(state: State, { now, zone, scheduler = fsrs7(), can = () => true }: Options): Plan {
  const minutes = setting(state, "minutes", 15, 1, 1440);
  const target = setting(state, "recall", 0.88, 0.8, 0.93);
  const today = dayOf(now, zone);
  const done = state.days.get(today) ?? { review: 0, answers: 0 };

  const end = (today + 1) * DAY - zone * 60_000;
  let reviews: Review[] = [];
  for (const [id, item] of state.items) {
    for (const [skill, opened] of open(item, state.settings.get("write") === true)) {
      const answers = item[skill];
      const memory = answers && scheduler.replay(answers, target);
      if (memory ? memory.due < end : opened < today) {
        reviews.push({ item: id, skill, recall: memory ? memory.recall(now) : target });
      }
    }
  }

  const since = sinceReturn(state, today);
  const back = since === 0;
  // After a pause, an item that is nearly lost and an item that is still safe can both wait.
  const order = (r: Review) => (back ? Math.abs(r.recall - 0.5) : r.recall);
  reviews.sort((a, b) => order(a) - order(b) || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0));
  if (since <= SPREAD) {
    reviews = reviews.filter((r) => can(r.item, r.skill));
    const all = reviews.length + done.answers;
    const most = back ? FIRST : Math.max(FIRST, Math.ceil(all / (SPREAD + 1 - since)));
    reviews = reviews.slice(0, Math.max(0, most - done.answers));
  }

  const left = minutes * 60 * SHARE - done.review;
  let seconds = 0;
  const chosen: Review[] = [];
  for (const review of reviews) {
    const cost = pace(state, review.skill);
    if (seconds + cost > left) break;
    // `can` can need much time, so this asks only for the reviews that fit in the day.
    if (!can(review.item, review.skill)) continue;
    seconds += cost;
    chosen.push(review);
  }
  return { minutes, reviews: chosen, seconds, lesson: !back && remembers(state, today), back };
}

function setting(state: State, name: string, normal: number, min: number, max: number): number {
  const value = state.settings.get(name);
  return typeof value === "number" ? Math.min(max, Math.max(min, value)) : normal;
}

/** The skills of an item that the learner can review, with the day on which each one opened. */
function open(item: Item, write: boolean): [Skill, number][] {
  const all: Answer[] = Object.values(item).flat();
  all.sort((a, b) => a.at - b.at);
  const right = all.filter(({ grade }) => grade !== "again");
  const out: [Skill, number][] = [];
  // A learner only writes a pattern or an answer to a question. So this skill is open, and there is no other one.
  if (item.write?.length === all.length && all[0]) return [["write", all[0].day]];
  for (const [skill, needs] of Object.entries(OPENS) as [Skill, number][]) {
    const opener = needs ? right[needs - 1] : all[0];
    if (skill === "write" && !write) continue;
    if (opener) out.push([skill, opener.day]);
  }
  return out;
}

/** The days since the learner came back after a pause. It is infinite when there was no pause in the last weeks. */
function sinceReturn(state: State, today: number): number {
  const days = [...new Set([...state.days.keys(), today])].filter((day) => day <= today).sort((a, b) => b - a);
  for (const [i, day] of days.entries()) {
    const before = days[i + 1];
    if (before === undefined || today - day > SPREAD) break;
    if (day - before >= PAUSE) return today - day;
  }
  return Number.POSITIVE_INFINITY;
}

/** The seconds of one review: the median of the last answers in this skill. */
function pace(state: State, skill: Skill): number {
  const last = [...(state.pace[skill] ?? [])].sort((a, b) => a - b);
  return last.length < 10 ? 8 : (last[last.length >> 1] as number);
}

/** False when the learner forgot more than a quarter of the reviews of the last seven days. */
function remembers(state: State, today: number): boolean {
  let answers = 0;
  let right = 0;
  for (let day = today - 6; day <= today; day++) {
    answers += state.days.get(day)?.answers ?? 0;
    right += state.days.get(day)?.right ?? 0;
  }
  return answers < 20 || right / answers >= 0.75;
}
