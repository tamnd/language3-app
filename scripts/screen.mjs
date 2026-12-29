// Go through whole units in Chrome with the keyboard and with a finger, and check each state of the screen. usage: node scripts/screen.mjs
//        node scripts/screen.mjs --shots FOLDER, for pictures of each state too

import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { make } from "../src/exercises/index.ts";
import { fold, writeLog } from "../src/progress/index.ts";
import { WordList } from "../src/words/index.ts";
import { courseOf, finger, keyboard, logOf, serve, walk, writeByHand, writePacks } from "./browser.mjs";

const PHONE = { width: 320, height: 640 };
/** The most bytes of the first load with gzip, without the course. */
const BUDGET = 150_000;
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const axe = await readFile(resolve(import.meta.dirname, "../node_modules/axe-core/axe.min.js"), "utf8");

/** The faults of the page that axe finds, in light and in dark, and the parts that are wider than the page. */
async function look(page) {
  const faults = [];
  await page.evaluate(axe);
  // Names and roles are the same in light and in dark. Only the colours are different.
  for (const [colorScheme, rules] of [
    ["light", RULES],
    ["dark", ["color-contrast"]],
  ]) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await page.evaluate((runOnly) => window.axe.run({ runOnly }), rules);
    for (const v of violations) faults.push(`axe, ${colorScheme}: ${v.help}: ${v.nodes[0].html.slice(0, 120)}`);
  }
  await page.emulateMedia({ colorScheme: null });
  const wrong = await page.evaluate(() => {
    const boxes = (selector) => [...document.querySelectorAll(selector)].map((e) => [e, e.getBoundingClientRect()]);
    const show = (what, [e]) => `${what}: ${e.outerHTML.slice(0, 80)}`;
    return [
      ...boxes("body *")
        .filter(([, b]) => b.right > document.documentElement.clientWidth + 1)
        .map((x) => show("too wide", x)),
      // A link inside a sentence can be small, because the lines of the text have their own height.
      ...boxes("button, input, select, a:not(p a)")
        .filter(([, b]) => b.width && (b.height < 44 || b.width < 44))
        .map((x) => show("smaller than 44 pixels", x)),
    ];
  });
  return [...faults, ...wrong];
}

/**
 * Three runs go to the end, with keys only or with taps only. The last one looks at other texts, and it opens
 * the second unit of a course before the first one is done.
 */
const RUNS = [
  { pair: "vi-from-zh", hands: keyboard, off: "speak" },
  { pair: "zh-from-en", hands: finger, off: "listen", strokes: true },
  { pair: "ja-from-en", hands: finger, off: "type", strokes: true },
  { pair: "en-from-vi", hands: finger, stop: "rest", from: "path" },
];

const { values } = parseArgs({ options: { shots: { type: "string" } } });
if (values.shots) await mkdir(values.shots, { recursive: true });
const root = resolve(import.meta.dirname, "..");
const faults = [];

// The courses of the tests have no audio, so each clip is silent here. The app is the same.
const folder = await mkdtemp(join(tmpdir(), "language3-screen-"));
const [packs, app] = [join(folder, "packs"), join(folder, "app")];
for (const { pair, from } of RUNS) {
  const course = JSON.parse(await readFile(join(root, `test/courses/${pair}.json`), "utf8"));
  // The second unit is a copy, and its words and sentences have other ids.
  const [unit] = course.units;
  if (from === "path") {
    const ids = [...unit.words, ...unit.sentences].map((x) => x.id);
    const text = JSON.stringify(unit).replace(/"([^"]+)"/g, (all, id) => (ids.includes(id) ? `"${id}-2"` : all));
    course.units.push({ ...JSON.parse(text), unit: "a1-u04" });
  }
  await writePacks(course, packs);
}
execFileSync("node", [join(root, "scripts/build.mjs"), "--packs", packs, "--out", app]);

/** The bytes of the first load: the page, its code, its style and the largest file with words. The course is not in it. */
async function firstLoad() {
  const { files, server } = await serve(join(root, "build"));
  server.close();
  const page = gunzipSync(files.get("/index.html").data).toString();
  const code = [...page.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(([, name]) => `/${name}`);
  const size = (path) => files.get(path).data.length;
  const texts = [...files.keys()].filter((path) => path.startsWith("/texts/")).map(size);
  return ["/index.html", "/main.js", "/screen.css", ...code].reduce(
    (sum, path) => sum + size(path),
    Math.max(...texts),
  );
}
const size = await firstLoad();
if (size > BUDGET) faults.push(`the first load has ${size} bytes, and ${BUDGET} is the most`);

const { origin, server } = await serve(app);
const microphone = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
const browser = await chromium.launch({ channel: "chrome", args: microphone });

/** The words that the learner met, and the search with marks, with no marks, and for a word that is not there. */
async function wordList(page, { course, words, seen, must, hands }) {
  const list = new WordList(course);
  const met = list.met(fold(await logOf(page)));
  const shown = page.locator(".words .big .new");
  const texts = met.map(({ word }) => word.text);
  must(texts.length > 0, "the learner met no word");
  await page.waitForFunction((text) => document.querySelector(".words .big .new")?.textContent === text, texts[0]);
  must(
    (await shown.allTextContents()).join() === texts.slice(0, 50).join(),
    "Words does not show the words of the log",
  );
  must(!(await page.locator(".words").textContent()).includes(words["level-new"]), "a word that is new is in the list");
  await seen(page, "words at the end");
  await hands.press(page, page.locator(".words .listen button").first());
  const field = page.getByRole("searchbox", { name: words.search, exact: true });
  const find = async (query, text) => {
    await field.fill(query);
    await shown.getByText(text, { exact: true }).first().waitFor();
    const found = list.find(query).map(({ word }) => word.text);
    must((await shown.allTextContents()).join() === found.slice(0, 50).join(), `the search for ${query} is different`);
  };
  const noMarks = (text) => text.normalize("NFD").replace(/\p{M}/gu, "");
  const latin = ({ word }) => Object.values(word.readings ?? {}).at(-1) ?? word.text;
  const marked = met.find((entry) => noMarks(latin(entry)) !== latin(entry).normalize("NFD"));
  must(marked, "no word has a mark");
  await find(marked.word.text, marked.word.text);
  await find(noMarks(latin(marked)), marked.word.text);
  await find(marked.word.meanings[0], marked.word.text);
  await seen(page, "words of a search");
  await field.fill("qqqq");
  await page.getByRole("status").getByText(words.notFound, { exact: true }).waitFor();
  await seen(page, "words with no result");
}

/** What the learner does after a whole unit: the review, the lists of the units and the words, other minutes, and another device. */
async function day(page, { pair, hands, seen, name, laptop }) {
  const { course, words } = await courseOf(app, pair);
  const must = (right, what) => {
    if (!right) throw new Error(what);
  };
  const link = (name) => page.getByRole("link", { name: words[name], exact: true });
  const title = async (name) => {
    const h1 = page.locator("h1").getByText(words[name], { exact: true });
    await h1.waitFor();
    must(await h1.evaluate((e) => e === document.activeElement), `the heading of ${name} does not have the focus`);
  };
  await hands.press(page, link("toToday"));
  await title("today");
  await page.locator('a.main[href="#review"]').waitFor();
  const review = await walk(page, { course, words }, { hands, seen, from: "review" });
  console.log(`${name}: a review with ${review.exercises} exercises and ${review.events} events`);
  await hands.press(page, link("toToday"));
  await title("today");
  must((await page.locator(".week li").last().textContent()).includes(words.practised), "the week does not show today");
  await seen(page, "today at the end");
  await hands.press(page, link("path"));
  await title("path");
  must((await page.locator(".path li").count()) === course.units.length, "Path does not show each unit");
  must((await page.locator(".path li").last().textContent()).includes(words.unitDone), "the unit is not done");
  await seen(page, "path at the end");
  await page.goBack();
  await title("today");
  await hands.press(page, link("words"));
  await title("words");
  await wordList(page, { course, words, seen, must, hands });
  await page.goBack();
  await title("today");
  const minutes = page.getByRole("combobox", { name: words.minutesEach });
  await minutes.selectOption("30");
  await page.waitForFunction(() => /30/.test(document.querySelector("#app").textContent));
  await page.getByText(words.saved).waitFor();
  while (!(await logOf(page)).some((e) => e.name === "minutes")) await page.waitForTimeout(50);
  await page.reload();
  await minutes.waitFor();
  must((await minutes.inputValue()) === "30", "the minutes of each day are not kept");

  // The log goes to another device as a file.
  const download = page.waitForEvent("download");
  await hands.press(page, page.getByRole("button", { name: words.fileSave, exact: true }));
  const file = await (await download).path();
  // The two devices can keep the fields of an event in another order, and the file has them in one fixed order.
  const log = writeLog(await logOf(page));
  const other = await laptop();
  await other.getByText(words.saved).waitFor();
  const load = async (what, says) => {
    await other.getByLabel(words.fileLoad, { exact: true }).setInputFiles(what);
    await other.getByRole("status").getByText(says, { exact: true }).waitFor();
  };
  const text = await readFile(file, "utf8");
  await load({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("a letter") }, words.fileWrong);
  await load({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from(text.slice(0, -300)) }, words.fileCut);
  must((await logOf(other)).length === 0, "a file with a fault changes the log");
  const count = (await logOf(page)).length;
  await load(file, words.fileLoaded.replace("{count}", count));
  await seen(other, "today with a loaded file");
  must((await minutes.inputValue()) === (await other.getByRole("combobox").inputValue()), "the minutes do not move");
  await load(file, words.fileSame);
  must((await logOf(other)).length === count, "a file that comes two times adds events");
  must(writeLog(await logOf(other)) === log, "the two devices have different logs");
  await other.reload();
  await other.getByText(words.saved).waitFor();
  const [here, there] = await Promise.all([page, other].map((p) => p.locator(".week").textContent()));
  must(here === there, "the two devices show another week");
  await other.getByRole("link", { name: words.path, exact: true }).click();
  must((await other.locator(".path li").last().textContent()).includes(words.unitDone), "the done unit does not move");
  console.log(`${name}: a file moves ${count} events to another device`);
}

async function run({ pair, hands, off, stop, from, strokes = false }) {
  const touch = hands === finger;
  const name = `${pair}, ${touch ? "finger" : "keyboard"}`;
  const context = await browser.newContext({ viewport: PHONE, reducedMotion: "reduce", hasTouch: touch });
  context.setDefaultTimeout(10_000);
  // The seed of the exercises comes from here. With the same seed, a fault comes again in the next run.
  await context.addInitScript(() => {
    crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
  });
  const open = async (device = context) => {
    const page = await device.newPage();
    // The page asks early for the course of the usual pair, and these runs use other pairs.
    page.on("console", (m) => m.text().includes("link preload") || faults.push(`${name}: ${m.text()}`));
    page.on("pageerror", (e) => faults.push(`${name}: ${e.message}`));
    page.on("request", (r) => asked.push(r.url()));
    page.on("request", (r) => /^(blob:)?http:\/\/127/.test(r.url()) || faults.push(`the page loads ${r.url()}`));
    await page.goto(`${origin}/?pair=${pair}`);
    return page;
  };
  const states = new Set();
  let state = "the start";
  const asked = [];
  let characters = 0;
  const seen = async (page, now) => {
    state = now;
    if (states.has(now)) return;
    states.add(now);
    faults.push(...(await look(page)).map((fault) => `${name}: ${now}: ${fault}`));
    const file = `${pair} ${now}.png`.replaceAll(" ", "-");
    if (values.shots) await page.screenshot({ path: join(values.shots, file), fullPage: true });
    if (now !== "rest" && now !== "end") return;
    if (!strokes) {
      if (await page.locator(".hand").count()) throw new Error("a course with no strokes has writing by hand");
      return;
    }
    // With a finger at the end of the first part, and with the keyboard at the end of the unit.
    const { words } = await courseOf(app, pair);
    characters += await writeByHand(page, words, { hands: now === "rest" ? hands : keyboard, seen });
    state = now;
  };
  const leave = async (page) => {
    await page.close();
    return open();
  };
  try {
    const page = await open();
    const { course, words } = await courseOf(app, pair);
    const done = await walk(
      page,
      { course, words },
      {
        hands,
        seen,
        off,
        stop,
        from,
        leave: stop ? undefined : leave,
      },
    );
    console.log(`${name}: ${done.exercises} exercises of ${done.types.length} types, ${done.events} events`);
    if (strokes) console.log(`${name}: ${characters} characters to write by hand`);
    const more = asked.filter((url) => /\/(field-|[a-z]+-strokes\.)/.test(url));
    if (!strokes && more.length) faults.push(`${name}: a course with no strokes loads ${more[0]}`);
    if (!stop) {
      const second = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
      second.setDefaultTimeout(10_000);
      await day(done.page, { pair, hands, seen, name, laptop: () => open(second) });
      await second.close();
    }
    await context.close();
    // The course says which types it can have. A whole unit has all of them.
    const due = new Set(make(course, course.units.at(-1).unit, 1).exercises.map((e) => e.type));
    const missing = stop ? [] : [...due].filter((type) => !done.types.includes(type));
    if (missing.length) faults.push(`${name}: the unit has no exercise of the types ${missing.join(", ")}`);
    return states.size;
  } catch (error) {
    faults.push(`${name}: after "${state}": ${error.message}`);
    return states.size;
  }
}
const runs = await Promise.all(RUNS.map(run));
await browser.close();
server.close();
await rm(folder, { recursive: true });
if (faults.length) {
  console.log([...new Set(faults)].join("\n"));
  process.exit(1);
}
const states = runs.reduce((sum, count) => sum + count, 0);
console.log(`screen: ${states} states are good, and the first load has ${size} bytes with gzip`);
