import type { Grade } from "../progress/index.ts";
import type { Verdict } from "../types.ts";

/**
 * The grade of one answer, from the verdicts of all attempts.
 *
 * `hint` is true when the learner saw a hint, and `easy` when the learner said that the question was too easy. The
 * time that an answer took is not a grade, because some people type slowly.
 */
export function grade(
  attempts: readonly [Verdict, ...Verdict[]],
  { hint = false, easy = false }: { hint?: boolean; easy?: boolean } = {},
): Grade {
  const wrong = attempts.filter((verdict) => verdict === "wrong").length;
  if (wrong > 1 || attempts.at(-1) === "wrong") return "again";
  if (wrong || hint || attempts.includes("almost")) return "hard";
  return easy ? "easy" : "good";
}
