import assert from "node:assert/strict";
import { test } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import {
  type AnswerEvent,
  type Clock,
  type Event,
  fault,
  fold,
  type Grade,
  IndexedDbStore,
  Journal,
  LogFileError,
  level,
  line,
  MemoryStore,
  readLog,
  type Skill,
  type Store,
  union,
  writeLog,
} from "../src/progress/index.ts";
import { random } from "./random.ts";

const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 1, 9);

/** Events of three devices. Many times are equal, and some devices use a number two times. */
function log(seed: number, size: number): Event[] {
  const { below, pick, next } = random(seed);
  return Array.from({ length: size }, () => {
    const base = {
      device: pick(["a", "b", "c"]),
      n: 1 + below(size),
      at: START + below(size) * 1000,
      zone: pick([0, 420]),
    };
    if (next() < 0.1) return { ...base, kind: "unit", unit: `a1-u0${1 + below(9)}` };
    if (next() < 0.1) return { ...base, kind: "setting", name: pick(["minutes", "recall"]), value: below(30) };
    return {
      ...base,
      kind: "answer",
      item: `w${below(20)}`,
      skill: pick(["hear", "read", "say", "write"] as const),
      grade: pick(["again", "hard", "good", "easy"] as const),
      part: pick(["lesson", "review", "story"] as const),
      seconds: below(20),
    };
  });
}

test("the union does not depend on the order, on groups or on repeats", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const [a, b, c] = [log(seed, 40), log(seed + 1000, 40), log(seed + 2000, 40)];
    const all = union(a, b, c);
    assert.deepEqual(union(b, a), union(a, b), `seed ${seed}`);
    assert.deepEqual(union(union(a, b), c), union(a, union(b, c)), `seed ${seed}`);
    assert.deepEqual(union(all, all, a), all, `seed ${seed}`);
    assert.equal(all.length, new Set([...a, ...b, ...c].map(line)).size, "no event is lost");
  }
});

test("two devices have the same state for each order of arrival", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const events = log(seed, 120);
    const { shuffle, below } = random(seed);
    const cut = below(events.length);
    const phone = fold(union(events.slice(0, cut), shuffle(events)));
    const desktop = fold([...shuffle(events), ...events.slice(cut)]);
    assert.deepEqual(phone, desktop, `seed ${seed}`);
    // The order of the maps is equal too, so a list on the screen has the same order.
    assert.deepEqual([...phone.items.keys()], [...desktop.items.keys()], `seed ${seed}`);
  }
});

test("the order of the fields does not make a new event", () => {
  const event = log(1, 1)[0] as Event;
  const turned = Object.fromEntries(Object.entries(event).reverse()) as unknown as Event;
  assert.equal(union([event], [turned]).length, 1);
});

test("an event of a kind that is not known stays in the log and does not change the state", () => {
  const events = log(3, 50);
  const later = { device: "d", n: 1, at: START, zone: 0, kind: "drawing", strokes: 7 } as unknown as Event;
  assert.equal(fault(later), "");
  assert.equal(union(events, [later]).length, union(events).length + 1);
  assert.deepEqual(fold([...events, later]), fold(events));
});

test("a value that is not an event has a reason", () => {
  const good = {
    device: "a",
    n: 1,
    at: 5,
    zone: 0,
    kind: "answer",
    item: "w",
    skill: "read",
    grade: "good",
    part: "review",
    seconds: 3,
  };
  assert.equal(fault(good), "");
  const wrong: [object, string][] = [
    [{ device: "" }, "device"],
    [{ n: 0 }, "n"],
    [{ at: -1 }, "at"],
    [{ at: Number.NaN }, "at"],
    [{ zone: 5000 }, "zone"],
    [{ kind: 7 }, "kind"],
    [{ item: undefined }, "item"],
    [{ skill: "smell" }, "skill"],
    [{ grade: 3 }, "grade"],
    [{ part: "game" }, "part"],
    [{ seconds: -1 }, "seconds"],
    [{ seconds: "3" }, "seconds"],
    [{ more: { deep: 1 } }, "more"],
  ];
  for (const [change, reason] of wrong) assert.equal(fault({ ...good, ...change }), reason);
  assert.equal(fault(null), "not an object");
  assert.equal(fault([]), "not an object");
});

const answers = (skill: Skill, ...list: [day: number, grade: Grade][]) =>
  list.map(
    ([day, grade], i): AnswerEvent => ({
      device: skill,
      n: i + 1,
      at: START + day * DAY,
      zone: 0,
      kind: "answer",
      item: "w",
      skill,
      grade,
      part: "review",
      seconds: 5,
    }),
  );

test("the level of an item follows the right answers and the gaps", () => {
  const of = (...events: Event[][]) => level(fold(events.flat()).items.get("w"));
  assert.equal(of(), "new");
  assert.equal(of(answers("read", [0, "again"])), "met");
  assert.equal(of(answers("read", [0, "good"], [0, "good"], [0, "good"])), "met");
  assert.equal(of(answers("read", [0, "good"], [0, "good"], [1, "hard"])), "practised");
  assert.equal(
    of(answers("read", [0, "good"], [9, "good"], [90, "good"])),
    "practised",
    "it needs a skill that produces",
  );
  const say = answers("say", [0, "good"], [7, "good"]);
  assert.equal(of(answers("read", [0, "good"], [6, "good"]), say), "practised");
  assert.equal(of(answers("read", [0, "good"], [7, "again"]), say), "practised");
  assert.equal(of(answers("read", [0, "good"], [7, "good"]), say), "known");
  assert.equal(of(answers("read", [0, "good"], [60, "good"]), say), "solid");
});

test("the day is the day of the learner and not the day in UTC", () => {
  const late = answers("read", [0, "good"]).map((e) => ({ ...e, at: Date.UTC(2027, 0, 1, 18) }));
  const east = late.map((e) => ({ ...e, zone: 420 }));
  assert.deepEqual([...fold(late).days.keys()], [Date.UTC(2027, 0, 1) / DAY]);
  assert.deepEqual([...fold(east).days.keys()], [Date.UTC(2027, 0, 2) / DAY]);
});

const clock = (at: number): Clock & { at: number } => ({
  at,
  now() {
    return this.at++;
  },
  zone: () => 420,
});
const draft = (item: string) =>
  ({ kind: "answer", item, skill: "read", grade: "good", part: "lesson", seconds: 4 }) as const;

const stores: Record<string, () => () => Store> = {
  MemoryStore: () => {
    const store = new MemoryStore();
    return () => store;
  },
  IndexedDbStore: () => {
    const factory = new IDBFactory();
    return () => new IndexedDbStore("test", factory);
  },
};
for (const [name, make] of Object.entries(stores)) {
  test(`${name}: the journal is the same after a new start`, async () => {
    const open = make();
    const first = await Journal.open(open(), clock(START));
    // Three answers that do not wait for each other.
    await Promise.all([first.record(draft("w1")), first.record(draft("w2")), first.record(draft("w3"))]);
    const second = await Journal.open(open(), clock(START + DAY));
    assert.equal(second.device, first.device);
    assert.deepEqual(second.events, first.events);
    assert.deepEqual(
      second.events.map((e) => e.n),
      [1, 2, 3],
    );
    assert.equal((await second.record(draft("w4"))).n, 4);
  });

  test(`${name}: events that belong together stay together`, async () => {
    const open = make();
    const journal = await Journal.open(open(), clock(START));
    // The second write does not wait for the first one.
    await Promise.all([journal.recordAll(["w1", "w2", "w3"].map(draft)), journal.record(draft("w4"))]);
    assert.deepEqual(await journal.recordAll([]), []);
    const { events } = await open().load();
    assert.deepEqual(
      events.map((e) => [e.n, e.kind === "answer" && e.item]),
      [
        [1, "w1"],
        [2, "w2"],
        [3, "w3"],
        [4, "w4"],
      ],
    );
    assert.deepEqual(events, journal.events);
  });

  test(`${name}: two devices exchange their events and have the same state`, async () => {
    const [phone, desktop] = await Promise.all([
      Journal.open(make()(), clock(START + 10)),
      Journal.open(make()(), clock(START)),
    ]);
    assert.notEqual(phone.device, desktop.device);
    for (const item of ["w1", "w2"]) await phone.record(draft(item));
    for (const item of ["w2", "w3", "w4"]) await desktop.record(draft(item));
    assert.equal(await phone.merge(desktop.events), 3);
    assert.equal(await phone.merge(desktop.events), 0, "a second time changes nothing");
    assert.equal(await desktop.merge(phone.events), 2);
    assert.deepEqual(phone.events, desktop.events);
    assert.deepEqual(fold(phone.events), fold(desktop.events));
  });
}

test("IndexedDbStore: two tabs get one id, and no event is lost", async () => {
  const factory = new IDBFactory();
  const tab = () => Journal.open(new IndexedDbStore("test", factory), clock(START));
  const [one, two] = await Promise.all([tab(), tab()]);
  assert.equal(one.device, two.device);
  // Both tabs give the number 1 at the same time.
  await Promise.all([one.record(draft("w1")), two.record(draft("w2"))]);
  assert.equal((await tab()).events.length, 2);
});

test("a wrong value in a merge stops all events", async () => {
  const journal = await Journal.open(new MemoryStore(), clock(START));
  const good = log(1, 1);
  await assert.rejects(journal.merge([...good, { kind: "answer" }]), /event 2 is not correct: device/);
  assert.equal(journal.events.length, 0);
});

test("a store that fails does not change the journal", async () => {
  const broken: Store = {
    load: async () => ({ device: "a", events: [] }),
    append: () => Promise.reject(new Error("the disk is full")),
  };
  const journal = await Journal.open(broken, clock(START));
  await assert.rejects(journal.record(draft("w1")), /the disk is full/);
  assert.equal(journal.events.length, 0);
});

test("a file moves a log from a phone to a laptop, and the same file two times changes nothing", async () => {
  const phone = await Journal.open(new IndexedDbStore("phone", new IDBFactory()), clock(START));
  await phone.merge(log(1, 300));
  await phone.record({ ...draft("w1"), item: 'xin "chào"\n\u2028 你好' });
  const file = writeLog(phone.events);

  const factory = new IDBFactory();
  const laptop = await Journal.open(new IndexedDbStore("laptop", factory), clock(START));
  await laptop.record(draft("w2"));
  assert.equal(await laptop.merge(readLog(file)), phone.events.length);
  assert.deepEqual(laptop.events, union(phone.events, laptop.events));
  assert.equal(laptop.events.length, phone.events.length + 1);

  const before = structuredClone(laptop.events);
  assert.equal(await laptop.merge(readLog(file)), 0);
  assert.deepEqual(laptop.events, before);
  const again = await Journal.open(new IndexedDbStore("laptop", factory), clock(START));
  assert.deepEqual(again.events, before);

  await phone.merge(readLog(writeLog(laptop.events)));
  assert.deepEqual(fold(phone.events), fold(laptop.events));
  assert.equal(writeLog(phone.events), writeLog(laptop.events), "equal logs give equal files");
});

test("a file keeps an event of a newer app, and an empty log is a correct file", () => {
  const event = { ...log(1, 1)[0], kind: "song", title: "x" } as unknown as Event;
  assert.deepEqual(readLog(writeLog([event])), [event]);
  assert.deepEqual(readLog(writeLog([])), []);
});

test("other line ends, a mark at the start and empty lines do not change a file", () => {
  const events = union(log(2, 20));
  assert.deepEqual(readLog(`\ufeff${writeLog(events).replaceAll("\n", "\r\n")}\r\n`), events);
});

test("a file that is wrong gives its reason and no event", () => {
  const file = writeLog(log(3, 20));
  const lines = file.trimEnd().split("\n");
  const code = (text: string) => {
    try {
      readLog(text);
    } catch (error) {
      if (error instanceof LogFileError) return error.code;
      throw error;
    }
    return "good";
  };
  assert.equal(code(file), "good");
  for (const text of ["", "hello", "null", "[]", "{}", lines[1] as string, '{"format":"language3-progress"}']) {
    assert.equal(code(text), "format", text);
  }
  assert.equal(code(file.replace('"schema":1', '"schema":2')), "newer");
  assert.equal(code(lines.slice(0, -1).join("\n")), "cut");
  assert.equal(code(file.slice(0, -10)), "event", "the last line is cut");
  assert.equal(code([lines[0], "{}", ...lines.slice(2)].join("\n")), "event");
});

test("a file with ten years of events works", (t) => {
  const events = Array.from(
    { length: 255_500 },
    (_, i): Event => ({
      ...(draft(`vi.w.word-${i % 5000}`) as AnswerEvent),
      device: "a",
      n: i + 1,
      at: START + i * 1000,
      zone: 420,
    }),
  );
  const start = performance.now();
  const file = writeLog(events);
  assert.equal(readLog(file).length, events.length);
  t.diagnostic(`${(file.length / 1e6).toFixed(1)} MB, ${((performance.now() - start) / 1000).toFixed(2)} s`);
});
