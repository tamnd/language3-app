// Make the exercises of a unit. docs/lessons.md says which rules give each exercise one right answer.

import { Random } from "../exercises/random.ts";
import type { Ask, Card, Choose, Match, Order, Quiz, Source, Think, TypeIn } from "./cards.ts";
import type { Block, BlockOf, ExerciseItem, Gloss, Text } from "./data.ts";
import { type Entry, linesOf, mixed, sensesOf, twins, wordsOf } from "./pool.ts";
import { Sounds } from "./sounds.ts";
import { find, fold, hasTarget, pieces, plain, sentence, simple, targets, tokens } from "./text.ts";
import { rulesOf, wordList, wordSet } from "./words.ts";

const MOVES = wordSet("moves");
const PERSONS = wordSet("persons");
const CHOICES = wordSet("choices");
const DEMONSTRATIVES = wordSet("these");
const LINKS = wordSet("links");
const TAILS = wordSet("tails");
const NAMES = wordSet("name");
const GREETINGS = wordSet("greet");
/** A text with the letters of a usual keyboard. */
const KEYBOARD = /^[\p{sc=Latn}\p{sc=Zyyy}\p{sc=Zinh}]+$/u;
const OPTIONS = 4;

type Exercise = BlockOf<"exercise"> | BlockOf<"try">;

export class Maker {
  readonly sounds: Sounds;
  readonly random: Random;
  readonly words: Entry[];
  readonly lines: Entry[];
  /** The words of this unit and of the units before it. */
  readonly all: Entry[];
  readonly #twins: Set<string>;
  readonly #compounds: string[];
  readonly #names: Set<string>;
  readonly #known: Set<string>;
  readonly #rules: ReturnType<typeof rulesOf>;
  /** The learner can write each word of the unit with the letters of a usual keyboard. The other scripts need another keyboard. */
  readonly canType: boolean;

  constructor({ unit, before }: Source, seed: string) {
    this.random = new Random(`${unit.book.name} ${unit.unit} ${seed}`);
    this.sounds = new Sounds([unit, ...before]);
    this.words = wordsOf(unit);
    this.lines = linesOf(unit);
    this.all = [...this.words, ...before.flatMap(wordsOf)];
    this.#twins = twins(this.all);
    this.#rules = rulesOf(unit.book.target);
    this.canType = this.words.every((e) => KEYBOARD.test(plain(e.text)));
    this.#names = new Set(Object.values(unit.people).flatMap((p) => fold(plain(p.name)).split(" ")));
    const known = [
      ...this.all.map((e) => plain(e.text)),
      ...[unit, ...before].flatMap(linesOf).flatMap((e) => e.glosses.map((g) => plain(g.text))),
      ...Object.values(unit.people).map((p) => plain(p.name)),
    ];
    this.#compounds = known.filter((x) => x.includes(" "));
    this.#known = new Set([...this.#names, ...wordList("alone"), ...known.filter((x) => !x.includes(" ")).map(fold)]);
  }

  #heard(text: Text, who?: string): string | undefined {
    const flat = plain(text);
    return this.sounds.of(flat, who) && flat;
  }

  #others(entry: Entry, pool: readonly Entry[]): Entry[] {
    const out: Entry[] = [];
    // The words of the same group are the best wrong answers, because they are of the same kind.
    const ranked = this.random.shuffle(pool).sort((a, b) => far(a, entry) - far(b, entry));
    for (const other of ranked) {
      if (out.length === OPTIONS - 1) break;
      if (!mixed(entry, other) && !out.some((x) => mixed(x, other))) out.push(other);
    }
    return out;
  }

  #choose(options: readonly Text[], right: Text, rest: Omit<Choose, "kind" | "options" | "right">): Choose {
    const mixedUp = this.random.shuffle(options);
    return { kind: "choose", ...rest, options: mixedUp, right: mixedUp.indexOf(right) };
  }

  /** The learner reads or hears a word or a sentence and chooses its meaning. */
  meaning(entry: Entry, { ear = false } = {}): Choose | undefined {
    const others = this.#others(entry, this.#poolOf(entry));
    if (others.length < 2) return undefined;
    const heard = this.#heard(entry.text, entry.who);
    const rest: Omit<Choose, "kind" | "options" | "right"> = { ask: "meaning", item: entry.id, target: false };
    if (heard) rest.heard = heard;
    if (!ear || !heard) rest.prompt = entry.text;
    else rest.reason = entry.text;
    return this.#choose([entry.short, ...others.map((e) => e.short)], entry.short, rest);
  }

  /** The learner reads the meaning and chooses the word or the sentence. */
  word(entry: Entry): Choose | undefined {
    const others = this.#others(entry, this.#poolOf(entry));
    if (others.length < 2) return undefined;
    const ask = entry.id.startsWith("w") ? "word" : "line";
    const rest = { ask, item: entry.id, target: true, prompt: entry.short } as const;
    return this.#choose([entry.text, ...others.map((e) => e.text)], entry.text, rest);
  }

  /** The learner hears a word or a sentence and chooses it. */
  heard(entry: Entry): Choose | undefined {
    const heard = this.#heard(entry.text, entry.who);
    const others = this.#others(entry, this.#poolOf(entry));
    if (!heard || others.length < 2) return undefined;
    const rest = { ask: "heard", item: entry.id, target: true, heard, reason: entry.short } as const;
    return this.#choose([entry.text, ...others.map((e) => e.text)], entry.text, rest);
  }

  /** A word of the story and its meaning. The other words of the story are the wrong answers. */
  gloss(entry: Entry, pool: readonly Entry[]): Choose | undefined {
    const others = this.#others(
      entry,
      pool.filter((e) => e !== entry),
    );
    if (others.length < 2) return undefined;
    const rest = { ask: "meaning", target: false, prompt: entry.text } as const;
    return this.#choose([entry.short, ...others.map((e) => e.short)], entry.short, rest);
  }

  #poolOf = (entry: Entry) => (entry.id.startsWith("w") ? this.all : this.lines).filter((e) => e.id !== entry.id);

  /** A sentence with a gap. The meaning of the missing word is on the screen, so only one word fits. */
  gap(line: Entry): Choose | undefined {
    if (broken(line)) return undefined;
    const glosses: Gloss[] = [...line.glosses, ...this.all];
    const parts = pieces(line.text, glosses);
    const places = this.random.shuffle(parts.flatMap((p, i) => (p.gloss ? [i] : [])));
    for (const at of places) {
      const part = parts[at];
      const entry = this.all.find(
        (e) => e === (part?.gloss as unknown) || (part && plain(e.text) === plain(part.text)),
      );
      if (
        !part ||
        !entry ||
        !parts.some((p, i) => i !== at && simple(plain(p.text))) ||
        // 'Where's' is one word for the eye.
        /^[\u2019']/u.test(plain(parts[at + 1]?.text ?? [])) ||
        this.#twins.has(fold(plain(entry.text)))
      )
        continue;
      const [here, base] = [plain(part.text), plain(entry.text)];
      // A capital that belongs to the word gives the answer away or shows another word.
      if (here !== base && !(at === 0 && here.slice(1) === base.slice(1))) continue;
      if (parts.filter((p) => fold(plain(p.text)) === fold(base)).length > 1 || targets(entry.short).length) continue;
      const others = this.#others(
        entry,
        this.all.filter((e) => e.id !== entry.id),
      );
      if (others.length < 2) continue;
      const prompt = parts.flatMap((p, i): Text => (i === at ? [{ blank: 3 }] : p.text));
      const rest: Omit<Choose, "kind" | "options" | "right"> = {
        ask: "missing",
        item: entry.id,
        target: true,
        prompt: [{ target: prompt }],
        help: line.meaning,
        clue: entry.short,
      };
      return this.#choose([entry.text, ...others.map((e) => e.text)], entry.text, rest);
    }
    return undefined;
  }

  /** Two sentences, and one of them is the usual mistake. */
  better(block: BlockOf<"mistake">): Choose {
    const rest = { ask: "better", target: true, reason: block.why } as const;
    return this.#choose([block.yes, block.no], block.yes, rest);
  }

  /** Put the words of a sentence in order. */
  order(text: Text, rest: Omit<Order, "kind" | "tiles" | "right" | "also" | "end" | "full">): Order | undefined {
    const cut = this.#rules.fixedOrder
      ? tokens(text, this.#compounds, this.#rules.syllables ? this.#known : undefined)
      : undefined;
    if (!cut || cut.tokens.length < 3 || cut.tokens.length > 7) return undefined;
    const flat = cut.tokens.map((x) => fold(plain(x)));
    if (flat.some((x) => MOVES.has(x)) || new Set(flat).size !== flat.length) return undefined;
    // 'Tea or coffee' and 'coffee or tea' are both right.
    if (rest.ask !== "order" || rest.item) if (flat.some((x) => CHOICES.has(x))) return undefined;
    // A greeting with two persons can go from each of them to the other. Only a pattern or a scene says who speaks.
    if (
      rest.ask === "order" &&
      rest.item &&
      flat.some((x) => GREETINGS.has(x)) &&
      flat.filter((x) => PERSONS.has(x)).length > 1
    )
      return undefined;
    const first = plain(cut.tokens[0] as Text);
    // A capital at the start would show the first word. A name keeps its capital.
    const isName =
      !this.#compounds.concat(this.all.map((e) => plain(e.text))).some((w) => w === lower(first)) &&
      !SMALL_START.has(first);
    const words = isName ? cut.tokens : [[lower(first)] as Text, ...cut.tokens.slice(1)];
    const shown = cut.tokens[0]?.some((x) => typeof x !== "string") ? cut.tokens : words;
    const places = shown.map((_, i) => i);
    let mix = this.random.shuffle(places);
    if (mix.every((x, i) => x === i)) mix = [...places.slice(1), 0];
    return {
      kind: "order",
      ...rest,
      tiles: mix.map((i) => shown[i] as Text),
      right: places.map((i) => mix.indexOf(i)),
      also: others(shown.map(plain), this.#names),
      end: cut.end,
      full: text,
    };
  }

  pattern(block: BlockOf<"pattern">): Order | undefined {
    const text = block.parts.flatMap((x, i): Text => (i ? [this.#rules.noSpaces ? "" : " ", ...x] : x));
    const prompt = block.meanings.flatMap((x, i): Text => (i ? [" \u00b7 ", ...x] : x));
    return this.order(
      text.filter((x) => x !== ""),
      { ask: "order", prompt },
    );
  }

  match(entries: readonly Entry[]): Match | undefined {
    const good: Entry[] = [];
    for (const entry of entries) if (good.length < OPTIONS && !good.some((x) => mixed(x, entry))) good.push(entry);
    if (good.length < 3) return undefined;
    return { kind: "match", ask: "pairs", pairs: good.map((e) => ({ item: e.id, left: e.text, right: e.short })) };
  }

  /** The learner types a word. Each word of the book with the same meaning is right too. */
  type(entry: Entry): TypeIn | undefined {
    const flat = plain(entry.text);
    if (hasTarget(entry.short) || flat.split(" ").length > 4 || /[()/~\u2026]|\.\.\./u.test(flat + plain(entry.short)))
      return undefined;
    const [sense] = sensesOf(entry.short);
    const same = this.all.filter((e) => e.id !== entry.id && sensesOf(e.short)[0] === sense).map((e) => plain(e.text));
    // 'free, freed' has two forms, and each one is right.
    const forms = flat.includes(",") ? flat.split(/\s*,\s*/) : [];
    const rest = { ask: "type", item: entry.id, prompt: entry.short } as const;
    return { kind: "type", ...rest, answers: [flat, ...forms, ...same], full: entry.text };
  }

  /** The exercises of the book, each item as one card. A card that no program can check is for the learner to check. */
  book(block: Exercise, see?: Block): Quiz[] {
    const about = block.text.flatMap((b) => ("rows" in b && b.kind === "p" ? b.rows : []));
    const items = block.items.filter((x) => x.answer);
    const labels = this.#labels(items);
    const gaps = this.#gapWords(items, about);
    const out: Quiz[] = [];
    for (const [i, item] of items.entries()) {
      const base: { ask: Ask; title?: Text; about: Text[] } = { ask: "book", about };
      if (block.title) base.title = block.title;
      const card = this.#item(item, block, labels?.[i], labels, gaps, base, see);
      if (card) out.push(card);
    }
    return out;
  }

  #item(
    item: ExerciseItem,
    block: Exercise,
    label: Text | undefined,
    labels: Text[] | undefined,
    gaps: Text[],
    base: { ask: Ask; title?: Text; about: Text[] },
    see?: Block,
  ): Quiz | undefined {
    const answer = item.answer as NonNullable<ExerciseItem["answer"]>;
    const right = answer.right[0]?.length === 1 ? answer.right[0][0] : undefined;
    const said = item.heard ? this.#heard(item.heard) : undefined;
    const blank = !plain(item.text).replace(/[_\s$]/g, "");
    const reason = restOf(answer.text, right);
    const rest: Omit<Choose, "kind" | "options" | "right"> = { ...base, target: false };
    if (reason) rest.reason = reason;
    const same = item.heard && right && simple(plain(right)) === simple(plain(item.heard));
    const showsAnswer = item.heard && !said && (same || plain(answer.text).includes(plain(item.heard)));
    if (said) rest.heard = said;
    if (!blank) rest.prompt = item.text;
    else if (item.heard && !said) rest.prompt = [{ target: item.heard }];

    if (item.heard && !said && !blank) rest.help = [{ target: item.heard }];
    if (item.heard && !said) rest.mute = true;

    const think = (block?: Block): Think => {
      const { reason: _, ...bare } = omit(rest);
      const card: Think = { kind: "think", ...bare, answer: answer.text };
      if (item.heard && !said && blank) card.prompt = [{ target: item.heard }];
      if (block) card.see = block;
      return card;
    };
    // 'accendit and everrit' is an answer with two parts. The learner compares it.
    if (right && isPair(answer.text)) return think(see);

    // `bank`: the answer is one of the words of the bank.
    if (block.bank.length > 2) {
      const flat = plain(answer.text);
      const hits = block.bank.filter(
        (x) => flat.startsWith(plain(x)) || simple(` ${flat} `).startsWith(simple(plain(x))),
      );
      const inside = hits.length ? hits : block.bank.filter((x) => right && plain(right).includes(plain(x)));
      const best = inside.sort((a, b) => plain(b).length - plain(a).length)[0];
      if (!best || (item.heard && !said && (same || find(plain(item.heard), plain(best)) >= 0))) return undefined;
      const wrong = this.random.shuffle(distinct(block.bank).filter((x) => plain(x) !== plain(best))).slice(0, 4);
      return this.#choose([best, ...wrong], best, { ...rest, target: right !== undefined });
    }
    // `a or b`: the answer is one of the words of the item.
    const listed = right ?? sentence(answer.text);
    const list = listOf(item.text).filter((x) => plain(x));
    const hit = list.find((x) => simple(plain(x)) === simple(plain(listed)));
    if (hit && list.length > 1) {
      if (item.heard && !said) return undefined;
      const { prompt: _, ...bare } = rest;
      const gap = targets(item.text).some(hasGap);
      const lead = gap ? item.text : (leadOf(item.text) ?? (asks(item.text) ? item.text : undefined));
      return this.#choose(list, hit, { ...bare, ...(lead && { prompt: lead }), target: true });
    }
    // Each item asks for one of a few answers, such as "A question" or "A name".
    if (label && labels) {
      const all = unique(labels);
      if (showsAnswer && same) return undefined;
      const wrong = this.random.shuffle(all.filter((x) => plain(x) !== plain(label))).slice(0, 3);
      return this.#choose([label, ...wrong], label, { ...rest, ...reasonAfter(answer.text, label, item.heard) });
    }
    if (same) {
      if (!said) return undefined;
      if (!this.canType && !this.#rules.readings)
        return { kind: "think", ...omit(rest), ask: "dictation", answer: answer.text };
      return {
        kind: "type",
        ...omit(rest),
        ask: "dictation",
        heard: said,
        answers: [plain(right as Text)],
        full: right as Text,
      };
    }
    // 'danco, a dance: Vi _.' gives the word, so the learner makes the form.
    if (this.canType && right && answer.right.length === 1 && !item.heard && leadOf(item.text) && inGap(item.text)) {
      return { kind: "type", ...omit(rest), answers: [plain(right)], full: right };
    }
    // A gap in a sentence. The words of the other gaps are the wrong answers.
    if (right && answer.right.length === 1 && inGap(item.text) && gaps.length > 2 && !item.heard) {
      const small = lowerText(right);
      const wrong = this.random.shuffle(gaps.filter((x) => simple(plain(x)) !== simple(plain(right)))).slice(0, 3);
      if (wrong.length > 1) return this.#choose([small, ...wrong], small, { ...rest, target: true, prompt: item.text });
    }
    if (right && answer.right.length === 1 && !item.heard) {
      const order = this.order(right, omit(rest));
      if (order) return order;
    }
    return think(see);
  }

  /** The label of each item, when all items are the same question with a few short answers. */
  #labels(items: readonly ExerciseItem[]): Text[] | undefined {
    // The answer of a dictation is what the learner hears.
    const echo = ({ heard, answer }: ExerciseItem) =>
      heard && simple(plain(answer?.text ?? [])) === simple(plain(heard));
    if (this.canType && items.every(echo)) return undefined;
    const heard = items.every((x) => x.heard && !plain(x.text).replace(/[_\s$]/g, ""));
    if (!heard || items.length < 3 || items.some((x) => x.answer?.right.length)) {
      const closed = items.every((x) => x.heard && x.answer?.right.length === 1);
      if (!closed || !heard) return undefined;
    }
    const labels = items.map((x) => labelOf(x.answer?.text ?? []));
    if (labels.some((x) => !plain(x) || plain(x).length > 40)) return undefined;
    // "5" and "5 beats" are one answer.
    const flat = labels.map(plain);
    for (const [i, a] of flat.entries()) {
      const long = flat.findIndex((b) => /^\d/.test(a) && b.startsWith(`${a} `));
      if (long >= 0) labels[i] = labels[long] as Text;
    }
    const some = unique(labels);
    return some.length > 1 && some.length < 6 ? labels : undefined;
  }

  #gapWords(items: readonly ExerciseItem[], about: readonly Text[]): Text[] {
    const answers = items.flatMap((x) => (inGap(x.text) ? (x.answer?.right ?? []).slice(0, 1).flat() : []));
    return unique(
      [
        ...answers,
        ...about
          .map(sentence)
          .flatMap(targets)
          .filter((x) => plain(x).length < 12 && answers.length > 0),
      ].map(lowerText),
    );
  }

  /** Four questions about older units, or the lines of `can`. */
  think(ask: "recall" | "can", prompt: Text, answer: Text): Think {
    const heard = this.#heard(answer);
    return { kind: "think", ask, prompt, answer, ...(heard && { heard }) };
  }
}

const SMALL_START = wordSet("starts");
const lower = (text: string) => (/^I(\u2019|'|$)/.test(text) ? text : text.slice(0, 1).toLowerCase() + text.slice(1));

/** 'What's' as a word for a gap in the middle of a sentence. */
function lowerText(text: Text): Text {
  const [first] = text;
  return typeof first === "string" && SMALL_START.has(first.split(/[\u2019' ]/)[0] as string)
    ? [lower(first), ...text.slice(1)]
    : text;
}

const unique = (texts: readonly Text[]): Text[] => {
  const seen = new Set<string>();
  return texts.filter((x) => {
    const key = simple(plain(x));
    return key && !seen.has(key) && seen.add(key);
  });
};

/** The texts of a list, each one time. 'Sie' and 'sie' are two. */
const distinct = (texts: readonly Text[]): Text[] =>
  texts.filter((x, i) => texts.findIndex((y) => plain(y) === plain(x)) === i);

const JOINS = new Set([...wordList("joins"), ...",;/\uff0c\u3001\uff1b"]);
/** An answer with two texts that belong together. */
const isPair = ([, join, next]: Text): boolean =>
  typeof join === "string" && JOINS.has(join.trim()) && typeof next === "object" && "target" in next;

/** The words between the options of a list. A language with no spaces has no space there. */
const BETWEEN = new RegExp(
  [...wordSet("choices"), ...wordSet("either")]
    .map((x) => (/^\p{sc=Latn}/u.test(x) ? `(?<!\\p{L})${x}(?!\\p{L})` : x))
    .join("|"),
  "giu",
);

/** The item says more than the words of its list: 'Which word does Mai get, *Sie* or *du*?' */
const asks = (text: Text): boolean => text.some((x) => typeof x === "string" && /\p{L}/u.test(x.replace(BETWEEN, "")));

/** The other orders that are right: the word for a name before the person or after it, and 'My father is Minh' for 'Minh is my father'. */
function others(words: readonly string[], people: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const add = (x: readonly string[]) => out.push(simple(x.join(" ")));
  const flat = words.map(fold);
  const name = flat.findIndex((x) => NAMES.has(x));
  if (name > 0)
    add([...words.slice(0, name - 1), words[name] as string, words[name - 1] as string, ...words.slice(name + 1)]);
  if (name === 0 && words[1] && !LINKS.has(flat[1] ?? "")) add([words[1], words[0] as string, ...words.slice(2)]);
  const link = flat.findIndex((x) => LINKS.has(x));
  const tail = flat.findIndex((x) => TAILS.has(x));
  const end = tail < 0 ? words.length : tail;
  const [left, right] = [flat.slice(0, Math.max(link, 0)), flat.slice(link + 1, end)];
  // The two sides can change their places only when each one names a person or a thing.
  const isName = (side: readonly string[]) =>
    side.some((x) => PERSONS.has(x) || x.split(" ").some((y) => people.has(y)));
  const free = name < 0 && !left.some((x) => DEMONSTRATIVES.has(x)) && isName(left) && isName(right);
  if (free) add([...words.slice(link + 1, end), words[link] as string, ...words.slice(0, link), ...words.slice(end)]);
  return out;
}

/** A sentence that stops in the middle, or that has a note in the place of its meaning. */
export const broken = (line: Entry): boolean => /\.\.\.|\u2026|^\(/u.test(plain(line.meaning) + plain(line.text));

const far = (a: Entry, b: Entry) => (a.group === b.group ? 0 : a.unit === b.unit ? 1 : 2);

/** The text of an answer after the part that is right. */
function restOf(text: Text, right: Text | undefined): Text | undefined {
  if (!right) return undefined;
  const rest = text.slice(1);
  const [first] = rest;
  if (typeof first === "string") rest[0] = first.replace(/^[\s.,;:\uff1a\uff0c\u3002]+/u, "");
  return plain(rest).trim().length > 1 ? rest : undefined;
}

function labelOf(text: Text): Text {
  const label = until1(text);
  const flat = plain(label).trim();
  return [flat];
}

/** The first part of an answer: until a point, a colon or a comma. */
function until1(text: Text): Text {
  const flat = plain(text);
  const at = flat.search(/[:\uff1a.\u3002;,\uff0c](?=\s|$)|[\u3002\uff1a\uff0c]/u);
  return [at < 0 ? flat : flat.slice(0, at)];
}

/** The rest of the answer behind its label, when it says more than what the learner heard. */
function reasonAfter(text: Text, label: Text, heard: Text = []): { reason?: Text } {
  const [all, first] = [simple(plain(text)), simple(plain(label))];
  const rest = all.slice(first.length).trim();
  return !all.startsWith(first) || (rest && rest !== simple(plain(heard))) ? { reason: text } : {};
}

const COMMA = /\s*[,/\uff0c\u3001]\s*/u;
const COMMA_OR = new RegExp(
  `${COMMA.source}|\\s+(?:${[...wordList("either"), ...wordList("eitherInList")].join("|")})\\s+`,
  "u",
);

const hasGap = (text: Text): boolean => plain(text).includes("_");

/** The words of '*he* or *she*?', of '*tea, milk, rice*', of 'Cat: *cat* / *cot*' and of '*_ he is old, he works.* (*though*, *despite*)'. */
function listOf(text: Text): Text[] {
  const all = targets(text);
  // A sentence with a gap is the question, and not one of the words.
  const parts = all.length > 1 ? all.filter((x) => !hasGap(x)) : all;
  if (parts.length > 1) return parts;
  if (all.length > 1 && !parts.length) return [];
  const flat = parts[0]
    ? plain(parts[0])
    : plain(
        leadOf(text)
          ? [
              plain(text)
                .split(/[:\uff1a] /u)
                .slice(1)
                .join(": "),
            ]
          : text,
      );
  if (/[?\uff1f!\uff01\u3002]/u.test(flat)) return [];
  const list = flat.split(parts[0] ? COMMA : COMMA_OR);
  return list.length > 1 && list.every((x) => x && x.split(" ").length < 4) ? list.map((x) => [x]) : [];
}

function leadOf(text: Text): Text | undefined {
  const [first] = text;
  const at = typeof first === "string" ? first.search(/[:\uff1a] ?/u) : -1;
  return at > 0 ? [(first as string).slice(0, at)] : undefined;
}

/** A gap with a space or an end on each side, in a sentence of the target language. */
const inGap = (text: Text): boolean => {
  const flat = plain(text);
  return (
    hasTarget(text) &&
    /(^|[\s\u201c"])_(?=[\s.,!?\u201d"\uff1f\u3002]|$)/u.test(flat) &&
    flat.split("_").length === 2 &&
    !/[:\uff1a]\s*_\s*$/u.test(flat)
  );
};

const omit = ({
  target: _,
  ...rest
}: Omit<Choose, "kind" | "options" | "right">): Omit<Choose, "kind" | "options" | "right" | "target"> => rest;

export const isCard = <T extends Card>(card: T | undefined): card is T => card !== undefined;
