// The six rounds of a unit. Each one takes two to four minutes. docs/lessons.md describes the order of the cards.

import { type Card, type ItemId, isQuiz, type Quiz, type Round, type Sign, type Source } from "./cards.ts";
import { type Block, type BlockOf, type Gloss, of, SKILLS, type Skill, stepsOf, type Text, type Unit } from "./data.ts";
import { isCard, Maker } from "./makers.ts";
import { type Entry, linesOf, wordsOf } from "./pool.ts";
import { find, hasTarget, plain, simple } from "./text.ts";
import { wordList } from "./words.ts";

/** The seconds that a card takes. The numbers are our estimate, and no learner has tested them. */
export function secondsOf(card: Card): number {
  switch (card.kind) {
    case "chat":
      return 6 + card.rows.length * 5;
    case "play":
      return card.rows.length * 6;
    case "story":
      return 8 + card.rows.length * 6;
    case "order":
    case "type":
    case "think":
    case "tune":
      return 12;
    case "match":
      return 16;
    case "sign":
      return 25;
    case "free":
      return 50;
    case "choose":
      return card.heard ? 10 : 8;
    case "new":
      return 6;
    default:
      return 8;
  }
}

export const LONGEST = 240;

/** Take one card from each list in turn, so that two exercises of one kind do not stand together. */
function mix<T>(...lists: (readonly T[])[]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((x) => i < x.length); i++)
    for (const list of lists) if (i < list.length) out.push(list[i] as T);
  return out;
}

/** Keep the first cards that fit into the time. `must` cards stay in each case. */
function fit(cards: readonly Card[], extra: readonly Card[], limit = LONGEST): Card[] {
  let left = limit - cards.reduce((sum, c) => sum + secondsOf(c), 0);
  const out: Card[] = [];
  for (const card of extra) {
    left -= secondsOf(card);
    if (left < 0) break;
    out.push(card);
  }
  return out;
}

const tip = (blocks: Block[], title?: Text): Card => ({ kind: "tip", blocks, ...(title && { title }) });

/** The short texts and tables of a step that teach something, each one as a card. Titles go to the card after them. */
function tips(blocks: readonly Block[], kinds: readonly Block["kind"][]): Card[] {
  const out: Card[] = [];
  let title: Text | undefined;
  for (const block of blocks) {
    if (block.kind === "h2" || block.kind === "h3") title = block.title;
    else if (kinds.includes(block.kind)) {
      out.push(tip([block], title));
      title = undefined;
    }
  }
  return out;
}

/** The text before a dialogue: it tells the scene. */
function chatOf(blocks: readonly Block[], block: BlockOf<"talk">, first: Text[] = []): Card {
  const at = blocks.indexOf(block as Block);
  const about = blocks.slice(0, at).flatMap((b) => (b.kind === "p" ? b.rows : []));
  return { kind: "chat", title: block.title ?? [], about: [...first, ...about], rows: block.rows };
}

function listen(source: Source, make: Maker): Card[] {
  const { step, first } = stepsOf(source.unit);
  const { blocks } = step.listen;
  const cards: Card[] = [];
  for (const block of first) {
    if (block.kind === "recall") cards.push(...block.rows.map((x) => make.think("recall", x.text, x.answer)));
    else if (block.kind === "first") cards.push({ kind: "first", blocks: block.blocks });
  }
  const talks = of(blocks, "talk");
  for (const block of talks) cards.push(chatOf(blocks, block));
  const lines = make.random.shuffle(
    unique(make.lines.filter((e) => talks.some((t) => t.rows.some((r) => r.text === e.text)))),
  );
  const heard = lines.map((e) => make.meaning(e, { ear: true })).filter(isCard);
  const after = tips(blocks.slice(blocks.lastIndexOf(talks.at(-1) as Block) + 1), ["big", "p", "ul"]);
  const book = of(blocks, "exercise").flatMap((b) => make.book(b));
  const back = [...lines]
    .reverse()
    .map((e) => make.word(e) ?? make.gap(e))
    .filter(isCard);
  cards.push(...after);
  // The questions of the book come first, because they ask what happens.
  return [...cards, ...fit(cards, mix<Card>(book, heard.slice(0, 5), back.slice(0, 5)))];
}

const unique = (lines: readonly Entry[]): Entry[] =>
  lines.filter((e, i) => lines.findIndex((x) => x.id === e.id) === i);

function words(source: Source, make: Maker): Card[] {
  const { blocks } = stepsOf(source.unit).step.words;
  const cards: Card[] = tips(
    blocks.slice(
      0,
      blocks.findIndex((b) => b.kind === "words"),
    ),
    ["p"],
  );
  const list = make.words;
  const later: Card[] = [];
  // Three new words, and then the same three in another order. So the learner recalls each word after a short time.
  for (let i = 0; i < list.length; i += 3) {
    const group = list.slice(i, i + 3);
    cards.push(...group.map(newWord));
    const asked = make.random.shuffle(group);
    cards.push(...asked.map((e, n) => (n === 1 ? (make.heard(e) ?? make.meaning(e)) : make.meaning(e))).filter(isCard));
  }
  const book = of(blocks, "exercise").flatMap((b) => make.book(b));
  // To write a word from the head is harder than to choose it, and it helps more.
  const back = make.random
    .shuffle(list)
    .map((e, i) => (i % 2 && make.canType && make.type(e)) || make.word(e))
    .filter(isCard);
  const pairs = [make.match(make.random.shuffle(list))].filter(isCard);
  later.push(...pairs, ...mix<Card>(book, back));
  const more = tips(blocks.slice(blocks.findIndex((b) => b.kind === "words")), [
    "p",
    "ul",
    "examples",
    "table",
    "ladder",
  ]);
  cards.push(...more);
  // This round is the longest one. All words of the unit come, and then at least five questions.
  return [...cards, ...fit(cards, later, Math.max(LONGEST, 50 + cards.reduce((sum, c) => sum + secondsOf(c), 0)))];
}

const newWord = (e: Entry): Card => ({
  kind: "new",
  item: e.id,
  text: e.text,
  reading: e.reading,
  meaning: e.meaning,
  example: e.example,
  picture: e.picture,
});

function build(source: Source, make: Maker): Card[] {
  const { blocks } = stepsOf(source.unit).step.build;
  const cards: Card[] = [];
  const book: Quiz[] = [];
  let title: Text | undefined;
  for (const block of blocks) {
    if (block.kind === "h3" || block.kind === "h2") title = block.title;
    else if (block.kind === "mistake") cards.push(make.better(block));
    else if (block.kind === "exercise" || block.kind === "try") book.push(...make.book(block));
    else {
      cards.push(tip([block], title));
      title = undefined;
      if (block.kind === "pattern") cards.push(...[make.pattern(block)].filter(isCard));
    }
  }
  const examples = new Set(of(blocks, "examples").flatMap((b) => b.rows.map((r) => `s:${plain(r.text)}`)));
  const lines = make.random
    .shuffle(unique(make.lines))
    .sort((a, b) => Number(examples.has(b.id)) - Number(examples.has(a.id)));
  const orders = lines.map((e) => make.order(e.text, { ask: "order", item: e.id, prompt: e.meaning })).filter(isCard);
  const gaps = [...lines]
    .reverse()
    .map((e) => make.gap(e))
    .filter(isCard);
  return [...cards, ...fit(cards, mix<Card>(book, orders.slice(0, 4), gaps.slice(0, 5)))];
}

function speak(source: Source, make: Maker): Card[] {
  const { blocks } = stepsOf(source.unit).step.speak;
  const cards: Card[] = [];
  const talks = of(blocks, "talk");
  const first = blocks.indexOf(talks[0] as Block);
  for (const block of talks.slice(0, 1)) {
    cards.push(chatOf(blocks, block));
    const next = blocks[first + 1];
    if (next?.kind === "p") cards.push(tip([next]));
  }
  const mine = new Set(talks.flatMap((b) => b.rows.map((r) => r.text)));
  const lines = make.random.shuffle(unique(make.lines.filter((e) => mine.has(e.text))));
  const asked = lines.map((e, i) => (i % 2 ? make.gap(e) : make.word(e))).filter(isCard);
  const tunes: Card[] = [...of(blocks, "tones"), ...of(blocks, "pitch")].flatMap((b) =>
    b.rows.map((row): Card => ({ kind: "tune", row })),
  );
  const say: Card[] = of(blocks, "say").flatMap((b) => {
    const pairs = b.rows.map((texts): Card => {
      const heard = texts.filter((x) => make.sounds.of(plain(x)));
      const text = make.random.pick(heard);
      return text && heard.length === texts.length
        ? { kind: "choose", ask: "heard", options: texts, right: texts.indexOf(text), target: true, heard: plain(text) }
        : { kind: "say", texts, about: b.text };
    });
    // One pair is always for the voice of the learner.
    const [one] = b.rows;
    return one && pairs[0]?.kind === "choose"
      ? [...pairs.slice(1, 4), { kind: "say", texts: one, about: b.text } as Card]
      : pairs.slice(0, 4);
  });
  const book = of(blocks, "exercise").flatMap((b) => make.book(b));
  cards.push(...asked.slice(0, 3), ...tunes, ...say.slice(0, 4));
  const rest = fit(cards, mix<Card>(book, asked.slice(3, 6)), LONGEST - 50);
  const talk = talks[0];
  const me = talk && playerOf(talk);
  return [...cards, ...rest, ...(talk && me ? [{ kind: "play", me, rows: talk.rows } as Card] : [])];
}

/** The person whom the learner plays: the second one who speaks, with at least two lines. */
function playerOf(talk: BlockOf<"talk">): string | undefined {
  const people = [...new Set(talk.rows.map((r) => r.who))];
  const lines = (who: string) => talk.rows.filter((r) => r.who === who).length;
  return people.sort((a, b) => lines(b) - lines(a)).find((who) => lines(who) > 1);
}

function read(source: Source, make: Maker): Card[] {
  const { blocks } = stepsOf(source.unit).step.read;
  const cards: Card[] = [];
  const late: Card[] = [];
  let see: Block | undefined;
  let title: Text | undefined;
  let text: Block[] = [];
  for (const block of blocks) {
    if (block.kind === "h3" || block.kind === "h2") title = block.title;
    else if (block.kind === "p") text.push(block);
    else if (block.kind === "real") {
      cards.push({ kind: "show", blocks: [...text, block], ...(title && { title }) });
      see = block;
      text = [];
    } else if (block.kind === "story") {
      if (text.length) cards.push(tip(text));
      text = [];
      cards.push({ kind: "story", title: block.title ?? [], meaning: block.meaning, rows: block.rows });
      see = block;
      const glosses = block.rows.flatMap((r) => r.glosses);
      late.push(...glossCards(glosses, make));
    } else if (block.kind === "exercise" || block.kind === "try") {
      if (text.length && see?.kind !== "story") cards.push(tip(text));
      if (see?.kind !== "story") text = [];
      cards.push(...make.book(block, see));
    } else {
      cards.push(tip([...text, block], title));
      text = [];
    }
    if (block.kind !== "h3" && block.kind !== "h2" && block.kind !== "p") title = undefined;
  }
  // The last text of this step asks the learner to read the story again.
  const story = of(blocks, "story")[0];
  if (text.length && !story) cards.push(tip(text));
  const again: Card[] = story ? [{ kind: "read", blocks: [...text, story], title: story.title ?? [] }] : [];
  // A story with no questions and no new words of its own asks for words of the unit.
  if (story && !late.length && !cards.some(isQuiz)) {
    const inStory = simple(story.rows.map((r) => plain(r.text)).join(" "));
    const own = make.random.shuffle(make.words);
    const here = own.filter((e) => find(inStory, plain(e.text)) >= 0);
    late.push(
      ...unique([...here, ...own])
        .map((e) => make.meaning(e))
        .filter(isCard),
    );
  }
  return [...cards, ...fit([...cards, ...again], late.slice(0, 4)), ...again];
}

/** The new words of the story, one time from the text to the meaning. */
function glossCards(glosses: readonly Gloss[], make: Maker): Card[] {
  const entries = glosses
    .filter((g) => !/\.\.\./.test(plain(g.text)))
    .map(
      (g, i): Entry => ({
        ...g,
        id: `w:${plain(g.text)}`,
        reading: [],
        short: g.meaning,
        example: [],
        picture: "",
        group: "story",
        unit: 0,
        glosses: [],
        who: String(i),
      }),
    );
  return make.random
    .shuffle(entries)
    .map((e) => make.gloss(e, entries))
    .filter(isCard);
}

const HEAR = new RegExp(`^(?:${wordList("hear").join("|")})`, "ui");

/** What the unit promised. 'Hear two tones' needs a sound. */
const canOf = (blocks: readonly Block[], make: Maker) =>
  of(blocks, "can")
    .flatMap((b) => b.rows)
    .filter(
      (r) =>
        !HEAR.test(plain(r.goal)) ||
        plain(r.text)
          .split(/[,\uff0c\u3001]/u)
          .some((x) => make.sounds.of(x)),
    );

const MOST_CAN = 5;

function write(source: Source, make: Maker): Card[] {
  const { step, after } = stepsOf(source.unit);
  const { blocks } = step.write;
  const cards: Card[] = [];
  const signs = [...of(blocks, "strokes"), ...of(blocks, "signs")].flatMap((b): Sign["row"][] => b.rows);
  cards.push(
    ...signs
      .filter((r) => source.strokes.has(plain(r.text)))
      .slice(0, 4)
      .map((row): Card => ({ kind: "sign", row })),
  );
  const typed = make.canType
    ? make.random
        .shuffle(make.words)
        .map((e) => make.type(e))
        .filter(isCard)
    : [];
  const book = of(blocks, "exercise").flatMap((b) => make.book(b));
  cards.push(...mix<Card>(book.slice(0, 5), typed.slice(0, Math.max(2, 6 - book.length))));
  let title: Text | undefined;
  for (const block of blocks) {
    if (block.kind === "h3" || block.kind === "h2") title = block.title;
    if (block.kind === "real") cards.push({ kind: "show", blocks: [block], ...(title && { title }) });
    if (block.kind === "write") cards.push({ kind: "free", block });
  }
  // The last unit has a row for each unit of the book. A few of them are enough for one round.
  const can = canOf(after, make);
  const chosen = can.length > MOST_CAN ? make.random.shuffle(can).slice(0, MOST_CAN) : can;
  cards.push(...chosen.map((r) => make.think("can", r.goal, r.text)));
  const end = after.filter((b) => b.kind === "culture" || b.kind === "task" || b.kind === "next");
  return [...cards, ...end.map((b): Card => ({ kind: "after", blocks: [b] }))];
}

const MAKE: Record<Skill, (source: Source, make: Maker) => Card[]> = { listen, words, build, speak, read, write };

/** What the learner can say after the round: three sentences or words with their meanings. */
function nowOf(source: Source, make: Maker, skill: Skill): Gloss[] {
  const { step, after } = stepsOf(source.unit);
  if (skill === "words") {
    const good = make.words.filter((e) => !hasTarget(e.short));
    return make.random
      .shuffle(good)
      .slice(0, 3)
      .map((e) => ({ text: e.text, meaning: e.short }));
  }
  const { blocks } = step[skill];
  const texts = new Set(
    blocks.flatMap((b) => (b.kind === "talk" || b.kind === "examples" ? b.rows.map((r) => r.text) : [])),
  );
  const own = unique(make.lines.filter((e) => texts.has(e.text)));
  if (own.length > 2) {
    // The longer sentences say more. The first one of the dialogue stays first.
    const best = [...own].sort((a, b) => plain(b.meaning).length - plain(a.meaning).length).slice(0, 3);
    return own.filter((e) => best.includes(e)).map((e) => ({ text: e.text, meaning: e.short }));
  }
  const can = canOf(after, make).map((r) => ({ text: r.text, meaning: r.goal }));
  return skill === "write" ? can.slice(-3) : can.slice(0, 3);
}

/** An item of an earlier unit or step that the learner must see again. */
export interface Due {
  id: ItemId;
  /** How often it was right on different days. */
  level: number;
}

/** Cards for items that the learner knows from an earlier round. A strong item asks for more: to write it. */
export function again(due: readonly Due[], make: Maker, entries: readonly Entry[]): Quiz[] {
  return due
    .map(({ id, level }) => {
      const entry = entries.find((e) => e.id === id);
      if (!entry) return undefined;
      const typed = level > 1 && make.canType && id.startsWith("w") ? make.type(entry) : undefined;
      return (
        typed ??
        (level > 0
          ? (make.word(entry) ?? make.meaning(entry))
          : (make.meaning(entry, { ear: true }) ?? make.word(entry)))
      );
    })
    .filter(isCard);
}

export function entriesOf(units: readonly Unit[]): Entry[] {
  return units.flatMap((u) => [...wordsOf(u), ...linesOf(u)]);
}

/** The book and the program can ask for the same sentence. One time is enough. */
function once(cards: readonly Card[]): Card[] {
  const seen = new Set<string>();
  return cards.filter((card) => {
    if (card.kind !== "order") return true;
    const key = plain(card.full)
      .toLowerCase()
      .replace(/[^\p{L}\p{M} ]/gu, "");
    return !seen.has(key) && seen.add(key);
  });
}

/** One round. `due` has the items to repeat, and at most five of them open the round. */
export function roundOf(source: Source, skill: Skill, seed = "", due: readonly Due[] = []): Round {
  const make = new Maker(source, `${skill} ${seed}`);
  const own = MAKE[skill](source, make);
  const starts = own.filter((c) => c.kind === "think" && c.ask === "recall").length;
  const old = starts ? [] : again(due.slice(0, 4), make, entriesOf([source.unit, ...source.before]));
  return { skill, cards: once([...old, ...own]), now: nowOf(source, make, skill) };
}

export function reviewOf(source: Source, due: readonly Due[], seed: string): Round {
  const make = new Maker(source, `review ${seed}`);
  const cards = again(due.slice(0, 20), make, entriesOf([source.unit, ...source.before]));
  return { skill: "review", cards, now: [] };
}

export const roundsOf = (source: Source): Round[] => SKILLS.map((skill) => roundOf(source, skill));
