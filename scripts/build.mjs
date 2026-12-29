// Build the app into the folder build/. usage: node scripts/build.mjs [--packs FOLDER] [--out FOLDER] [--css FILE]
//
// FOLDER has the packs that `lhb pack` made. Without it, the app gets the small test course.
// FILE has more rules for the style. scripts/offline.mjs uses it to make another version of the app.
import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const { values } = parseArgs({
  options: {
    packs: { type: "string", default: resolve(root, "test/packs") },
    out: { type: "string", default: resolve(root, "build") },
    css: { type: "string" },
  },
});
const out = resolve(values.out);

await rm(out, { recursive: true, force: true });
await mkdir(out);
const options = { absWorkingDir: root, bundle: true, format: "esm", target: ["es2022"], minify: true, metafile: true };
const { metafile } = await build({ ...options, entryPoints: ["src/ui/main.tsx"], outfile: `${out}/main.js` });
const styles = [resolve(root, "src/ui/screen.css"), ...(values.css ? [values.css] : [])];
const css = await Promise.all(styles.map((file) => readFile(file, "utf8")));
await writeFile(`${out}/screen.css`, css.join(""));
await cp(resolve(values.packs), `${out}/packs`, { recursive: true });
await cp(resolve(root, "src/ui/texts"), `${out}/texts`, { recursive: true });

// The browser can ask for the course of the usual pair and for its words at the same time as the code.
const page = await readFile(resolve(root, "src/ui/index.html"), "utf8");
const pair = page.match(/data-pair="([a-z-]+)"/)[1];
const early = (await readdir(`${out}/packs`)).filter((f) => f.startsWith(`${pair}.`) && f.endsWith(".json"));
const words = `texts/${pair.split("-from-")[1]}.json`;
const links = [words, ...early.map((f) => `packs/${f}`)]
  .map((f) => `    <link rel="preload" href="${f}" as="fetch" crossorigin>\n`)
  .join("");
await writeFile(`${out}/index.html`, page.replace("  </head>", `${links}  </head>`));

// The service worker keeps the page without these links, because the packs on the device can be newer than the page.
const hash = (data, form) => createHash("sha256").update(data).digest(form);
const integrity = async (name) => [name, `sha256-${hash(await readFile(`${out}/${name}`), "base64")}`];
const names = ["main.js", "screen.css", ...(await readdir(`${out}/texts`)).sort().map((f) => `texts/${f}`)];
const files = await Promise.all(names.map(integrity));
const version = hash(JSON.stringify([page, files]), "hex").slice(0, 16);
await build({
  ...options,
  entryPoints: ["src/worker/worker.ts"],
  outfile: `${out}/sw.js`,
  define: { PAGE: JSON.stringify(page), FILES: JSON.stringify(files), VERSION: JSON.stringify(version) },
});

// The licence of each package must go with its code.
const { bytes, inputs } = Object.values(metafile.outputs)[0];
const used = Object.keys(inputs).filter((path) => inputs[path].bytesInOutput);
const packages = new Set(used.map((path) => path.match(/^node_modules\/((@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
const texts = [...packages]
  .sort()
  .map(async (name) => `${name}\n\n${await readFile(resolve(root, "node_modules", name, "LICENSE"), "utf8")}`);
await writeFile(`${out}/licences.txt`, (await Promise.all(texts)).join("\n\n"));
console.log(`build: ${bytes} bytes of code, with ${[...packages].join(", ")}`);
