// Use the built screen in Chrome as a learner does, and check it.

import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".zip": "application/zip",
};
export const PHONE = { width: 320, height: 640 };
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const axe = await readFile(resolve(import.meta.dirname, "../node_modules/axe-core/axe.min.js"), "utf8");

/** Serve a folder with gzip, and return its address. */
export async function serve(root) {
  const files = new Map();
  for (const name of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!name.isFile()) continue;
    const path = join(name.parentPath, name.name);
    files.set(path.slice(root.length), { type: TYPES[extname(path)], data: gzipSync(await readFile(path)) });
  }
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://x");
    const file = files.get(pathname === "/" ? "/index.html" : pathname);
    // An empty icon stops the message of the browser about a missing one.
    if (!file) return response.writeHead(pathname === "/favicon.ico" ? 204 : 404).end();
    response.writeHead(200, { "Content-Type": file.type ?? "text/plain", "Content-Encoding": "gzip" }).end(file.data);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { origin: `http://127.0.0.1:${server.address().port}`, server };
}

/** The questions of a pair, with a right answer for each. */
export async function questionsOf(packs, pair) {
  const index = JSON.parse(await readFile(join(packs, `${pair}.index.json`), "utf8"));
  const name = index.files.find((f) => f.kind === "course").name;
  const { course } = JSON.parse(await readFile(join(packs, name), "utf8"));
  return course.units.flatMap((u) =>
    u.questions.map(({ id, lines }) => ({ id, answer: lines.find((l) => l.kind === "right").answers[0] })),
  );
}

/**
 * Answer each question with the keyboard in one of three ways: wrong and then right, right, and "show the answer".
 * `seen` is called with the name of each state of the screen. Return the events that the log must have.
 */
export async function walk(page, questions, seen = async () => {}) {
  const events = [];
  const input = page.getByRole("textbox");
  const focus = async (what, target) => {
    if (!(await target.evaluate((e) => e === document.activeElement)))
      throw new Error(`${what} does not have the focus`);
  };
  await input.waitFor();
  await seen("start");
  await input.focus();
  await page.keyboard.press("Enter");
  if (await page.getByRole("status").textContent()) throw new Error("an empty answer has a result");
  for (const [i, { id, answer }] of [...questions, ...questions, ...questions]
    .slice(0, Math.max(3, questions.length))
    .entries()) {
    if (i && i % questions.length === 0) {
      const restart = page.getByRole("button", { name: "Start again" });
      await restart.waitFor();
      await focus("the button of the end", restart);
      await seen(`end ${i}`);
      await page.keyboard.press("Enter");
    }
    const way = ["wrong", "right", "show"][i % 3];
    await input.waitFor();
    if (i) await focus("the input", input);
    if ((await input.inputValue()) !== "") throw new Error("the input is not empty");
    if (way === "wrong") {
      await page.keyboard.insertText(`${answer} ${answer.split(" ")[0]}`);
      await page.keyboard.press("Enter");
      await page.getByText("Not yet.").waitFor();
      await focus("the input", input);
      await seen(`again ${i + 1}`);
      await input.press("ControlOrMeta+a");
    }
    if (way === "show") {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
    } else {
      await page.keyboard.insertText(answer);
      await page.keyboard.press("Enter");
    }
    const next = page.getByRole("button", { name: "Next" });
    await next.waitFor();
    await focus("the button of the next question", next);
    await seen(`${way} ${i + 1}`);
    await page.keyboard.press("Enter");
    events.push({ item: id, grade: { wrong: "hard", right: "good", show: "again" }[way] });
  }
  await seen("last");
  const log = await page.evaluate(
    () =>
      new Promise((done) => {
        indexedDB.open("progress").onsuccess = (opened) => {
          opened.target.result.transaction("events").objectStore("events").getAll().onsuccess = (got) =>
            done(got.target.result);
        };
      }),
  );
  const short = JSON.stringify(log.map(({ item, grade }) => ({ item, grade })));
  if (short !== JSON.stringify(events)) throw new Error(`the log has other events: ${short}`);
}

/** The faults of the page that axe finds, in light and in dark, and the parts that are wider than the page. */
export async function look(page) {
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
