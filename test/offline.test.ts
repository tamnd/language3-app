import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type Clip, clipOf, readClips } from "../src/packs/clips.ts";
import { type PackFile, readIndex } from "../src/packs/index.ts";
import { clean, type Get, isKept, keep, readPair, type Shelf } from "../src/packs/keep.ts";

type Bytes = Uint8Array<ArrayBuffer>;
const folder = new URL("packs/", import.meta.url);
const files = new Map(readdirSync(folder).map((n) => [n, new Uint8Array(readFileSync(new URL(n, folder))) as Bytes]));
const PAIR = "vi-from-en";
const INDEX = `${PAIR}.index.json`;
const UNITS = ["a1-u03"];
const [course, audio] = readIndex(files.get(INDEX) as Bytes).files as [PackFile, PackFile];

class MapShelf implements Shelf {
  readonly files = new Map<string, Bytes>();
  names = async () => [...this.files.keys()];
  get = async (name: string) => this.files.get(name);
  put = async (name: string, bytes: Bytes) => void this.files.set(name, bytes);
  remove = async (name: string) => void this.files.delete(name);
}

/** A server that stops after a number of files. `asked` has the names of the files that it sent. */
function server(have: ReadonlyMap<string, Bytes>, most = Number.POSITIVE_INFINITY) {
  const asked: string[] = [];
  const get: Get = async (name) => {
    const bytes = have.get(name);
    if (!bytes || asked.length >= most) throw new Error(`no answer for ${name}`);
    asked.push(name);
    return bytes;
  };
  return { asked, get };
}

/** The packs of a later day: the course has another title, so its name and its hash are different. */
async function later(): Promise<{ next: Map<string, Bytes>; name: string }> {
  const read = (name: string) => JSON.parse(new TextDecoder().decode(files.get(name)));
  const write = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)) as Bytes;
  const pack = read(course.name);
  const bytes = write({ ...pack, course: { ...pack.course, title: "Another title" } });
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const name = `${PAIR}.${sha256.slice(0, 16)}.json`;
  const index = read(INDEX);
  Object.assign(index.files[0], { name, sha256, size: bytes.length });
  return { next: new Map([...files, [name, bytes], [INDEX, write(index)]]), name };
}

async function full(): Promise<MapShelf> {
  const shelf = new MapShelf();
  await keep(shelf, PAIR, UNITS, server(files).get);
  return shelf;
}
const fromShelf =
  (shelf: Shelf): Get =>
  async (name) =>
    (await shelf.get(name)) as Bytes;

test("a unit with its audio stays on the shelf, and the next visit downloads only the index", async () => {
  const shelf = await full();
  assert.deepEqual(await shelf.names(), [course.name, audio.name, INDEX]);
  assert.equal(await isKept(shelf, PAIR, UNITS), true);
  const { pack } = await readPair(PAIR, fromShelf(shelf));
  assert.equal(pack.course.pair, PAIR);
  const again = server(files);
  await keep(shelf, PAIR, UNITS, again.get);
  assert.deepEqual(again.asked, [INDEX]);
});

test("the audio of a unit that the learner does not use is not downloaded", async () => {
  const shelf = new MapShelf();
  await keep(shelf, PAIR, ["a1-u04"], server(files).get);
  assert.deepEqual(await shelf.names(), [course.name, INDEX]);
  assert.equal(await isKept(shelf, PAIR, ["a1-u04"]), true);
  assert.equal(await isKept(shelf, PAIR, UNITS), false);
});

test("when the network stops at any file, the shelf has no index, or the old index with its files", async () => {
  const { next } = await later();
  for (const most of [0, 1, 2]) {
    const empty = new MapShelf();
    await assert.rejects(keep(empty, PAIR, UNITS, server(files, most).get), /no answer/);
    assert.equal(await isKept(empty, PAIR, UNITS), false);
    await keep(empty, PAIR, UNITS, server(files).get);
    assert.equal(await isKept(empty, PAIR, UNITS), true);
  }
  for (const most of [0, 1]) {
    const shelf = await full();
    await assert.rejects(keep(shelf, PAIR, UNITS, server(next, most).get), /no answer/);
    assert.equal(await isKept(shelf, PAIR, UNITS), true);
    assert.equal((await readPair(PAIR, fromShelf(shelf))).index.files[0]?.name, course.name);
  }
});

test("a damaged file from the network does not come to the shelf", async () => {
  for (const { name } of [course, audio]) {
    const wrong = (files.get(name) as Bytes).slice();
    wrong[wrong.length >> 1] = (wrong[wrong.length >> 1] as number) ^ 1;
    const shelf = new MapShelf();
    await assert.rejects(keep(shelf, PAIR, UNITS, server(new Map([...files, [name, wrong]])).get), { fault: "hash" });
    assert.equal(shelf.files.has(name), false);
    assert.equal(shelf.files.has(INDEX), false);
  }
});

test("a damaged file on the shelf is downloaded again", async () => {
  for (const { name } of [course, audio]) {
    const shelf = await full();
    shelf.files.set(name, new Uint8Array([1, 2, 3]));
    assert.equal(await isKept(shelf, PAIR, UNITS), false);
    const { asked, get } = server(files);
    await keep(shelf, PAIR, UNITS, get);
    assert.deepEqual(asked, [INDEX, name]);
    assert.equal(await isKept(shelf, PAIR, UNITS), true);
  }
});

test("an update keeps the files of the lesson that is open, and only `clean` removes them", async () => {
  const shelf = await full();
  const { next, name } = await later();
  const { asked, get } = server(next);
  await keep(shelf, PAIR, UNITS, get);
  assert.deepEqual(asked, [INDEX, name]);
  assert.equal(shelf.files.has(course.name), true);
  assert.deepEqual(await clean(shelf), [course.name]);
  assert.equal(await isKept(shelf, PAIR, UNITS), true);
  assert.deepEqual(await clean(shelf), []);
});

test("`clean` removes nothing when it cannot read an index", async () => {
  const shelf = await full();
  await shelf.put("aa-from-bb.index.json", new TextEncoder().encode('{"schema": 2}') as Bytes);
  await shelf.put("old.json", new Uint8Array([1]));
  assert.deepEqual(await clean(shelf), []);
  assert.equal((await shelf.names()).length, 5);
});

test("the index of another pair is refused", async () => {
  const wrong = new Map([["aa-from-bb.index.json", files.get(INDEX) as Bytes]]);
  await assert.rejects(readPair("aa-from-bb", server(wrong).get), { fault: "different" });
  await assert.rejects(keep(new MapShelf(), "aa-from-bb", [], server(wrong).get), { fault: "different" });
});

test("the clips of a pack have their text and their sound", async () => {
  const clips = await readClips(audio, files.get(audio.name) as Bytes);
  const clip = clipOf(clips, "vi-a1-u03-s01");
  assert.equal(clip?.text, "Cho em trà.");
  assert.equal(clip?.kind, "synthetic");
  assert.equal(clip?.type, "audio/wav");
  assert.equal(new TextDecoder().decode(clip?.data.subarray(0, 4)), "RIFF");
  assert.equal(clipOf(clips, "vi-a1-u03-s02"), undefined);
});

test("a sound has one clip for each of its examples", () => {
  const clip = (item: string, text: string, voice = "s-f1") => {
    const id = `${item}-${voice}`;
    return [
      id,
      { id, text, voice, lang: "vi", kind: "synthetic", licence: "CC0-1.0", type: "", data: new Uint8Array() },
    ];
  };
  const list = [clip("vi.s.a-e1", "ba"), clip("vi.s.a-e2", "b\u00e0"), clip("vi.s.ab-e1", "ca"), clip("vi.w.ba", "ba")];
  const clips = new Map(list as [string, Clip][]);
  assert.equal(clipOf(clips, "vi.s.a", "b\u00e0")?.id, "vi.s.a-e2-s-f1");
  assert.equal(clipOf(clips, "vi.s.a", "ca"), undefined);
  assert.equal(clipOf(clips, "vi.w.ba", "ba")?.id, "vi.w.ba-s-f1");
  assert.equal(clipOf(clips, "vi.w.ba", "another text"), undefined);
});

/** The entry of the index for a pack with audio that has other bytes. */
async function entry(bytes: Bytes): Promise<PackFile> {
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  return { ...audio, size: bytes.length, sha256 };
}

test("a pack with audio that is not a ZIP file of lhb is refused, also when its hash is right", async () => {
  const right = files.get(audio.name) as Bytes;
  const end = right.length - 22;
  const at = new DataView(right.buffer, right.byteOffset).getUint32(end + 16, true);
  const change = (place: number, ...values: number[]) => {
    const bytes = right.slice();
    bytes.set(values, place);
    return bytes;
  };
  const wrong: [string, Bytes, string][] = [
    ["is empty", new Uint8Array(), "format"],
    ["is a text", new TextEncoder().encode("not found, and more than 22 bytes") as Bytes, "format"],
    ["is cut", right.slice(0, -30), "format"],
    ["has compression", change(at + 10, 8, 0), "format"],
    ["has a file that is too long", change(at + 24, 255, 255, 255, 127), "format"],
    ["has a list at a wrong place", change(end + 16, 255, 255, 255, 255), "format"],
  ];
  for (const [what, bytes, fault] of wrong) {
    await assert.rejects(
      entry(bytes).then((file) => readClips(file, bytes)),
      { name: "PackError", fault },
      what,
    );
  }
  await assert.rejects(readClips({ ...audio, unit: "a1-u04" }, right), { fault: "different" });
  await assert.rejects(readClips({ ...audio, licence: null }, right), { fault: "different" });
});
