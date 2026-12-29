import { readCourse, readIndex } from "../packs/index.ts";
import { IndexedDbStore, Journal } from "../progress/index.ts";
import { Lesson, type ShownCourse } from "./lesson.ts";

async function bytes(name: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(`packs/${name}`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Load a course and open the log of this device. The address can name another pair, as `?pair=aa-from-bb`. */
export async function load(usual: string, search: string): Promise<{ lesson: Lesson; preview: boolean }> {
  const asked = new URLSearchParams(search).get("pair") ?? "";
  const pair = /^[a-z]+(-[a-z]+)*$/.test(asked) ? asked : usual;
  const [index, journal] = await Promise.all([
    bytes(`${pair}.index.json`).then(readIndex),
    Journal.open(new IndexedDbStore()),
  ]);
  const file = index.files.find((f) => f.kind === "course");
  const { course, preview } = await readCourse(index, await bytes(file?.name as string));
  return { lesson: new Lesson(course as ShownCourse, journal), preview };
}
