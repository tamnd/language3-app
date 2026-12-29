// The day of a learner: the plan in minutes, the next unit, and the exercises of a review.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { type Made, make } from "../src/exercises/index.ts";
import {
  type Now,
  type Place,
  type PlayedCourse,
  Player,
  path,
  Reviews,
  readPlace,
  SESSION,
  today,
} from "../src/player/index.ts";
import { wordsOf } from "../src/player/path.ts";
import { type Event, fold, Journal, MemoryStore } from "../src/progress/index.ts";
import { plan } from "../src/review/index.ts";

const UNIT = "a1-u03";
const DAY = 86_400_000;
const HOUR = 3_600_000;
const ZONE = 420;
/** A morning of the learner. */
const START = 1767225600000 + HOUR;
const folder = new URL("courses/", import.meta.url);
const read = (name: string): PlayedCourse => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const names = readdirSync(folder).filter((f) => f.endsWith(".json"));
const small = read("vi-from-zh.json");

/** A course with more units. Each one is a copy of the first one, and its words and sentences have other ids. */
function longer(course: PlayedCourse, count: number): PlayedCourse {
  const text = JSON.stringify(course.units[0]);
  const units = Array.from({ length: count }, (_, i) => {
    if (!i) return JSON.parse(text);
    const unit = JSON.parse(text.replace(/"([a-z]+\.[a-z]\.)/g, `"$1x${i}-`));
    return { ...unit, unit: `a1-u${String(3 + i).padStart(2, "0")}` };
  });
  return { ...course, units };
}

class Learner {
  time = START;
  readonly places = new Map<string, string>();
  readonly course: PlayedCourse;
  journal!: Journal;
  constructor(course: PlayedCourse) {
    this.course = course;
  }
  async start() {
    this.journal = await Journal.open(new MemoryStore("test"), { now: () => this.time, zone: () => ZONE });
    return this;
  }
  today(more: Partial<Now> = {}) {
    const placeOf = (unit: string) => readPlace(this.places.get(unit) ?? null);
    return today(this.course, this.journal.events, { now: this.time, zone: ZONE, placeOf, ...more });
  }
  player(unit: string | Made[]) {
    const id = String(unit);
    const keeper = {
      get: () => (typeof unit === "string" ? (this.places.get(id) ?? null) : null),
      set: (text: string) => typeof unit === "string" && this.places.set(id, text),
    };
    const { course, journal } = this;
    return new Player({ course, unit, journal, keeper, now: () => this.time, seed: () => "seed" });
  }
  /** Do some exercises, or all of them. Each one takes some seconds. `knows` says if the learner knows the answer. */
  async learn(unit: string | Made[], { most = 1000, knows = (_: Made): boolean => true, seconds = 5 } = {}) {
    const player = this.player(unit);
    const seen: Made[] = [];
    while (player.view.kind !== "end" && seen.length < most) {
      if (player.view.kind === "rest") {
        await player.next();
        continue;
      }
      assert.ok(player.view.kind === "step");
      const { exercise: e } = player.view;
      seen.push(e);
      assert.ok(seen.length < 1000 && seen.filter((x) => x.id === e.id).length < 9, `${e.id} comes again and again`);
      this.time += seconds * 1000;
      if (e.type === "show") await player.next();
      else if (e.needs.includes("speak")) await player.speak(knows(e));
      else {
        if (!knows(e) && e.tries) await player.show();
        else if ("options" in e) await player.pick(e.answer);
        else if (e.type === "match") await player.join(e.answer);
        else if ("lines" in e) await player.write(e.lines.find((l) => l.kind === "right")?.answers[0] as string);
        await player.next();
      }
    }
    return { player, seen };
  }
  async set(name: string, value: number) {
    await this.journal.record({ kind: "setting", name, value });
  }
}
const learner = (course = small) => new Learner(course).start();

test("a new learner has a lesson and no review", async () => {
  const one = await learner(longer(small, 2));
  const { units, week, exercises, ...day } = one.today();
  assert.deepEqual(day, {
    minutes: 15,
    done: 0,
    review: 0,
    lesson: 15,
    next: { kind: "lesson", unit: UNIT },
    no: undefined,
  });
  assert.deepEqual([...units.values()], ["new", "new"]);
  assert.deepEqual(exercises, []);
  assert.equal(week.length, 7);
  assert.ok(week.every(({ learned }) => !learned));
  assert.equal(week[6]?.day, Math.floor((START + ZONE * 60_000) / DAY));
});

test("the minutes of the learner make the day", async () => {
  const one = await learner();
  await one.set("minutes", 30);
  assert.equal(one.today().minutes, 30);
  await one.learn(UNIT, { most: 60, seconds: 10 });
  const { done, lesson, review } = one.today();
  assert.ok(done >= 5 && done <= 10, `${done} minutes`);
  assert.equal(lesson, 30 - done - review);
});

test("a learner who stops in a lesson goes on with it on this day, and has the reviews first on the next day", async () => {
  const one = await learner(longer(small, 2));
  one.player(UNIT);
  assert.equal(one.today().units.get(UNIT), "new", "to open a unit is not a start");
  await one.learn(UNIT, { most: 30, knows: (e) => e.type !== "tiles" && e.type !== "match" });
  let day = one.today();
  assert.equal(day.units.get(UNIT), "begun");
  assert.ok(day.review > 0, "the words that the learner did not know come back today");
  assert.deepEqual(day.next, { kind: "lesson", unit: UNIT });
  one.time += DAY;
  day = one.today();
  assert.deepEqual(day.next, { kind: "review" });
  assert.deepEqual(day.week.map(({ learned }) => learned).slice(-2), [true, false]);
});

test("the next unit is the one that the learner began, or the one after the last one that is done", async () => {
  const one = await learner(longer(small, 5));
  const next = () => {
    const { next } = one.today();
    return next?.kind === "lesson" ? next.unit : next?.kind;
  };
  const done = (unit: string) => one.journal.record({ kind: "unit", unit: `vi-${unit}` });
  await done("a1-u05");
  one.time += 1000;
  assert.equal(next(), "a1-u06", "the learner jumped over two units");
  await done("a1-u07");
  one.time += 1000;
  assert.equal(next(), "a1-u03", "after the last unit, the first one that is open");
  await one.learn("a1-u04", { most: 5 });
  assert.equal(next(), "a1-u04");
  for (const unit of ["a1-u03", "a1-u04", "a1-u06"]) await done(unit);
  const { no, units } = one.today();
  assert.equal(no, "end");
  assert.ok([...units.values()].every((state) => state === "done"));
  // The unit of another language is another unit.
  const other = await learner();
  await other.journal.record({ kind: "unit", unit: `zh-${UNIT}` });
  assert.equal(other.today().units.get(UNIT), "new");
});

test("after a pause there is a short review and no lesson", async () => {
  const one = await learner(longer(small, 2));
  await one.learn(UNIT);
  one.time += 30 * DAY;
  const day = one.today();
  assert.deepEqual([day.next, day.no, day.lesson], [{ kind: "review" }, "back", 0]);
  await one.learn(day.exercises);
  const after = one.today();
  assert.equal(after.no, "back");
});

for (const name of names) {
  const course = read(name);
  test(`${name}: the reviews of the next days have exercises that renew them`, async (t) => {
    const one = await learner(course);
    await one.learn(UNIT);
    const count = { days: 0, reviews: 0, exercises: 0, none: 0 };
    for (let n = 0; n < 12; n++) {
      one.time = START + (n + 1) * 2 * DAY;
      const options = { now: one.time, zone: ZONE };
      const all = plan(fold(one.journal.events), options).reviews;
      const day = one.today();
      const reviews = new Reviews(course, { state: fold(one.journal.events), seed: "x" });
      // The course has no exercise to read a sound, so this counts only the words.
      const words = all.filter((r) => r.item.includes(".w."));
      count.none += words.filter((r) => !reviews.can(r.item, r.skill)).length;
      count.reviews += words.length;
      count.days += Number(day.exercises.length > 0);
      count.exercises += day.exercises.length;
      assert.equal(day.exercises.length > 0, day.review > 0);
      assert.equal(new Set(day.exercises).size, day.exercises.length);
      const before = one.journal.events.length;
      const { player } = await one.learn(day.exercises);
      assert.equal(player.view.kind, "end");
      const events = one.journal.events.slice(before);
      assert.ok(events.every((e) => e.kind === "answer" && e.part === "review" && e.model === "fsrs-7"));
      const got = new Set(events.map((e) => e.kind === "answer" && `${e.skill} ${e.item}`));
      const wanted = all.filter((r) => reviews.can(r.item, r.skill)).slice(0, SESSION);
      if (all.length < SESSION)
        for (const r of wanted) assert.ok(got.has(`${r.skill} ${r.item}`), `${r.skill} ${r.item}`);
    }
    t.diagnostic(JSON.stringify(count));
    assert.ok(count.days > 0);
    assert.equal(count.none, 0);
  });

  test(`${name}: a review has no word that the learner did not meet`, async () => {
    const { exercises } = make(course, UNIT, "seed");
    const parts = path(course, UNIT, exercises);
    const one = await learner(course);
    await one.learn(UNIT, { most: (parts[0] as string[]).length + 3 });
    one.time += 3 * DAY;
    const { exercises: review } = one.today();
    const met = fold(one.journal.events).items;
    for (const [e, words] of wordsOf(course, UNIT, [...exercises.filter((e) => e.type === "show"), ...review])) {
      if (e.type === "show") continue;
      for (const id of [...words, ...e.items]) assert.ok(met.has(id), `${e.id} has ${id}`);
    }
  });
}

test("a review with no sound on the device has no exercise with sound", async () => {
  const one = await learner();
  await one.learn(UNIT);
  one.time += 12 * DAY;
  assert.ok(one.today().exercises.some((e) => e.needs.includes("listen")));
  assert.ok(one.today({ has: () => false }).exercises.every((e) => !e.needs.includes("listen")));
});

test("a session has a limit, and a second one takes the rest", async (t) => {
  const one = await learner(longer(small, 4));
  await one.set("minutes", 60);
  for (const { unit } of one.course.units) await one.learn(unit, { seconds: 20 });
  one.time += 6 * DAY;
  const first = one.today();
  assert.ok(first.exercises.length > 0 && first.exercises.length <= SESSION);
  // The plan does not change before the learner answers.
  assert.deepEqual(one.today().exercises, first.exercises);
  await one.learn(first.exercises, { seconds: 20 });
  const second = one.today();
  t.diagnostic(
    `${first.review} and ${second.review} minutes, ${first.exercises.length} and ${second.exercises.length} exercises`,
  );
  assert.ok(second.review < first.review);
});

test("the plan of a long course is fast", async (t) => {
  const one = await learner(longer(small, 100));
  // One unit is a set of real answers. The other units get the same answers with their own ids.
  await one.learn(UNIT);
  const events: Event[] = [...one.journal.events];
  let n = events.length;
  for (let i = 1; i < 100; i++) {
    for (const e of one.journal.events) {
      if (e.kind === "answer")
        events.push({ ...e, n: ++n, at: e.at + i * DAY, item: e.item.replace(/^(\w+\.\w\.)/, `$1x${i}-`) });
      if (e.kind === "unit")
        events.push({
          ...e,
          n: ++n,
          at: e.at + i * DAY,
          unit: one.course.units[i]?.unit ? `vi-${one.course.units[i]?.unit}` : "",
        });
    }
  }
  const placeOf = (): Place | undefined => undefined;
  const start = process.cpuUsage();
  const day = today(one.course, events, { now: one.time + 100 * DAY, zone: ZONE, placeOf });
  const { user, system } = process.cpuUsage(start);
  t.diagnostic(
    `${events.length} events, 100 units: ${Math.round((user + system) / 1000)} ms, ${day.exercises.length} exercises`,
  );
  assert.ok((user + system) / 1000 < 5000);
});
