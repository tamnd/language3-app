// The words of the screen. They are in the folder texts/, one file for each language of a learner, and each file has
// the same names. So a new language of learners is a new file, and no code changes.

import type { Need, StepView } from "../player/index.ts";
import type { Kind } from "../types.ts";

export const NAMES = [
  // the page
  "preview",
  "notSaved",
  "saved",
  // the way from screen to screen
  "screens",
  "today",
  "path",
  "review",
  "unit",
  // the screen Today
  "start",
  "goOn",
  "planReview",
  "planLesson",
  "didToday",
  "enough",
  "welcomeBack",
  "onlyReview",
  "nothingNow",
  "allDone",
  "week",
  "practised",
  "notPractised",
  "minutesEach",
  // the file of the progress
  "progress",
  "fileAbout",
  "fileSave",
  "fileLoad",
  "fileLoaded",
  "fileSame",
  "fileWrong",
  "fileCut",
  "fileNewer",
  "filePrivate",
  // the screen Path
  "anyUnit",
  "unitNew",
  "unitBegun",
  "unitDone",
  // the screen Words
  "search",
  "noWords",
  "found",
  "notFound",
  "moreWords",
  "level-new",
  "level-met",
  "level-practised",
  "level-known",
  "level-solid",
  // the frame of an exercise
  "exercise",
  "place",
  "back",
  "check",
  "show",
  "next",
  "answer",
  "letters",
  "keyboard",
  "reading",
  "readings",
  "listen",
  "listenTo",
  "computer",
  "noSound",
  "soundLoads",
  // what to do
  "task-show",
  "task-match-meaning",
  "task-match-sound",
  "task-script-pick-reading",
  "task-script-pick-text",
  "task-script-type-reading",
  "task-script-type-text",
  "task-pair",
  "task-tone",
  "task-hear-pick",
  "task-dictation",
  "task-tiles",
  "task-gap",
  "task-change",
  "task-say-in",
  "task-echo",
  "task-answer-aloud",
  "task-role",
  "task-ask-who",
  "task-ask-next",
  "task-ask-said",
  // the parts of the exercises
  "meaning",
  "missing",
  "blank",
  "listed",
  "sentence",
  "out",
  "into",
  "newMeaning",
  "words",
  "meanings",
  "sounds",
  "sound",
  "pair",
  "options",
  "yours",
  "order",
  "typed",
  "tiled",
  "story",
  "line",
  "asked",
  "nothing",
  // speaking
  "record",
  "recordAgain",
  "stopRecord",
  "own",
  "records",
  "noMicrophone",
  "model",
  "compare",
  "how",
  "well",
  "notWell",
  "person",
  "you",
  "say",
  "showLine",
  "nextLine",
  // not now
  "noListen",
  "noSpeak",
  "noType",
  "waitListen",
  "waitSpeak",
  "waitType",
  "canListen",
  "canSpeak",
  "canType",
  // after an answer
  "again",
  "right",
  "noted",
  "almost",
  "wrong",
  "wrote",
  "rightAnswer",
  "yourChoice",
  "difference",
  "hintListen",
  "hintRead",
  "hintPairs",
  "kind-typo",
  "kind-tone",
  "kind-mark",
  "kind-missing",
  "kind-extra",
  "kind-ending",
  "kind-order",
  "kind-word",
  "kind-script",
  // between the parts and at the end
  "partEnd",
  "more",
  "stop",
  "stopped",
  "wait",
  "waitWhy",
  "waitDo",
  "finish",
  "end",
  "goal",
  "report",
  "listening",
  "reading-skill",
  "speaking",
  "writing",
  "sound-skill",
  "score",
  "aloud",
  "notCounted",
  "silent",
  "restart",
  "reviewEnd",
  "toToday",
  // writing by hand
  "byHand",
  "byHandWhy",
  "strokesLoad",
  "noStrokes",
  "noCharacters",
  "character",
  "inWord",
  "nextCharacter",
  "closeHand",
] as const;
export type Name = (typeof NAMES)[number];

/** The words for each thing that a learner cannot do now. */
export const WAYS: Record<Need, { cannot: Name; waits: Name; can: Name }> = {
  listen: { cannot: "noListen", waits: "waitListen", can: "canListen" },
  speak: { cannot: "noSpeak", waits: "waitSpeak", can: "canSpeak" },
  type: { cannot: "noType", waits: "waitType", can: "canType" },
};

let texts = {} as Record<Name, string>;

/** Use the words of a file. It must have all names. */
export function use(found: Record<string, unknown>): void {
  const none = NAMES.filter((name) => typeof found[name] !== "string");
  if (none.length) throw new Error(`the words have no ${none.join(", ")}`);
  texts = found as Record<Name, string>;
}

/** One text of the screen. A name in braces gets its value. */
export const t = (name: Name, values: Record<string, string | number> = {}): string =>
  texts[name].replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

export interface Message {
  sign: string;
  head: string;
  reason: string;
}

/** The sign, the word and the reason for the last result. A sign and a word go together, so no colour is needed. */
export function message({ phase, result, hint, exercise, wrong, given }: StepView): Message | undefined {
  if (phase === "ask") return undefined;
  const kinds = [...new Set(result?.difference.map(({ kind }: { kind: Kind }) => t(`kind-${kind}`)))].join(", ");
  const found = kinds && t("difference", { kinds });
  const note = result?.note?.text ?? "";
  const { type, needs } = exercise;
  if (phase === "again") {
    const more = () => {
      if (type === "match") return t("hintPairs", { count: wrong.length });
      if (needs.includes("listen")) return t("hintListen");
      return "options" in exercise ? t("hintRead") : "";
    };
    return { sign: "\u21bb", head: t("again"), reason: [hint || found, more()].filter(Boolean).join(" ") };
  }
  const right = type === "match" ? given.length > 0 && !wrong.length : result?.verdict === "right";
  if (right) return { sign: "\u2713", head: t("right"), reason: "" };
  if (result?.verdict === "right-with-note") return { sign: "\u2713", head: t("noted"), reason: note };
  if (result?.verdict === "almost") return { sign: "\u2248", head: t("almost"), reason: found };
  return { sign: "\u2192", head: t("wrong"), reason: note || found };
}
