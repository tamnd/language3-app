import assert from "node:assert/strict";
import { test } from "node:test";
import { type AnswerEvent, dayOf, type Event, fold, type Grade, type Skill, union } from "../src/progress/index.ts";
import { fsrs7, grade, plan, type Scheduler } from "../src/review/index.ts";
import { random } from "./random.ts";

const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 1, 9);
const at = (day: number, seconds = 0) => ({ now: START + day * DAY + seconds * 1000, zone: 0 });
const minute = (at: number) => at / 60_000;

let n = 0;
const answer = (item: string, skill: Skill, day: number, grade: Grade = "good", more: Partial<AnswerEvent> = {}) =>
  ({
    device: "a",
    n: ++n,
    at: START + day * DAY,
    zone: 0,
    kind: "answer",
    item,
    skill,
    grade,
    part: "review",
    seconds: 5,
    ...more,
  }) as const;
const setting = (name: string, value: number | boolean): Event => ({
  device: "a",
  n: ++n,
  at: START,
  zone: 0,
  kind: "setting",
  name,
  value,
});
const skills = (events: Event[], day: number, item = "w") =>
  plan(fold(events), at(day))
    .reviews.filter((r) => r.item === item)
    .map((r) => r.skill)
    .sort();

test("the grade comes from all attempts", () => {
  assert.equal(grade(["right"]), "good");
  assert.equal(grade(["right-with-note"]), "good");
  assert.equal(grade(["right"], { easy: true }), "easy");
  assert.equal(grade(["right"], { hint: true }), "hard");
  assert.equal(grade(["right"], { hint: true, easy: true }), "hard");
  assert.equal(grade(["almost"]), "hard");
  assert.equal(grade(["wrong", "right"]), "hard");
  assert.equal(grade(["wrong", "wrong"]), "again");
  assert.equal(grade(["wrong", "wrong", "right"]), "again");
  assert.equal(grade(["wrong"]), "again");
});

test("FSRS-7: the recall is the target at the due time, and it falls with time", () => {
  const { below, pick } = random(7);
  const model = fsrs7();
  for (let i = 0; i < 300; i++) {
    let time = START;
    const answers = Array.from({ length: 1 + below(8) }, () => {
      time += below(20 * DAY);
      return { at: time, grade: pick(["again", "hard", "good", "easy"] as const) };
    });
    const target = pick([0.8, 0.88, 0.93]);
    const memory = model.replay(answers, target);
    assert.ok(memory.due >= time);
    if (memory.due - time > DAY / 24 && memory.due - time < 30_000 * DAY) {
      assert.ok(Math.abs(memory.recall(memory.due) - target) < 0.001, `${memory.recall(memory.due)} is not ${target}`);
    }
    for (let day = 1; day < 100; day++) {
      assert.ok(memory.recall(time + day * DAY) <= memory.recall(time + (day - 1) * DAY));
    }
    const then = (grade: Grade) => model.replay([...answers, { at: time + DAY, grade }], target).due;
    assert.ok(then("again") <= then("hard") && then("hard") <= then("good") && then("good") <= then("easy"));
  }
});

test("each skill of an item has its own memory, and the skills open one after the other", () => {
  const met = [answer("w", "read", 0, "again")];
  assert.deepEqual(skills(met, 1), ["hear", "read"]);
  const twice = [answer("w", "read", 0), answer("w", "hear", 0)];
  assert.deepEqual(skills(twice, 0), [], "a skill that opens today waits until tomorrow");
  assert.deepEqual(skills(twice, 1), ["say"]);
  const three = [...twice, answer("w", "say", 1)];
  assert.deepEqual(skills(three, 2), [], "writing is only for a learner who wants it");
  assert.deepEqual(skills([...three, setting("write", true)], 2), ["write"]);
  // A pattern has only exercises to write, so it comes back without the setting, also after one wrong answer.
  const pattern = fold([answer("p", "write", 0, "again")]);
  assert.deepEqual(
    plan(pattern, at(1)).reviews.map((r) => r.skill),
    ["write"],
  );
  // The learner reads the item well and does not hear it well.
  const apart = [answer("w", "read", 0, "easy"), answer("w", "hear", 0, "again")];
  const { reviews } = plan(fold(apart), at(1));
  assert.deepEqual(
    reviews.map((r) => r.skill),
    ["hear"],
  );
});

test("the most fragile review comes first, and the target of the learner counts", () => {
  const events = [answer("a", "read", 0), answer("b", "read", 0, "hard"), answer("c", "read", 0, "again")];
  const only = (_: string, skill: Skill) => skill === "read";
  const at6 = (list: Event[]) => plan(fold(list), { ...at(6), can: only }).reviews.map((r) => r.item);
  assert.deepEqual(at6(events), ["c", "b"]);
  assert.deepEqual(at6([...events, setting("recall", 0.93)]), ["c", "b", "a"]);
  const outside = plan(fold([...events, setting("recall", 5), setting("minutes", -3)]), at(3));
  assert.equal(outside.minutes, 1, "a wrong setting does not stop the plan");
});

test("the day ends at midnight of the learner", () => {
  // A review that is due at 17:01 UTC is due on the next day in a zone that is 7 hours ahead.
  const events = [answer("w", "read", 0, "hard")];
  const { due } = fsrs7().replay([{ at: START, grade: "hard" }], 0.88);
  const midnight = Math.floor(due / DAY) * DAY;
  const zone = Math.ceil(minute(midnight + DAY - due)) + 1;
  const can = (_: string, skill: Skill) => skill === "read";
  assert.equal(plan(fold(events), { now: midnight, zone: 0, can }).reviews.length, 1);
  assert.equal(plan(fold(events), { now: midnight, zone, can }).reviews.length, 0);
});

test("the review takes at most 60 per cent of the day, for each number of minutes", () => {
  const { below, pick, next } = random(11);
  for (let i = 0; i < 40; i++) {
    const minutes = 1 + below(40);
    const events: Event[] = [setting("minutes", minutes)];
    for (let k = 0; k < 400; k++) {
      const more = { seconds: 2 + next() * 20, part: pick(["review", "lesson"] as const) };
      events.push(answer(`w${below(150)}`, pick(["hear", "read", "say"]), below(20), "hard", more));
    }
    const state = fold(events);
    for (const day of [19, 20]) {
      const today = plan(state, at(day));
      const used = state.days.get(dayOf(at(day).now, 0))?.review ?? 0;
      assert.ok(today.seconds <= Math.max(0, minutes * 36 - used), `${today.seconds} seconds of ${minutes} minutes`);
      assert.equal(today.seconds === 0, today.reviews.length === 0);
    }
  }
});

test("after a pause there are ten reviews, and the rest comes in two weeks", () => {
  const events: Event[] = [setting("minutes", 60)];
  for (let i = 0; i < 200; i++) {
    events.push(answer(`w${i}`, "read", 0, i % 2 ? "hard" : "again"), answer(`w${i}`, "hear", 0, "easy"));
  }
  const can = (_: string, skill: Skill) => skill === "read";
  // A small model: the first review is after five days, and a second one is not in this test.
  const scheduler: Scheduler = {
    name: "test",
    replay: (answers) => ({
      due: START + (answers.length === 1 ? 5 : 1000) * DAY,
      recall: () => (answers[0]?.grade === "hard" ? 0.6 : 0.2),
    }),
  };
  const options = { can, scheduler };
  assert.equal(plan(fold(events), { ...at(6), ...options }).back, false);
  const counts: number[] = [];
  for (let day = 20; day <= 35; day++) {
    const today = plan(fold(events), { ...at(day), ...options });
    assert.equal(today.back, day === 20);
    assert.equal(today.lesson, day !== 20);
    if (today.back) assert.ok(today.reviews.every((r) => r.recall === 0.6));
    counts.push(today.reviews.length);
    for (const [i, { item, skill }] of today.reviews.entries()) {
      events.push(answer(item, skill, day, "easy", { at: START + day * DAY + i * 1000 }));
      // The limit is for the whole day, so the number goes down after each answer.
      if (i === 4)
        assert.ok(plan(fold(events), { ...at(day, 5), ...options }).reviews.length <= today.reviews.length - 5);
    }
  }
  assert.equal(counts[0], 10);
  assert.ok(Math.max(...counts) <= 14, `${counts}`);
  assert.equal(
    counts.reduce((sum, count) => sum + count, 0),
    200,
  );
  assert.equal(counts.at(-1), 0);
});

test("there is no new lesson when the learner forgets more than a quarter", () => {
  const week = (wrong: number, all: number) =>
    fold(Array.from({ length: all }, (_, i) => answer(`w${i}`, "read", i % 7, i < wrong ? "again" : "good")));
  assert.equal(plan(week(5, 20), at(6)).lesson, true);
  assert.equal(plan(week(6, 20), at(6)).lesson, false);
  assert.equal(plan(week(6, 19), at(6)).lesson, true, "a few answers say nothing");
  assert.equal(plan(week(6, 20), at(12)).lesson, true, "only the last week counts");
});

/** A learner who opens the app each day, answers the reviews and then does a lesson of eight new items. */
function live(days: number, recall: number, seed: number) {
  const { next } = random(seed);
  const events: Event[] = [];
  const out = { most: 0, real: 0, lessons: 0, events };
  for (let day = 0; day < days; day++) {
    let time = START + day * DAY;
    const give = (item: string, skill: Skill, part: "lesson" | "review") => {
      const seconds = 4 + next() * 8;
      time += seconds * 1000;
      events.push(
        answer(item, skill, day, next() < recall ? "good" : "again", { at: Math.round(time), seconds, part }),
      );
      return seconds;
    };
    let real = 0;
    let lesson = false;
    // The app plans again after each 30 answers.
    for (let round = 0; round < 4; round++) {
      const today = plan(fold(events), { now: time, zone: 0 });
      if (round === 0) ({ lesson } = today);
      if (!today.reviews.length) break;
      out.most = Math.max(out.most, real + today.seconds);
      for (const { item, skill } of today.reviews.slice(0, 30)) real += give(item, skill, "review");
    }
    out.real = Math.max(out.real, real);
    if (!lesson) continue;
    out.lessons += 1;
    for (let i = 0; i < 8; i++) for (const skill of ["read", "hear"] as const) give(`d${day}-${i}`, skill, "lesson");
  }
  return out;
}

test("a learner with 15 minutes and a recall of 0.8 never has a plan with more than 9 minutes of review", (t) => {
  for (const [recall, days, seed] of [
    [0.8, 180, 1],
    [0.6, 60, 2],
  ] as const) {
    const { most, real, lessons, events } = live(days, recall, seed);
    t.diagnostic(
      `recall ${recall}, ${days} days: ${lessons} lessons, ${events.length} answers, most ${minute(most * 1000).toFixed(2)} minutes in a plan, ${minute(real * 1000).toFixed(2)} in fact`,
    );
    assert.ok(most <= 540 + 1e-6, `${most} seconds`);
    if (recall === 0.8) assert.ok(lessons > days / 2, `${lessons} lessons`);
    else assert.ok(lessons < days / 2, `${lessons} lessons`);
  }
});

test("a year of events is planned in less than one second", (t) => {
  const { below, pick, shuffle, next } = random(5);
  const events: Event[] = [];
  for (let day = 0; day < 365; day++) {
    for (let i = 0; i < 70; i++) {
      const more = { at: START + day * DAY + i * 9000, seconds: 3 + next() * 12, device: pick(["phone", "desktop"]) };
      const skill = pick(["hear", "read", "say", "write"] as const);
      const result = pick(["again", "good", "good", "good", "hard", "easy"] as const);
      events.push(answer(`w${below(8 * (day + 1))}`, skill, day, result, more));
    }
  }
  const [phone, desktop] = [shuffle(events.slice(0, 18_000)), shuffle(events.slice(9_000))];
  const [cpu, wall] = [process.cpuUsage(), performance.now()];
  const today = plan(fold(union(phone, desktop)), at(365));
  const used = process.cpuUsage(cpu);
  const seconds = (used.user + used.system) / 1e6;
  t.diagnostic(
    `${events.length} events: ${seconds.toFixed(3)} s of processor time, ${((performance.now() - wall) / 1000).toFixed(3)} s in all`,
  );
  assert.ok(today.reviews.length > 0);
  // The time of the processor does not depend on the other programs of the computer.
  assert.ok(seconds < 1, `${seconds} s`);
  assert.deepEqual(plan(fold(shuffle(events)), at(365)), today, "each device makes the same plan");
});
