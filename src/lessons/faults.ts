// The checks that each exercise must pass. The tests and the build of the lessons run them over all units.

import { type Card, isQuiz, type Round } from "./cards.ts";
import { LONGEST, secondsOf } from "./rounds.ts";
import { plain, simple } from "./text.ts";

/** The round of the words has all words of the unit, so it can be a little longer. */
const LIMIT = LONGEST + 90;

/** The seconds of a round that is longer than we want. A high level has long stories and many words, so this is no fault. */
export function longOf(round: Round): number | undefined {
  const time = round.cards.reduce((sum, card) => sum + secondsOf(card), 0);
  return time > LIMIT ? time : undefined;
}

const flat = (texts: readonly { toString(): string }[]) => new Set(texts).size === texts.length;

function faultOf(card: Card): string | undefined {
  if (!isQuiz(card)) return undefined;
  switch (card.kind) {
    case "choose": {
      const options = card.options.map((x) => plain(x).trim());
      // Two options can have the same letters and another sound or stress, and the screen shows both.
      const shown = card.options.map((x) => JSON.stringify(x));
      if (options.length < 2) return "one option";
      if (options.some((x) => !x)) return "an empty option";
      if (!flat(shown) || (card.ask !== "better" && !flat(options)))
        return `the same option two times: ${options.join(" / ")}`;
      if (card.right < 0 || card.right >= options.length) return "no right option";
      if (!card.prompt && !card.heard && !card.about?.length && card.ask !== "better") return "no question";
      return undefined;
    }
    case "order": {
      const words = card.right.map((i) => plain(card.tiles[i] ?? []));
      if (words.some((x) => !x)) return "an empty word";
      if (!flat(words.map(simple))) return "the same word two times";
      const [mine, full] = [words.join(""), plain(card.full)].map((x) => simple(x).replaceAll(" ", ""));
      if (mine !== full) return `the words make another sentence: ${mine}`;
      if (card.right.every((x, i) => x === i)) return "the words are in the right order at the start";
      return undefined;
    }
    case "type":
      return card.answers.every((x) => simple(x)) && card.answers.length ? undefined : "no answer";
    case "match": {
      const sides = [card.pairs.map((x) => plain(x.left)), card.pairs.map((x) => plain(x.right))];
      return sides.every(flat) ? undefined : "two pairs with the same side";
    }
    case "think":
      return plain(card.answer).trim() ? undefined : "no answer";
  }
}

/** What is wrong with a round. The list is empty when all is good. */
export function faultsOf(round: Round): string[] {
  const out = round.cards.flatMap((card, i) => {
    const fault = faultOf(card);
    return fault ? [`${round.skill} card ${i + 1} (${card.kind}): ${fault}`] : [];
  });
  // To say a text and to play a person is work too. A book in the target language only can have no more in this round.
  if (!round.cards.some((card) => isQuiz(card) || card.kind === "play" || card.kind === "say"))
    out.push(`${round.skill}: nothing to do`);
  return out;
}
