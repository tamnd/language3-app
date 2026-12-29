// The words of the screen. A learner who knows another language needs another file with the same names.

import type { Kind } from "../types.ts";
import type { View } from "./lesson.ts";

export const words = {
  title: "Write the sentence",
  preview: "Preview: nobody who grew up with this language has read this course yet.",
  loading: "The course is loading.",
  noCourse: "The course did not load. Check the network, and then load the page again.",
  notSaved: "This device did not save your answer.",
  check: "Check",
  show: "Show the answer",
  next: "Next",
  restart: "Start again",
  you: "You wrote:",
  right: "Right answer:",
  listen: "Listen to:",
  computer: "This is the voice of a computer.",
  noSound: "This device did not play the sound.",
  saved: "This unit is on this device. You can use it with no network.",
  end: "The end of the unit",
  question: (number: number, total: number) => `Question ${number} of ${total}`,
  answer: (language: string) => `Your answer in ${language}`,
  score: (first: number, total: number) => `Right at the first try: ${first} of ${total}`,
};

const kinds: Record<Kind, string> = {
  typo: "a typing error",
  tone: "another tone",
  mark: "another mark on a letter",
  missing: "a word is missing",
  extra: "a word too many",
  ending: "another ending",
  order: "another order of the words",
  word: "another word",
  script: "the answer is not in the script of the language",
};

/** The sign, the word and the reason for the last result. A sign and a word go together, so no colour is needed. */
export function message({ phase, result }: View): { sign: string; head: string; reason: string } | undefined {
  if (phase === "ask" || phase === "end") return undefined;
  const reasons = [...new Set(result?.difference.map((d) => kinds[d.kind]))].join(", ");
  const found = reasons && `Difference: ${reasons}.`;
  if (phase === "again") return { sign: "\u21bb", head: "Not yet. Try once more.", reason: found };
  const note = result?.note?.text ?? "";
  if (result?.verdict === "right") return { sign: "\u2713", head: "Right", reason: "" };
  if (result?.verdict === "right-with-note") return { sign: "\u2713", head: "Right, with a note", reason: note };
  if (result?.verdict === "almost") return { sign: "\u2248", head: "Almost right", reason: found };
  return { sign: "\u2192", head: "Here is the answer", reason: note || found };
}
