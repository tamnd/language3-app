// The words of the player, for each language of the learners. They are data, so they stand in texts.json.

import type { Ask } from "../cards.ts";
import type { Skill } from "../data.ts";
import data from "./texts.json" with { type: "json" };

type Words = (typeof data)[keyof typeof data];

export type Texts = Omit<Words, "skills" | "ask"> & { skills: Record<Skill, string>; ask: Record<Ask, string> };

const all: Record<string, Texts> = data;
const [first] = Object.values(all);

/** The texts for a learner. A learner language with no texts gets the first ones of the file. */
export const textsFor = (learner: string): Texts => all[learner] ?? (first as Texts);

/** The own name of a learner language. */
export const nameOf = (learner: string): string => all[learner]?.name ?? learner;

export const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));
