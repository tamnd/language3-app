// What this browser remembers. Nothing goes to another computer. docs/lessons.md describes each key of the storage.

import type { ItemId } from "./cards.ts";
import { SKILLS, type Skill } from "./data.ts";
import type { Due } from "./rounds.ts";
import type { Results } from "./session.ts";

/** The part of localStorage that this file uses. */
export type Store = Pick<Storage, "getItem" | "setItem">;

/** The record of an item: the day of the last answer, 1 for right, the day of the next question, and the step. */
type Item = [last: number, right: 0 | 1, next: number, step: number];
type Items = Record<ItemId, Item>;

/** After so many days the item comes again. A right answer goes one step up, and a wrong one starts again. */
export const DAYS = [1, 3, 7, 16, 35, 90];

export const today = (now = new Date()): number =>
  Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);

export class RecordBook {
  readonly #store: Store | undefined;
  /** The name of the pair: the language of the book and the language of the learner. The items of two learner languages are not the same. */
  readonly #pair: string;
  readonly #unit: string;

  /** `unit` is `vi/a1/1`. Without a store, the lesson works, but it forgets all. */
  constructor(store: Store | undefined, unit: string, learner: string) {
    this.#store = store;
    this.#unit = unit;
    this.#pair = `${unit.split("/")[0]}-${learner}`;
  }

  #read<T extends object>(key: string): T {
    try {
      const value = JSON.parse(this.#store?.getItem(key) ?? "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : ({} as T);
    } catch {
      return {} as T;
    }
  }

  #write(key: string, value: object): void {
    try {
      this.#store?.setItem(key, JSON.stringify(value));
    } catch {
      // The storage is full or closed. The lesson goes on.
    }
  }

  /** The rounds of the unit that are done. */
  get steps(): Skill[] {
    const all = this.#read<Record<string, Record<string, number>>>("lessons.steps");
    const done = all[this.#unit] ?? {};
    return SKILLS.filter((skill) => done[skill]);
  }

  /** The learner finished a round. The unit is done when all six rounds are done. */
  finish(skill: Skill): void {
    const all = this.#read<Record<string, Record<string, number>>>("lessons.steps");
    all[this.#unit] = { ...all[this.#unit], [skill]: 1 };
    this.#write("lessons.steps", all);
    if (this.steps.length === SKILLS.length) this.#write("lessons", { ...this.#read("lessons"), [this.#unit]: 1 });
  }

  /** Keep the first answer to each item. A second round on one day does not move an item up again. */
  keep(results: Results, day = today()): void {
    const all = this.#read<Record<string, Items>>("lessons.items");
    const items = { ...all[this.#pair] } as Items;
    for (const [id, right] of results) {
      const old = items[id];
      if (right && old && old[0] === day) continue;
      const step = right ? Math.min((old?.[3] ?? -1) + 1, DAYS.length - 1) : 0;
      items[id] = [day, right ? 1 : 0, day + (DAYS[step] as number), step];
    }
    this.#write("lessons.items", { ...all, [this.#pair]: items });
  }

  /** The items to repeat today, the oldest first. `known` has the items of the units that are on the page. */
  due(known: ReadonlySet<string>, day = today()): Due[] {
    const items = this.#read<Record<string, Items>>("lessons.items")[this.#pair] ?? {};
    return (Object.entries(items) as [ItemId, Item][])
      .filter(([id, item]) => known.has(id) && Array.isArray(item) && item[2] <= day)
      .sort(([, a], [, b]) => a[2] - b[2])
      .map(([id, item]) => ({ id, level: item[3] }));
  }
}
