import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { prepare } from "../src/check.ts";
import { type Made, make, TYPES, type Type } from "../src/exercises/index.ts";
import {
  clipAfter,
  clipsBefore,
  type Keeper,
  type Piece,
  type PlayedCourse,
  Player,
  path,
  type StepView,
  type View,
} from "../src/player/index.ts";
import { whole } from "../src/player/path.ts";
import { type Clock, Journal, MemoryStore } from "../src/progress/index.ts";
import { message, use } from "../src/ui/words.ts";

const UNIT = "a1-u03";
const folder = new URL("courses/", import.meta.url);
const names = readdirSync(folder).filter((f) => f.endsWith(".json"));
const read = (name: string): PlayedCourse => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const courses = names.map((name) => [name.replace(".json", ""), read(name)] as const);
const full = read("vi-from-zh.json");
use(JSON.parse(readFileSync(new URL("../src/ui/texts/en.json", import.meta.url), "utf8")));

const clock: Clock = { now: () => 1767225600000, zone: () => 420 };
class Memory implements Keeper {
  text: string | null = null;
  get = () => this.text;
  set = (text: string) => {
    this.text = text;
  };
}
interface Options {
  course?: PlayedCourse;
  /** The ids of the exercises of the first part. Without it, the whole unit. */
  only?: (e: Made) => boolean;
  keeper?: Memory;
}
async function open({ course = full, only, keeper = new Memory() }: Options = {}) {
  let now = 0;
  const journal = await Journal.open(new MemoryStore("test"), clock);
  if (only) {
    const parts = [
      make(course, UNIT, "seed")
        .exercises.filter(only)
        .map((e) => e.id),
    ];
    const lists = { tried: [], cannot: [], waiting: [], silent: [], back: {}, report: {} };
    keeper.text = JSON.stringify({ schema: 1, seed: "seed", stage: "go", parts, part: 0, done: 0, ...lists });
  }
  const again = () => new Player({ course, unit: UNIT, journal, keeper, now: () => now, seed: () => "seed" });
  return { journal, keeper, player: again(), again, wait: (seconds: number) => (now += seconds * 1000) };
}

function step(player: Player): StepView {
  assert.equal(player.view.kind, "step");
  return player.view as StepView;
}
const show = (pieces: Piece[]) => pieces.map(({ text, marked }) => (marked ? `<${text}>` : text)).join("");
const isType =
  (...types: Type[]) =>
  (e: Made) =>
    types.includes(e.type);
const rightText = (e: Made) => ("lines" in e ? (e.lines.find((l) => l.kind === "right")?.answers[0] as string) : "");

/** Do the open exercise right, and go on. */
async function right(player: Player): Promise<void> {
  const { exercise: e } = step(player);
  if (e.type === "show") return player.next();
  if (e.needs.includes("speak")) return player.speak(true);
  if ("options" in e) await player.pick(e.answer);
  else if (e.type === "match") await player.join(e.answer);
  else await player.write(rightText(e));
  assert.equal(step(player).phase, "done", e.id);
  return player.next();
}
/** Use the player until another kind of view comes. */
async function until(player: Player, kind: View["kind"], each = right): Promise<string[]> {
  const ids: string[] = [];
  while (player.view.kind !== kind) {
    if (player.view.kind === "rest") await player.next();
    else {
      ids.push(step(player).exercise.id);
      await each(player);
    }
    assert.ok(ids.length < 1000, "the unit has no end");
  }
  return ids;
}

for (const [name, course] of courses) {
  test(`${name}: each exercise comes one time, and no exercise has a word that the learner did not meet`, async () => {
    const { player, journal } = await open({ course });
    const { exercises } = make(course, UNIT, "seed");
    const { language } = prepare(course);
    const news = exercises.flatMap((e) => (e.type === "show" ? [e.word] : []));
    const forms = new Map(
      (player.unit?.words ?? []).map((w) => [w.id, [w.text, ...(w.forms ?? [])].map((f) => whole(language, f))]),
    );
    const met = new Set<string>();
    const ids = await until(player, "end", async (p) => {
      const { exercise: e } = step(p);
      if (e.type === "show") met.add(e.word.id);
      const text = whole(language, e.type === "hear-pick" || e.type === "dictation" ? e.sentence.text : rightText(e));
      for (const { id } of news) {
        const inside = forms.get(id)?.some((form) => form && text.includes(form));
        if (inside) assert.ok(met.has(id), `${e.id} has ${id} too early`);
      }
      const known = (player.unit?.words ?? []).filter((w) => met.has(w.id) || !news.some(({ id }) => id === w.id));
      for (const option of e.type === "script-pick" ? e.options : []) {
        const taught = known.some((w) => [w.text, ...Object.values(w.readings ?? {})].includes(option));
        assert.ok(taught, `${e.id} has the option ${option} too early`);
      }
      await right(p);
    });
    assert.deepEqual([...ids].sort(), exercises.map((e) => e.id).sort());
    const units = journal.events.filter((e) => e.kind === "unit");
    assert.deepEqual(
      units.map((e) => "unit" in e && e.unit),
      [`${course.target}-${UNIT}`],
    );
    assert.equal(player.view.kind === "end" && player.view.goal, player.unit?.can_do);
  });

  test(`${name}: a part has at most three new words and is about as long as a lesson`, () => {
    const { exercises } = make(course, UNIT, "seed");
    const types = new Map(exercises.map((e) => [e.id, e.type]));
    const parts = path(course, UNIT, exercises);
    for (const [i, part] of parts.entries()) {
      assert.ok(part.filter((id) => types.get(id) === "show").length <= 3);
      assert.ok(part.length <= 24, `part ${i + 1} has ${part.length}`);
    }
    // At the start of a unit, all exercises can need words that are still to come.
    const old = parts.slice(3).filter(([first = ""]) => types.get(first) !== "show");
    assert.equal(old.length, parts.length - 3, "a part starts with old words");
  });
}

test("the courses for the tests have all types", () => {
  const found = new Set(courses.flatMap(([, course]) => make(course, UNIT, "seed").exercises.map((e) => e.type)));
  assert.deepEqual([...found].sort(), [...TYPES].sort());
});

test("each exercise with two tries gives a hint with no answer first, and the answer second", async () => {
  for (const [name, course] of courses) {
    const { exercises } = make(course, UNIT, "seed");
    for (const { id, type } of exercises.filter((e) => e.tries === 2)) {
      const { player, journal } = await open({ course, only: (e) => e.id === id });
      const { exercise: e } = step(player);
      const wrong = async (n: number) => {
        if ("options" in e) return player.pick([...e.options.keys()].filter((i) => i !== e.answer)[n] as number);
        if (e.type === "match")
          // First, each word has the meaning of the next one. Then all words have the same meaning.
          return player.join(e.answer.map((_, i) => e.answer[n ? 0 : (i + 1) % e.answer.length] as number));
        return player.write(`qqq${"q".repeat(n)}`);
      };
      await wrong(0);
      let view = step(player);
      assert.equal(view.phase, "again", `${name} ${id}`);
      assert.deepEqual(view.want, []);
      assert.equal(journal.events.length, 0);
      const said = message(view);
      assert.equal(said?.head, "Not yet. Try once more.");
      const answer = "options" in e ? (e.options[e.answer] as string) : type === "match" ? "" : rightText(e);
      // "or" is a part of "word", so only whole words count.
      const whole = new RegExp(`(?<![a-z])${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`, "i");
      if (answer) assert.doesNotMatch(`${said?.reason} ${show(view.got)}`, whole, id);
      // The same answer again is not a second try.
      await wrong(0);
      assert.equal(step(player).phase, "again");
      await wrong(1);
      view = step(player);
      assert.equal(view.phase, "done");
      assert.equal(message(view)?.head, "Here is the answer");
      if ("lines" in e) assert.ok(view.want.length > 0);
      assert.equal(journal.events.length, e.event ? e.items.length : 0);
    }
  }
});

test("an exercise with one try has no second one", async () => {
  const { player } = await open({ only: (e) => e.type === "pair" });
  const { exercise: e } = step(player);
  assert.ok(e.type === "pair");
  await player.pick(1 - e.answer);
  assert.equal(step(player).phase, "done");
});

test("a wrong answer and then a right one make one event for each item", async () => {
  const { player, journal, wait } = await open({ only: isType("say-in") });
  const { exercise: e } = step(player);
  await player.write("  ");
  assert.equal(step(player).phase, "ask");
  await player.write("qqq");
  wait(12.34);
  await player.write(rightText(e));
  assert.equal(message(step(player))?.head, "Right");
  await player.write(rightText(e));
  await player.show();
  assert.deepEqual(journal.events, [
    {
      kind: "answer",
      item: e.items[0],
      skill: "write",
      grade: "hard",
      part: "lesson",
      seconds: 12.3,
      exercise: "say-in",
      device: "test",
      n: 1,
      at: 1767225600000,
      zone: 420,
    },
  ]);
});

test("a page that stays open for hours does not make hours of learning", async () => {
  const { player, journal, wait } = await open({ only: isType("say-in") });
  wait(9000);
  await right(player);
  const [event] = journal.events;
  assert.equal(event?.kind === "answer" && event.seconds, 300);
});

test("the learner can ask for the answer before and after a try", async () => {
  const { player, journal } = await open({ only: isType("say-in") });
  await player.show();
  assert.equal(message(step(player))?.head, "Here is the answer");
  assert.ok(step(player).want.length > 0);
  await player.next();
  await player.write("qqq");
  await player.show();
  assert.ok(step(player).want.length > 0);
  for (const event of journal.events) assert.equal(event.kind === "answer" && event.grade, "again");
});

test("a wrong exercise comes back after four others, two times at most, and it does not change the report", async () => {
  const { player } = await open({ only: isType("say-in", "gap") });
  const first = step(player).exercise.id;
  const ids = await until(player, "end", async (p) => {
    if (step(p).exercise.id !== first) return right(p);
    await p.show();
    await p.next();
  });
  assert.deepEqual(
    ids.flatMap((id, at) => (id === first ? [at] : [])),
    [0, 5, 10],
  );
  assert.ok(player.view.kind === "end");
  const { done, right: known } = player.view.report.writing as { done: number; right: number };
  assert.equal(done, new Set(ids).size);
  assert.equal(known, done - 1);
});

test("in a match, each word has its own grade", async () => {
  const { player, journal } = await open({ only: isType("match") });
  const { exercise: e } = step(player);
  assert.ok(e.type === "match");
  const [a, b, ...more] = e.answer as [number, number, ...number[]];
  await player.join([b, a, ...more]);
  assert.deepEqual(step(player).wrong, [0, 1]);
  assert.match(message(step(player))?.reason ?? "", /not right: 2\./);
  await player.join(e.answer);
  assert.equal(message(step(player))?.head, "Right");
  const grades = journal.events.map((x) => x.kind === "answer" && [x.item, x.grade]);
  assert.deepEqual(
    grades,
    e.left.map(({ id }, at) => [id, at < 2 ? "hard" : "good"]),
  );
});

test("tiles in the wrong order get a hint, and the right order is right", async () => {
  const { player } = await open({ only: isType("tiles") });
  const { exercise: e } = step(player);
  assert.ok(e.type === "tiles");
  await player.build([0]);
  assert.equal(step(player).phase, "again");
  assert.deepEqual(step(player).given, [0]);
  await player.write(rightText(e));
  assert.equal(step(player).result?.verdict, "right");
});

test("a learner who cannot listen makes no mistake, and does these exercises at the end", async () => {
  const { player, journal } = await open();
  await player.cannot("listen");
  const ids = await until(player, "wait");
  const { exercises } = make(full, UNIT, "seed");
  const waiting = exercises.filter((e) => e.needs.includes("listen"));
  assert.ok(!ids.some((id) => waiting.some((e) => e.id === id)));
  assert.equal(player.view.kind === "wait" && player.view.count, waiting.length);
  const before = journal.events.length;
  assert.ok(journal.events.every((e) => e.kind === "answer" && e.grade === "good"));
  await player.resume();
  assert.deepEqual(player.view.cannot, []);
  const more = await until(player, "end");
  assert.deepEqual([...more].sort(), waiting.map((e) => e.id).sort());
  assert.ok(journal.events.length > before);
});

test("a learner who has no keyboard for the script types it at the end, and still types the readings", async () => {
  const course = read("zh-from-en.json");
  const { player } = await open({ course, only: isType("script-type") });
  await player.cannot("type");
  const ids = await until(player, "wait");
  assert.ok(ids.length > 0 && ids.every((id) => id.includes("/reading/")));
  await player.resume();
  const more = await until(player, "end");
  assert.ok(more.length > 0 && more.every((id) => id.includes("/text/")));
});

test("the learner can hide each reading, and the log keeps the choice for all units of the language", async () => {
  const course = read("ja-from-en.json");
  const { player, journal, again } = await open({ course });
  const [first, second] = player.readings as [string, string];
  assert.equal(player.readings.length, Object.keys(course.rules.readings ?? {}).length);
  assert.ok(player.shows(first) && player.shows(second));
  const { view } = player;
  await player.showReading(first, false);
  // The screen draws the view again because it is another object.
  assert.notEqual(player.view, view);
  assert.deepEqual(player.view, view);
  for (const p of [player, again()]) {
    assert.ok(!p.shows(first) && p.shows(second));
  }
  // The same choice again is no event.
  await player.showReading(first, false);
  await player.showReading("no-reading", false);
  await player.showReading(first, true);
  assert.ok(again().shows(first));
  assert.deepEqual(
    journal.events.map((e) => e.kind === "setting" && [e.name, e.value]),
    [false, true].map((on) => [`reading/${course.target}/${first}`, on]),
  );
  // A course with no readings has nothing to hide.
  assert.deepEqual((await open()).player.readings, []);
});

test("the event of the unit comes after all events of the last exercise", async () => {
  const { player, journal } = await open({ only: isType("role") });
  await until(player, "end");
  assert.ok(journal.events.length > 3);
  assert.deepEqual(journal.events.map((e) => e.kind).lastIndexOf("answer"), journal.events.length - 2);
  assert.equal(journal.events.at(-1)?.kind, "unit");
});

test("the report says nothing about a skill that the learner put off", async () => {
  const { player, journal } = await open();
  await player.cannot("speak");
  await until(player, "wait");
  await player.finish();
  assert.ok(player.view.kind === "end");
  assert.equal(player.view.report.speaking, undefined);
  assert.equal(journal.events.at(-1)?.kind, "unit");
  await player.next();
  assert.equal(player.view.kind, "end");
});

test("the learner can listen again before the end of the unit", async () => {
  const { player } = await open();
  await player.cannot("listen");
  player.can("listen");
  assert.deepEqual(player.view.cannot, []);
  const ids = await until(player, "end");
  assert.ok(ids.some((id) => id.includes("/dictation/")));
});

test("an exercise with no sound does not come, and it is no mistake", async () => {
  const { player, journal } = await open();
  await player.hear(() => false);
  const ids = await until(player, "end");
  const silent = make(full, UNIT, "seed").exercises.filter((e) => clipsBefore(e).length);
  assert.ok(silent.length > 0);
  assert.equal(ids.length + silent.length, make(full, UNIT, "seed").exercises.length);
  assert.equal(player.view.kind === "end" && player.view.silent, silent.length);
  assert.ok(journal.events.every((e) => e.kind !== "answer" || e.grade === "good"));
});

test("an open exercise goes away when the app learns that it has no sound", async () => {
  const { player } = await open({ only: isType("hear-pick", "say-in") });
  assert.equal(step(player).exercise.type, "hear-pick");
  await player.hear(() => false);
  assert.equal(step(player).exercise.type, "say-in");
  // The sound can come at another visit.
  await player.hear(() => true);
  await until(player, "wait");
  await player.resume();
  assert.equal(step(player).exercise.type, "hear-pick");
});

test("a learner who closes the page comes back to the same place at each step of a unit", async () => {
  const { player, again } = await open();
  await player.cannot("speak");
  const same = () => {
    const [{ key: _, ...now }, { key: _key, ...then }] = [step(player), step(again())];
    assert.deepEqual(then, now);
  };
  let n = 0;
  await until(player, "wait", async (p) => {
    same();
    const { exercise: e } = step(p);
    if (n++ % 3 === 0 && e.tries === 2 && "lines" in e) {
      await p.write("qqq");
      assert.equal(step(p).phase, "again");
      same();
    }
    if (e.tries === 2 && e.type === "match") {
      await p.join(e.answer.with(0, e.answer[1] as number));
      same();
    }
    await right(p);
  });
  assert.deepEqual(again().view, player.view);
});

test("a page that closes after the answer opens at the next exercise, and the log has no answer two times", async () => {
  const { player, again, journal } = await open({ only: isType("say-in") });
  await player.write(rightText(step(player).exercise));
  const events = journal.events.length;
  const next = again();
  assert.equal(step(next).number, 2);
  assert.equal(journal.events.length, events);
});

test("a damaged place starts the unit again", async () => {
  for (const text of ["", "{", "null", "[]", '{"schema":2}', '{"schema":1,"seed":"x","parts":[["a"]],"part":4}']) {
    const keeper = new Memory();
    keeper.text = text;
    const { player } = await open({ keeper });
    assert.deepEqual([step(player).part, step(player).number, step(player).exercise.type], [1, 1, "show"], text);
  }
});

test("a place with exercises that the course does not have any more goes on with the others", async () => {
  const keeper = new Memory();
  await open({ only: isType("say-in"), keeper });
  keeper.text = (keeper.text ?? "").replace("[[", '[["old/exercise",');
  const { player } = await open({ keeper });
  assert.equal(step(player).exercise.type, "say-in");
});

test("a wrong answer goes away with its exercise when the course does not have the exercise any more", async () => {
  // The next exercise has options, and it cannot check a text.
  const keeper = new Memory();
  const { player } = await open({ only: isType("say-in", "hear-pick"), keeper });
  const place = JSON.parse(keeper.text ?? "");
  const pick = place.parts[0].find((id: string) => id.includes("hear-pick"));
  assert.ok(pick && player);
  const change = { parts: [["old/exercise", pick]], tried: [{ verdict: "wrong", given: "qqq" }] };
  keeper.text = JSON.stringify({ ...place, ...change });
  const { player: next } = await open({ keeper });
  assert.deepEqual([step(next).exercise.id, step(next).phase], [pick, "ask"]);
});

test("a place with an answer that does not fit its exercise starts the unit again", async () => {
  const keeper = new Memory();
  await open({ only: isType("hear-pick"), keeper });
  keeper.text = JSON.stringify({ ...JSON.parse(keeper.text ?? ""), tried: [{ verdict: "wrong", given: "qqq" }] });
  const { player } = await open({ keeper });
  assert.deepEqual([step(player).part, step(player).number, step(player).exercise.type], [1, 1, "show"]);
});

test("each part gives its new words, and the end gives all of them, also after the page opens again", async () => {
  const { player, again } = await open();
  const { exercises } = make(full, UNIT, "seed");
  const news = exercises.flatMap((e) => (e.type === "show" ? [e.word.id] : []));
  const ids = (p: Player) => p.met.map((w) => w.id);
  const found: string[] = [];
  let shown: string[] = [];
  while (player.view.kind !== "end") {
    if (player.view.kind === "rest") {
      assert.deepEqual(ids(player), shown);
      assert.deepEqual(ids(again()), shown);
      found.push(...shown);
      shown = [];
      await player.next();
    } else {
      const { exercise: e } = step(player);
      if (e.type === "show") shown.push(e.word.id);
      await right(player);
    }
  }
  assert.deepEqual([...found, ...shown].sort(), [...news].sort());
  assert.deepEqual(ids(player).sort(), [...news].sort());
});

test("the unit can start again from its end", async () => {
  const { player } = await open({ only: isType("say-in") });
  await until(player, "end");
  player.restart();
  assert.deepEqual([step(player).part, step(player).exercise.type], [1, "show"]);
});

test("the marks stand at the right place in a language with no spaces and in a reading", async () => {
  const course = read("ja-from-en.json");
  const id = make(course, UNIT, "seed").exercises.find((e) => e.type === "say-in")?.id;
  const { player } = await open({ course, only: (e) => e.id === id });
  const answer = rightText(step(player).exercise);
  await player.write(`${answer}\u306d\u3053\u306d\u3053`);
  assert.equal(step(player).phase, "again");
  assert.match(show(step(player).got), /<.*\u306d/);
});

test("the sound of the right sentence comes after the answer", () => {
  const { exercises } = make(full, UNIT, "seed");
  for (const type of ["tiles", "gap", "say-in", "change"] as const) {
    const e = exercises.find((x) => x.type === type) as Made;
    assert.deepEqual(clipsBefore(e), []);
    assert.ok(clipAfter(full, e)?.text, type);
  }
});

test("the screen learns when the log is not saved", async () => {
  class Broken extends MemoryStore {
    override append(): Promise<void> {
      return Promise.reject(new Error("the disk is full"));
    }
  }
  const journal = await Journal.open(new Broken());
  const player = new Player({ course: full, unit: UNIT, journal, keeper: new Memory(), now: () => 0 });
  while (step(player).exercise.type === "show") await player.next();
  const { exercise: e } = step(player);
  const done =
    "options" in e ? player.pick(e.answer) : e.type === "match" ? player.join(e.answer) : player.write(rightText(e));
  await assert.rejects(done, /disk/);
  assert.equal(step(player).phase, "done");
});

test("a fast learner speaks two times, and the events stay in the order of the exercises", async () => {
  const spoken = make(full, UNIT, "seed").exercises.filter((e) => e.needs.includes("speak") && e.event);
  const many = spoken.find((e) => e.items.length > 1) as Made;
  const next = spoken.find((e) => e !== many) as Made;
  const { player, journal } = await open({ only: (e) => e.id === many.id || e.id === next.id });
  const order = [step(player).exercise];
  const first = player.speak(true);
  order.push(step(player).exercise);
  await Promise.all([first, player.speak(true)]);
  assert.deepEqual(
    journal.events.flatMap((e) => (e.kind === "answer" ? [e.item] : [])),
    order.flatMap((e) => e.items),
  );
});
