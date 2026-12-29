import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Clock, Journal, MemoryStore } from "../src/progress/index.ts";
import { Lesson, type ShownCourse } from "../src/ui/lesson.ts";
import type { Piece } from "../src/ui/pieces.ts";
import { message } from "../src/ui/words.ts";

/** The course of the test vectors with only the questions that the test names. */
function course(code: string, ...ids: string[]): ShownCourse {
  const file = new URL(`vectors/${code}.json`, import.meta.url);
  const found = JSON.parse(readFileSync(file, "utf8")).course as ShownCourse;
  const units = found.units.map((u) => ({ ...u, questions: u.questions.filter((q) => ids.includes(q.id)) }));
  return { ...found, units };
}

const clock: Clock = { now: () => 1767225600000, zone: () => 420 };
async function open(code: string, ...ids: string[]) {
  let now = 0;
  const journal = await Journal.open(new MemoryStore("test"), clock);
  const lesson = new Lesson(course(code, ...ids), journal, () => now);
  return { journal, lesson, wait: (seconds: number) => (now += seconds * 1000) };
}
const show = (pieces: Piece[]) => pieces.map(({ text, marked }) => (marked ? `<${text}>` : text)).join("");

test("a wrong answer gets a mark and one more try, and the log has one event", async () => {
  const { journal, lesson, wait } = await open("vi", "vi-a1-u02-q01");
  assert.equal(lesson.view.phase, "ask");
  await lesson.check("  ");
  assert.equal(lesson.view.phase, "ask");
  await lesson.check("Cho em một cà phê sửa đá.");
  assert.equal(lesson.view.phase, "again");
  assert.equal(show(lesson.view.got), "Cho em một cà phê <sửa> đá.");
  assert.deepEqual(lesson.view.want, [], "the hint does not show the answer");
  assert.equal(message(lesson.view)?.reason, "Difference: another tone.");
  assert.equal(journal.events.length, 0);
  wait(12.34);
  await lesson.check("Cho em một cà phê sữa đá");
  assert.equal(lesson.view.phase, "done");
  await lesson.check("Cho em một cà phê sữa đá");
  await lesson.show();
  assert.deepEqual(journal.events, [
    {
      kind: "answer",
      item: "vi-a1-u02-q01",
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
  lesson.next();
  assert.equal(lesson.view.phase, "end");
  assert.equal(lesson.view.first, 0);
  lesson.next();
  assert.deepEqual([lesson.view.phase, lesson.view.number], ["ask", 1]);
});

test("the learner can ask for the answer before and after a try", async () => {
  const { journal, lesson } = await open("vi", "vi-a1-u02-q01");
  await lesson.show();
  assert.equal(show(lesson.view.want), "Cho em một ly cà phê sữa đá ạ");
  assert.equal(message(lesson.view)?.head, "Here is the answer");
  lesson.next();
  lesson.next();
  await lesson.check("Cho em một cà phê sửa đá");
  await lesson.show();
  assert.equal(show(lesson.view.want), "Cho em một cà phê <sữa> đá");
  assert.deepEqual(
    journal.events.map((e) => e.kind === "answer" && e.grade),
    ["again", "again"],
  );
});

test("the marks stand at the right place after a missing and an extra word", async () => {
  const { lesson } = await open("vi", "vi-a1-u02-q01");
  await lesson.check("Cho một ly tôi cà phê sửa đá");
  await lesson.show();
  assert.equal(show(lesson.view.got), "Cho một ly <tôi> cà phê <sửa> đá");
  assert.equal(show(lesson.view.want), "Cho <em> một ly cà phê <sữa> đá");
});

test("a language with no spaces has marks on characters", async () => {
  const { lesson } = await open("ja", "ja-a1-u03-q01");
  await lesson.check("お茶をくたさい。");
  assert.equal(show(lesson.view.got), "お茶をく<た>さい");
  await lesson.check("お茶をください");
  assert.equal(lesson.view.result?.verdict, "right");
  assert.deepEqual(lesson.view.want, []);
});

test("an answer in a reading has no mark at a wrong place", async () => {
  const { lesson } = await open("ja", "ja-a1-u03-q01");
  await lesson.check("ocha o kudasei");
  assert.equal(lesson.view.phase, "again");
  assert.ok(!lesson.view.got.some((piece) => piece.marked));
});

test("the screen learns when the log is not saved", async () => {
  class Broken extends MemoryStore {
    override append(): Promise<void> {
      return Promise.reject(new Error("the disk is full"));
    }
  }
  const lesson = new Lesson(course("vi", "vi-a1-u02-q01"), await Journal.open(new Broken()));
  await assert.rejects(lesson.check("Cho em một cà phê sữa đá"), /disk/);
  assert.equal(lesson.view.phase, "done");
});
