import { CacheShelf } from "../packs/cache.ts";
import { type Clip, readClips } from "../packs/clips.ts";
import { PackError, type PackIndex } from "../packs/index.ts";
import { clean, type Get, isKept, keep, readPair } from "../packs/keep.ts";
import { type Keeper, type PlayedCourse, Player, readPlace } from "../player/index.ts";
import { IndexedDbStore, Journal } from "../progress/index.ts";
import { type CharacterWriting, openWriting } from "../writing/index.ts";
import { use } from "./words.ts";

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
  player: Player;
  preview: boolean;
  /** The clips of the course. Call it after the first draw, because it can download much. */
  sounds(): Promise<ReadonlyMap<string, Clip>>;
  /**
   * Load the strokes and the field to write characters by hand. It is not there when the course has no strokes. Call it
   * when the learner wants to write, because it can download much.
   */
  writing: (() => Promise<CharacterWriting | undefined>) | undefined;
  /** Keep the units on this device. */
  save(): Promise<boolean>;
}

/**
 * Get the words of the screen in the language of the learner. The name of a pair ends with this language. When there is
 * no file for it, the words are in the language of the page.
 */
async function speak(pair: string): Promise<void> {
  const page = document.documentElement;
  const get = async (language: string) => {
    const response = await fetch(new URL(`texts/${language}.json`, document.baseURI));
    if (!response.ok) throw new Error(`texts/${language}.json: ${response.status}`);
    use(await response.json());
    page.lang = language;
  };
  await get(pair.split("-from-")[1] ?? page.lang).catch(() => get(page.lang));
}

/** The place in a unit, on this device. A browser can refuse to keep it, and then the unit starts again next time. */
function keeperOf(pair: string, unit: string): Keeper {
  const name = `place/${pair}/${unit}`;
  const attempt = <T>(what: () => T): T | null => {
    try {
      return what();
    } catch (error) {
      console.warn(error);
      return null;
    }
  };
  return {
    get: () => attempt(() => localStorage.getItem(name)),
    set: (text) => attempt(() => localStorage.setItem(name, text)),
  };
}

/**
 * Load a course and open the log of this device. The address can name another pair and a unit, as
 * `?pair=aa-from-bb&unit=a1-u01`. With no unit, it is the first one that the learner did not end.
 */
export async function load(usual: string, search: string): Promise<Loaded> {
  const query = new URLSearchParams(search);
  const asked = query.get("pair") ?? "";
  const pair = /^[a-z]+(-[a-z]+)*$/.test(asked) ? asked : usual;
  const read = async () => {
    await enter();
    return readPair(pair, from("default")).catch((error) => {
      // A file on the device can be damaged. The network can have a right one.
      if (error instanceof PackError) return readPair(pair, from("reload"));
      throw error;
    });
  };
  const [{ index, pack }, journal] = await Promise.all([read(), Journal.open(new IndexedDbStore()), speak(pair)]);
  const course = pack.course as PlayedCourse;
  const units = course.units.map((u) => u.unit);
  const open = (unit: string) => readPlace(keeperOf(pair, unit).get())?.stage !== "end";
  const unit = units.find((u) => u === query.get("unit")) ?? units.find(open) ?? (units.at(-1) as string);
  document.title = `${course.name} | Language 3.0`;
  return {
    player: new Player({ course, unit, journal, keeper: keeperOf(pair, unit) }),
    preview: pack.preview,
    sounds: () => sounds(index, units),
    writing: index.files.some((f) => f.kind === "strokes") ? () => openWriting(index, from("default")) : undefined,
    save: () => save(pair, units),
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
