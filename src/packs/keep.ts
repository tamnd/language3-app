// Keep the packs on the device, so that a learner can use a unit with no network. docs/offline.md describes the rules.

import { readClips } from "./clips.ts";
import { type CoursePack, PackError, type PackFile, type PackIndex, readCourse, readIndex, verify } from "./index.ts";

type Bytes = Uint8Array<ArrayBuffer>;

/** Get the bytes of a file, or throw. */
export type Get = (name: string) => Promise<Bytes>;

/** The place where a device keeps the packs. */
export interface Shelf {
  names(): Promise<string[]>;
  get(name: string): Promise<Bytes | undefined>;
  put(name: string, bytes: Bytes): Promise<void>;
  remove(name: string): Promise<void>;
}

const INDEX = ".index.json";
const indexName = (pair: string) => `${pair}${INDEX}`;

/** The index and the course of a pair. */
export async function readPair(pair: string, get: Get): Promise<{ index: PackIndex; pack: CoursePack }> {
  const index = readIndex(await get(indexName(pair)));
  if (index.pair !== pair) throw new PackError("different", `the index of ${pair} is for ${index.pair}`);
  const course = index.files.find((f) => f.kind === "course");
  return { index, pack: await readCourse(index, await get(course?.name as string)) };
}

const needed = (index: PackIndex, units: readonly string[]) =>
  index.files.filter((f) => f.kind !== "audio" || units.includes(f.unit as string));

const isRight = (file: PackFile, bytes: Bytes | undefined) =>
  bytes
    ? verify(file, bytes).then(
        () => true,
        () => false,
      )
    : false;

/**
 * Download the newest index of a pair, its course, its strokes if it has them, and the audio of some units, and keep
 * them. A file that is on the shelf and is right is not downloaded again.
 *
 * The index comes to the shelf last. So when the network stops or a file is damaged, the shelf still has the old index
 * and all files that it names.
 */
export async function keep(shelf: Shelf, pair: string, units: readonly string[], download: Get): Promise<void> {
  const bytes = await download(indexName(pair));
  const index = readIndex(bytes);
  if (index.pair !== pair) throw new PackError("different", `the index of ${pair} is for ${index.pair}`);
  for (const file of needed(index, units)) {
    if (await isRight(file, await shelf.get(file.name))) continue;
    const data = await download(file.name);
    if (file.kind === "course") await readCourse(index, data);
    else if (file.kind === "audio") await readClips(file, data);
    else await verify(file, data);
    await shelf.put(file.name, data);
  }
  await shelf.put(indexName(pair), bytes);
}

/** Say if the shelf has all right files for some units of a pair. */
export async function isKept(shelf: Shelf, pair: string, units: readonly string[]): Promise<boolean> {
  const bytes = await shelf.get(indexName(pair));
  if (!bytes) return false;
  for (const file of needed(readIndex(bytes), units)) {
    if (!(await isRight(file, await shelf.get(file.name)))) return false;
  }
  return true;
}

/** Remove each file that no index on the shelf names. Use it only when no lesson is open. */
export async function clean(shelf: Shelf): Promise<string[]> {
  const names = await shelf.names();
  const used = new Set<string>();
  for (const name of names.filter((n) => n.endsWith(INDEX))) {
    used.add(name);
    try {
      for (const file of readIndex((await shelf.get(name)) as Bytes).files) used.add(file.name);
    } catch (error) {
      // An index of another version of the app. Its files stay, because this version cannot know them.
      if (error instanceof PackError) return [];
      throw error;
    }
  }
  const old = names.filter((name) => !used.has(name));
  for (const name of old) await shelf.remove(name);
  return old;
}
