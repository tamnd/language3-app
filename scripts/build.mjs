// Build the app into the folder build/. usage: node scripts/build.mjs [--packs FOLDER] [--ui plain|preact]
//
// FOLDER has the packs that `lhb pack` made. Without it, the app gets the small test course.
import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const at = (path) => resolve(import.meta.dirname, "..", path);
const { values } = parseArgs({ options: { packs: { type: "string" }, ui: { type: "string", default: "plain" } } });
const out = at(`build/${values.ui}`);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const { metafile } = await build({
  entryPoints: [at(`src/ui/${values.ui}/main.${values.ui === "plain" ? "ts" : "tsx"}`)],
  outfile: `${out}/main.js`,
  bundle: true,
  format: "esm",
  target: ["es2022"],
  minify: true,
  legalComments: "linked",
  metafile: true,
  absWorkingDir: at("."),
});
await cp(at("src/ui/index.html"), `${out}/index.html`);
await cp(at("src/ui/screen.css"), `${out}/screen.css`);
await cp(resolve(values.packs ?? at("test/packs")), `${out}/packs`, { recursive: true });

// The bytes of the file main.js that come from each folder.
const parts = {};
for (const [path, { bytesInOutput }] of Object.entries(
  Object.values(metafile.outputs).find((o) => o.entryPoint).inputs,
)) {
  const name = path.match(/^(node_modules\/[^/]+|src\/ui\/(plain|preact)|src)/)[0];
  parts[name] = (parts[name] ?? 0) + bytesInOutput;
}
console.log(`build: ${values.ui}`, parts);
