// Play whole units of the online lessons in Chrome, and check each state of the screen.
// usage: node scripts/lessons-screen.mjs [--site FOLDER_OR_ADDRESS] [--units vi/a1/1,la/a1/1] [--keys la/a1/1] [--from en]
//        [--shots FOLDER]
//
// --site is the folder that scripts/lessons.mjs made, or the address of a real site, as https://example.org. --keys names
// the units that the script plays with only the keyboard. --shots writes a picture of each kind of card, for a phone and
// a computer, in light and in dark. The script makes the same rounds as the page, so it knows each right answer.
// It gives some wrong answers too, and it checks that these cards come back.

import { mkdir, readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { isQuiz } from "../src/lessons/cards.ts";
import { SKILLS } from "../src/lessons/data.ts";
import { RecordBook } from "../src/lessons/record.ts";
import { entriesOf, reviewOf, roundOf } from "../src/lessons/rounds.ts";
import { Session } from "../src/lessons/session.ts";
import { plain } from "../src/lessons/text.ts";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  options: {
    site: { type: "string", default: resolve(root, "build-lessons/lessons") },
    units: { type: "string", default: "vi/a1/1,zh/a1/2,la/a1/1" },
    keys: { type: "string", default: "zh/a1/2" },
    from: { type: "string" },
    shots: { type: "string" },
  },
});
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".m4a": "audio/mp4",
  ".txt": "text/plain; charset=utf-8",
};
/** The policy of the whole site. */
const POLICY =
  "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SIZES = { 390: { width: 390, height: 844 }, 1280: { width: 1280, height: 800 } };
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const axe = await readFile(join(root, "node_modules/axe-core/axe.min.js"), "utf8");

/** The site of the tests: the files of the lessons, with the headers of the real site. */
async function serve(folder) {
  const files = new Map();
  for (const file of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!file.isFile()) continue;
    const path = join(file.parentPath, file.name);
    files.set(path.slice(folder.length).replace(/\/index\.html$/, "/"), path);
  }
  const server = createServer(async (request, response) => {
    const path = files.get(new URL(request.url, "http://x").pathname);
    if (!path) return response.writeHead(404).end();
    const headers = { "Content-Type": TYPES[extname(path)] ?? "text/plain", "Content-Security-Policy": POLICY };
    response.writeHead(200, headers).end(await readFile(path));
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { origin: `http://127.0.0.1:${server.address().port}`, server };
}

const faults = [];
const states = new Set();
if (values.shots) await mkdir(values.shots, { recursive: true });

/** Check one state of the screen, and take its pictures. A state that was there before is not checked again. */
async function look(page, name) {
  if (states.has(name)) return;
  states.add(name);
  const say = (text) => faults.push(`${name}: ${text}`);
  await page.waitForTimeout(250);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((x) => {
      document.documentElement.dataset.theme = x;
    }, theme);
    for (const [size, viewport] of Object.entries(SIZES)) {
      await page.setViewportSize(viewport);
      if (values.shots) await page.screenshot({ path: join(values.shots, `${name}-${size}-${theme}.png`) });
      if (theme === "dark") continue;
      const wrong = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        const show = (what, e) => `${what}: ${e.outerHTML.slice(0, 100)}`;
        const boxes = (all) => [...document.querySelectorAll(all)].map((e) => [e, e.getBoundingClientRect()]);
        return [
          ...boxes("body *")
            .filter(([e, b]) => b.right > width + 1 && !e.closest(".unseen, .wide"))
            .map(([e]) => show("too wide", e)),
          ...boxes("button, input, a:not(p a), summary")
            .filter(([e, b]) => b.width && b.height && (b.height < 43 || b.width < 43) && !e.closest("p, .story"))
            .map(([e]) => show("small to touch", e)),
        ].slice(0, 5);
      });
      for (const x of wrong) say(`${size}: ${x}`);
    }
    await page.setViewportSize(SIZES[390]);
    await page.evaluate(axe);
    const { violations } = await page.evaluate(
      (runOnly) => window.axe.run({ runOnly }),
      theme === "light" ? RULES : ["color-contrast"],
    );
    for (const v of violations) say(`axe, ${theme}: ${v.help}: ${v.nodes[0].html.slice(0, 160)}`);
  }
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "light";
  });
}

let keys = false;

/** Press a button or a link: with a finger, or with the keys Tab and Enter when the unit has only the keyboard. */
async function press(page, target, options) {
  if (!keys) return target.click(options);
  const button = await target.elementHandle(options);
  for (let i = 0; i < 300; i++) {
    const at = await button.evaluate((e) => {
      if (document.activeElement !== e) return e.isConnected ? "away" : "gone";
      return getComputedStyle(e).outlineStyle === "none" ? "no ring" : "here";
    });
    if (at === "gone") throw new Error("the button went away");
    if (at === "no ring") faults.push(`no ring shows the focus: ${await button.evaluate((e) => e.outerHTML)}`);
    if (at !== "away") return page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
  }
  throw new Error(`the key Tab does not come to ${await button.evaluate((e) => e.outerHTML)}`);
}

/** Answer one card. The result says what the learner did. `n` is the number of the question. */
async function answer(page, card, wrong, name) {
  const main = page.locator(".foot .main");
  if (card.kind === "choose") {
    const wait = page.locator(".wait");
    if (await wait.count()) {
      await look(page, `${name}-think`);
      await press(page, wait, { timeout: 500 }).catch(() => {});
      // The options open alone too, and a number has no use before that.
      await page.locator(".options").waitFor();
    }
    await look(page, name);
    const at = wrong ? (card.right + 1) % card.options.length : card.right;
    // The keys 1 to 9 do the same as a finger.
    if (keys || at % 2) await page.keyboard.press(String(at + 1));
    else await page.locator(`.options [data-key="${at + 1}"]`).click();
  } else if (card.kind === "order") {
    await look(page, name);
    const order = wrong ? [...card.right].reverse() : card.right;
    for (const i of order) await press(page, page.locator(`.tiles [data-key="${i + 1}"]`));
    await press(page, main);
  } else if (card.kind === "type") {
    await look(page, name);
    const text = wrong ? "xyz" : card.answers[0];
    // The field has the focus already.
    if (keys) await page.keyboard.type(text);
    else await page.locator(".answer").fill(text);
    await page.keyboard.press("Enter");
  } else if (card.kind === "match") {
    await look(page, name);
    const right = (text) => page.locator(".match > div:last-child button").filter({ hasText: text });
    const left = page.locator(".match > div:first-child button");
    const texts = card.pairs.map((p) => plain(p.right));
    const tap = async (i, j) => {
      await press(page, left.nth(i));
      const all = await right("").allInnerTexts();
      const at = all.findIndex((x) => x.trim() === texts[j].trim());
      await press(page, right("").nth(at));
    };
    if (wrong) await tap(0, 1);
    for (const i of card.pairs.keys()) await tap(i, i);
    // Now each word stands next to its meaning.
    const beside = (await right("").allInnerTexts()).map((x) => x.trim());
    if (beside.some((x, i) => x !== texts[i].trim())) faults.push(`${name}: a word stands next to a wrong meaning`);
  } else if (card.kind === "think") {
    await look(page, name);
    await press(page, main);
    await look(page, `${name}-open`);
    await press(page, wrong ? page.locator(".foot .link") : main);
    return;
  }
  const mark = page.locator(".verdict");
  await mark.waitFor();
  const good = await mark.evaluate((e) => e.classList.contains("good"));
  if (good === wrong) faults.push(`${name}: the page says ${good ? "right" : "wrong"}: ${JSON.stringify(card)}`);
  await look(page, `${name}-${wrong ? "wrong" : "right"}`);
  // The main button has the focus, so the key Enter goes on.
  await page.waitForFunction(() => document.activeElement?.matches(".foot .main"), undefined);
  await page.keyboard.press("Enter");
}

/** Play one round from its first card to its end. */
async function play(page, source, skill, unit) {
  const read = async (key) => page.evaluate((k) => localStorage.getItem(k), key);
  const store = new Map();
  for (const key of ["lessons.items", "lessons.steps"]) store.set(key, await read(key));
  const book = new RecordBook(
    { getItem: (key) => store.get(key) ?? null, setItem() {} },
    unit,
    source.unit.book.learner,
  );
  const due = book.due(new Set(entriesOf([source.unit, ...source.before]).map((e) => e.id)));
  await press(page, page.locator(`a[href="#${skill}"]`).first());
  const seed = await page.locator("[data-seed]").getAttribute("data-seed");
  const round = skill === "review" ? reviewOf(source, due, seed) : roundOf(source, skill, seed, due);
  const session = new Session(round);
  const { target } = source.unit.book;
  let [asked, wrongs] = [0, 0];
  for (; session.card; session.next()) {
    const { card } = session;
    const box = page.locator(`[data-at="${session.at}"] .card`);
    await box.waitFor();
    const kind = await box.getAttribute("data-kind");
    if (kind !== card.kind)
      throw new Error(`${unit} ${skill} ${session.at}: ${kind} is on the screen, not ${card.kind}`);
    const name = `${target}-${skill}-${card.kind}${card.ask ? `-${card.ask}` : ""}`;
    if (isQuiz(card)) {
      // Each fourth question gets a wrong answer the first time.
      const wrong = !session.isBack && asked++ % 4 === 2 && (card.kind !== "order" || card.also.length === 0);
      if (wrong) wrongs++;
      await answer(page, card, wrong, name);
      session.answer(!wrong, wrong && card.kind === "match" ? [0] : []);
      continue;
    }
    await look(page, name);
    // A dialogue and a role play have a button for each line.
    for (let i = 0; i < 40; i++) {
      await press(page, page.locator(".foot .main"));
      const at = await page.locator("[data-at]").getAttribute("data-at");
      if (Number(at) !== session.at) break;
      if (i === 2) await look(page, `${name}-more`);
    }
  }
  await page.locator('.card[data-kind="end"]').waitFor();
  await look(page, `${target}-${skill}-end`);
  console.log(`${unit} ${skill}: ${session.at} cards, ${asked} questions, ${wrongs} wrong answers came back`);
}

const real = /^https?:/.test(values.site);
const { origin, server } = real ? { origin: new URL(values.site).origin } : await serve(resolve(values.site));
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
for (const unit of values.units.split(",")) {
  keys = values.keys.split(",").includes(unit);
  const context = await browser.newContext({ viewport: SIZES[390], reducedMotion: "reduce", hasTouch: !keys });
  const page = await context.newPage();
  // A computer with much work is slow, and that is no fault of the page.
  page.setDefaultTimeout(20_000);
  page.on(
    "console",
    (x) =>
      ["error", "warning"].includes(x.type()) &&
      !x.text().includes("ERR_INTERNET_DISCONNECTED") &&
      faults.push(`${unit}: console: ${x.text()} ${x.location().url}`),
  );
  page.on("pageerror", (x) => faults.push(`${unit}: ${x.stack}`));
  page.on("request", (x) => !x.url().startsWith(origin) && faults.push(`${unit}: a request to ${x.url()}`));
  const target = unit.split("/")[0];
  try {
    await page.goto(`${origin}/learn/${unit}/${values.from ? `?from=${values.from}` : ""}`);
    await page.locator("main.home").waitFor();
    const data = JSON.parse(await page.locator("#app").getAttribute("data-page"));
    const files = data.learners[values.from] ?? Object.values(data.learners)[0];
    const read = async (name) => (await fetch(`${origin}/lessons/${name}`)).json();
    const [main, ...before] = await Promise.all(files.units.map(read));
    const source = { unit: main, before, strokes: new Set(files.signs ?? "") };
    await look(page, `${target}-home`);
    for (const skill of SKILLS) {
      await play(page, source, skill, unit);
      await press(page, page.locator('a[href="#unit"]').first());
      await page.locator("main.home").waitFor();
    }
    await look(page, `${target}-home-done`);
    const way = files.after ? `/learn/${files.after}/` : "#listen";
    if (!(await page.locator(".start .main").getAttribute("href")).startsWith(way))
      faults.push(`${unit}: the button of a unit that is done does not go to ${way}`);
    if ((await page.evaluate(() => JSON.parse(localStorage.lessons)))[unit] !== 1)
      faults.push(`${unit}: it is not done`);
    // On another day the words come back.
    await page.evaluate(() => {
      const all = JSON.parse(localStorage["lessons.items"]);
      for (const items of Object.values(all)) for (const item of Object.values(items)) item[2] = 0;
      localStorage["lessons.items"] = JSON.stringify(all);
    });
    await page.reload();
    await play(page, source, "review", unit);
    await press(page, page.locator('a[href="#unit"]').first());
    await press(page, page.locator('a[href="#view"]').first());
    await page.locator("main.view").waitFor();
    await look(page, `${target}-view`);
    // With no network, the page and a round open again.
    await press(page, page.locator('a[href="#unit"]').first());
    await page.locator("[data-kept]").waitFor({ timeout: 20_000 });
    // The questions change with the day, so look at all pictures and sounds that the units of the page name.
    const missing = await page.evaluate(async () => {
      const cache = await caches.open("lessons");
      const have = (await cache.keys()).map((r) => new URL(r.url).pathname);
      const { learners } = JSON.parse(document.getElementById("app").dataset.page);
      const { units } = learners[document.documentElement.lang];
      const texts = await Promise.all(units.map(async (f) => (await fetch(`/lessons/${f}`)).text()));
      const named = texts.flatMap((text) => text.match(/(?<=")media\/[^"]+/g) ?? []);
      return [...new Set(named)].filter((f) => !have.includes(`/lessons/${f}`));
    });
    if (missing.length) faults.push(`${unit}: not on the device: ${missing.join(" ")}`);
    await context.setOffline(true);
    await page.reload();
    await press(page, page.locator('a[href="#listen"]').first());
    await page.locator("[data-seed] .card").waitFor();
    await look(page, `${target}-offline`);
    console.log(
      `${unit}: the whole unit is done, and it opens with no network${keys ? ", with only the keyboard" : ""}`,
    );
  } catch (error) {
    faults.push(`${unit}: ${error.stack}`);
    if (values.shots) await page.screenshot({ path: join(values.shots, `${target}-fault.png`) });
  }
  await context.close();
}
await browser.close();
server?.close();
console.log(`lessons-screen: ${states.size} states`);
if (faults.length) {
  console.error([...new Set(faults)].join("\n"));
  process.exit(1);
}
