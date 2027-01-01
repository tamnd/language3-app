// The start of a lesson page. scripts/lessons.mjs writes the page, and its `data-` attributes say which files it needs.

import { render } from "preact";
import type { Course, Rules } from "../../types.ts";
import type { Picture, Unit } from "../data.ts";
import { linesOf, wordsOf } from "../pool.ts";
import { RecordBook, type Store } from "../record.ts";
import rules from "../rules.json" with { type: "json" };
import { Sounds } from "../sounds.ts";
import { plain, reading } from "../text.ts";
import { App } from "./app.tsx";
import { keep } from "./keep.ts";
import type { Stage, StrokeFile } from "./stage.ts";
import { textsFor } from "./texts.ts";

/** The files of a unit in one language of the learners. */
export interface PageFiles {
  /** The unit, and the units before it, the nearest one first. */
  units: string[];
  strokes?: string;
  /** The signs for which there are strokes. */
  signs?: string;
  /** Pictures, sounds and fonts, for a lesson with no network. */
  media: string[];
  /** The unit after this one, as vi/a1/2. The last unit of the last book has none. */
  after?: string;
}

/** The code of the page, and one entry for each learner language. */
export interface PageData {
  unit: string;
  shell: string[];
  learners: Record<string, PageFiles>;
}

const BASE = "/lessons/";

function storage(): Store | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

async function json<T>(name: string): Promise<T> {
  const answer = await fetch(BASE + name);
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return (await answer.json()) as T;
}

/** The words of the units in the form of the answer check. */
function courseOf(units: readonly Unit[], target: string): Course {
  return {
    rules: (rules as Record<string, unknown>)[target] as Rules,
    units: units.map((u) => ({
      unit: `${u.book.level}-u${String(u.unit).padStart(2, "0")}`,
      words: wordsOf(u).map((e) => ({ text: plain(e.text), readings: { kana: reading(e.text) } })),
      sentences: linesOf(u).map((e) => ({ words: plain(e.text).split(" ") })),
      questions: [],
    })) as unknown as Course["units"],
  };
}

async function start(root: HTMLElement, data: PageData): Promise<void> {
  const wish = new URLSearchParams(location.search).get("from") ?? "";
  const learner = data.learners[wish] ? wish : (Object.keys(data.learners)[0] as string);
  const files = data.learners[learner] as PageFiles;
  const t = textsFor(learner);
  document.documentElement.lang = learner;
  let units: Unit[];
  try {
    units = await Promise.all(files.units.map((f) => json<Unit>(f)));
  } catch (error) {
    root.textContent = t.failed;
    throw error;
  }
  const [unit, ...before] = units as [Unit, ...Unit[]];
  const { target, tag } = unit.book;
  const pictures: Record<string, Picture | null> = Object.assign({}, ...[...units].reverse().map((u) => u.pictures));
  const { strokes } = files;
  const stage: Stage = {
    source: { unit, before, strokes: new Set(files.signs ?? "") },
    sounds: new Sounds(units),
    record: new RecordBook(storage(), data.unit, learner),
    t,
    course: courseOf(units, target),
    tag,
    learner,
    learners: Object.keys(data.learners),
    after: files.after && `/learn/${files.after}/?from=${learner}`,
    glosses: units.flatMap((u) => wordsOf(u).map((e) => ({ text: e.text, meaning: e.short }))),
    media: (file) => BASE + file,
    picture: (name) => pictures[name] ?? undefined,
    strokes: strokes === undefined ? undefined : () => json<StrokeFile>(strokes),
  };
  root.replaceChildren();
  root.className = `of-lang-${target}`;
  const kept = keep(
    [...data.shell, ...files.units, ...(strokes ? [strokes] : []), ...files.media].map((f) => BASE + f),
  );
  render(<App stage={stage} onKept={kept} />, root);
}

const root = document.getElementById("app") as HTMLElement;
void start(root, JSON.parse(root.dataset.page as string));
