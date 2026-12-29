// The parts that the checks in Chrome share: a server for the folder build/ and a learner who uses the keyboard.

import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";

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

/** The questions of the first pair in the folder, with a right answer for each. */
export async function questionsOf(packs) {
  const pair = (await readdir(packs)).find((f) => f.endsWith(".index.json")).replace(".index.json", "");
  const index = JSON.parse(await readFile(join(packs, `${pair}.index.json`), "utf8"));
  const name = index.files.find((f) => f.kind === "course").name;
  const { course } = JSON.parse(await readFile(join(packs, name), "utf8"));
  const questions = course.units.flatMap((u) =>
    u.questions.map(({ id, lines }) => ({ id, answer: lines.find((l) => l.kind === "right").answers[0] })),
  );
  return { pair, questions };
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
