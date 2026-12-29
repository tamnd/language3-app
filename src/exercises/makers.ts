// One maker for each type. It gives the exercises, or the reason why the unit cannot have them.

import { distance } from "../align.ts";
import type { Line } from "../types.ts";
import type { Contrast, FullQuestion, FullSentence, FullWord } from "./course.ts";
import type { Random } from "./random.ts";
import { needsKeyboard } from "./script.ts";
import type { Change, Made, Type } from "./types.ts";
import { near, right, type Source, short } from "./unit.ts";

/** The most exercises of a type in one unit. The types that are not here follow the number of words or questions. */
const MOST = { script: 8, sound: 3, "hear-pick": 6, dictation: 4, tiles: 3, change: 4, "answer-aloud": 4 };
const most = (source: Source, type: keyof typeof MOST) => (source.all ? Number.POSITIVE_INFINITY : MOST[type]);
const PAIRS = 5;
const OPTIONS = 4;
/** A longer sentence is a test of memory and not of the ear. */
const LONGEST = 10;

type Of<T extends Type> = Extract<Made, { type: T }>;
type Maker<T extends Type> = (source: Source, random: Random) => Of<T>[] | string;

/** Put the right option between the wrong ones. */
function choice(random: Random, answer: string, others: string[]) {
  const options = random.shuffle([answer, ...others]);
  return { options, answer: options.indexOf(answer), tries: options.length > 2 ? (2 as const) : (1 as const) };
}

/** Take texts that are not near the right one and not near each other. */
function others(random: Random, answer: string, from: string[], count = OPTIONS - 1): string[] {
  const out: string[] = [];
  for (const text of random.shuffle(from)) {
    if (out.length < count && ![answer, ...out].some((other) => near(other, text))) out.push(text);
  }
  return out;
}

const id = (source: Source, ...parts: (string | number)[]) => [source.unit.unit, ...parts].join("/");

/** One sentence, and not two that stand together. */
const single = ({ text }: FullSentence) => (text.match(/\p{Sentence_Terminal}+/gu) ?? []).length < 2;

const show: Maker<"show"> = (source) => {
  const made = source.fresh.flatMap((word): Of<"show">[] => {
    for (const sentence of source.unit.sentences) {
      const at = sentence.words.findIndex((_, i) => source.word(sentence, i) === word);
      if (at < 0) continue;
      return [
        {
          id: id(source, "show", word.id),
          type: "show",
          unit: source.unit.unit,
          trains: ["reading", "listening"],
          event: null,
          items: [word.id],
          needs: [],
          tries: 0,
          word: source.showWord(word),
          sentence: source.show(sentence),
          at,
        },
      ];
    }
    return [];
  });
  return made.length ? made : "no new word is in a sentence";
};

const match: Maker<"match"> = (source, random) => {
  const { language, fresh } = source;
  const same = (a: (typeof fresh)[number], b: (typeof fresh)[number]) =>
    language.normal(a.text) === language.normal(b.text) ||
    a.meanings.some((m) => b.meanings.some((n) => near(short(m), short(n))));
  // Put each word into the first set that has a place and no word with the same meaning.
  const sets: (typeof fresh)[] = [];
  for (const word of fresh) {
    const set = sets.find((s) => s.length < PAIRS && !s.some((other) => same(word, other)));
    if (set) set.push(word);
    else sets.push([word]);
  }
  // A review needs each word, so a word that is alone gets other words around it.
  for (const set of source.all ? sets.filter((s) => s.length === 1) : []) {
    for (const word of fresh) if (set.length < PAIRS && !set.some((other) => same(word, other))) set.push(word);
  }
  const good = sets.filter((set) => set.length > 1);
  const make = (set: typeof fresh, by: "meaning" | "sound", number: number): Of<"match"> => {
    const left = random.shuffle(set);
    const order = random.shuffle(left);
    return {
      id: id(source, "match", by, number),
      type: "match",
      unit: source.unit.unit,
      trains: by === "sound" ? ["reading", "listening"] : ["reading"],
      event: by === "sound" ? "hear" : "read",
      items: set.map((word) => word.id),
      needs: by === "sound" ? ["listen"] : [],
      tries: 2,
      by,
      left: left.map((word) => source.showWord(word)),
      right: order.map((word) => (by === "sound" ? word.text : (word.meanings[0] as string))),
      answer: left.map((word) => order.indexOf(word)),
    };
  };
  if (!good.length) return "the unit has fewer than two new words with different meanings";
  const heard = source.all ? good : good.slice(0, 1);
  return [...good.map((set, i) => make(set, "meaning", i + 1)), ...heard.map((set, i) => make(set, "sound", i + 1))];
};

interface Sign {
  word: FullWord;
  /** The name of the reading, and the reading itself. */
  reading: string;
  read: string;
}

const NO_READING = "the words have no reading that a learner of this unit sees";

/** The words with a reading that shows how to read the script. */
const signs = (source: Source, words: readonly FullWord[]): Sign[] =>
  words.flatMap((word) => {
    const reading = source.readingOf(word);
    return reading === undefined ? [] : [{ word, reading, read: word.readings?.[reading] as string }];
  });

/** Ask for the reading of one word, and for the text of the next one. */
const asks = (at: number) => (at % 2 ? ("text" as const) : ("reading" as const));

const scriptPick: Maker<"script-pick"> = (source, random) => {
  const { language, unit, fresh } = source;
  if (!signs(source, fresh).length) return NO_READING;
  // The learner meets the new words in the order of the sentences. An old word is there from the start.
  const first = (word: FullWord) => unit.sentences.findIndex((s) => s.words.some((_, i) => source.word(s, i) === word));
  const places = new Map(fresh.map((word) => [word, first(word)]));
  const known = unit.words.filter((word) => word.unit || (places.get(word) ?? -1) >= 0);
  const all = signs(source, known);
  const made: Of<"script-pick">[] = [];
  for (const { word, reading, read } of random.shuffle(signs(source, fresh))) {
    if (made.length === most(source, "script")) break;
    const ask = asks(made.length);
    const give = (sign: Sign) => (ask === "reading" ? sign.read : sign.word.text);
    const long = (text: string) => language.normal(text).length;
    // One text can have two readings, and one reading can have two texts. Then both options are right.
    const from = all.filter(
      (other) =>
        other.reading === reading &&
        (places.get(other.word) ?? -1) <= (places.get(word) as number) &&
        language.normal(other.word.text) !== language.normal(word.text) &&
        language.normal(other.read) !== language.normal(read),
    );
    // An option that is much longer than the others is easy to leave out.
    const far = (sign: Sign) => Math.abs(long(sign.read) - long(read));
    const near = random.shuffle(from).sort((a, b) => far(a) - far(b));
    const answer = ask === "reading" ? read : word.text;
    const wrong = others(random, answer, near.slice(0, 2 * OPTIONS).map(give));
    if (wrong.length < 2) continue;
    const used = [word, ...from.filter((sign) => wrong.includes(give(sign))).map((sign) => sign.word)];
    made.push({
      id: id(source, "script-pick", ask, word.id),
      type: "script-pick",
      unit: unit.unit,
      trains: ["reading"],
      event: "read",
      items: [word.id],
      needs: [],
      ask,
      reading,
      word: source.showWord(word),
      uses: used.filter((w) => !w.unit).map((w) => w.id),
      ...choice(random, answer, wrong),
    });
  }
  return made.length ? made : "the unit has fewer than three words with different readings";
};

const scriptType: Maker<"script-type"> = (source, random) => {
  const words = signs(source, source.fresh);
  if (!words.length) return NO_READING;
  return random
    .shuffle(words)
    .slice(0, most(source, "script"))
    .map(({ word, reading, read }, at) => {
      const ask = asks(at);
      const reads = ask === "reading";
      return {
        id: id(source, "script-type", ask, word.id),
        type: "script-type",
        unit: source.unit.unit,
        trains: [reads ? "reading" : "writing"],
        event: reads ? "read" : "write",
        items: [word.id],
        needs: needsKeyboard(source.course, reads ? reading : undefined) ? ["type"] : [],
        tries: 2,
        ask,
        reading,
        word: source.showWord(word),
        lines: [reads ? right(read) : right(word.text, ...Object.values(word.varieties ?? {}))],
      };
    });
};

const isTone = ({ kind }: Contrast) => kind === "tone" || kind === "pitch";

const pair: Maker<"pair"> = (source, random) => {
  const made: Of<"pair">[] = [];
  for (const contrast of source.contrasts(() => true)) {
    for (const [i, row] of contrast.examples.entries()) {
      const two = random.shuffle([...new Set(row)]).slice(0, 2);
      if (two.length < 2 || made.length === most(source, "sound")) continue;
      const text = random.pick(two) as string;
      made.push({
        id: id(source, "pair", contrast.id, i + 1),
        type: "pair",
        unit: source.unit.unit,
        trains: ["sound"],
        event: "hear",
        items: [contrast.id],
        needs: ["listen"],
        clip: { of: contrast.id, text },
        ...choice(
          random,
          text,
          two.filter((other) => other !== text),
        ),
      });
    }
  }
  return made.length ? made : "the course has no contrast with two words";
};

const tone: Maker<"tone"> = (source, random) => {
  const contrasts = source.contrasts(isTone);
  if (!contrasts.length) return "the course has no contrast of tones or of pitch";
  // Each contrast gives one exercise before a contrast gives the second one.
  const rows = contrasts.flatMap((contrast) =>
    contrast.examples.flatMap((row, i) => {
      const places = source.tones(row, contrast.items);
      return places ? [{ contrast, row, i, places }] : [];
    }),
  );
  rows.sort((a, b) => a.i - b.i);
  const made = rows.slice(0, most(source, "sound")).map(({ contrast, row, i, places }): Of<"tone"> => {
    const at = random.below(row.length);
    const answer = contrast.items[places[at] as number] as string;
    return {
      id: id(source, "tone", contrast.id, i + 1),
      type: "tone",
      unit: source.unit.unit,
      trains: ["sound"],
      event: "hear",
      items: [contrast.id],
      needs: ["listen"],
      clip: { of: contrast.id, text: row[at] as string },
      ...choice(
        random,
        answer,
        contrast.items.filter((item) => item !== answer),
      ),
    };
  });
  return made.length ? made : "no example shows which tone it has";
};

const hearPick: Maker<"hear-pick"> = (source, random) => {
  const { lesson, language } = source;
  const made: Of<"hear-pick">[] = [];
  for (const sentence of random.shuffle(lesson)) {
    if (made.length === most(source, "hear-pick")) break;
    const text = language.normal(sentence.text);
    const from = lesson.filter((other) => language.normal(other.text) !== text).map((other) => other.meaning);
    const wrong = others(random, sentence.meaning, from);
    if (wrong.length < 2) continue;
    made.push({
      id: id(source, "hear-pick", sentence.id),
      type: "hear-pick",
      unit: source.unit.unit,
      trains: ["listening"],
      event: "hear",
      items: source.items(sentence),
      needs: ["listen"],
      sentence: source.show(sentence),
      ...choice(random, sentence.meaning, wrong),
    });
  }
  return made.length ? made : "the unit has fewer than three sentences with different meanings";
};

/** The words of a sentence in another order than the right one. */
function mix(random: Random, words: string[]): string[] {
  const right = words.join("\n");
  for (let i = 0; i < 9; i++) {
    const out = random.shuffle(words);
    if (out.join("\n") !== right) return out;
  }
  return [...words].reverse();
}

const dictation: Maker<"dictation"> = (source, random) => {
  const fits = source.lesson.filter((s) => s.words.length > 1 && s.words.length <= LONGEST);
  const made = random.shuffle(fits).slice(0, most(source, "dictation"));
  if (!made.length) return `the unit has no sentence of 2 to ${LONGEST} words`;
  return made.map((sentence) => ({
    id: id(source, "dictation", sentence.id),
    type: "dictation",
    unit: source.unit.unit,
    trains: ["listening"],
    event: "hear",
    items: source.items(sentence),
    needs: ["listen"],
    tries: 2,
    sentence: source.show(sentence),
    tiles: mix(random, sentence.words),
    lines: [right(sentence.text)],
  }));
};

const tiles: Maker<"tiles"> = (source, random) => {
  const { language, lesson, unit } = source;
  const letters = (text: string) => language.parts(language.normal(text)).toSorted().join("\n");
  const all = lesson.flatMap((sentence) => {
    if (sentence.words.length < 3 || sentence.words.length > LONGEST || !single(sentence)) return [];
    const question = unit.questions.find((q) => q.of === sentence.id);
    return [{ sentence, question }];
  });
  // Only the answers of a question say which other orders are right, so a sentence with a question is the better one.
  const known = all.filter(({ question }) => question);
  const made = random.shuffle(known.length ? known : all).slice(0, most(source, "tiles"));
  if (!made.length) return `the unit has no single sentence of 3 to ${LONGEST} words`;
  return made.map(({ sentence, question }) => {
    const want = letters(sentence.text);
    const orders = (question?.lines ?? []).flatMap((line): Line[] => {
      const answers = line.answers.filter((text) => letters(text) === want);
      return answers.length ? [{ ...line, answers }] : [];
    });
    return {
      id: id(source, "tiles", sentence.id),
      type: "tiles",
      unit: unit.unit,
      trains: ["writing"],
      event: "read",
      items: source.items(sentence),
      needs: [],
      tries: 2,
      meaning: sentence.meaning,
      tiles: mix(random, sentence.words),
      clip: { of: sentence.id, text: sentence.text },
      lines: [right(sentence.text), ...orders],
    };
  });
};

const gap: Maker<"gap"> = (source, random) => {
  const { language, fresh, unit } = source;
  const made = fresh.flatMap((word): Of<"gap">[] => {
    const meanings = word.meanings.map(short);
    // With two words for one meaning, the gloss does not say which one is missing.
    const twin = unit.words.some((w) => w !== word && w.meanings.some((m) => meanings.includes(short(m))));
    if (twin) return [];
    const places = unit.sentences.flatMap((sentence) => {
      const at = sentence.words.flatMap((_, i) => (source.word(sentence, i) === word ? [i] : []));
      const around = source.around(sentence, at[0] ?? -1);
      return at.length === 1 && around && sentence.words.length > 1 ? [{ sentence, at: at[0] as number, around }] : [];
    });
    const place = random.pick(places);
    if (!place) return [];
    const { sentence, at, around } = place;
    const text = sentence.words[at] as string;
    const inList = language.normal(text) === language.normal(word.text);
    const also = inList ? Object.values(word.varieties ?? {}) : [];
    return [
      {
        id: id(source, "gap", word.id),
        type: "gap",
        unit: unit.unit,
        trains: ["writing"],
        event: "write",
        items: [word.id],
        needs: [],
        tries: 2,
        before: around[0],
        after: around[1],
        meaning: sentence.meaning,
        gloss: sentence.gloss[at] ?? (meanings[0] as string),
        base: inList ? null : word.text,
        clip: { of: sentence.id, text: sentence.text },
        lines: [right(text, ...also)],
      },
    ];
  });
  return made.length ? made : "no new word stands one time in a sentence";
};

/** The words that are different, when two sentences differ in one place only. */
function swap(source: Source, from: FullSentence, to: FullSentence): Change["swap"] {
  const a = from.words.map((w) => source.language.normal(w));
  const b = to.words.map((w) => source.language.normal(w));
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const gloss = to.gloss.slice(start, b.length - end);
  const small = [a.length - end - start, gloss.length].every((count) => count > 0 && count <= 3);
  const [before] = source.around(from, start) ?? [];
  const [, after] = source.around(from, a.length - end - 1) ?? [];
  // The learner must keep a part of the sentence, and each new word needs a meaning.
  if (!small || start + end === 0 || gloss.includes(null) || before === undefined || after === undefined) return null;
  return { out: from.text.slice(before.length, from.text.length - after.length), in: gloss as string[] };
}

const change: Maker<"change"> = (source, random) => {
  const { language, unit } = source;
  const base = (pattern: string, from: FullSentence, to: FullSentence) => ({
    id: id(source, "change", from.id, to.id),
    type: "change" as const,
    unit: unit.unit,
    trains: ["writing" as const],
    event: "write" as const,
    items: [pattern],
    needs: [],
    tries: 2 as const,
    from: source.show(from),
  });
  const cost = (a: string, b: string) => (a === b ? 0 : 1);
  const far = (a: FullSentence, b: FullSentence) => distance(a.words, b.words, cost, Number.POSITIVE_INFINITY);
  const different = (a: FullSentence, b: FullSentence) => language.normal(a.text) !== language.normal(b.text);

  const full: Of<"change">[] = [];
  const small: Of<"change">[] = [];
  const done = new Set<FullQuestion>();
  for (const pattern of unit.patterns) {
    const examples = source.sentences(pattern.examples);
    for (const to of examples) {
      const question = unit.questions.find((q) => q.of === to.id && !done.has(q));
      const from = examples.filter((s) => different(s, to)).sort((a, b) => far(a, to) - far(b, to))[0];
      if (!question || !from) continue;
      done.add(question);
      const lines = [right(to.text), ...question.lines];
      full.push({ ...base(pattern.id, from, to), want: question.situation, swap: null, lines });
    }
    const pairs = examples.flatMap((from) =>
      examples.flatMap((to) => {
        const found = different(from, to) && swap(source, from, to);
        // Two patterns can have the same sentences.
        const known = small.some((e) => e.id === id(source, "change", from.id, to.id));
        return found && !known && !unit.questions.some((q) => q.of === to.id) ? [{ from, to, found }] : [];
      }),
    );
    const one = random.pick(pairs);
    if (one) {
      const { from, to, found } = one;
      small.push({ ...base(pattern.id, from, to), want: to.meaning, swap: found, lines: [right(to.text)] });
    }
  }
  const made = [...full, ...small].slice(0, most(source, "change"));
  return made.length ? made : "no pattern has two sentences that differ in one place, or a sentence with a question";
};

const sayIn: Maker<"say-in"> = ({ unit }) => {
  // Only a question has a full list of answers. With one model sentence, a right answer would count as wrong.
  if (!unit.questions.length) return "the unit has no questions";
  return unit.questions.map((question) => ({
    id: [unit.unit, "say-in", question.id].join("/"),
    type: "say-in",
    unit: unit.unit,
    trains: ["writing"],
    event: "write",
    items: [question.id],
    needs: [],
    tries: 2,
    situation: question.situation,
    lines: question.lines,
  }));
};

const echo: Maker<"echo"> = (source, random) => {
  const { patterns, sentences } = source.unit;
  // In a review each word needs a sentence, so a word that is only in long ones takes the shortest of them.
  const byLength = sentences.toSorted((a, b) => a.words.length - b.words.length);
  const has = (id: string) => (sentence: FullSentence) => source.items(sentence).includes(id);
  const chosen = source.all
    ? [
        ...sentences.filter((s) => s.words.length <= LONGEST),
        ...source.fresh.flatMap(({ id }) => byLength.find(has(id)) ?? []),
      ]
    : patterns.flatMap((pattern) => random.pick(source.sentences(pattern.examples)) ?? []);
  if (!chosen.length) return "the unit has no pattern with a sentence";
  return [...new Set(chosen)].map((sentence) => ({
    id: id(source, "echo", sentence.id),
    type: "echo",
    unit: source.unit.unit,
    trains: ["speaking"],
    event: "say",
    items: source.items(sentence),
    needs: ["listen", "speak"],
    tries: 0,
    sentence: source.show(sentence),
  }));
};

/** The person in the scene whose sentences the questions ask for. It is the person that the learner will be. */
function learner(source: Source, scene: FullSentence[], random: Random): string | undefined {
  const people = [...new Set(scene.flatMap((s) => s.who ?? []))];
  if (people.length < 2) return undefined;
  const asked = source.sentences(source.unit.questions.flatMap((q) => q.of ?? []));
  return people.find((who) => asked.some((s) => s.who === who)) ?? random.pick(people);
}

const NO_SCENE = "the unit has no scene with two people";

const answerAloud: Maker<"answer-aloud"> = (source, random) => {
  const scene = source.sentences(source.unit.scene?.lines);
  const who = learner(source, scene, random);
  if (!who) return NO_SCENE;
  const made = scene.flatMap((model, i): Of<"answer-aloud">[] => {
    const prompt = scene[i - 1];
    if (!prompt?.who || prompt.who === who || model.who !== who) return [];
    return [
      {
        id: id(source, "answer-aloud", model.id),
        type: "answer-aloud",
        unit: source.unit.unit,
        trains: ["speaking"],
        event: "say",
        items: source.items(model),
        needs: ["listen", "speak"],
        tries: 0,
        prompt: source.show(prompt),
        model: source.show(model),
      },
    ];
  });
  return made.length ? made.slice(0, most(source, "answer-aloud")) : "nobody in the scene speaks before the learner";
};

const role: Maker<"role"> = (source, random) => {
  const scene = source.sentences(source.unit.scene?.lines);
  const who = learner(source, scene, random);
  if (!who) return NO_SCENE;
  return [
    {
      id: id(source, "role", who),
      type: "role",
      unit: source.unit.unit,
      trains: ["speaking"],
      event: "say",
      items: source.items(...scene.filter((s) => s.who === who)),
      needs: ["speak"],
      tries: 0,
      who,
      turns: scene.map((s) => ({ ...source.show(s), mine: s.who === who })),
    },
  ];
};

const storyAsk: Maker<"story-ask"> = (source, random) => {
  const { language, lesson } = source;
  const story = source.sentences(source.unit.story?.lines);
  if (!story.length) return "the unit has no story";
  const meanings = story.map((s) => s.meaning);
  // A question about a line needs a line that is there one time.
  const once = story.filter(
    (s) =>
      story.filter((o) => language.normal(o.text) === language.normal(s.text)).length === 1 &&
      meanings.filter((m) => m === s.meaning).length === 1,
  );
  const base = {
    type: "story-ask" as const,
    unit: source.unit.unit,
    event: null,
    items: [],
    story: story.map((s) => source.show(s)),
  };
  const hear = { trains: ["listening" as const], needs: ["listen" as const] };
  const read = { trains: ["reading" as const], needs: [] };
  const made: Of<"story-ask">[] = [];

  const people = [...new Set(story.flatMap((s) => s.who ?? []))];
  const said = random.pick(once.filter((s) => s.who));
  if (said?.who && people.length > 1) {
    const wrong = people.filter((who) => who !== said.who);
    const options = choice(random, said.who, wrong);
    made.push({
      ...base,
      ...hear,
      id: id(source, "story-ask", "who"),
      ask: "who",
      line: source.show(said),
      ...options,
    });
  }

  const nexts = once.flatMap((line) => {
    const after = story[story.indexOf(line) + 1];
    return after ? [{ line, after }] : [];
  });
  const next = random.pick(nexts);
  if (next) {
    const wrong = others(
      random,
      next.after.meaning,
      meanings.filter((m) => m !== next.line.meaning),
    );
    const options = choice(random, next.after.meaning, wrong);
    const line = source.show(next.line);
    if (wrong.length)
      made.push({ ...base, ...read, id: id(source, "story-ask", "next"), ask: "next", line, ...options });
  }

  const strange = lesson.map((s) => s.meaning).filter((m) => !meanings.some((other) => near(m, other)));
  const heard = random.pick(meanings) as string;
  const wrong = others(random, heard, strange);
  if (wrong.length) {
    const options = choice(random, heard, wrong);
    made.push({ ...base, ...hear, id: id(source, "story-ask", "said"), ask: "said", line: null, ...options });
  }
  return made.length ? made : "the lines of the story give no question with two options";
};

export const makers: { [T in Type]: Maker<T> } = {
  show,
  match,
  "script-pick": scriptPick,
  "script-type": scriptType,
  pair,
  tone,
  "hear-pick": hearPick,
  dictation,
  tiles,
  gap,
  change,
  "say-in": sayIn,
  echo,
  "answer-aloud": answerAloud,
  role,
  "story-ask": storyAsk,
};
