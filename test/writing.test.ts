import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { PackError, type PackFile, type PackIndex, readIndex } from "../src/packs/index.ts";
import { isKept, keep, type Shelf } from "../src/packs/keep.ts";
import { checkStroke, type Fault, type Point, type Stroke } from "../src/writing/check.ts";
import { openWriting } from "../src/writing/index.ts";
import { readStrokes, type StrokePack } from "../src/writing/pack.ts";
import texts from "../src/writing/words.json" with { type: "json" };
import { message, textsFor } from "../src/writing/words.ts";
import { Writing, type Written } from "../src/writing/writing.ts";
import { random } from "./random.ts";

type Bytes = Uint8Array<ArrayBuffer>;
const read = (path: string) => new Uint8Array(readFileSync(new URL(path, import.meta.url)));
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)) as Bytes;
const decode = (bytes: Bytes) => JSON.parse(new TextDecoder().decode(bytes));

/** The entry of a pack with strokes, as `lhb pack` must write it into the index. */
async function entry(bytes: Bytes): Promise<PackFile> {
  const { language, licence } = decode(bytes);
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
  const name = `${language}-strokes.${sha256.slice(0, 16)}.json`;
  return { name, kind: "strokes", licence, size: bytes.length, sha256 };
}

const names = readdirSync(new URL("strokes/", import.meta.url)).filter((name) => name.endsWith(".json"));
const packs = await Promise.all(
  names.map(async (name) => {
    const bytes = read(`strokes/${name}`);
    const file = await entry(bytes);
    return { name, bytes, file, pack: await readStrokes(file, bytes) };
  }),
);
const usualIndex = decode(read("packs/vi-from-en.index.json"));
const withStrokes = (file: PackFile): PackIndex =>
  readIndex(encode({ ...usualIndex, files: [...usualIndex.files, file] }));

test("the test packs have the names, the licences and the credits of their sources", () => {
  assert.deepEqual(
    packs.map(({ pack }) => [pack.language, pack.licence, pack.draw, pack.characters.size]),
    [
      ["ja", "CC-BY-SA-3.0", "stroke", 231],
      ["zh", "Arphic-1999", "fill", 183],
    ],
  );
  for (const { name, file } of packs) assert.equal(name, file.name);
  const [kanji, hanzi] = packs.map(({ pack }) => pack) as [StrokePack, StrokePack];
  assert.match(kanji.credit, /KanjiVG .*Ulrich Apel, under CC BY-SA 3\.0/);
  assert.match(kanji.notice, /CREATIVE COMMONS PUBLIC LICENSE/);
  assert.match(hanzi.credit, /Make Me a Hanzi .*Arphic Technology Co\., Ltd\., under the Arphic Public License/);
  assert.match(hanzi.notice, /ARPHIC PUBLIC LICENSE/);
});

test("a pack with a wrong field is refused", async () => {
  const good = decode((packs[0] as { bytes: Bytes }).bytes);
  good.characters.length = 1;
  const open = async (more: object, about: object = {}, licence = good.licence) => {
    const bytes = encode({ ...good, ...more, about: { ...good.about, ...about } });
    return readStrokes({ ...(await entry(bytes)), licence }, bytes);
  };
  assert.equal((await open({})).characters.size, 1);
  const fault = (fault: string) => (error: unknown) => error instanceof PackError && error.fault === fault;
  const line = [[1, 2]];
  const wrong: [object, object?][] = [
    [{ notice: "" }],
    [{ licence: null }],
    [{ language: undefined }],
    [{ characters: null }],
    [{ characters: [{ char: "x", strokes: [] }] }],
    [{ characters: [{ char: "x", strokes: [{ d: "M0 0", line }] }] }],
    [{ characters: [{ char: "x", strokes: [{ d: "", line: [...line, [2, 3]] }] }] }],
    [{}, { credit: undefined }],
    [{}, { draw: "paint" }],
    [{}, { box: [0, 0, 10, 20] }],
    [{}, { box: [0, -10, 10, 10] }],
    [{}, { box: null }],
  ];
  for (const [more, about] of wrong) await assert.rejects(open(more, about), fault("format"));
  await assert.rejects(open({ schema: 2 }), fault("newer"));
  await assert.rejects(open({}, {}, "CC0-1.0"), fault("different"));
  const { file, bytes } = packs[0] as { file: PackFile; bytes: Bytes };
  await assert.rejects(readStrokes(file, bytes.with(500, 0) as Bytes), fault("hash"));
});

// The check with all strokes of both packs.

const middle = (line: readonly Point[]): Point => {
  const [x, y] = line.reduce<Point>((sum, p) => [sum[0] + p[0], sum[1] + p[1]], [0, 0]);
  return [x / line.length, y / line.length];
};
/** Turn a line around its middle, change its size, and move it. */
function change(line: readonly Point[], { angle = 0, size = 1, move = [0, 0] as Point }): Point[] {
  const [a, b] = middle(line);
  const [cos, sin] = [Math.cos(angle) * size, Math.sin(angle) * size];
  return line.map(([x, y]) => {
    const [u, v] = [x - a, y - b];
    return [a + u * cos - v * sin + move[0], b + u * sin + v * cos + move[1]];
  });
}
/** Points at each 1.5 per cent of the side, as a finger gives them. */
function dense(line: readonly Point[], side: number): Point[] {
  const out = [line[0] as Point];
  for (const [i, to] of line.slice(1).entries()) {
    const from = line[i] as Point;
    const steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / side / 0.015));
    for (let n = 1; n <= steps; n++) {
      out.push([from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps]);
    }
  }
  return out;
}

/**
 * The changes of one stroke by chance. `shake` moves each point, and `move` moves the stroke, both as a part of the
 * side. `size` is a part of the stroke, and `angle` is in degrees.
 */
const hands = {
  small: { shake: 0.005, move: 0.03, size: 0.08, angle: 5 },
  middle: { shake: 0.01, move: 0.05, size: 0.15, angle: 10 },
  large: { shake: 0.015, move: 0.08, size: 0.2, angle: 15 },
};
const TIMES = 10;

type Tally = Partial<Record<Fault | "right", number>>;
const part = (tally: Tally, key: Fault | "right" = "right") =>
  (tally[key] ?? 0) / Object.values(tally).reduce((sum, n) => sum + n, 0);

for (const { name, pack } of packs) {
  const { side } = pack;
  const all = [...pack.characters].flatMap(([char, strokes]) => strokes.map((s, at) => ({ char, strokes, at, ...s })));
  type One = (typeof all)[number];
  const pen = random(1);
  const chance = (most: number) => (pen.next() * 2 - 1) * most;
  const byHand = (line: readonly Point[], { shake, move, size, angle }: typeof hands.small): Point[] =>
    change(dense(line, side), {
      angle: (chance(angle) * Math.PI) / 180,
      size: 1 + chance(size),
      move: [chance(move) * side, chance(move) * side],
    }).map(([x, y]) => [x + chance(shake) * side, y + chance(shake) * side]);
  /** Draw a line in the place of each stroke, and count the results. */
  const count = (lines: (stroke: One) => (readonly Point[])[]): Tally => {
    const tally: Tally = {};
    for (const stroke of all) {
      for (const line of lines(stroke)) {
        const result = checkStroke(line, stroke.strokes, stroke.at, side) ?? "right";
        tally[result] = (tally[result] ?? 0) + 1;
      }
    }
    return tally;
  };
  const few = [...Array(TIMES).keys()];

  test(`${name}: each right stroke passes, and each stroke in the other direction fails`, () => {
    assert.deepEqual(
      count(({ line }) => [line]),
      { right: all.length },
    );
    assert.deepEqual(
      count(({ line }) => [line.toReversed()]),
      { direction: all.length },
    );
  });

  test(`${name}: each later stroke of a character in the place of an earlier one fails`, (t) => {
    const tally = count(({ strokes, at }) => strokes.slice(at + 1).map((s) => s.line));
    t.diagnostic(`exact: ${JSON.stringify(tally)}`);
    assert.deepEqual(Object.keys(tally), ["order"]);
    const shifted = count(({ strokes, at }) => strokes.slice(at + 1).map((s) => byHand(s.line, hands.small)));
    t.diagnostic(`small changes: ${JSON.stringify(shifted)}`);
    assert.ok(part(shifted) < 0.03);
  });

  test(`${name}: strokes with small changes pass, and never in the other direction`, (t) => {
    const least = { small: 1, middle: 0.995, large: 0.95 };
    for (const [size, hand] of Object.entries(hands) as [keyof typeof hands, typeof hands.small][]) {
      const right = count(({ line }) => few.map(() => byHand(line, hand)));
      const turned = count(({ line }) => few.map(() => byHand(line, hand).toReversed()));
      t.diagnostic(`${size} changes: ${JSON.stringify(right)}, other direction: ${JSON.stringify(turned)}`);
      assert.ok(part(right) >= least[size], size);
      assert.equal(turned.right, undefined);
    }
  });

  test(`${name}: a whole character that is smaller or larger passes, except some small strokes`, (t) => {
    for (const size of [0.7, 0.8, 1.2]) {
      const middle = side / 2;
      const tally = count(({ line }) => [
        line.map(([x, y]) => [middle + (x - middle) * size, middle + (y - middle) * size] as Point),
      ]);
      t.diagnostic(`size ${size}: ${JSON.stringify(tally)}`);
      assert.ok(part(tally) > 0.95);
    }
  });

  test(`${name}: strokes with another shape, place or length fail`, (t) => {
    const turned = count(({ line }) => [change(line, { angle: Math.PI / 2 }), change(line, { angle: -Math.PI / 2 })]);
    t.diagnostic(`a quarter turn: ${JSON.stringify(turned)}`);
    assert.equal(turned.right, undefined);
    const moved = count(({ line }) => [
      change(line, { move: [side * 0.3, 0] }),
      change(line, { move: [0, side * -0.3] }),
    ]);
    t.diagnostic(`moved by 30 per cent of the side: ${JSON.stringify(moved)}`);
    assert.equal(moved.right, undefined);
    // Three times the length of a very short stroke is still short, and the check permits it.
    const long = count(({ line }) => [change(line, { size: 3 })]);
    t.diagnostic(`three times longer: ${JSON.stringify(long)}`);
    assert.ok(part(long) < 0.02);
    const other = count(() => few.map(() => pen.pick(all).line));
    t.diagnostic(`strokes of other characters by chance: ${JSON.stringify(other)}`);
    assert.ok(part(other) < 0.1);
  });
}

test("a tap is not a stroke", () => {
  const strokes: Stroke[] = [
    {
      d: "M0 0",
      line: [
        [10, 50],
        [90, 50],
      ],
    },
  ];
  assert.equal(checkStroke([[10, 50]], strokes, 0, 100), "tap");
  assert.equal(checkStroke([], strokes, 0, 100), "tap");
  assert.equal(
    checkStroke(
      [
        [10, 50],
        [10.5, 50.5],
        [10, 50],
      ],
      strokes,
      0,
      100,
    ),
    "tap",
  );
  assert.equal(
    checkStroke(
      [
        [10, 50],
        [10, 50],
        [90, 52],
      ],
      strokes,
      0,
      100,
    ),
    undefined,
  );
});

// The steps of the field.

const cross: Stroke[] = [
  {
    d: "M10 50H90",
    line: [
      [10, 50],
      [90, 50],
    ],
  },
  {
    d: "M50 10V90",
    line: [
      [50, 10],
      [50, 90],
    ],
  },
];
const line = (n: number) => (cross[n] as Stroke).line;
function begin() {
  const results: Written[] = [];
  return { results, writing: new Writing("+", cross, 100, (written) => results.push(written)) };
}

test("a mistake shows the start of the stroke first, and then the stroke", () => {
  const { results, writing } = begin();
  assert.deepEqual(writing.view, { phase: "write", count: 0, total: 2, hint: "none", last: "start" });
  writing.draw([[1, 1]]);
  assert.deepEqual([writing.view.last, writing.view.hint], ["tap", "none"]);
  writing.draw(line(0).toReversed());
  assert.deepEqual([writing.view.last, writing.view.hint, writing.view.count], ["direction", "start", 0]);
  writing.draw(line(1));
  assert.deepEqual([writing.view.last, writing.view.hint, writing.view.count], ["order", "stroke", 0]);
  writing.draw(line(0));
  assert.deepEqual([writing.view.last, writing.view.hint, writing.view.count], ["right", "none", 1]);
  writing.draw(line(1));
  assert.equal(writing.view.phase, "done");
  assert.deepEqual(results, [{ char: "+", strokes: 2, first: 1, shown: 0, looked: false, skipped: false }]);
  const { view } = writing;
  writing.draw(line(0));
  writing.show();
  writing.clear();
  writing.skip();
  assert.equal(writing.view, view);
  assert.equal(results.length, 1);
});

test("a learner can go on with no drawing, and `clear` does not hide a mistake", () => {
  const shown = begin();
  shown.writing.show();
  assert.deepEqual([shown.writing.view.count, shown.writing.view.last], [1, "shown"]);
  shown.writing.show();
  assert.deepEqual(shown.results, [{ char: "+", strokes: 2, first: 0, shown: 2, looked: false, skipped: false }]);
  const skipped = begin();
  skipped.writing.skip();
  assert.deepEqual(skipped.results, [{ char: "+", strokes: 2, first: 0, shown: 0, looked: false, skipped: true }]);
  const cleared = begin();
  cleared.writing.look();
  cleared.writing.draw(line(1));
  cleared.writing.clear();
  assert.deepEqual(cleared.writing.view, { phase: "write", count: 0, total: 2, hint: "none", last: "clear" });
  cleared.writing.draw(line(0));
  cleared.writing.draw(line(1));
  assert.deepEqual(cleared.results, [{ char: "+", strokes: 2, first: 1, shown: 0, looked: true, skipped: false }]);
});

test("each language has the same texts, and each text has the same values", () => {
  const shape = (group: object) =>
    Object.fromEntries(
      Object.entries(group).map(([key, text]) => [
        key,
        Array.isArray(text) ? text.length : [...text.matchAll(/\{\w+\}/g)].map(String).sort(),
      ]),
    );
  const [first, ...others] = Object.values(texts.texts).map(shape);
  assert.deepEqual(Object.keys(texts.texts), ["en", "vi", "zh"]);
  for (const other of others) assert.deepEqual(other, first);
  assert.equal(textsFor("zh-Hant").language, "zh");
  assert.equal(textsFor("fr").language, "en");
});

test("the messages say the number, the place and the way of a stroke", () => {
  const { writing } = begin();
  const say = (language = "en") => message(textsFor(language).texts, writing.view, cross, 100);
  writing.draw(line(1));
  assert.deepEqual(say(), [
    "Not yet. This stroke comes later.",
    "Stroke 1 starts here: centre left. Look at the circle.",
  ]);
  writing.draw(line(1));
  assert.equal(say()[1], "Stroke 1: from centre left to centre right. Draw along the arrow.");
  writing.show();
  assert.deepEqual(say(), ["Stroke 1 of 2: from centre left to centre right."]);
  assert.deepEqual(say("vi"), ["Nét 1 trên 2: từ ở giữa bên trái đến ở giữa bên phải."]);
  assert.deepEqual(say("zh"), ["第 1 画，共 2 画：从左边到右边。"]);
  writing.show();
  assert.deepEqual(say(), [
    "Stroke 2 of 2: from top centre to bottom centre.",
    "The character is complete. It has 2 strokes.",
  ]);
  for (const language of Object.keys(texts.texts)) {
    for (const { pack } of packs) {
      for (const [char, strokes] of pack.characters) {
        const all = new Writing(char, strokes, pack.side, () => {});
        while (all.view.phase === "write") {
          all.show();
          const said = message(textsFor(language).texts, all.view, strokes, pack.side).join(" ");
          assert.doesNotMatch(said, /[{}]|undefined/);
        }
      }
    }
  }
});

// The pack loads only for a course that has it.

test("a course with no strokes loads nothing", async () => {
  const get = async (name: string) => assert.fail(`the module asks for ${name}`);
  assert.equal(await openWriting(readIndex(encode(usualIndex)), get), undefined);
});

test("the device keeps the strokes of a course that has them", async () => {
  const { file, bytes } = packs[0] as { file: PackFile; bytes: Bytes };
  const index = { ...usualIndex, files: [...usualIndex.files, file] };
  const files = new Map<string, Bytes>([
    [file.name, bytes],
    ["vi-from-en.index.json", encode(index)],
    ...usualIndex.files.map((f: PackFile) => [f.name, read(`packs/${f.name}`)] as const),
  ]);
  const kept = new Map<string, Bytes>();
  const shelf: Shelf = {
    names: async () => [...kept.keys()],
    get: async (name) => kept.get(name),
    put: async (name, data) => void kept.set(name, data),
    remove: async (name) => void kept.delete(name),
  };
  const damaged = async (name: string) => (name === file.name ? bytes.with(500, 0) : files.get(name)) as Bytes;
  await assert.rejects(keep(shelf, "vi-from-en", ["a1-u03"], damaged), { name: "PackError", fault: "hash" });
  assert.equal(kept.has("vi-from-en.index.json"), false);
  await keep(shelf, "vi-from-en", ["a1-u03"], async (name) => files.get(name) as Bytes);
  assert.deepEqual([...kept.keys()].sort(), [...files.keys()].sort());
  assert.equal(await isKept(shelf, "vi-from-en", ["a1-u03"]), true);
  kept.delete(file.name);
  assert.equal(await isKept(shelf, "vi-from-en", ["a1-u03"]), false);
});

test("an index names the strokes with no unit", () => {
  const { file } = packs[0] as { file: PackFile };
  assert.deepEqual(withStrokes(file).files.at(-1), file);
  assert.throws(() => withStrokes({ ...file, name: file.name.replace("json", "zip") }), { fault: "format" });
});
