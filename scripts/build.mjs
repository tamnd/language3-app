// Build the app into the folder build/. usage: node scripts/build.mjs [--packs FOLDER]
//
// FOLDER has the packs that `lhb pack` made. Without it, the app gets the small test course.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "build");
const { values } = parseArgs({ options: { packs: { type: "string", default: resolve(root, "test/packs") } } });

await rm(out, { recursive: true, force: true });
await mkdir(out);
const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: ["src/ui/main.tsx"],
  outfile: "build/main.js",
  bundle: true,
  format: "esm",
  target: ["es2022"],
  minify: true,
  metafile: true,
});
await cp(resolve(root, "src/ui/index.html"), `${out}/index.html`);
await cp(resolve(root, "src/ui/screen.css"), `${out}/screen.css`);
await cp(resolve(values.packs), `${out}/packs`, { recursive: true });

// The licence of each package must go with its code.
const { bytes, inputs } = metafile.outputs["build/main.js"];
const used = Object.keys(inputs).filter((path) => inputs[path].bytesInOutput);
const packages = new Set(used.map((path) => path.match(/^node_modules\/((@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
const texts = [...packages]
  .sort()
  .map(async (name) => `${name}\n\n${await readFile(resolve(root, "node_modules", name, "LICENSE"), "utf8")}`);
await writeFile(`${out}/licences.txt`, (await Promise.all(texts)).join("\n\n"));
console.log(`build: ${bytes} bytes of code, with ${[...packages].join(", ")}`);
