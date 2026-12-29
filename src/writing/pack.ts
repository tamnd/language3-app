// Read the pack with the strokes of a language. docs/writing.md describes its form.

import { PackError, type PackFile, parse, verify } from "../packs/index.ts";
import type { Point, Stroke } from "./check.ts";

export interface StrokePack {
  /** The language for which the order of the strokes is right. */
  language: string;
  licence: string;
  /** The full text of the licence. */
  notice: string;
  /** The words that name the source and its licence. Show them where the strokes are. */
  credit: string;
  /** `stroke`: draw each path as a line. `fill`: each path is the outline of a stroke. */
  draw: "stroke" | "fill";
  /** The side of the box in which all points are. The box starts at 0, and the y axis goes down. */
  side: number;
  characters: ReadonlyMap<string, readonly Stroke[]>;
}

const isText = (x: unknown): x is string => typeof x === "string" && x !== "";
const isPoint = (x: unknown): x is Point => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite);
const isStroke = ({ d, line }: Partial<Stroke>): boolean =>
  isText(d) && Array.isArray(line) && line.length > 1 && line.every(isPoint);

/** Check a pack with strokes, and then read it. */
export async function readStrokes(file: PackFile, bytes: Uint8Array<ArrayBuffer>): Promise<StrokePack> {
  const bad = (what: string) => new PackError("format", `${file.name}: ${what}`);
  const { language, licence, notice, about, characters } = parse(await verify(file, bytes), file.name);
  const { credit, draw, box } = (about ?? {}) as Record<string, unknown>;
  // The strokes of other projects have a licence that asks for its text and for a credit.
  if (!isText(licence) || !isText(notice) || !isText(credit)) throw bad("the licence or the credit is missing");
  if (licence !== file.licence) throw new PackError("different", `${file.name} and the index do not say the same`);
  if (!isText(language) || (draw !== "stroke" && draw !== "fill")) throw bad("a field is wrong");
  const [x, y, side, height] = Array.isArray(box) ? box : [];
  if (x !== 0 || y !== 0 || !(side > 0) || side !== height) throw bad("the box is not a square that starts at 0");
  if (!Array.isArray(characters)) throw bad("there are no characters");
  const found = new Map<string, readonly Stroke[]>();
  for (const { char, strokes } of characters) {
    if (!isText(char) || !Array.isArray(strokes) || !strokes.length || !strokes.every(isStroke)) {
      throw bad(`the character \`${char}\` has no right strokes`);
    }
    found.set(char, strokes);
  }
  return { language, licence, notice, credit, draw, side, characters: found };
}
