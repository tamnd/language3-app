// List the exercises that the program makes from units, so that a person can read them. usage: node scripts/exercises.mjs FOLDER [NAME]
//
// FOLDER has a folder for each book with one JSON file for each unit. NAME is a part of the name of a book.
import { readdir, readFile } from "node:fs/promises";
import { beforeOf, SKILLS } from "../src/lessons/data.ts";
import { roundOf, secondsOf } from "../src/lessons/rounds.ts";
import { plain } from "../src/lessons/text.ts";

const [folder, name = ""] = process.argv.slice(2);
const strokes = new Set();
const tell = (card) => {
  const p = (x) => (x ? plain(x) : "");
  const top = [
    card.ask,
    p(card.title),
    (card.about ?? []).map(p).join(" / "),
    card.heard && `[heard: ${card.heard}]`,
    p(card.prompt),
    card.help && `(${p(card.help)})`,
  ];
  const head = top.filter(Boolean).join(" | ");
  const why = card.reason ? `   <- ${p(card.reason)}` : "";
  switch (card.kind) {
    case "choose":
      return `CHOOSE ${head}\n      ${card.options.map((o, i) => (i === card.right ? `>>${p(o)}<<` : p(o))).join("  ;  ")}${why}`;
    case "order":
      return `ORDER ${head}\n      ${card.tiles.map(p).join(" ; ")}  => ${card.right.map((i) => p(card.tiles[i])).join(" ")}${card.end} also ${JSON.stringify(card.also)}`;
    case "type":
      return `TYPE ${head}\n      ${card.answers.join(" ; ")}`;
    case "think":
      return `THINK ${head}\n      ${p(card.answer)}${card.see ? ` (see ${card.see.kind})` : ""}`;
    case "match":
      return `MATCH ${card.pairs.map((x) => `${p(x.left)} = ${p(x.right)}`).join(" ; ")}`;
    case "new":
      return `new ${p(card.text)} = ${p(card.meaning)} ${card.picture && `[${card.picture}]`}`;
    case "chat":
      return `chat ${p(card.title)} (${card.rows.length}) ${card.about.map(p).join(" / ")}`;
    case "say":
      return `say ${card.texts.map(p).join(" - ")}`;
    case "tune":
      return `tune ${p(card.row.text)}`;
    case "sign":
      return `sign ${p(card.row.text)}`;
    default:
      return `${card.kind} ${p(card.title ?? [])} ${(card.blocks ?? []).map((b) => `${b.kind}: ${(b.rows ?? []).map((r) => (Array.isArray(r) ? (Array.isArray(r[0]) ? "" : p(r)) : p(r.text ?? []))).join(" / ")}`).join(" || ")}`;
  }
};
for (const book of (await readdir(folder)).filter((x) => x.includes(name)).sort()) {
  const files = (await readdir(`${folder}/${book}`)).filter((f) => f.endsWith(".json")).sort();
  const units = await Promise.all(files.map(async (f) => JSON.parse(await readFile(`${folder}/${book}/${f}`, "utf8"))));
  for (const [i, unit] of units.entries()) {
    for (const skill of SKILLS) {
      const round = roundOf({ unit, before: beforeOf(units, i), strokes }, skill);
      const time = round.cards.reduce((sum, card) => sum + secondsOf(card), 0);
      console.log(`\n=== ${book} ${unit.unit} ${skill}: ${round.cards.length} cards, ${time} seconds`);
      for (const card of round.cards) console.log(`  ${tell(card)}`);
      console.log(`  NOW ${round.now.map((x) => `${plain(x.text)} (${plain(x.meaning)})`).join(" ; ")}`);
    }
  }
}
