// What a learner does today, in minutes, and what comes next. docs/today.md describes the rules.

import type { Made } from "../exercises/index.ts";
import type { Clip } from "../exercises/types.ts";
import { dayOf, type Event, fold } from "../progress/index.ts";
import { plan } from "../review/index.ts";
import type { PlayedCourse } from "./course.ts";
import type { Place } from "./place.ts";
import { idInLog, Reviews } from "./review.ts";

/** `new`: the learner did not begin the unit. */
export type UnitState = "new" | "begun" | "done";

export interface Today {
  /** The minutes that the learner wants to learn each day. */
  minutes: number;
  /** The minutes that the learner learned today. */
  done: number;
  /** The minutes of the reviews that this day still needs. It is 0 when there is none. */
  review: number;
  /** The minutes for a lesson. It is 0 when today has no lesson, or when the learner has done enough. */
  lesson: number;
  /** What comes next. It is not there when today has nothing more. */
  next: { kind: "review" } | { kind: "lesson"; unit: string } | undefined;
  /** The reason why there is no new lesson. `end`: the learner has done all units. */
  no: "back" | "hard" | "end" | undefined;
  /** The last seven days, and the last one is today. `day` is the number of the day since 1970. */
  week: { day: number; learned: boolean }[];
  /** The state of each unit of the course. */
  units: Map<string, UnitState>;
  /** The exercises of the next review. */
  exercises: Made[];
}

export interface Now {
  /** Milliseconds since 1970, in UTC. */
  now: number;
  /** The minutes that the local time is ahead of UTC. */
  zone: number;
  /** The place of the learner in a unit. */
  placeOf: (unit: string) => Place | undefined;
  /** Says if the app has a clip. It is not there before the app knows its clips. */
  has?: ((clip: Clip) => boolean) | undefined;
}

const minutesOf = (seconds: number) => Math.round(seconds / 60);

export function today(course: PlayedCourse, events: readonly Event[], { now, zone, placeOf, has }: Now): Today {
  const state = fold(events);
  const day = dayOf(now, zone);
  const { seconds = 0, answers = 0 } = state.days.get(day) ?? {};
  // The seed is the same until the next answer of a review, so the plan and the session have the same exercises.
  const reviews = new Reviews(course, { state, seed: `${day}/${answers}`, ...(has && { has }) });
  const found = plan(state, { now, zone, can: reviews.can });

  const units = new Map<string, UnitState>();
  for (const { unit } of course.units) {
    const done = state.units.has(idInLog(course, unit));
    units.set(unit, done ? "done" : isBegun(placeOf(unit)) ? "begun" : "new");
  }
  const unit = nextUnit(course, units, state.units);
  // A learner who closed the page in a lesson goes on with it. The reviews can wait until its end.
  const last = events.findLast((e) => e.kind === "answer");
  const open =
    unit !== undefined &&
    units.get(unit) === "begun" &&
    last?.kind === "answer" &&
    last.part === "lesson" &&
    dayOf(last.at, last.zone) === day;

  const done = minutesOf(seconds);
  const review = found.reviews.length ? Math.max(1, minutesOf(found.seconds)) : 0;
  const lesson = unit !== undefined && (found.lesson || open);
  const next: Today["next"] = review && !open ? { kind: "review" } : lesson ? { kind: "lesson", unit } : undefined;
  return {
    minutes: found.minutes,
    done,
    review,
    lesson: lesson ? Math.max(0, found.minutes - done - review) : 0,
    next,
    no: lesson ? undefined : unit === undefined ? "end" : found.back ? "back" : "hard",
    week: [6, 5, 4, 3, 2, 1, 0].map((ago) => ({ day: day - ago, learned: !!state.days.get(day - ago)?.seconds })),
    units,
    exercises: reviews.pick(found.reviews),
  };
}

/** True when the learner did something in the unit. To open a unit and to look at it is not a start. */
const isBegun = (place: Place | undefined) =>
  !!place && place.stage !== "end" && (place.stage !== "go" || place.part + place.done + place.tried.length > 0);

/**
 * The unit of the next lesson: a unit that the learner began, or the one after the unit that the learner finished last.
 * So a learner who jumps over some units does not go back to them.
 */
function nextUnit(
  course: PlayedCourse,
  units: ReadonlyMap<string, UnitState>,
  finished: ReadonlyMap<string, number>,
): string | undefined {
  const ids = [...units.keys()];
  const time = (id: string) => finished.get(idInLog(course, id)) ?? Number.NEGATIVE_INFINITY;
  const last = ids.reduce((a, b) => (time(b) > time(a) ? b : a), ids[0] as string);
  const isOpen = (id: string) => units.get(id) !== "done";
  return ids.find((id) => units.get(id) === "begun") ?? ids.slice(ids.indexOf(last)).find(isOpen) ?? ids.find(isOpen);
}
