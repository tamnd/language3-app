// The words of the writing field. They are in words.json, with one group for each language of the learners.

import type { Point, Stroke } from "./check.ts";
import data from "./words.json" with { type: "json" };
import type { WritingView } from "./writing.ts";

export type Texts = (typeof data.texts)[keyof typeof data.texts];
type Values = Record<string, string | number>;

/** The language of the texts when there are none in the language of the learner. The credits have it too. */
export const usual = data.usual;

/** The texts for a learner, and the language that they are in. A code with a script or a place also finds the texts of its first part. */
export function textsFor(language: string): { language: string; texts: Texts } {
  const all: Record<string, Texts> = data.texts;
  const found = [language, language.split("-")[0] as string].find((code) => Object.hasOwn(all, code)) ?? usual;
  return { language: found, texts: all[found] as Texts };
}

export const fill = (text: string, values: Values) =>
  text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));

/** The name of a place in the box: one of nine parts. */
function place(texts: Texts, [x, y]: Point, side: number): string {
  const part = (n: number) => Math.min(2, Math.max(0, Math.floor((n / side) * 3)));
  return texts.places[part(y) * 3 + part(x)] as string;
}

/** The way of a stroke in words, for a person who does not see it. */
function way(texts: Texts, { line }: Stroke, side: number): { from: string; way: string } {
  const [from, to] = [line[0], line.at(-1)].map((p) => place(texts, p as Point, side)) as [string, string];
  return { from, way: fill(from === to ? texts.short : texts.way, { from, to }) };
}

/** What the field says after each step: what happened, and what the learner can do now. */
export function message(texts: Texts, view: WritingView, strokes: readonly Stroke[], side: number): string[] {
  const { phase, count, total, hint, last } = view;
  const values = { count, total, next: count + 1 };
  const written = strokes[count - 1];
  const next = strokes[count];
  const said: string[] = [];
  if (last === "shown" && written) said.push(fill(texts.shown, { ...values, ...way(texts, written, side) }));
  if (phase === "done") return [...said, fill(count === total ? texts.complete : texts.skipped, values)];
  if (last !== "shown") said.push(fill(texts[last], values));
  if (hint !== "none" && next) {
    const text = hint === "start" ? texts.hintStart : texts.hintStroke;
    said.push(fill(text, { ...values, ...way(texts, next, side) }));
  }
  return said;
}
