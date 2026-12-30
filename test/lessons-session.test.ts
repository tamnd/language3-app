import { deepStrictEqual, notStrictEqual, ok, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { Card, Choose, ItemId, Match } from "../src/lessons/cards.ts";
import { RecordBook } from "../src/lessons/record.ts";
import { Session } from "../src/lessons/session.ts";

const choose = (name: string): Choose => ({
  kind: "choose",
  ask: "meaning",
  item: `w:${name}`,
  prompt: [name],
  options: [["a"], ["b"], ["c"]],
  right: 1,
  target: false,
});
const session = (...cards: Card[]) => new Session({ skill: "words", cards, now: [] });
const store = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};
/** Play to the end, with a wrong answer the first `wrong` times for one item. */
const play = (s: Session, item: string, wrong: number) => {
  const seen: string[] = [];
  let left = wrong;
  while (s.card) {
    const { card } = s;
    const name = card.kind === "choose" ? (card.item as string) : card.kind;
    seen.push(name);
    s.answer(name !== item || left-- <= 0);
    s.next();
    ok(seen.length < 30);
  }
  return seen;
};

test("a wrong card comes back at the end and not directly", () => {
  const seen = play(session(choose("1"), choose("2"), choose("3"), choose("4")), "w:1", 1);
  deepStrictEqual(seen, ["w:1", "w:2", "w:3", "w:4", "w:1"]);
});

test("a wrong last card comes back after two other cards", () => {
  const cards = ["1", "2", "3", "4", "5"].map(choose);
  const seen = play(session(...cards, { kind: "after", blocks: [] }), "w:5", 1);
  strictEqual(seen.at(-1), "after");
  strictEqual(seen.at(-2), "w:5");
  strictEqual(seen.length, 9);
  notStrictEqual(seen.at(-3), "w:5");
});

test("a card comes back two times and no more", () => {
  const seen = play(session(choose("1"), choose("2"), choose("3")), "w:1", 9);
  strictEqual(seen.filter((x) => x === "w:1").length, 3);
});

test("the options of a card that comes back have other places, and the right one stays right", () => {
  const s = session(choose("1"), choose("2"), choose("3"));
  s.answer(false);
  for (let i = 0; i < 3; i++) s.next();
  const { card } = s;
  ok(card?.kind === "choose" && s.isBack);
  deepStrictEqual(card.options[card.right], ["b"]);
  notStrictEqual(card.right, 1);
});

test("the line of a round never goes back", () => {
  const s = session(choose("1"), choose("2"), choose("3"));
  let line = 0;
  for (let i = 0; s.card; i++) {
    ok(s.line >= line);
    line = s.line;
    s.answer(i !== 1);
    s.next();
  }
  strictEqual(s.line, 1);
});

test("a wrong pair of a match comes back as one question", () => {
  const pairs = ["1", "2", "3"].map((n) => ({ item: `w:${n}` as ItemId, left: [n], right: [`m${n}`] }));
  const match: Match = { kind: "match", ask: "pairs", pairs };
  const s = session(match, choose("8"), choose("9"));
  s.answer(false, [2]);
  deepStrictEqual([...s.results.values()], [true, true, false]);
  for (let i = 0; i < 3; i++) s.next();
  const { card } = s;
  ok(card?.kind === "choose");
  deepStrictEqual(card.options[card.right], ["m3"]);
});

test("a unit is done when its six rounds are done", () => {
  const s = store();
  const record = new RecordBook(s, "vi/a1/1", "en");
  for (const skill of ["listen", "words", "build", "speak", "read"] as const) record.finish(skill);
  strictEqual(s.getItem("lessons"), null);
  record.finish("write");
  deepStrictEqual(JSON.parse(s.getItem("lessons") ?? ""), { "vi/a1/1": 1 });
});

test("an item comes again after more and more days, and a wrong answer starts again", () => {
  const record = new RecordBook(store(), "vi/a1/1", "en");
  const known = new Set(["w:1"]);
  record.keep(new Map([["w:1", true]]), 100);
  strictEqual(record.due(known, 100).length, 0);
  strictEqual(record.due(known, 101).length, 1);
  record.keep(new Map([["w:1", true]]), 101);
  strictEqual(record.due(known, 103).length, 0);
  strictEqual(record.due(known, 104)[0]?.level, 1);
  record.keep(new Map([["w:1", false]]), 104);
  strictEqual(record.due(known, 105)[0]?.level, 0);
  strictEqual(record.due(new Set(["w:2"]), 105).length, 0);
});

test("a record that is broken does not stop a lesson", () => {
  const s = store();
  for (const key of ["lessons", "lessons.steps", "lessons.items"]) s.setItem(key, "[no");
  const record = new RecordBook(s, "vi/a1/1", "en");
  deepStrictEqual(record.steps, []);
  record.finish("words");
  deepStrictEqual(record.steps, ["words"]);
  new RecordBook(undefined, "vi/a1/1", "en").finish("words");
});
