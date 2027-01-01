// Build the online lessons. docs/lessons.md describes the files that come out.
// usage: node scripts/lessons.mjs --units FOLDER [--pictures FOLDER] [--audio FOLDER] [--fonts FOLDER] [--strokes FOLDER] [--out FOLDER]
//
// --units has one folder for each book, with the files of `python -m press.web` of language3-handbook.
// --fonts has the files that scripts/lesson-fonts.py made. Without them, the signs have the font of the device.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { beforeOf } from "../src/lessons/data.ts";
import { faultsOf, longOf } from "../src/lessons/faults.ts";
import { roundsOf, secondsOf } from "../src/lessons/rounds.ts";
import { plain } from "../src/lessons/text.ts";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  options: {
    units: { type: "string", default: resolve(root, "test/lessons") },
    pictures: { type: "string" },
    audio: { type: "string" },
    fonts: { type: "string" },
    strokes: { type: "string", default: resolve(root, "test/strokes") },
    out: { type: "string", default: resolve(root, "build-lessons/lessons") },
  },
});
const out = resolve(values.out);
const ui = resolve(root, "src/lessons/ui");

await rm(out, { recursive: true, force: true });

const write = async (name, data) => {
  const file = `${out}/${name}`;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
};
const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 10);
/** Write a file below /lessons/ with a hash in its name. The result is its name there. */
const written = new Map();
async function put(name, data) {
  const end = extname(name);
  const full = `${name.slice(0, -end.length)}.${hash(data)}${end}`;
  if (!written.has(full)) {
    written.set(full, data.length);
    await write(`lessons/${full}`, data);
  }
  return full;
}

// The code, the style and the fonts.
const options = { absWorkingDir: root, bundle: true, format: "esm", target: ["es2022"], minify: true, metafile: true };
const { metafile } = await build({
  ...options,
  entryPoints: ["src/lessons/ui/main.tsx"],
  outdir: `${out}/lessons`,
  splitting: true,
  entryNames: "[name].[hash]",
  chunkNames: "[name].[hash]",
});
const code = new Map(Object.entries(metafile.outputs).map(([path, output]) => [basename(path), output]));
const [main] = [...code].find(([, output]) => output.entryPoint === "src/lessons/ui/main.tsx");
/** The files that the page cannot start without. The other ones belong to the field for signs. */
const first = new Set([main]);
for (const name of first) {
  for (const { kind, path } of code.get(name).imports) if (kind === "import-statement") first.add(basename(path));
}
const later = [...code.keys()].filter((name) => !first.has(name));
const small = await build({ ...options, entryPoints: ["src/lessons/ui/theme.ts"], write: false, format: "iife" });
const theme = await put("theme.js", small.outputFiles[0].contents);

let css = (await Promise.all(["tokens.css", "lessons.css"].map((f) => readFile(`${ui}/${f}`, "utf8")))).join("\n");
const fonts = { all: [] };
for (const [whole, name] of [...css.matchAll(/url\(([\w-]+\.woff2)\)/g)]) {
  const file = [`${ui}/fonts/${name}`, values.fonts && `${values.fonts}/${name}`].find((f) => f && existsSync(f));
  if (!file) {
    // A font that is not there must not make a request that fails.
    css = css.replace(new RegExp(`@font-face\\s*{[^}]*${name.replace(".", "\\.")}[^}]*}`), "");
    continue;
  }
  const full = await put(`fonts/${name}`, await readFile(file));
  css = css.replace(whole, `url(${full})`);
  const [, target = "all"] = name.match(/^signs-(\w+)/) ?? [];
  fonts[target] = [...(fonts[target] ?? []), full];
}
const { code: style } = await import("esbuild").then((e) => e.transform(css, { loader: "css", minify: true }));
const sheet = await put("lessons.css", style);
const icon = await put("icon.svg", await readFile(`${ui}/icon.svg`));
const shell = [...first, theme, sheet, icon, ...fonts.all];

// The units of each book, with the names of their files.
const licences = { pictures: new Map(), sounds: new Set(), strokes: new Map() };

/** The books for three languages of the learners have the same sounds. Each sound and each picture is one file. */
const same = new Map();
async function media(folder, file) {
  const data = await readFile(resolve(folder, file));
  const key = `${hash(data)}${extname(file)}`;
  if (!same.has(key))
    same.set(key, await put(`media/${file.replaceAll("/", "-").replace(/^(\w+)-(?=\1-)/, "")}`, data));
  return same.get(key);
}

async function strokesOf(target, signs) {
  const names = (await readdir(values.strokes)).filter((f) => f.startsWith(`${target}-strokes.`));
  if (!names.length || !signs.size) return undefined;
  const pack = JSON.parse(await readFile(resolve(values.strokes, names[0]), "utf8"));
  const characters = pack.characters.filter((c) => signs.has(c.char));
  if (!characters.length) return undefined;
  licences.strokes.set(target, `${pack.about.credit}\n\n${pack.notice}`);
  const { language, licence, about } = pack;
  const { credit, draw, box } = about;
  const notice = "The full text of the licence is in /lessons/licences.txt.";
  return { language, licence, notice, credit, draw, side: box[2], characters };
}

const lessons = [];
/** The faults in the questions of all units, and the rounds that are longer than we want. */
const wrong = [];
const long = [];
for (const book of (await readdir(values.units)).sort()) {
  const units = [];
  for (const file of (await readdir(resolve(values.units, book))).filter((f) => f.endsWith(".json")).sort()) {
    const unit = JSON.parse(await readFile(resolve(values.units, book, file), "utf8"));
    const { target, learner, level } = unit.book;
    const files = [];
    // The lessons show faces and things. The large drawings of the people are for the book.
    const pictures = Object.entries(unit.pictures).filter(([name, x]) => x && values.pictures && !/^body-/.test(name));
    unit.pictures = {};
    for (const [name, picture] of pictures) {
      const { alt, title, author, source, licence, licence_url, changes } = picture;
      licences.pictures.set(picture.file, { title, author, source, licence, licence_url, changes });
      unit.pictures[name] = { file: await media(values.pictures, picture.file), alt };
      files.push(unit.pictures[name].file);
    }
    for (const [name, track] of Object.entries(unit.tracks)) {
      if (!track.sound || !values.audio) {
        delete unit.tracks[name];
        continue;
      }
      const { sound } = track;
      for (const x of sound.credit) licences.sounds.add(x);
      for (const part of ["file", "slow"]) {
        if (!sound[part]) continue;
        sound[part] = await media(values.audio, sound[part]);
        files.push(sound[part]);
      }
      delete sound.credit;
    }
    const signs = new Set(
      unit.blocks.filter((b) => b.kind === "signs").flatMap((b) => b.rows.map((r) => plain(r.text))),
    );
    const strokes = await strokesOf(target, signs);
    const known = new Set(strokes?.characters.map((c) => c.char));
    const rounds = roundsOf({ unit, before: beforeOf(units, units.length), strokes: known });
    const faults = rounds.flatMap(faultsOf);
    wrong.push(...faults.map((fault) => `${book} ${unit.unit}: ${fault}`));
    for (const round of rounds) {
      const seconds = longOf(round);
      if (seconds) long.push(`${book} ${unit.unit}: ${round.skill}: ${seconds} seconds`);
    }
    const name = `${target}-from-${learner}-${level}-${String(unit.unit).padStart(2, "0")}`;
    lessons.push({
      target,
      learner,
      level,
      unit: unit.unit,
      title: plain(unit.title),
      subtitle: plain(unit.subtitle),
      minutes: Math.round(rounds.flatMap((r) => r.cards).reduce((sum, c) => sum + secondsOf(c), 0) / 60),
      files: {
        units: [await put(`units/${name}.json`, JSON.stringify(unit))],
        ...(strokes && {
          strokes: await put(`units/${name}-strokes.json`, JSON.stringify(strokes)),
          signs: [...known].join(""),
        }),
        media: [...new Set([...files, ...(fonts[target] ?? []), ...(strokes ? later : [])])],
      },
    });
    units.push(unit);
  }
}
if (long.length) console.log(`lessons: ${long.length} long rounds, which is no fault\n${long.join("\n")}`);
if (wrong.length) {
  console.error(`lessons: ${wrong.length} faults in the questions\n${wrong.join("\n")}`);
  process.exit(1);
}
const older = lessons.map((lesson, i) => {
  const inBook = (x) => ["target", "learner", "level"].every((key) => x[key] === lesson[key]);
  const old = lessons.slice(0, i).filter(inBook);
  return beforeOf(old, old.length).map((x) => ({ unit: x.files.units[0], media: x.files.media }));
});
for (const [i, { files }] of lessons.entries()) {
  files.units.push(...older[i].map((x) => x.unit));
  // The older questions of a round show the faces and play the sounds of their own unit.
  files.media = [...new Set([files.media, ...older[i].map((x) => x.media)].flat())];
}

// The way goes on with the next unit, and after the last unit of a book with the next book.
const LEVELS = ["f1", "f2", "f3", "f4", "a1", "a2", "b1", "b2", "c1", "c2"];
const place = (x) => LEVELS.indexOf(x.level.slice(0, 2));
for (const way of Map.groupBy(lessons, (x) => `${x.target} ${x.learner}`).values()) {
  way.sort((a, b) => place(a) - place(b) || a.level.localeCompare(b.level) || a.unit - b.unit);
  for (const [i, x] of way.slice(1).entries()) way[i].files.after = `${x.target}/${x.level}/${x.unit}`;
}

// One page for each unit. It has an entry for each language of the learners.
const html = (text) => text.replace(/[&<>"]/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[x]);
const ORDER = ["en", "vi", "zh"];
const pages = Map.groupBy(lessons, (x) => `${x.target}/${x.level}/${x.unit}`);
for (const [unit, group] of pages) {
  group.sort((a, b) => ORDER.indexOf(a.learner) - ORDER.indexOf(b.learner));
  const [{ title, subtitle, learner }] = group;
  const data = { unit, shell, learners: Object.fromEntries(group.map((x) => [x.learner, x.files])) };
  const links = [...first].filter((f) => f !== main).map((f) => `\n<link rel="modulepreload" href="/lessons/${f}">`);
  await write(
    `learn/${unit}/index.html`,
    `<!doctype html>
<html lang="${learner}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)} - Language 3.0</title>
<meta name="description" content="${html(subtitle)}">
<link rel="icon" href="/lessons/${icon}" type="image/svg+xml">
<script src="/lessons/${theme}"></script>
<link rel="stylesheet" href="/lessons/${sheet}">${links.join("")}
<script type="module" src="/lessons/${main}"></script>
</head>
<body>
<div id="app" data-page="${html(JSON.stringify(data))}">
<noscript><h1>${html(title)}</h1><p>${html(subtitle)}</p><p>A lesson needs JavaScript. The books on this site do not.</p></noscript>
</div>
</body>
</html>
`,
  );
}
const list = lessons.map(({ files: _, ...x }) => x);
await write("index.json", `${JSON.stringify(list, null, 1)}\n`);
await build({ ...options, entryPoints: ["src/worker/lessons.ts"], outfile: `${out}/learn/sw.js` });

// The licence of each part must go with it.
const inputs = [...code.values()].flatMap((output) => Object.entries(output.inputs));
const packages = new Set(inputs.map(([path]) => path.match(/^node_modules\/((@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
const texts = ["The licences of the parts of these lessons."];
for (const name of [...packages].sort()) {
  texts.push(`Code: ${name}\n\n${await readFile(resolve(root, "node_modules", name, "LICENSE"), "utf8")}`);
}
for (const folder of [`${ui}/fonts`, values.fonts].filter(Boolean)) {
  for (const f of (await readdir(folder)).filter((f) => f.endsWith(".txt")).sort()) {
    texts.push(`Font: ${f.replace("-OFL.txt", "")}\n\n${await readFile(`${folder}/${f}`, "utf8")}`);
  }
}
for (const [target, text] of licences.strokes) texts.push(`Strokes: ${target}\n\n${text}`);
if (licences.sounds.size) texts.push(`Voices, made by a computer:\n\n${[...licences.sounds].sort().join("\n")}`);
if (licences.pictures.size) {
  const rows = [...licences.pictures]
    .sort()
    .map(([file, x]) => `${file}: ${Object.values(x).filter(Boolean).join(". ")}`);
  texts.push(`Pictures:\n\n${rows.join("\n")}`);
  for (const f of (await readdir(values.pictures)).filter((f) => /^LICEN[CS]E.*\.txt$/.test(f)).sort()) {
    texts.push(`${f}\n\n${await readFile(resolve(values.pictures, f), "utf8")}`);
  }
}
await write("lessons/licences.txt", `${texts.join(`\n\n${"-".repeat(80)}\n\n`)}\n`);
const bytes = [...first].reduce((sum, name) => sum + code.get(name).bytes, 0);
console.log(
  `lessons: ${pages.size} pages for ${lessons.length} units, ${bytes} bytes of code, ${style.length} of style`,
);
