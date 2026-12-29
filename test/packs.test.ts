import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type PackFault, type PackFile, type PackIndex, readCourse, readIndex, verify } from "../src/packs/index.ts";

const folder = new URL("packs/", import.meta.url);
const read = (name: string) => new Uint8Array(readFileSync(new URL(name, folder)));
const indexName = readdirSync(folder).find((name) => name.endsWith(".index.json")) as string;
const index = readIndex(read(indexName));
const [course, audio] = index.files as [PackFile, PackFile];

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const fault = (fault: PackFault) => ({ name: "PackError", fault });

/** The index as `lhb` wrote it, with changes in the index and in the entry of the course. */
function changed(more: object, entry: object = {}) {
  const value = JSON.parse(new TextDecoder().decode(read(indexName)));
  Object.assign(value.files[0], entry);
  return bytes({ ...value, ...more });
}

/** An index with one course that has the right size and the right hash. */
async function made(pack: Uint8Array<ArrayBuffer>): Promise<PackIndex> {
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", pack)).toString("hex");
  const name = `aa-from-bb.${sha256.slice(0, 16)}.json`;
  const files = [{ name, kind: "course", licence: null, size: pack.length, sha256 }];
  return readIndex(bytes({ schema: 1, pair: "aa-from-bb", preview: true, files }));
}

test("the packs of lhb are accepted", async () => {
  assert.deepEqual(
    index.files.map((f) => [f.kind, f.unit, f.licence]),
    [
      ["course", undefined, null],
      ["audio", "a1-u03", "CC0-1.0"],
    ],
  );
  const pack = await readCourse(index, read(course.name));
  assert.equal(pack.course.pair, index.pair);
  assert.equal(pack.course.units[0]?.unit, "a1-u03");
  assert.equal(pack.preview, true);
  assert.equal(pack.licence, null);
  assert.match(pack.notice ?? "", /not chosen/);
  const clips = read(audio.name);
  assert.equal(await verify(audio, clips), clips);
});

test("one changed bit is refused", async () => {
  for (const file of index.files) {
    const wrong = read(file.name);
    wrong[wrong.length >> 1] = (wrong[wrong.length >> 1] as number) ^ 1;
    await assert.rejects(verify(file, wrong), fault("hash"));
  }
  const wrong = read(course.name);
  wrong[0] = 0;
  await assert.rejects(readCourse(index, wrong), fault("hash"));
});

test("a file that is not complete, is empty or is too long is refused", async () => {
  const right = read(course.name);
  for (const wrong of [right.slice(0, -1), new Uint8Array(), new Uint8Array([...right, 10])]) {
    await assert.rejects(readCourse(index, wrong), fault("size"));
  }
});

test("a pack that has the right hash and another content than the index says is refused", async () => {
  const good = { schema: 1, preview: true, licence: null, notice: null };
  const inside = { pair: "aa-from-bb", rules: {}, units: [] };
  const open = async (pack: unknown) => readCourse(await made(bytes(pack)), bytes(pack));
  assert.equal((await open({ ...good, course: inside })).course.pair, "aa-from-bb");
  await assert.rejects(open({ ...good, course: { ...inside, pair: "aa-from-cc" } }), fault("different"));
  await assert.rejects(open({ ...good, licence: "CC0-1.0", course: inside }), fault("different"));
  await assert.rejects(open({ ...good, preview: false, course: inside }), fault("different"));
  await assert.rejects(open({ ...good, schema: 2, course: inside }), fault("newer"));
  await assert.rejects(open({ ...good, course: [] }), fault("format"));
});

const hash = "0".repeat(64);
const wrongIndexes: [string, Uint8Array, PackFault][] = [
  ["is not JSON", new TextEncoder().encode("<html>"), "format"],
  ["is not UTF-8", new Uint8Array([0x22, 0xff, 0x22]), "format"],
  ["is a list", bytes([]), "format"],
  ["has no schema", changed({ schema: undefined }), "format"],
  ["has an old schema", changed({ schema: 0 }), "format"],
  ["has a newer schema", changed({ schema: 2 }), "newer"],
  ["has no files", changed({ files: null }), "format"],
  ["has no course", changed({ files: [] }), "format"],
  ["has two courses", changed({ files: [course, course] }), "format"],
  ["has no word about a preview", changed({ preview: undefined }), "format"],
  ["has a path in a name", changed({}, { name: `../${course.name}` }), "format"],
  ["has an address as a name", changed({}, { name: `https://example.com/${course.name}` }), "format"],
  ["has a name with another hash", changed({}, { sha256: hash }), "format"],
  ["has a course with the end of an audio file", changed({}, { name: course.name.replace("json", "zip") }), "format"],
  ["has a short hash", changed({}, { sha256: course.sha256.slice(0, 16) }), "format"],
  ["has a size that is a text", changed({}, { size: "12" }), "format"],
  ["has a size below zero", changed({}, { size: -1 }), "format"],
  ["has no licence field", changed({}, { licence: undefined }), "format"],
  ["has an unknown kind", changed({}, { kind: "book" }), "format"],
  ["has audio with no unit", changed({ files: [course, { ...audio, unit: undefined }] }), "format"],
];
for (const [name, value, expected] of wrongIndexes) {
  test(`an index that ${name} is refused`, () => {
    assert.throws(() => readIndex(value), fault(expected));
  });
}
