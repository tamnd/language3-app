// The parts that the checks in Chrome share: a server for the folder build/, a course with silent clips, and a learner
// who goes through a unit with the keyboard or with a finger.

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { prepare } from "../src/check.ts";
import { checkText, checkTiles, make } from "../src/exercises/index.ts";
import { dayOf, fold } from "../src/progress/index.ts";
import { grade } from "../src/review/index.ts";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".zip": "application/zip",
};

/** Serve a folder with gzip. `load` reads the folder again, as a new version of the app on the server does. */
export async function serve(root) {
  const files = new Map();
  const load = async (folder) => {
    files.clear();
    for (const name of await readdir(folder, { recursive: true, withFileTypes: true })) {
      if (!name.isFile()) continue;
      const path = join(name.parentPath, name.name);
      files.set(path.slice(folder.length), { type: TYPES[extname(path)], data: gzipSync(await readFile(path)) });
    }
  };
  await load(root);
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://x");
    const file = files.get(pathname === "/" ? "/index.html" : pathname);
    // An empty icon stops the message of the browser about a missing one.
    if (!file) return response.writeHead(pathname === "/favicon.ico" ? 204 : 404).end();
    response.writeHead(200, { "Content-Type": file.type ?? "text/plain", "Content-Encoding": "gzip" }).end(file.data);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { origin: `http://127.0.0.1:${server.address().port}`, server, files, load };
}

/** The course of a pair in the folder of an app, and the words of the screen for its learners. */
export async function courseOf(folder, pair) {
  const read = async (name) => JSON.parse(await readFile(join(folder, name), "utf8"));
  const { files } = await read(`packs/${pair}.index.json`);
  const { course } = await read(`packs/${files.find((f) => f.kind === "course").name}`);
  return { course, words: await read(`texts/${pair.split("-from-")[1]}.json`) };
}

/** A tenth of a second of silence. */
const SILENCE = (() => {
  const wav = Buffer.alloc(44 + 800, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 800, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(800, 40);
  return wav;
})();

/** A ZIP file with no compression, as `lhb pack` writes it. The app does not read the check sums, so they are zero. */
function zip(files) {
  const [bodies, list] = [[], []];
  let at = 0;
  for (const [name, data] of files) {
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(Buffer.byteLength(name), 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt32LE(at, 42);
    bodies.push(head, Buffer.from(name), data);
    list.push(entry, Buffer.from(name));
    at += 30 + Buffer.byteLength(name) + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(Buffer.concat(list).length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, ...list, end]);
}

/** The strokes of the tests. */
const STROKES = resolve(import.meta.dirname, "../test/strokes");

/**
 * Write packs for a test course, with a silent clip for each word, each sentence and each example of a sound, and with
 * the strokes when there are some for its language.
 */
export async function writePacks(course, folder) {
  const unit = course.units.at(-1).unit;
  const [lang, voice, licence] = [course.target, "s-f1", "CC0-1.0"];
  const texts = course.units.flatMap((u) => [...u.words, ...u.sentences].map(({ id, text }) => [id, text]));
  for (const { id, examples } of course.sounds ?? []) {
    for (const [i, text] of examples.flat().entries()) texts.push([`${id}-e${i + 1}`, text]);
  }
  const clips = texts.map(([id, text]) => {
    return { id: `${id}-${voice}`, text, lang, voice, kind: "synthetic", licence, file: "silence.wav" };
  });
  const list = Buffer.from(JSON.stringify({ schema: 1, unit, licence, clips }));
  const audio = zip([
    ["clips.json", list],
    ["silence.wav", SILENCE],
  ]);
  const pack = Buffer.from(JSON.stringify({ schema: 1, preview: true, licence: null, notice: null, course }));
  const file = (data, start, end, more) => {
    const sha256 = createHash("sha256").update(data).digest("hex");
    return { name: `${start}.${sha256.slice(0, 16)}.${end}`, size: data.length, sha256, ...more };
  };
  const files = [
    file(pack, course.pair, "json", { kind: "course", licence: null }),
    file(audio, `${lang}-${unit}`, "zip", { kind: "audio", unit, licence }),
  ];
  await mkdir(folder, { recursive: true });
  for (const name of (await readdir(STROKES)).filter((name) => name.startsWith(`${lang}-strokes.`))) {
    const data = await readFile(join(STROKES, name));
    await writeFile(join(folder, name), data);
    files.push(file(data, `${lang}-strokes`, "json", { kind: "strokes", licence: JSON.parse(data).licence }));
  }
  await writeFile(join(folder, files[0].name), pack);
  await writeFile(join(folder, files[1].name), audio);
  const index = { schema: 1, pair: course.pair, preview: true, files };
  await writeFile(join(folder, `${course.pair}.index.json`), JSON.stringify(index));
}

/** The words of the buttons for each thing that a learner cannot do now. */
const WAYS = {
  listen: ["noListen", "waitListen"],
  speak: ["noSpeak", "waitSpeak"],
  type: ["noType", "waitType"],
};

const must = (right, what) => {
  if (!right) throw new Error(what);
};
const isFocused = (target) => target.evaluate((e) => e === document.activeElement);

/** Use the page only with keys. Each press goes to its button with the Tab key, so this fails when a button has no way. */
export const keyboard = {
  async reach(page, target) {
    for (let i = 0; i < 80; i++) {
      if (await isFocused(target)) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`the Tab key does not reach ${target}`);
  },
  async press(page, target) {
    await target.waitFor();
    await this.reach(page, target);
    await page.keyboard.press("Enter");
  },
  async letter(page, bar, key) {
    const inside = () => bar.evaluate((e) => e.contains(document.activeElement));
    for (let i = 0; i < 80 && !(await inside()); i++) await page.keyboard.press("Tab");
    await page.keyboard.press("Home");
    for (let i = 0; i < 80 && !(await isFocused(key)); i++) await page.keyboard.press("ArrowRight");
    must(await isFocused(key), "the arrow keys do not reach a letter");
    await page.keyboard.press("Enter");
  },
  async send(page) {
    await page.keyboard.press("Enter");
  },
};

/** Use the page only with taps. The keyboard of a phone gives the text, and Chrome cannot show that here. */
export const finger = {
  async reach(_page, target) {
    if (!(await isFocused(target))) await target.tap();
  },
  press: (_page, target) => target.tap(),
  letter: (_page, _bar, key) => key.tap(),
  send: (page, words) => page.getByRole("button", { name: words.check, exact: true }).tap(),
};

/** The order of the tiles that makes a right answer. */
function orderOf(course, e) {
  const { language } = prepare(course);
  const plain = (text) => language.normal(text).replace(/\s/g, "");
  const tiles = e.tiles.map(plain);
  const find = (text, used) => {
    if (!text) return checkTiles(course, e, used).verdict === "right" ? used : undefined;
    for (const [i, tile] of tiles.entries()) {
      if (!tile || used.includes(i) || !text.startsWith(tile)) continue;
      const found = find(text.slice(tile.length), [...used, i]);
      if (found) return found;
    }
    return undefined;
  };
  for (const { answers } of e.lines.filter((l) => l.kind === "right")) {
    for (const answer of answers) {
      const found = find(plain(answer), []);
      if (found) return found;
    }
  }
  throw new Error(`${e.id} has no right order`);
}

/** The place that the app keeps for a unit. */
const placeOf = (page, name) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)), name);

/** The log of the learner, as the browser keeps it. */
export const logOf = (page) =>
  page.evaluate(
    () =>
      new Promise((ready) => {
        indexedDB.open("progress").onsuccess = (opened) => {
          opened.target.result.transaction("events").objectStore("events").getAll().onsuccess = (got) =>
            ready(got.target.result);
        };
      }),
  );

/**
 * Go through the last unit to its end, or to the first `stop`: a kind of screen, "rest" or "wait". The learner goes there
 * from the screen that `from` names, "today" or "path". A page that already shows the unit stays there. With `from:
 * "review"`, it is the review of the day, and not a unit. At the first visit, a third
 * of the exercises is wrong and then right, a third is right, and a third is "show the answer". `seen` is called with the
 * page and a name for each new state. `leave` can close the page after a wrong try and give a new one. `off` is what the
 * learner cannot do from the first exercise that needs it until the end. `microphone` says if the browser has one. Return
 * what the learner did. It throws when the log does not have the right events.
 */
export async function walk(
  start,
  { course, words },
  { hands, seen = async () => {}, leave, off, stop, microphone = true, from = "today" },
) {
  let page = start;
  const unit = course.units.at(-1);
  const review = from === "review";
  const place = `place/${course.pair}/${unit.unit}`;
  const button = (name, values = {}) => {
    const text = words[name].replace(/\{(\w+)\}/g, (_, key) => values[key]);
    return page.getByRole("button", { name: text, exact: true });
  };
  const press = (target) => hands.press(page, target);
  const step = (page) => page.locator("[data-exercise]");
  const count = (type) => counts[type] ?? 0;
  const said = () => page.locator(".result").textContent();
  const events = [];
  const visits = new Map();
  const counts = {};
  const done = { readings: false, letters: false, record: false, typed: false, enter: false };
  let made;
  let left = !leave;
  let isOff = false;
  let wasOff = false;
  let stopped = false;
  let last = "";

  /** All exercises that a review can have now. The app chooses some of them, and the choice changes with the time. */
  const possible = async () => {
    const zone = await page.evaluate(() => 0 - new Date().getTimezoneOffset());
    const day = dayOf(Date.now(), zone);
    const answers = fold(await logOf(page)).days.get(day)?.answers ?? 0;
    return course.units.flatMap((u) => make(course, u.unit, `${day}/${answers}`, { all: true }).exercises);
  };
  /** Go from the screen Today or Path to the exercises. Return false when they are open. */
  const enter = async () => {
    await page.locator("h1").waitFor();
    // The exercises with sound go to another list when the app has no clip, so wait until it knows them.
    await page.getByText(words.saved).waitFor();
    if (await step(page).count()) return false;
    await page.locator("h1").getByText(words.today, { exact: true }).waitFor();
    if (from === "path") {
      await press(page.getByRole("navigation").getByRole("link", { name: words.path, exact: true }));
      await page.locator("h1").getByText(words.path, { exact: true }).waitFor();
      must(await isFocused(page.locator("h1")), "the heading of Path does not have the focus");
      await seen(page, "path");
    } else await seen(page, review ? "today with a review" : "today");
    await press(page.locator(from === "path" ? `a[href="#lesson/${unit.unit}"]` : "a.main"));
    await step(page).waitFor();
    must(page.url().endsWith(review ? "#review" : `#lesson/${unit.unit}`), `the link opens ${page.url()}`);
    return true;
  };
  const seed = async () => {
    const exercises = review ? await possible() : make(course, unit.unit, (await placeOf(page, place)).seed).exercises;
    made = new Map(exercises.map((e) => [e.id, e]));
  };
  /** Wait until the screen shows another place, and return the kind of this place. */
  const moved = async () => {
    if (review) {
      // The app keeps no place for a review. After each exercise the number is another one.
      const at = await page.waitForFunction(
        ([words, last]) => {
          const text = (selector) => document.querySelector(selector)?.textContent;
          if (text("h1") === words.reviewEnd) return { stage: "end", now: "end" };
          const now = text("#count");
          return now && now !== last && !document.querySelector('[data-next="true"]') && { stage: "go", now };
        },
        [words, last],
      );
      const { stage, now } = await at.jsonValue();
      last = now;
      return stage;
    }
    const at = await page.waitForFunction(
      ([words, last, name]) => {
        const { stage, part, parts, done, waiting } = JSON.parse(localStorage.getItem(name));
        const queue = parts[part];
        const now = JSON.stringify([stage, part, done, queue]);
        const values = { part: part + 1, parts: parts.length, number: done + 1, total: done + queue.length };
        const say = (text) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? waiting.length);
        const head = { rest: words.partEnd, wait: words.wait, end: words.end }[stage];
        const text = (selector) => document.querySelector(selector)?.textContent;
        const drawn = head
          ? text("h1") === say(head)
          : text("#count") === say(parts.length > 1 ? words.place : words.exercise) &&
            document.querySelector("[data-exercise]").dataset.exercise === queue[0] &&
            !document.querySelector('[data-next="true"]');
        return now !== last && drawn && { stage, now };
      },
      [words, last, place],
    );
    const { stage, now } = await at.jsonValue();
    last = now;
    return stage;
  };
  /** Write an event for each item, as the log must have it. */
  const event = (e, verdicts, of = () => verdicts) => {
    if (!e.event) return;
    const items = e.type === "match" ? e.left.map((w) => w.id) : e.items;
    for (const [i, item] of items.entries()) events.push([item, e.event, grade(of(i)), e.type]);
  };
  const opened = async (e, first) => {
    const heading = page.locator("h1");
    // A new screen has the focus at its heading. In a lesson, the learner can write at once.
    const target = first ? heading : step(page).locator("form:not([hidden]) input").or(heading).last();
    if (!first || entered) must(await isFocused(target), `${e.id}: the focus is not at the exercise`);
    must((await page.locator("h1").count()) === 1, `${e.id}: the page has more than one main heading`);
  };
  const switches = () => page.getByRole("group", { name: words.readings, exact: true }).getByRole("button");
  const pressed = () => switches().evaluateAll((all) => all.map((e) => e.getAttribute("aria-pressed")));
  /** Show or hide each reading. The log keeps the choice. */
  const turn = async (on) => {
    const names = Object.keys(course.rules.readings);
    must((await switches().count()) === names.length, "a reading has no switch");
    for (const [i, name] of names.entries()) {
      await press(switches().nth(i));
      events.push([`reading/${course.target}/${name}`, on]);
    }
    must(
      (await pressed()).every((state) => state === String(on)),
      "a switch of a reading does not change",
    );
  };
  /** After a wrong try there is a hint, with no answer, and the learner can go on. */
  const hint = async (e, answer) => {
    await page.getByText(words.again).waitFor();
    // A short reading is a part of other words, so only whole words count.
    const whole = answer && new RegExp(`(?<![a-z])${answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`);
    if (whole) must(!whole.test(await said()), `${e.id}: the hint says the answer`);
    must((await button("next").count()) === 0, `${e.id}: the exercise ends after one wrong try`);
    must(await page.evaluate(() => document.activeElement !== document.body), `${e.id}: the focus is lost`);
    await seen(page, `${e.type} again`);
    if (left) return;
    left = true;
    const texts = async () => [...(await page.locator(".count, .result").allTextContents()), ...(await pressed())];
    const before = [await step(page).getAttribute("data-exercise"), ...(await texts())];
    page = await leave(page);
    await enter();
    const after = [await step(page).getAttribute("data-exercise"), ...(await texts())];
    must(JSON.stringify(before) === JSON.stringify(after), `the learner comes back to another place: ${after}`);
    if (done.readings) await turn(true);
  };
  const end = async (e, head) => {
    await button("next").waitFor();
    must(await isFocused(button("next")), `${e.id}: the button to go on does not have the focus`);
    must((await said()).includes(head), `${e.id}: the result is ${await said()} and not ${head}`);
    await seen(page, `${e.type} done`);
    await press(button("next"));
  };

  const write = async (text) => {
    const input = page.getByRole("textbox");
    await hands.reach(page, input);
    await input.press("ControlOrMeta+a");
    await page.keyboard.insertText(text);
    await hands.send(page, words);
  };
  const build = async (order) => {
    const placed = page.getByRole("group", { name: words.yours, exact: true }).getByRole("button");
    while (await placed.count()) await press(placed.first());
    for (const tile of order) await press(page.locator(`[data-tile="${tile}"]`));
    await press(button("check"));
  };
  const join_ = async (pairs, sure = []) => {
    const side = (i) => page.locator(".match > div").nth(i).getByRole("button");
    for (const [at, to] of pairs.entries()) {
      if (sure.includes(at)) continue;
      await press(side(0).nth(at));
      await page.locator('.match [aria-pressed="true"]').waitFor();
      await press(side(1).nth(to));
    }
    await press(button("check"));
  };

  /** Try a letter of the row of keys, and an empty answer, and the key Enter of an input method. */
  const tryField = async () => {
    const input = page.getByRole("textbox");
    const bar = page.getByRole("toolbar", { name: words.letters });
    if (!done.enter) {
      done.enter = true;
      await hands.reach(page, input);
      await hands.send(page, words);
      must((await said()) === "", "an empty answer has a result");
      await page.keyboard.insertText("x");
      await input.evaluate((e) => {
        e.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
        e.form.requestSubmit();
      });
      must((await said()) === "", "the key Enter of an input method sends the answer");
      await input.fill("");
    }
    if (!done.letters && (await bar.count())) {
      done.letters = true;
      const key = bar.getByRole("button").first();
      await hands.letter(page, bar, key);
      must((await input.inputValue()) === (await key.textContent()), "a key of the row writes no letter");
      await input.fill("");
    }
  };

  const speak = async (e, visit) => {
    if (e.type === "role") {
      for (const [i, { mine }] of e.turns.entries()) {
        if (mine) await press(button("showLine"));
        if (i < e.turns.length - 1) await press(button("nextLine"));
      }
    }
    if (!done.record && e.type !== "role") {
      done.record = true;
      await press(button("record"));
      if (microphone) {
        await button("stopRecord").waitFor();
        await seen(page, `${e.type} records`);
        await press(button("stopRecord"));
        await press(button("own"));
        await button("recordAgain").waitFor();
      } else await page.getByText(words.noMicrophone).waitFor();
    }
    if (e.type === "answer-aloud") {
      must(!(await step(page).textContent()).includes(e.model.text), `${e.id}: the good answer comes too early`);
      await press(button("compare"));
    }
    await seen(page, `${e.type} judge`);
    const well = visit > 0 || count(e.type) % 2 === 1;
    event(e, [well ? "right" : "wrong"]);
    await press(button(well ? "well" : "notWell"));
  };

  /** Answer one exercise in one of three ways: "wrong" and then right, "right", or "show" the answer. */
  const answer = async (e, way) => {
    if ("options" in e) {
      const options = () => page.getByRole("group", { name: words.options }).getByRole("button");
      const wrong = e.options.findIndex((_, i) => i !== e.answer);
      if (way === "wrong") {
        await press(options().nth(wrong));
        if (e.tries === 1) {
          event(e, ["wrong"]);
          return end(e, words.wrong);
        }
        await hint(e, e.options[e.answer]);
        must((await options().nth(wrong).getAttribute("aria-disabled")) === "true", "a wrong option is still open");
      }
      await press(options().nth(e.answer));
      event(e, way === "wrong" ? ["wrong", "right"] : ["right"]);
      return end(e, words.right);
    }
    if (e.type === "match") {
      if (way === "show") {
        await press(button("show"));
        event(e, ["wrong"]);
        return end(e, words.wrong);
      }
      const texts = e.answer.map((at) => e.right[at]);
      const twice = way === "wrong" && texts[0] !== texts[1];
      if (twice) {
        await join_([e.answer[1], e.answer[0], ...e.answer.slice(2)]);
        await hint(e);
      }
      const sure = twice ? e.answer.map((_, i) => i).filter((i) => i > 1) : [];
      await join_(e.answer, sure);
      event(e, [], (i) => (twice ? [i < 2 ? "wrong" : "right", "right"] : ["right"]));
      return end(e, words.right);
    }
    const right = e.lines.find((l) => l.kind === "right").answers[0];
    const typed = () => page.getByRole("textbox");
    const both = "tiles" in e;
    // The learner can change between the tiles and the field.
    if (both && !done.typed && (await button("typed").count())) {
      done.typed = true;
      await press(button("typed"));
      await typed().waitFor();
      await write("qqq");
      await hint(e, right);
      // A learner who comes back sees the tiles.
      if (await button("tiled").count()) await press(button("tiled"));
      await build(orderOf(course, e));
      event(e, ["wrong", "right"]);
      return end(e, words.right);
    }
    const byTiles = (await typed().count()) === 0;
    if (!byTiles) await tryField();
    if (way === "wrong") {
      if (byTiles) {
        await build(orderOf(course, e).slice(0, 1));
      } else {
        const others = unit.sentences.map((s) => s.text);
        await write(
          others.find((text) => !text.includes(right) && checkText(course, e, text).verdict === "wrong") ?? "qqq",
        );
      }
      await hint(e, right);
    }
    if (way === "show") {
      await press(button("show"));
      event(e, ["wrong"]);
      return end(e, words.wrong);
    }
    if (byTiles) await build(orderOf(course, e));
    else await write(right);
    event(e, way === "wrong" ? ["wrong", "right"] : ["right"]);
    return end(e, words.right);
  };

  const entered = await enter();
  const old = (await logOf(page)).length;
  await seed();
  for (let n = 0; ; n++) {
    must(n < 500, "the unit has no end");
    const stage = await moved();
    if (stage !== "go") {
      if (n) must(await isFocused(page.locator("h1")), `the heading of ${stage} does not have the focus`);
      await seen(page, stage);
      if (stage === "end" || stage === stop) break;
      if (stage === "rest") {
        const [more, no] = [await button("more").boundingBox(), await button("stop").boundingBox()];
        must(more.width === no.width && more.height === no.height, "to stop is not as easy as to go on");
        if (!stopped) {
          stopped = true;
          await press(button("stop"));
          await page.getByText(words.stopped).waitFor();
        }
        await press(button("more"));
      } else {
        isOff = false;
        await press(button("waitDo"));
      }
      continue;
    }
    const e = made.get(await step(page).getAttribute("data-exercise"));
    await opened(e, n === 0);
    if (off && !wasOff && e.needs.includes(off)) {
      isOff = true;
      wasOff = true;
      const [cannot, waits] = WAYS[off];
      await press(button(cannot, { language: course.name }));
      await page.getByText(words[waits]).waitFor();
      continue;
    }
    must(!isOff || !e.needs.includes(off), `${e.id} comes, but the learner said no`);
    const visit = visits.get(e.id) ?? 0;
    visits.set(e.id, visit + 1);
    await seen(page, "ask" in e ? `${e.type} ask ${e.ask}` : `${e.type} ask`);
    if (e.type === "show" && !done.readings && Object.keys(e.word.readings).length) {
      done.readings = true;
      const count = () => page.locator(".word .reading").count();
      must((await count()) > 0, `${e.id}: the word has no reading`);
      await turn(false);
      must((await count()) === 0, `${e.id}: a reading is there, but the learner hides it`);
      await seen(page, "readings off");
    }
    if (e.type === "script-pick" || e.type === "script-type") {
      const given = await page.locator(".given .big").textContent();
      const want = e.ask === "reading" ? e.word.text : e.word.readings[e.reading];
      must(given === want, `${e.id}: the question is ${given}, and not ${want}`);
    }
    if (e.needs.includes("listen") || e.type === "show") {
      const listen = page.locator(".listen button").first();
      if (await listen.count()) await press(listen);
    }
    if (e.type === "show") await press(button("next"));
    else if (e.needs.includes("speak")) await speak(e, visit);
    else {
      const third = "options" in e ? "wrong" : "show";
      await answer(e, visit ? "right" : ["wrong", "right", third][count(e.type) % 3]);
    }
    counts[e.type] = count(e.type) + 1;
  }
  if (!stop && !review) events.push([`${course.target}-${unit.unit}`]);
  // The app shows the next screen before the browser says that the last event is on the disk.
  let log = [];
  for (let i = 0; i < 100 && log.length < events.length; i++) {
    if (i) await page.waitForTimeout(50);
    log = (await logOf(page)).slice(old);
  }
  const part = review ? "review" : "lesson";
  must(
    log.every((e) => e.kind !== "answer" || e.part === part),
    `an answer is not of the part ${part}`,
  );
  const short = log.map((e) => {
    if (e.kind === "unit") return [e.unit];
    return e.kind === "setting" ? [e.name, e.value] : [e.item, e.skill, e.grade, e.exercise];
  });
  for (const [i, want] of events.entries()) {
    must(String(short[i]) === String(want), `event ${i + 1} of the log is ${short[i]}, and not ${want}`);
  }
  must(short.length === events.length, `the log has ${short.length} events, and not ${events.length}`);
  return { page, exercises: visits.size, types: Object.keys(counts), events: events.length };
}

/**
 * Write the new characters by hand, with the button at the end of a part or of the unit. The field draws the strokes.
 * It goes through the first `most` characters. With no network, this works too. Return the number of characters.
 */
export async function writeByHand(page, words, { hands, seen, most = 2 }) {
  const button = (name) => page.getByRole("button", { name: words[name], exact: true });
  await page.getByText(words.saved).waitFor();
  await page.context().setOffline(true);
  await hands.press(page, button("byHand"));
  const head = page.locator(".hand h2");
  await head.waitFor();
  const total = Number((await head.textContent()).match(/\d+/g).at(-1));
  for (let i = 1; i <= Math.min(most, total); i++) {
    const text = words.character.replace("{number}", i).replace("{total}", total);
    await head.getByText(text, { exact: true }).waitFor();
    must(await isFocused(head), `${text}: the focus is not at the heading`);
    const char = await page.locator(".hand .character").textContent();
    const field = page.getByRole("img");
    must((await field.getAttribute("aria-label")).includes(char), `${text}: the field is for another character`);
    if (i === 1) await seen(page, "a character to write");
    const next = page.locator(".writing button.main");
    // The last stroke takes the button away.
    while (await next.count()) await hands.press(page, next);
    if (i === 1) await seen(page, "a character is written");
    if (i < Math.min(most, total)) await hands.press(page, button("nextCharacter"));
  }
  await hands.press(page, button("closeHand"));
  must(await isFocused(button("byHand")), "the focus does not go back to the button");
  await page.context().setOffline(false);
  return total;
}
