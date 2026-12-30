import { ok, strictEqual } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { isQuiz, type Order, type Quiz } from "../src/lessons/cards.ts";
import type { Unit } from "../src/lessons/data.ts";
import { faultsOf } from "../src/lessons/faults.ts";
import { Maker } from "../src/lessons/makers.ts";
import { type Entry, linesOf, mixed, near, wordsOf } from "../src/lessons/pool.ts";
import { roundOf, roundsOf } from "../src/lessons/rounds.ts";
import { pieces, plain, sentence, tokens } from "../src/lessons/text.ts";

const FOLDER = new URL("lessons/", import.meta.url);
const books = readdirSync(FOLDER).map((book) =>
  readdirSync(new URL(`${book}/`, FOLDER))
    .sort()
    .map((f): Unit => JSON.parse(readFileSync(new URL(`${book}/${f}`, FOLDER), "utf8"))),
);
const strokes = new Set<string>();
const sources = books.flatMap((units) => units.map((unit, i) => ({ unit, before: units.slice(0, i), strokes })));
const sourceOf = (book: string, unit: number) => {
  const found = sources.find((s) => s.unit.book.name.startsWith(book) && s.unit.unit === unit);
  ok(found, `${book} ${unit}`);
  return found;
};

test("each unit of each book gives six good rounds", () => {
  ok(sources.length >= 21);
  for (const source of sources) {
    for (const seed of ["", "2", "3"]) {
      for (const skill of ["listen", "words", "build", "speak", "read", "write"] as const) {
        const faults = faultsOf(roundOf(source, skill, seed));
        strictEqual(faults.join("\n"), "", `${source.unit.book.name} ${source.unit.unit}`);
      }
    }
  }
});

test("no wrong option of the program can be right too", () => {
  for (const source of sources) {
    const make = new Maker(source, "test");
    const entries = [...make.all, ...linesOf(source.unit)];
    for (const round of roundsOf(source)) {
      for (const card of round.cards.filter(isQuiz)) {
        if (card.kind !== "choose" || !card.item) continue;
        const right: Entry | undefined = entries.find((e) => e.id === card.item);
        ok(right, card.item);
        for (const [i, option] of card.options.entries()) {
          if (i === card.right) continue;
          const others: Entry[] = entries.filter((e) => plain(card.target ? e.text : e.short) === plain(option));
          ok(others.length, plain(option));
          ok(!others.every((e) => mixed(right, e)), `${plain(right.text)} and ${plain(option)}`);
        }
      }
    }
  }
});

test("a sentence is in order only when its order is fixed", () => {
  for (const source of sources) {
    const orders = roundsOf(source)
      .flatMap((r): Quiz[] => r.cards.filter(isQuiz))
      .filter((c): c is Order => c.kind === "order");
    if (!["en", "vi", "zh"].includes(source.unit.book.target)) strictEqual(orders.length, 0, source.unit.book.name);
  }
});

test("other right orders of a Vietnamese sentence are known", () => {
  const make = new Maker(sourceOf("vi-from-en", 1), "test");
  const order = make.order([{ target: ["Em tên là Anna."] }], { ask: "order" });
  ok(order);
  strictEqual(order.right.map((i) => plain(order.tiles[i] ?? [])).join(" "), "em tên là Anna");
  ok(order.also.includes("tên em là anna"));
  strictEqual(order.end, ".");
});

test("words with the same sense do not meet", () => {
  ok(near("Where is he from?", "Where’s he from?"));
  ok(!near("I am a cook.", "Where is Sam?"));
  const words = wordsOf(sourceOf("vi-from-en", 1).unit);
  for (const word of words) ok(mixed(word, word));
});

test("a sentence falls into its known words", () => {
  const gloss = (text: string) => ({ text: [text], meaning: ["?"] });
  const parts = pieces(["Cho em một cà phê sữa."], [gloss("sữa"), gloss("cà phê sữa"), gloss("em")]);
  strictEqual(parts.map((p) => plain(p.text)).join("|"), "Cho |em| một |cà phê sữa|.");
  strictEqual(tokens(["Em ăn cơm, chị."], []), undefined);
  strictEqual(plain(sentence(["Dùng ", { target: ["a"] }, ". ", { target: ["Woman"] }, " là phụ nữ."])), "Dùng a.");
});

test("the start of a unit asks for things of the units before it", () => {
  const listen = roundOf(sourceOf("vi-from-en", 2), "listen");
  ok(listen.cards[0] && isQuiz(listen.cards[0]) && listen.cards[0].ask === "recall");
  const first = roundOf(sourceOf("vi-from-en", 1), "words", "", [{ id: "w:anh", level: 2 }]);
  ok(first.cards[0] && isQuiz(first.cards[0]));
});
