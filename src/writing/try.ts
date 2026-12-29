// A page to try the writing field. It is not a part of the app. usage: node scripts/writing.mjs --out FOLDER
// The address has the pair and the characters, as `?pair=aa-from-bb&text=...`.

import { readIndex } from "../packs/index.ts";
import { openWriting } from "./index.ts";

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const [state, field, next] = ["state", "field", "next"].map(byId) as [HTMLElement, HTMLElement, HTMLElement];
const asked = new URLSearchParams(location.search);
const pair = asked.get("pair") ?? "";
const get = async (name: string) => {
  const response = await fetch(`packs/${name}`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

try {
  const index = readIndex(await get(`${pair}.index.json`));
  const writing = await openWriting(index, get);
  const text = [...(asked.get("text") ?? "")].filter((char) => writing?.characters.includes(char));
  const characters = text.length ? text : (writing?.characters ?? []);
  let at = 0;
  const open = () => {
    state.textContent = `Character ${at + 1} of ${characters.length}`;
    next.hidden = true;
    writing?.field(field, characters[at] as string, pair.split("-from-")[1] ?? "", (written) => {
      state.dataset.written = JSON.stringify(written);
      next.hidden = false;
      next.focus();
    });
  };
  next.onclick = () => {
    at = (at + 1) % characters.length;
    open();
  };
  if (writing) open();
  else state.textContent = "This course needs no writing by hand.";
} catch (error) {
  console.error(error);
  state.textContent = "The course did not load.";
}
