// Go through whole units in Chrome with the keyboard and with a finger, and check each state of the screen. usage: node scripts/screen.mjs
//        node scripts/screen.mjs --shots FOLDER, for pictures of each state too

import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { TYPES } from "../src/exercises/index.ts";
import { courseOf, finger, keyboard, serve, walk, writeByHand, writePacks } from "./browser.mjs";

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
      ...boxes("button, input")
        .filter(([, b]) => b.width && (b.height < 44 || b.width < 44))
        .map((x) => show("smaller than 44 pixels", x)),
    ];
  });
  return [...faults, ...wrong];
}

/** The first run goes to the end with keys only, and the second with taps only. The last one looks at other texts. */
const RUNS = [
  { pair: "vi-from-zh", hands: keyboard, off: "speak" },
  { pair: "zh-from-en", hands: finger, off: "listen", strokes: true },
  { pair: "en-from-vi", hands: finger, stop: "rest" },
];

const { values } = parseArgs({ options: { shots: { type: "string" } } });
if (values.shots) await mkdir(values.shots, { recursive: true });
const root = resolve(import.meta.dirname, "..");
const faults = [];

// The courses of the tests have no audio, so each clip is silent here. The app is the same.
const folder = await mkdtemp(join(tmpdir(), "language3-screen-"));
const [packs, app] = [join(folder, "packs"), join(folder, "app")];
for (const { pair } of RUNS) {
  await writePacks(JSON.parse(await readFile(join(root, `test/courses/${pair}.json`), "utf8")), packs);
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

async function run({ pair, hands, off, stop, strokes = false }) {
  const touch = hands === finger;
  const name = `${pair}, ${touch ? "finger" : "keyboard"}`;
  const context = await browser.newContext({ viewport: PHONE, reducedMotion: "reduce", hasTouch: touch });
  context.setDefaultTimeout(10_000);
  // The seed of the exercises comes from here. With the same seed, a fault comes again in the next run.
  await context.addInitScript(() => {
    crypto.randomUUID = () => "00000000-0000-4000-8000-000000000001";
  });
  const open = async () => {
    const page = await context.newPage();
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
    const done = await walk(page, await courseOf(app, pair), {
      hands,
      seen,
      off,
      stop,
      leave: stop ? undefined : leave,
    });
    console.log(`${name}: ${done.exercises} exercises of ${done.types.length} types, ${done.events} events`);
    if (strokes) console.log(`${name}: ${characters} characters to write by hand`);
    const more = asked.filter((url) => /\/(field-|[a-z]+-strokes\.)/.test(url));
    if (!strokes && more.length) faults.push(`${name}: a course with no strokes loads ${more[0]}`);
    await context.close();
    return { types: done.types, states: states.size };
  } catch (error) {
    faults.push(`${name}: after "${state}": ${error.message}`);
    return { types: TYPES, states: states.size };
  }
}
const runs = await Promise.all(RUNS.map(run));
await browser.close();
server.close();
await rm(folder, { recursive: true });
const missing = TYPES.filter((type) => !runs.slice(0, 2).every(({ types }) => types.includes(type)));
if (missing.length) faults.push(`a whole unit has no exercise of the types ${missing.join(", ")}`);
if (faults.length) {
  console.log([...new Set(faults)].join("\n"));
  process.exit(1);
}
const states = runs.reduce((sum, run) => sum + run.states, 0);
console.log(`screen: ${states} states are good, and the first load has ${size} bytes with gzip`);
