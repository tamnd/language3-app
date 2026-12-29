// Use the screen of the folder build/ in Chrome as a learner does, and check it. usage: node scripts/screen.mjs
//        node scripts/screen.mjs --shots FOLDER, for pictures of each state too

import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { questionsOf, serve, walk } from "./browser.mjs";

const PHONE = { width: 320, height: 640 };
/** The most bytes of the first load with gzip, without the course. */
const BUDGET = 150_000;
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const axe = await readFile(resolve(import.meta.dirname, "../node_modules/axe-core/axe.min.js"), "utf8");

/** The faults of the page that axe finds, in light and in dark, and the parts that are wider than the page. */
async function look(page) {
  const faults = [];
  await page.evaluate(axe);
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await page.evaluate((rules) => window.axe.run({ runOnly: rules }), RULES);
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

const { values } = parseArgs({ options: { shots: { type: "string" } } });
if (values.shots) await mkdir(values.shots, { recursive: true });
const root = resolve(import.meta.dirname, "../build");
const { origin, server, files } = await serve(root);
// The service worker is not a part of the first load, because the page asks for it after the first draw.
const first = [...files].filter(([path]) => /\.(html|css|js)$/.test(path) && path !== "/sw.js");
const size = first.reduce((sum, [, { data }]) => sum + data.length, 0);
const { pair, questions } = await questionsOf(join(root, "packs"));
const faults = size > BUDGET ? [`the first load has ${size} bytes, and ${BUDGET} is the most`] : [];
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: PHONE, reducedMotion: "reduce" });
page.setDefaultTimeout(10_000);
page.on("console", (m) => faults.push(m.text()));
page.on("pageerror", (e) => faults.push(e.message));
page.on("request", (r) => r.url().startsWith(origin) || faults.push(`the page loads ${r.url()}`));
let states = 0;
try {
  await page.goto(`${origin}/?pair=${pair}`);
  await walk(page, questions, async (name) => {
    states += 1;
    faults.push(...(await look(page)).map((fault) => `${name}: ${fault}`));
    if (values.shots) await page.screenshot({ path: join(values.shots, `${name.replace(" ", "-")}.png`) });
  });
} catch (error) {
  faults.push(error.message);
}
await browser.close();
server.close();
if (faults.length) {
  console.log([...new Set(faults)].join("\n"));
  process.exit(1);
}
console.log(`screen: ${states} states are good, and the first load has ${size} bytes with gzip`);
