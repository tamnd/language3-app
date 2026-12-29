// Use the app in Chrome with no server, and give it a new version while a lesson is open. usage: node scripts/offline.mjs

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { courseOf, keyboard, serve, walk } from "./browser.mjs";

const root = resolve(import.meta.dirname, "..");
const build = join(root, "build");
const PAIR = "vi-from-en";
const { course, words } = await courseOf(build, PAIR);
/** The new course has this text in front of each meaning. */
const NEW = "(new)";

/** Write a new version of the app and of the course: a wider page, and another text for each meaning. */
async function newVersion(folder) {
  const packs = join(folder, "packs");
  await cp(join(build, "packs"), packs, { recursive: true });
  const name = `${PAIR}.index.json`;
  const index = JSON.parse(await readFile(join(packs, name), "utf8"));
  const file = index.files.find((f) => f.kind === "course");
  const pack = JSON.parse(await readFile(join(packs, file.name), "utf8"));
  for (const word of pack.course.units[0].words) word.meanings = word.meanings.map((text) => `${NEW} ${text}`);
  const bytes = Buffer.from(JSON.stringify(pack));
  await rm(join(packs, file.name));
  file.sha256 = createHash("sha256").update(bytes).digest("hex");
  file.size = bytes.length;
  file.name = `${PAIR}.${file.sha256.slice(0, 16)}.json`;
  await writeFile(join(packs, file.name), bytes);
  await writeFile(join(packs, name), JSON.stringify(index));
  const out = join(folder, "build");
  const css = join(folder, "more.css");
  await writeFile(css, "main { max-width: 37rem; }\n");
  execFileSync("node", [join(root, "scripts/build.mjs"), "--packs", packs, "--out", out, "--css", css]);
  return out;
}

const folder = await mkdtemp(join(tmpdir(), "language3-offline-"));
const { origin, server, load } = await serve(build);
const next = await newVersion(folder);
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
context.setDefaultTimeout(10_000);
const faults = [];
/** What the browser says on the console. The check prints it only after a fault. */
const warnings = [];
let network = true;
const steps = [];

async function open() {
  const page = await context.newPage();
  page.on("pageerror", (e) => faults.push(e.message));
  // With no network, Chrome writes a message for the index that the app asks for in each visit.
  page.on("console", (m) => m.type() === "error" && network && faults.push(m.text()));
  page.on("console", (m) => warnings.push(`${m.type()}: ${m.text()}`));
  await page.goto(`${origin}/?pair=${PAIR}#lesson/${course.units.at(-1).unit}`);
  await page.locator("h1").waitFor();
  return page;
}
/** Wait until Chrome says that the version that waits is active. The watching page is not a page of the app. */
const watcher = await context.newCDPSession(await context.newPage());
await watcher.send("ServiceWorker.enable");
const newWorker = () =>
  new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("the new version does not start in 60 seconds")), 60_000);
    watcher.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
      if (!versions.some((v) => v.status === "activated" && v.versionId !== oldVersion)) return;
      clearTimeout(timer);
      done();
    });
  });
let oldVersion;
watcher.on("ServiceWorker.workerVersionUpdated", ({ versions }) => {
  oldVersion ??= versions.find((v) => v.status === "activated")?.versionId;
});
const saved = (page) => page.getByText(words.saved).waitFor();
const button = (page, name) => page.getByRole("button", { name: words[name], exact: true });
/** The first exercise shows a new word with its meaning. */
const isNew = async (page) => (await page.locator(".word").textContent()).includes(NEW);
const width = (page) => page.evaluate(() => getComputedStyle(document.querySelector("main")).maxWidth);
const kept = (page) =>
  page.evaluate(async () => {
    const out = {};
    for (const name of (await caches.keys()).sort()) out[name] = (await (await caches.open(name)).keys()).length;
    return out;
  });
const expect = (what, right) => {
  if (!right) throw new Error(what);
  steps.push(what);
};
const cut = async (on) => {
  network = !on;
  await context.setOffline(on);
};

try {
  let page = await open();
  await saved(page);
  const before = await kept(page);
  expect("the device has the app and three files of the course", before.packs === 3);
  await page.close();

  await cut(true);
  page = await open();
  await saved(page);
  await page.getByRole("link", { name: words.words, exact: true }).press("Enter");
  await page.getByRole("status").getByText(words.noWords, { exact: true }).waitFor();
  await page.getByRole("searchbox", { name: words.search, exact: true }).fill("cam on");
  await page.locator(".words .new").getByText("cảm ơn", { exact: true }).first().waitFor();
  expect("with no network, a search with no marks finds a word", true);
  await page.goBack();
  await page.locator("[data-exercise]").waitFor();
  let played;
  const seen = async (page, name) => {
    if (played || !name.endsWith("done") || !(await page.locator(".listen button").count())) return;
    played = page.evaluate(
      () =>
        new Promise((done) => {
          const play = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = function () {
            // The app lets the sound go when it ends, and then its time is 0 again. So look before the app does.
            this.addEventListener("ended", () => done(this.currentTime > 0), { capture: true });
            return play.call(this);
          };
        }),
    );
    await page.locator(".listen button").first().press("Enter");
    expect("with no network, a clip plays to its end", await played);
    await button(page, "next").focus();
  };
  const { exercises } = await walk(page, { course, words }, { hands: keyboard, seen, microphone: false });
  expect("a clip was there, and no microphone", played);
  expect(`with no network, a whole unit works, with ${exercises} exercises`, exercises > 0);
  await button(page, "restart").press("Enter");
  await page.locator(".word").waitFor();

  await load(next);
  await cut(false);
  await page.reload();
  await saved(page);
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
  expect("the page that is open still shows the old course", !(await isNew(page)));
  expect("the old app keeps its files, and the new course waits", (await kept(page)).packs === 4);
  const second = await open();
  expect("a second page of the old app shows the new course", await isNew(second));
  expect("the second page has the old app", (await width(second)) === "576px");
  await second.close();
  const first = await page.locator("[data-exercise]").getAttribute("data-exercise");
  await button(page, "next").press("Enter");
  await page.locator(`[data-exercise]:not([data-exercise="${first}"])`).waitFor();
  expect("the lesson that was open during the update goes on", true);
  await page.evaluate(() => localStorage.clear());
  const started = newWorker();
  await page.close();
  // Chrome starts the new version when the old one has no page and no work. This can take some seconds.
  await started;

  await cut(true);
  page = await open();
  expect("the next visit has the new app, also with no network", (await width(page)) === "592px");
  expect("the next visit has the new course", await isNew(page));
  await saved(page);
  const after = await kept(page);
  expect("the old files are gone", after.packs === 3 && Object.keys(after).length === 2);

  await page.evaluate(async () => {
    const cache = await caches.open("packs");
    for (const request of await cache.keys()) {
      if (!request.url.endsWith(".index.json")) await cache.put(request, new Response("damaged"));
    }
  });
  await cut(false);
  await page.reload();
  await saved(page);
  expect("damaged files on the device are replaced from the network", await isNew(page));
} catch (error) {
  const pages = context.pages().map((page) => page.locator("body").textContent().catch(String));
  faults.push(`after "${steps.at(-1)}": ${error.message}`, `the pages show: ${await Promise.all(pages)}`, ...warnings);
}
await browser.close();
server.close();
await rm(folder, { recursive: true });
if (faults.length) {
  console.log([...new Set(faults)].join("\n"));
  process.exit(1);
}
console.log(`offline: ${steps.length} steps are good`);
