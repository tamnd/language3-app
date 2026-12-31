// One round while the learner plays it: which card is next, and which card comes back.

import { type Card, type Choose, type ItemId, isQuiz, type Match, type Quiz, type Round } from "./cards.ts";

/** The result of one item in this round. Only the first try counts for the record. */
export type Results = Map<ItemId, boolean>;

interface Place {
  card: Card;
  /** How many times the learner had this card before. */
  tries: number;
}

/** A card with a wrong answer comes back two times. After that, another day is better. */
const TRIES = 3;
/** So many other cards stand between a wrong answer and the same card. */
const BETWEEN = 2;

export class Session {
  readonly results: Results = new Map();
  readonly #queue: Place[];
  #at = 0;
  #answered = false;
  #line = 0;

  constructor(round: Round) {
    this.#queue = round.cards.map((card) => ({ card, tries: 0 }));
  }

  get card(): Card | undefined {
    return this.#queue[this.#at]?.card;
  }

  /** The place in the round. It changes with each card, and also when the same card comes back. */
  get at(): number {
    return this.#at;
  }

  /** The learner sees this card again after a wrong answer. */
  get isBack(): boolean {
    return (this.#queue[this.#at]?.tries ?? 0) > 0;
  }

  /** The part of the round that is done, from 0 to 1. It never goes back when a card comes back. */
  get line(): number {
    this.#line = Math.max(this.#line, this.#queue.length ? this.#at / this.#queue.length : 1);
    return this.#line;
  }

  /** The learner answered the card. `missed` has the wrong pairs of a match. */
  answer(right: boolean, missed: readonly number[] = []): void {
    const now = this.#queue[this.#at];
    if (!now || this.#answered || !isQuiz(now.card)) return;
    this.#answered = true;
    const { card, tries } = now;
    if (card.kind === "match") {
      for (const [i, pair] of card.pairs.entries()) this.#note(pair.item, !missed.includes(i));
      for (const i of missed) this.#back({ card: single(card, i), tries: 1 });
      return;
    }
    if (card.item) this.#note(card.item, right);
    if (!right && tries + 1 < TRIES) this.#back({ card: mixAgain(card), tries: tries + 1 });
  }

  next(): void {
    this.#at++;
    this.#answered = false;
  }

  #note(item: ItemId, right: boolean): void {
    if (!this.results.has(item)) this.results.set(item, right);
  }

  /** Put a card behind the last question, but before the cards that end the round, such as the culture. */
  #back(place: Place): void {
    let end = this.#queue.length;
    while (end > this.#at + 1 && !isQuiz(this.#queue[end - 1]?.card as Card)) end--;
    const waiting = end - this.#at - 1;
    if (waiting < BETWEEN) {
      // At the end of the round nothing stands between. Cards from before fill the place.
      const old = this.#queue
        .slice(0, this.#at)
        .filter(({ card }) => card.kind === "choose" && !same(card, place.card as Quiz));
      const more = old.slice(-BETWEEN - 2).slice(0, BETWEEN - waiting);
      this.#queue.splice(end, 0, ...more.map(({ card }) => ({ card: mixAgain(card), tries: TRIES })));
      end += more.length;
    }
    this.#queue.splice(end, 0, place);
  }
}

/** Two cards ask for the same thing. */
const same = (a: Quiz, b: Quiz): boolean =>
  a === b || (a.kind !== "match" && b.kind !== "match" && (a.item ? a.item === b.item : a.prompt === b.prompt));

/** One pair of a match as a card of its own. The other pairs are the wrong answers. */
function single({ pairs }: Match, at: number): Choose {
  const { item, left, right } = pairs[at] as Match["pairs"][number];
  const others = pairs.filter((_, i) => i !== at).map((p) => p.right);
  const place = at % (others.length + 1);
  return {
    kind: "choose",
    ask: "meaning",
    item,
    prompt: left,
    options: [...others.slice(0, place), right, ...others.slice(place)],
    right: place,
    target: false,
  };
}

/** The same question with its options at other places, so that the learner does not remember the place. */
function mixAgain<T extends Card>(card: T): T {
  if (card.kind !== "choose" || card.options.length < 2) return card;
  const { options, right } = card;
  return { ...card, options: [...options.slice(1), options[0]], right: (right + options.length - 1) % options.length };
}
