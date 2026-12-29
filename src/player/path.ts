// Put the exercises of a unit in an order: some new words, and then exercises that need only words the learner has met.

import { prepare } from "../check.ts";
import type { FullUnit } from "../exercises/course.ts";
import type { Made, Type } from "../exercises/index.ts";
import type { Language } from "../language.ts";
import type { PlayedCourse } from "./course.ts";

/** The new words and the exercises of one part. A part is about as long as one lesson. */
const WORDS = 3;
const LENGTH = 14;
/** The exercises with old words at the start of a part. */
const OLD = 2;

/** When all else is equal, the learner first understands and then produces. */
const STAGE: Record<Type, number> = {
  show: 0,
  match: 1,
  "script-pick": 1,
  pair: 1,
  tone: 1,
  "hear-pick": 1,
  dictation: 2,
  "script-type": 2,
  tiles: 2,
  gap: 2,
  echo: 2,
  change: 3,
  "say-in": 3,
  "answer-aloud": 3,
  role: 4,
  "story-ask": 5,
};

/** The normal form of a text with a gap at both ends. So one text is in another one only as whole words. */
export function whole(language: Language, text: string): string {
  const parts = language.parts(language.normal(text));
  return parts.length ? language.gap + parts.join(language.gap) + language.gap : "";
}

/** The texts in the new language that a learner must understand or write. */
function textsOf(e: Made): string[] {
  switch (e.type) {
    case "show":
    case "hear-pick":
    case "dictation":
    case "echo":
      return [e.sentence.text];
    case "script-pick":
    case "script-type":
      return [e.word.text];
    case "tiles":
    case "gap":
      return [e.clip.text];
    case "change":
      return [e.from.text, e.lines[0]?.answers[0] ?? ""];
    case "say-in":
      return [e.lines[0]?.answers[0] ?? ""];
    case "answer-aloud":
      return [e.prompt.text, e.model.text];
    case "role":
      return e.turns.map((turn) => turn.text);
    case "story-ask":
      return e.story.map((line) => line.text);
    default:
      return [];
  }
}

/** The new words that the learner meets in these exercises, with all forms of each one. */
function formsOf(course: PlayedCourse, unit: string, made: readonly Made[]): { id: string; all: string[] }[] {
  const { language } = prepare(course);
  const { words } = course.units.find((u) => u.unit === unit) as FullUnit;
  const news = new Set(made.flatMap((e) => (e.type === "show" ? [e.word.id] : [])));
  return words
    .filter(({ id }) => news.has(id))
    .map(({ id, text, forms }) => ({ id, all: [text, ...(forms ?? [])].map((f) => whole(language, f)) }));
}

/** The new words of the unit that each exercise uses. The learner must meet them before the exercise. */
export function wordsOf(course: PlayedCourse, unit: string, made: readonly Made[]): Map<Made, Set<string>> {
  const { language } = prepare(course);
  const forms = formsOf(course, unit, made);
  return new Map(
    made.map((e) => {
      const texts = textsOf(e).map((text) => whole(language, text));
      const inText = forms.filter(({ all }) => all.some((form) => form && texts.some((text) => text.includes(form))));
      return [e, new Set([...inText.map((w) => w.id), ...(e.type === "match" ? e.items : "uses" in e ? e.uses : [])])];
    }),
  );
}

/** Put the exercises of a unit into parts. Each exercise is there one time. */
export function path(course: PlayedCourse, unit: string, made: readonly Made[]): string[][] {
  const { language } = prepare(course);
  const { sentences } = course.units.find((u) => u.unit === unit) as FullUnit;
  const news = made.flatMap((e) => (e.type === "show" ? [e] : []));
  const forms = formsOf(course, unit, made);
  // The new words come in the order of the sentences, so that the learner soon has all words of a sentence.
  const texts = sentences.map(({ text }) => whole(language, text));
  const first = new Map(
    forms.map(({ id, all }) => {
      const at = texts.findIndex((text) => all.some((form) => form && text.includes(form)));
      return [id, at < 0 ? texts.length : at];
    }),
  );
  const shows = news.sort((a, b) => (first.get(a.word.id) as number) - (first.get(b.word.id) as number));
  const needs = wordsOf(course, unit, made);
  const last = made.filter((e) => STAGE[e.type] > 3).sort((a, b) => STAGE[a.type] - STAGE[b.type]);
  let rest = made.filter((e) => e.type !== "show" && !last.includes(e));
  const all = new Map<Type, number>();
  for (const { type } of rest) all.set(type, (all.get(type) ?? 0) + 1);
  const count = Math.max(1, Math.ceil(shows.length / WORDS), Math.ceil(made.length / LENGTH));
  const known = new Set<string>();

  const isReady = (e: Made) => [...(needs.get(e) ?? [])].every((id) => known.has(id));

  /** The next exercise: of another type than the one before, and of the type that has the largest part still to come. */
  const pick = (before: Type | undefined, now: ReadonlySet<string>): Made | undefined => {
    const ready = rest.filter(isReady);
    const share = ({ type }: Made) => rest.filter((e) => e.type === type).length / (all.get(type) as number);
    const uses = (e: Made) => Number([...(needs.get(e) ?? [])].some((id) => now.has(id)));
    const order = (a: Made, b: Made) =>
      Number(a.type === before) - Number(b.type === before) ||
      uses(b) - uses(a) ||
      share(b) - share(a) ||
      STAGE[a.type] - STAGE[b.type];
    const found = ready.sort(order)[0];
    rest = rest.filter((e) => e !== found);
    return found;
  };

  const parts: Made[][] = [];
  for (let i = 0; i < count; i++) {
    const part: Made[] = [];
    /** Take exercises, and leave some for the start of the next part. */
    const take = (most: number, now: ReadonlySet<string>, spare: number) => {
      for (let n = 0; n < most && rest.filter(isReady).length > spare; n++) {
        const found = pick(part.at(-1)?.type, now);
        if (found) part.push(found);
      }
    };
    const most = Math.ceil((rest.length + last.length) / (count - i));
    const final = i === count - 1;
    if (i) take(Math.min(OLD, most), new Set(), 0);
    const met = shows.slice(Math.ceil((shows.length * i) / count), Math.ceil((shows.length * (i + 1)) / count));
    part.push(...met);
    for (const e of met) known.add(e.word.id);
    // The first exercises after the new words use them.
    const now = new Set(met.map((e) => e.word.id));
    const left = Math.max(0, most - (i ? OLD : 0));
    take(Math.min(met.length, left), now, final ? 0 : OLD);
    take(final ? rest.length : Math.max(0, left - met.length), new Set(), final ? 0 : OLD);
    // A part ends aloud when it can.
    const aloud = part.findLast((e) => e.type === "echo" || e.type === "answer-aloud");
    if (aloud) part.push(...part.splice(part.indexOf(aloud), 1));
    if (final) part.push(...rest, ...last);
    parts.push(part);
  }
  return parts.filter((part) => part.length).map((part) => part.map((e) => e.id));
}
