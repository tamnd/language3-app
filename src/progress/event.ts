// One thing that the learner did. docs/progress.md describes the format.

export const SKILLS = ["hear", "read", "say", "write"] as const;
export const GRADES = ["again", "hard", "good", "easy"] as const;
export const PARTS = ["lesson", "review", "story"] as const;
export type Skill = (typeof SKILLS)[number];
export type Grade = (typeof GRADES)[number];
export type Part = (typeof PARTS)[number];

interface Base {
  /** The id of the device that wrote the event. */
  device: string;
  /** The number of the event on this device. */
  n: number;
  /** The time in milliseconds since 1970, in UTC. */
  at: number;
  /** The minutes that the local time was ahead of UTC. It gives the day of the learner. */
  zone: number;
}
export interface AnswerEvent extends Base {
  kind: "answer";
  item: string;
  skill: Skill;
  grade: Grade;
  /** The part of the day in which the answer was given. */
  part: Part;
  seconds: number;
  /** The type of the exercise. */
  exercise?: string;
  /** The model that chose the date of this review. */
  model?: string;
}
export interface UnitEvent extends Base {
  kind: "unit";
  unit: string;
}
export interface SettingEvent extends Base {
  kind: "setting";
  name: string;
  value: string | number | boolean;
}
export type Event = AnswerEvent | UnitEvent | SettingEvent;

type Without<T> = T extends Event ? Omit<T, keyof Base> : never;
/** An event before the device adds its id, its number and the time. */
export type Draft = Without<Event>;

const whole = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const text = (value: unknown) => typeof value === "string" && value !== "";
const oneOf = (list: readonly string[], value: unknown) => list.includes(value as string);

/** The reason why a value from outside is not an event, or an empty text. A kind that is not known is correct. */
export function fault(value: unknown): string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "not an object";
  const e = value as Record<string, unknown>;
  for (const [key, part] of Object.entries(e)) {
    if (!["string", "boolean"].includes(typeof part) && !Number.isFinite(part)) return key;
  }
  if (!text(e.device)) return "device";
  if (!whole(e.n, 1)) return "n";
  if (!whole(e.at, 0, 8.64e15)) return "at";
  if (!whole(e.zone, -1440, 1440)) return "zone";
  if (!text(e.kind)) return "kind";
  if (e.kind === "answer") {
    if (!text(e.item)) return "item";
    if (!oneOf(SKILLS, e.skill)) return "skill";
    if (!oneOf(GRADES, e.grade)) return "grade";
    if (!oneOf(PARTS, e.part)) return "part";
    if (typeof e.seconds !== "number" || e.seconds < 0) return "seconds";
  }
  if (e.kind === "unit" && !text(e.unit)) return "unit";
  if (e.kind === "setting" && (!text(e.name) || e.value === undefined)) return "setting";
  return "";
}

/** The event as one line of text. Equal events give the same line, in whatever order their fields are. */
export function line(event: Event): string {
  return JSON.stringify(event, Object.keys(event).sort());
}

/** The number of the local day of the learner. */
export function dayOf(at: number, zone: number): number {
  return Math.floor((at + zone * 60_000) / 86_400_000);
}
