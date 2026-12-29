// Use the writing field in Chrome with a mouse, a finger, a pen and the keyboard. usage: node scripts/writing.mjs
//        node scripts/writing.mjs --out FOLDER, to make only the page to try it
//        node scripts/writing.mjs --shots FOLDER, for pictures of each state too

import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { serve } from "./browser.mjs";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({ options: { out: { type: "string" }, shots: { type: "string" } } });
const NO_STROKES = "vi-from-en";
const PAIRS = ["zh-from-en", "zh-from-vi", "ja-from-en", "ja-from-zh"];

/** Make the page, and an index with strokes for each pair. */
async function make(out) {
  await mkdir(join(out, "packs"), { recursive: true });
  await build({
    absWorkingDir: root,
    entryPoints: ["src/writing/try.ts"],
    outdir: out,
    bundle: true,
    splitting: true,
    format: "esm",
    target: ["es2022"],
    minify: true,
    jsx: "automatic",
    jsxImportSource: "preact",
  });
  await cp(join(root, "src/writing/try.html"), join(out, "index.html"));
  await cp(join(root, "src/ui/screen.css"), join(out, "screen.css"));
  await cp(join(root, "test/packs"), join(out, "packs"), { recursive: true });
  const index = JSON.parse(await readFile(join(root, `test/packs/${NO_STROKES}.index.json`), "utf8"));
  const course = index.files.find((f) => f.kind === "course");
  for (const name of (await readdir(join(root, "test/strokes"))).filter((n) => n.endsWith(".json"))) {
    const bytes = await readFile(join(root, "test/strokes", name));
    const { language, licence } = JSON.parse(bytes);
    const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
    const strokes = { name, kind: "strokes", licence, size: bytes.length, sha256 };
    await writeFile(join(out, "packs", name), bytes);
    for (const pair of PAIRS.filter((p) => p.startsWith(`${language}-`))) {
      await writeFile(
        join(out, `packs/${pair}.index.json`),
        JSON.stringify({ ...index, pair, files: [course, strokes] }),
      );
    }
  }
}

if (values.out) {
  await make(resolve(values.out));
  console.log(`writing: the page is in ${values.out}`);
  process.exit();
}

const folder = await mkdtemp(join(tmpdir(), "language3-writing-"));
await make(folder);
if (values.shots) await mkdir(values.shots, { recursive: true });
const { origin, server, files } = await serve(folder);
const axe = await readFile(join(root, "node_modules/axe-core/axe.min.js"), "utf8");
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const strokesOf = new Map();
for (const [path, { data }] of files) {
  if (!path.includes("-strokes.")) continue;
  const { gunzipSync } = await import("node:zlib");
  const pack = JSON.parse(gunzipSync(data));
  strokesOf.set(pack.language, { ...pack, path, size: data.length });
}

const browser = await chromium.launch({ channel: "chrome" });
const faults = [];
const isField = (path) => /^\/field-\w+\.js$/.test(path);
const steps = [];
const expect = (what, right) => {
  if (!right) throw new Error(what);
  steps.push(what);
};
const same = (what, got, want) =>
  expect(
    `${what}${JSON.stringify(got) === JSON.stringify(want) ? "" : `: ${JSON.stringify(got)}`}`,
    JSON.stringify(got) === JSON.stringify(want),
  );

async function open(pair, text, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
    reducedMotion: "reduce",
    hasTouch: true,
    ...options,
  });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  const asked = [];
  page.on("console", (m) => faults.push(m.text()));
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("request", (r) => asked.push(r.url().slice(origin.length).split("?")[0]));
  await page.goto(`${origin}/?pair=${pair}&text=${encodeURIComponent(text)}`);
  return { page, asked, field: page.getByRole("img"), said: page.locator(".steps") };
}

/** The faults of axe in light and in dark, parts that are too wide, and buttons that are too small. */
async function look({ page }, name) {
  await page.evaluate(axe);
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    if (values.shots) await page.screenshot({ path: join(values.shots, `${name}-${colorScheme}.png`), fullPage: true });
    const { violations } = await page.evaluate((rules) => window.axe.run({ runOnly: rules }), RULES);
    for (const v of violations)
      faults.push(`${name}, axe, ${colorScheme}: ${v.help}: ${v.nodes[0].html.slice(0, 120)}`);
  }
  await page.emulateMedia({ colorScheme: null });
  const wrong = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll("button, svg")].map((e) => [e, e.getBoundingClientRect()]);
    return boxes
      .filter(([, b]) => b.width && (b.width < 44 || b.height < 44 || b.right > document.documentElement.clientWidth))
      .map(([e]) => e.outerHTML.slice(0, 80));
  });
  faults.push(...wrong.map((e) => `${name}, a wrong size: ${e}`));
}

/** The points of a stroke on the screen, with steps between them as a hand makes them. */
async function onScreen({ field }, pair, char, stroke) {
  const { about, characters } = strokesOf.get(pair.split("-")[0]);
  const { line } = characters.find((c) => c.char === char).strokes[stroke];
  await field.scrollIntoViewIfNeeded();
  const box = await field.boundingBox();
  return line.map(([x, y]) => [box.x + (x / about.box[2]) * box.width, box.y + (y / about.box[3]) * box.height]);
}
const count = (pair, char) => strokesOf.get(pair.split("-")[0]).characters.find((c) => c.char === char).strokes.length;
const written = ({ page }) => page.locator("#state").evaluate((e) => JSON.parse(e.dataset.written));

const pens = {
  mouse: async ({ page }, points) => {
    await page.mouse.move(...points[0]);
    await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 3 });
    await page.mouse.up();
  },
  touch: async ({ page }, points) => {
    const client = await page.context().newCDPSession(page);
    const send = (type, list) =>
      client.send("Input.dispatchTouchEvent", { type, touchPoints: list.map(([x, y]) => ({ x, y })) });
    await send("touchStart", [points[0]]);
    for (const p of points.slice(1)) await send("touchMove", [p]);
    await send("touchEnd", []);
  },
  pen: async ({ page }, points) => {
    const client = await page.context().newCDPSession(page);
    const send = (type, [x, y], buttons) =>
      client.send("Input.dispatchMouseEvent", {
        type,
        x,
        y,
        button: "left",
        buttons,
        clickCount: 1,
        pointerType: "pen",
      });
    await send("mousePressed", points[0], 1);
    for (const p of points.slice(1)) await send("mouseMoved", p, 1);
    await send("mouseReleased", points.at(-1), 0);
  },
};

/** Write a character with mistakes, clear the field, and write it again. */
async function withPen(kind, pair, char) {
  const at = await open(pair, char);
  const { page, said, field } = at;
  const draw = async (stroke, turn = (p) => p) => pens[kind](at, turn(await onScreen(at, pair, char, stroke)));
  const says = (text) => said.getByText(text).waitFor();
  await field.waitFor();
  await page.evaluate(() => {
    window.kinds = new Set();
    document.querySelector("svg").addEventListener("pointerdown", (e) => window.kinds.add(e.pointerType));
  });
  const total = count(pair, char);
  await look(at, `${kind}-start`);
  await draw(0, (points) => points.toReversed());
  await says("This stroke goes the other way.");
  await says("Stroke 1 starts here");
  await look(at, `${kind}-direction`);
  await draw(1);
  await says("This stroke comes later.");
  await says("Draw along the arrow.");
  await look(at, `${kind}-order`);
  await draw(0);
  await says("Right. Draw stroke 2.");
  const place = await page.evaluate(() => scrollY);
  await draw(1);
  if (kind === "touch") same("a finger in the field does not move the page", await page.evaluate(() => scrollY), place);
  same(`${kind}: the field has two strokes`, await page.locator(".written path").count(), 2);
  await page.getByRole("button", { name: "Clear" }).click();
  await says("The field is empty.");
  same(`${kind}: the field is empty again`, await page.locator(".written path").count(), 0);
  for (let i = 0; i < total; i++) await draw(i);
  await says(`It has ${total} strokes.`);
  await look(at, `${kind}-done`);
  const want = { char, strokes: total, first: total - 1, shown: 0, looked: false, skipped: false };
  same(`${kind}: ${char} is written, and one stroke needed help`, await written(at), want);
  same(`${kind}: the events in the field are of this kind`, await page.evaluate(() => [...window.kinds]), [kind]);
  await page.context().close();
}

/** Go through a character with the keyboard only. */
async function withKeyboard(pair, char, second) {
  const at = await open(pair, char + second);
  const { page, said, field } = at;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const hasFocus = (target) => target.evaluate((e) => e === document.activeElement);
  const total = count(pair, char);
  await field.waitFor();
  await page.keyboard.press("Tab");
  expect("keyboard: the first stop is the button for the next stroke", await hasFocus(button("Show the next stroke")));
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  same("keyboard: the character is under the field", await page.locator(".under path").count(), total);
  same(
    "keyboard: the button says that it is pressed",
    await button("See the character").getAttribute("aria-pressed"),
    "true",
  );
  await look(at, "keyboard-look");
  await page.keyboard.press("Enter");
  same("keyboard: the character is away again", await page.locator(".under path").count(), 0);
  await page.keyboard.press("Shift+Tab");
  // The last button keeps the focus when the page does not take it.
  await page.evaluate(() => {
    document.getElementById("next").focus = () => {};
  });
  for (let i = 1; i <= total; i++) {
    await page.keyboard.press("Enter");
    await said.getByText(new RegExp(`^Stroke ${i} of ${total}: (from .+ to|a short stroke, ).+\\.$`)).waitFor();
    same(
      "keyboard: the name of the field has the number of strokes",
      await field.getAttribute("aria-label"),
      `Field for writing ${char}. Strokes in the field: ${i} of ${total}.`,
    );
    if (i === 2) await look(at, "keyboard-shown");
  }
  await said.getByText(`It has ${total} strokes.`).waitFor();
  expect("keyboard: the focus is on the last message", await hasFocus(said));
  const want = { char, strokes: total, first: 0, shown: total, looked: true, skipped: false };
  same(`keyboard: ${char} is complete with no drawing`, await written(at), want);
  await page.keyboard.press("Tab");
  expect("keyboard: the learner can write it again", await hasFocus(button("Write it again")));
  await page.evaluate(() => {
    delete document.getElementById("next").focus;
  });
  await page.keyboard.press("Tab");
  while (await page.evaluate(() => document.activeElement.tagName === "A")) await page.keyboard.press("Tab");
  expect("keyboard: the learner can go on", await hasFocus(button("Next")));
  await page.keyboard.press("Enter");
  await page.getByRole("img", { name: `Field for writing ${second}.` }).waitFor();
  await button("Skip").focus();
  await page.keyboard.press("Enter");
  await said.getByText("You went on.").waitFor();
  expect(
    "keyboard: a character can be skipped, and the page takes the focus",
    (await written(at)).skipped && (await hasFocus(button("Next"))),
  );
  await page.context().close();
}

try {
  const none = await open(NO_STROKES, "");
  await none.page.getByText("This course needs no writing by hand.").waitFor();
  expect("the code of the field is in a file of its own", isField([...files.keys()].find(isField) ?? ""));
  same(
    "a course with no strokes loads no code of the field and no strokes",
    none.asked.filter((p) => isField(p) || p.includes("strokes")),
    [],
  );
  await none.page.context().close();

  await withPen("mouse", "zh-from-en", "\u4f60");
  await withPen("touch", "ja-from-en", "\u3042");
  await withPen("pen", "ja-from-en", "\u98f2");
  await withKeyboard("zh-from-en", "\u597d", "\u4f60");

  for (const pair of PAIRS) {
    const at = await open(pair, "\u4e00");
    await at.field.waitFor();
    const { path, about } = strokesOf.get(pair.split("-")[0]);
    same(
      `${pair}: only the strokes of this language load`,
      at.asked.filter((p) => p.includes("strokes")),
      [path],
    );
    same(`${pair}: the credit is on the page`, await at.page.locator(".credit").textContent(), about.credit);
    same(
      `${pair}: the links of the credit are complete`,
      await at.page.locator(".credit a").evaluateAll((all) => all.map((a) => a.textContent)),
      about.credit.match(/https:\/\/[^\s),]+/g),
    );
    same(
      `${pair}: the texts are in the language of the learner`,
      await at.page.locator(".writing").getAttribute("lang"),
      pair.split("-from-")[1],
    );
    await at.page.locator(".writing .main").click();
    await look(at, pair);
    await at.page.context().close();
  }

  for (const reducedMotion of ["reduce", "no-preference"]) {
    const at = await open("ja-from-en", "\u3042", { reducedMotion });
    await at.page.getByRole("button", { name: "Show the next stroke" }).click();
    await at.page.locator(".move").waitFor();
    const moves = await at.page.evaluate(() => document.getAnimations().length);
    same(
      `with the setting ${reducedMotion}, the number of parts that move is right`,
      moves,
      reducedMotion === "reduce" ? 0 : 1,
    );
    await at.page.context().close();
  }
} catch (error) {
  faults.push(`after "${steps.at(-1)}": ${error.message}`);
}
await browser.close();
server.close();
await rm(folder, { recursive: true });
if (faults.length) {
  console.log([...new Set(faults)].join("\n"));
  process.exit(1);
}
const size = [...files].find(([path]) => isField(path))[1].data.length;
const packs = [...strokesOf].map(([language, { size }]) => `${language} ${size}`).join(", ");
console.log(`writing: ${steps.length} steps are good`);
console.log(
  `writing: with gzip, the code of the field has ${size} bytes with the library, and the strokes have: ${packs}`,
);
