import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { isQuiz, type Order, type Quiz } from "../src/lessons/cards.ts";
import { type Answer, beforeOf, type Text, type Unit } from "../src/lessons/data.ts";
import { faultsOf, longOf } from "../src/lessons/faults.ts";
import { Maker } from "../src/lessons/makers.ts";
import { type Entry, linesOf, mixed, near, wordsOf } from "../src/lessons/pool.ts";
import { roundOf, roundsOf } from "../src/lessons/rounds.ts";
import rules from "../src/lessons/rules.json" with { type: "json" };
import { bound, pieces, plain, sentence, tokens } from "../src/lessons/text.ts";

/** `LESSONS=../units/` checks the units of all books, and not only the ones of this repository. */
const { LESSONS } = process.env;
const FOLDER = LESSONS ? pathToFileURL(`${resolve(LESSONS)}/`) : new URL("lessons/", import.meta.url);
const books = readdirSync(FOLDER).map((book) =>
  readdirSync(new URL(`${book}/`, FOLDER))
    .sort()
    .map((f): Unit => JSON.parse(readFileSync(new URL(`${book}/${f}`, FOLDER), "utf8"))),
);
const strokes = new Set<string>();
const sources = books.flatMap((units) => units.map((unit, i) => ({ unit, before: beforeOf(units, i), strokes })));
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
        const round = roundOf(source, skill, seed);
        const name = `${source.unit.book.name} ${source.unit.unit}`;
        strictEqual(faultsOf(round).join("\n"), "", name);
        if (/^[af]1/.test(source.unit.book.level)) strictEqual(longOf(round), undefined, `${name}, ${skill}: too long`);
      }
    }
  }
});

test("each language of a book has rules for the answers", () => {
  for (const { unit } of sources) ok(unit.book.target in rules, unit.book.target);
});

test("a card with no sound shows its text", () => {
  for (const source of sources) {
    const silent = { ...source, unit: { ...source.unit, tracks: {} }, before: [] };
    for (const card of roundsOf(silent).flatMap((r): Quiz[] => r.cards.filter(isQuiz))) {
      const name = `${source.unit.book.name} ${source.unit.unit} ${JSON.stringify(card)}`;
      if (card.kind === "match") continue;
      ok(!card.heard && card.ask !== "heard" && card.ask !== "dictation", name);
      ok(card.prompt || card.about?.length || card.ask === "better", name);
    }
  }
});

test("a mark stays on the line of its word", () => {
  const gloss = { text: ["Dạ"], meaning: ["yes"] };
  const [open, word, rest] = bound(pieces(["Anna: “Dạ!” Hoa"], [gloss]));
  deepStrictEqual(
    [plain(open?.text ?? []), word?.lead, word?.tail, plain(rest?.text ?? [])],
    ["Anna: ", "“", "!”", " Hoa"],
  );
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
  const make = new Maker(sourceOf("vi-from-en-a1", 1), "test");
  const order = make.order([{ target: ["Em tên là Anna."] }], { ask: "order" });
  ok(order);
  strictEqual(order.right.map((i) => plain(order.tiles[i] ?? [])).join(" "), "em tên là Anna");
  ok(order.also.includes("tên em là anna"));
  strictEqual(order.end, ".");
});

test("words with the same sense do not meet", () => {
  ok(near("Where is he from?", "Where’s he from?"));
  ok(!near("I am a cook.", "Where is Sam?"));
  const words = wordsOf(sourceOf("vi-from-en-a1", 1).unit);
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
  const listen = roundOf(sourceOf("vi-from-en-a1", 2), "listen");
  ok(listen.cards[0] && isQuiz(listen.cards[0]) && listen.cards[0].ask === "recall");
  const first = roundOf(sourceOf("vi-from-en-a1", 1), "words", "", [{ id: "w:anh", level: 2 }]);
  ok(first.cards[0] && isQuiz(first.cards[0]));
});

/** The first card of an exercise of the book with one item. */
function bookCard(text: Text, answer: Answer, bank: Text[] = []): Quiz | undefined {
  const make = new Maker(sourceOf("vi-from-en-a1", 1), "");
  return make.book({ kind: "exercise", text: [], bank, items: [{ text, answer }] })[0];
}
const target = (text: string) => ({ target: [text] });

test("a word that stands two times in a bank is one option", () => {
  const answer = { text: [target("bin")], right: [[["bin"]]] };
  const card = bookCard([target("Ich _ hier.")], answer, [["bin"], ["sind"], ["sind"], ["ist"]]);
  ok(card?.kind === "choose");
  deepStrictEqual(card.options.map(plain).sort(), ["bin", "ist", "sind"]);
});

test("a question with its answers inside stays on the card", () => {
  const right = { text: [target("du")], right: [[["du"]]] };
  const asked = bookCard(["Which word does Mai get, ", target("Sie"), " or ", target("du"), "?"], right);
  ok(asked?.kind === "choose" && asked.prompt);
  // A list with no question needs none, because the options are the list.
  const bare = bookCard([target("Sie"), " or ", target("du"), "?"], right);
  ok(bare?.kind === "choose" && !bare.prompt);
});

test("a sentence with a gap is the question and not an option", () => {
  const words = [target("despite"), ", ", target("even though"), ")"];
  const text = [target("_ it\u2019s cheap, I don\u2019t want it."), " (", ...words];
  const card = bookCard(text, { text: [target("Even though")], right: [[["Even though"]]] });
  ok(card?.kind === "choose");
  deepStrictEqual(card.options.map(plain).sort(), ["despite", "even though"]);
  deepStrictEqual([plain(card.options[card.right] ?? []), card.prompt], ["even though", text]);
});

test("the learner compares an answer with two parts", () => {
  const text = [target("accendit"), " and ", target("everrit")];
  const card = bookCard([target("Accendit, everrit, quaerit"), ": which two?"], { text, right: [[["accendit"]]] });
  deepStrictEqual([card?.kind, card?.kind === "think" && card.answer], ["think", text]);
});
