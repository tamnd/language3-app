// Writing of characters by hand. This file is small: it loads the field and the strokes only for a course that has them.

import type { PackIndex } from "../packs/index.ts";
import type { Get } from "../packs/keep.ts";
import type { Written } from "./writing.ts";

export type { Written } from "./writing.ts";

export interface CharacterWriting {
  /** The characters that the learner can write. */
  characters: readonly string[];
  /**
   * Put a field for one of these characters into an element. `language` is the language that the learner knows. The
   * result is a function that removes the field.
   */
  field(element: Element, char: string, language: string, onDone: (written: Written) => void): () => void;
}

/**
 * Load the strokes of a course and the code of the field. A course with no strokes in its index gives `undefined`, and
 * then nothing is loaded.
 */
export async function openWriting(index: PackIndex, get: Get): Promise<CharacterWriting | undefined> {
  const file = index.files.find((f) => f.kind === "strokes");
  if (!file) return undefined;
  const [{ readStrokes, writingField }, bytes] = await Promise.all([import("./field.tsx"), get(file.name)]);
  const pack = await readStrokes(file, bytes);
  return {
    characters: [...pack.characters.keys()],
    field(element, char, language, onDone) {
      if (!pack.characters.has(char)) throw new Error(`${file.name} does not have \`${char}\``);
      return writingField(element, { pack, char, language, onDone });
    },
  };
}
