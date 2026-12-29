import { CacheShelf } from "../packs/cache.ts";
import { type Clip, readClips } from "../packs/clips.ts";
import { PackError, type PackIndex } from "../packs/index.ts";
import { clean, type Get, isKept, keep, readPair } from "../packs/keep.ts";
import { IndexedDbStore, Journal } from "../progress/index.ts";
import { Lesson, type ShownCourse } from "./lesson.ts";

const FOLDER = new URL("packs/", document.baseURI).href;
const shelf = new CacheShelf(FOLDER);

/** With `default`, the service worker answers from the device when it can. With other values, it does not answer. */
const from =
  (cache: RequestCache): Get =>
  async (name) => {
    const response = await fetch(FOLDER + name, { cache });
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };
/** The index can change on the server. The other files have a hash in the name, so they never change. */
const download: Get = (name) => from(name.endsWith(".index.json") ? "no-cache" : "force-cache")(name);

/** Remove old packs when no other page is open, and then stop other pages from doing this while this page is open. */
async function enter(): Promise<void> {
  if (!navigator.locks || !("caches" in globalThis)) return;
  await navigator.locks.request("packs", { ifAvailable: true }, async (lock) => {
    if (lock) await clean(shelf).catch(console.warn);
  });
  await new Promise<void>((entered) => {
    navigator.locks.request("packs", { mode: "shared" }, () => {
      entered();
      return new Promise(() => {});
    });
  });
}

export interface Loaded {
  lesson: Lesson;
  preview: boolean;
  /** Keep the unit on this device. Call it after the first draw, because it can download much. */
  save(): Promise<{ saved: boolean; clips: ReadonlyMap<string, Clip> }>;
}

/** Load a course and open the log of this device. The address can name another pair, as `?pair=aa-from-bb`. */
export async function load(usual: string, search: string): Promise<Loaded> {
  const asked = new URLSearchParams(search).get("pair") ?? "";
  const pair = /^[a-z]+(-[a-z]+)*$/.test(asked) ? asked : usual;
  const read = async () => {
    await enter();
    return readPair(pair, from("default")).catch((error) => {
      // A file on the device can be damaged. The network can have a right one.
      if (error instanceof PackError) return readPair(pair, from("reload"));
      throw error;
    });
  };
  const [{ index, pack }, journal] = await Promise.all([read(), Journal.open(new IndexedDbStore())]);
  const units = pack.course.units.map((u) => u.unit);
  return {
    lesson: new Lesson(pack.course as ShownCourse, journal),
    preview: pack.preview,
    save: async () => ({ saved: await save(pair, units), clips: await sounds(index, units) }),
  };
}

/** Keep the app and the packs. Return true when this device can show the units with no network. */
async function save(pair: string, units: string[]): Promise<boolean> {
  if (!("serviceWorker" in navigator) || !navigator.locks || !("caches" in globalThis)) return false;
  try {
    await navigator.serviceWorker.register("sw.js");
    // With no network, the packs of an earlier day are still on the device.
    await keep(shelf, pair, units, download).catch(console.warn);
    await navigator.serviceWorker.ready;
    return await isKept(shelf, pair, units);
  } catch (error) {
    console.warn(error);
    return false;
  }
}

/** The clips of the units. A unit with no audio, or with audio that does not load, has no clips. */
async function sounds(index: PackIndex, units: string[]): Promise<ReadonlyMap<string, Clip>> {
  const clips = new Map<string, Clip>();
  for (const file of index.files) {
    if (file.kind !== "audio" || !units.includes(file.unit as string)) continue;
    try {
      for (const [id, clip] of await readClips(file, await from("default")(file.name))) clips.set(id, clip);
    } catch (error) {
      console.warn(error);
    }
  }
  return clips;
}
