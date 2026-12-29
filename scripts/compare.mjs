// Compare the two ways to build the screen. usage: node scripts/compare.mjs PACKS [RUNS]
//
// PACKS is a folder with the preview pack of vi-from-en, made by `lhb pack --preview`.
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile } from "node:fs/promises";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { chromium } from "playwright-core";
import { look, PHONE, questionsOf, serve, walk } from "./screen.mjs";

const packs = resolve(process.argv[2]);
const runs = Number(process.argv[3] ?? 20);
const at = (path) => resolve(import.meta.dirname, "..", path);
const ways = ["plain", "preact"];
const questions = await questionsOf(packs, "vi-from-en");
const browser = await chromium.launch({ channel: "chrome" });
console.log(`Chrome ${browser.version()}, Node ${process.version}, ${cpus()[0].model}, ${runs} runs`);

const origins = {};
const servers = [];
for (const way of ways) {
  process.stdout.write(
    execFileSync("node", [at("scripts/build.mjs"), "--ui", way, "--packs", packs], { encoding: "utf8" }),
  );
  const code = await readFile(at(`build/${way}/main.js`));
  console.log(
    `  main.js: ${code.length} bytes, gzip ${gzipSync(code, { level: 9 }).length}, brotli ${brotliCompressSync(code).length}`,
  );
  let lines = 0;
  let characters = 0;
  for (const file of await readdir(at(`src/ui/${way}`))) {
    const text = await readFile(at(`src/ui/${way}/${file}`), "utf8");
    const own = text.split("\n").filter((l) => l.trim() && !/^\s*(\/\/|\/\*\*|\*)/.test(l));
    lines += own.length;
    characters += own.reduce((n, l) => n + l.trim().length, 0);
  }
  console.log(`  source: ${lines} lines, ${characters} characters`);
  const { origin, server } = await serve(at(`build/${way}`));
  origins[way] = origin;
  servers.push(server);
}

// The same screen: for each state, the tree for a screen reader and the picture must be equal.
await mkdir(at("build/shots"), { recursive: true });
const states = {};
for (const way of ways) {
  const page = await browser.newPage({ viewport: PHONE });
  const faults = [];
  page.on("console", (m) => faults.push(m.text()));
  page.on("pageerror", (e) => faults.push(e.message));
  page.on("request", (r) => r.url().startsWith(origins[way]) || faults.push(`the page loads ${r.url()}`));
  await page.goto(origins[way]);
  states[way] = [];
  await walk(page, questions, async (name) => {
    faults.push(...(await look(page)).map((f) => `${name}: ${f}`));
    const picture = await page.screenshot({
      caret: "hide",
      path: at(`build/shots/${way}-${name.replace(" ", "-")}.png`),
    });
    states[way].push({ name, tree: await page.locator("body").ariaSnapshot(), picture: picture.toString("base64") });
  });
  console.log(`${way}: ${states[way].length} states, ${faults.length} faults`, faults);
  await page.close();
}
for (const [i, a] of states.plain.entries()) {
  const b = states.preact[i];
  const same = (key) => (a[key] === b[key] ? "equal" : "DIFFERENT");
  console.log(`  ${a.name}: tree ${same("tree")}, picture ${same("picture")}`);
  if (a.tree !== b.tree) console.log(a.tree, "\n---\n", b.tree);
}

// The time. The two ways take turns, and each run has an empty cache.
const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const SPEEDS = {
  "this computer": { cpu: 1 },
  "slow phone": {
    cpu: 10,
    net: { offline: false, latency: 562.5, downloadThroughput: 180_000, uploadThroughput: 84_375 },
  },
};
for (const [speed, { cpu, net }] of Object.entries(SPEEDS)) {
  const found = { plain: [], preact: [] };
  for (let run = 0; run < runs; run++) {
    for (const way of run % 2 ? ways : ways.toReversed()) {
      const context = await browser.newContext({ viewport: PHONE });
      const page = await context.newPage();
      await page.addInitScript(() => {
        const wait = () => {
          if (document.getElementById("answer")) requestAnimationFrame(() => performance.mark("painted"));
          else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
      });
      const cdp = await context.newCDPSession(page);
      await cdp.send("Performance.enable");
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
      if (net) {
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", net);
      }
      await page.goto(origins[way]);
      await page.waitForFunction(() => performance.getEntriesByName("painted").length);
      const mark = await page.evaluate(() =>
        Object.fromEntries(performance.getEntriesByType("mark").map((m) => [m.name, m.startTime])),
      );
      const work = async () => {
        const { metrics } = await cdp.send("Performance.getMetrics");
        const of = Object.fromEntries(metrics.map((m) => [m.name, m.value * 1000]));
        return of.ScriptDuration + of.LayoutDuration + of.RecalcStyleDuration;
      };
      // The answers of one lesson, with no wait between them. The numbers do not have the time of the test tool.
      const before = await work();
      await page.evaluate(
        async (answers) => {
          const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
          const click = async (button) => {
            button.click();
            await frame();
          };
          const main = () => document.querySelector("button.main:not([hidden], [hidden] *)");
          for (const answer of answers) {
            for (const text of [`${answer} x`, answer]) {
              document.getElementById("answer").value = text;
              await click(main());
            }
            await click(main());
          }
        },
        questions.map((q) => q.answer),
      );
      if (!(await page.getByRole("button", { name: "Start again" }).isVisible()))
        throw new Error("the lesson has no end");
      found[way].push({ start: mark.painted, draw: mark.screen - mark.course, answers: (await work()) - before });
      await context.close();
    }
  }
  for (const way of ways) {
    const show = (key) => {
      const all = found[way].map((f) => f[key]);
      return `${key} ${middle(all).toFixed(1)} (${Math.min(...all).toFixed(1)} to ${Math.max(...all).toFixed(1)})`;
    };
    console.log(`${speed}, ${way}, ms: ${["start", "draw", "answers"].map(show).join(", ")}`);
  }
}
await browser.close();
for (const server of servers) server.close();
