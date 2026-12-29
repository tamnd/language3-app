import { isPunctuation, isSpace, type Language } from "../language.ts";
import type { Result } from "../types.ts";

/** A piece of a sentence. A marked piece is different from the other sentence. */
export interface Piece {
  text: string;
  marked: boolean;
}

/** The parts of a text as the learner wrote them, or in the normal form when the two do not have the same number. */
function parts(language: Language, text: string): string[] {
  const normal = language.parts(language.normal(text));
  const written = language.gap
    ? text.split(/\s+/u).filter(Boolean)
    : Array.from(text).filter((c) => !isPunctuation(c) && !isSpace(c));
  return written.length === normal.length ? written : normal;
}

/** Join the parts that stand together and have the same mark. */
function join(all: string[], marks: Set<number>, gap: string): Piece[] {
  const out: Piece[] = [];
  for (const [i, text] of all.entries()) {
    const marked = marks.has(i);
    const last = out.at(-1);
    if (last?.marked === marked) last.text += gap + text;
    else out.push({ text: (last ? gap : "") + text, marked });
  }
  // The space before a marked piece belongs to the piece before it, so that no line is drawn under it.
  for (const [i, piece] of out.entries()) {
    const before = out[i - 1];
    if (before && piece.marked && gap && piece.text.startsWith(gap)) {
      piece.text = piece.text.slice(gap.length);
      before.text += gap;
    }
  }
  return out;
}

/** Cut the attempt and the right answer into pieces, and mark each difference that the check named. */
export function pieces(language: Language, attempt: string, result: Result): { got: Piece[]; want: Piece[] } {
  const got = new Set<number>();
  const want = new Set<number>();
  const normal = language.parts(language.normal(attempt));
  const count = (text: string) => language.parts(text).length;
  const mark = (marks: Set<number>, from: number, length: number) => {
    for (let i = from; i < from + length; i++) marks.add(i);
  };
  // `at` counts the parts of the right answer, so each extra part moves the place in the attempt.
  let moved = 0;
  for (const difference of result.difference) {
    const here = difference.at + moved;
    const [g, w] = [count(difference.got), count(difference.want)];
    mark(want, difference.at, w);
    // The attempt can be in a reading, and then the places are not places in the attempt.
    if (g && normal.slice(here, here + g).join(language.gap) === difference.got) mark(got, here, g);
    moved += g - w;
  }
  return {
    got: join(parts(language, attempt), got, language.gap),
    want: join(parts(language, result.answer), want, language.gap),
  };
}
