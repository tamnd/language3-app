// The parts of a joined course that the player and the screen need, and the clips that an exercise uses.

import type { FullCourse, FullUnit } from "../exercises/course.ts";
import type { Clip, Made } from "../exercises/types.ts";

export interface PlayedUnit extends FullUnit {
  /** What the learner can do after the unit, in the language of the learner. */
  can_do?: string;
}

export interface PlayedCourse extends FullCourse {
  pair: string;
  /** The language that the learner knows, and the language that the learner learns. */
  source: string;
  target: string;
  /** The name of the target language in the source language. */
  name: string;
  /** The names of the readings. */
  readings?: Record<string, string>;
  units: PlayedUnit[];
}

/** The clips that an exercise cannot do without. */
export function clipsBefore(e: Made): Clip[] {
  if (!e.needs.includes("listen")) return [];
  switch (e.type) {
    case "pair":
    case "tone":
      return [e.clip];
    case "hear-pick":
    case "dictation":
    case "echo":
      return [e.sentence.clip];
    case "answer-aloud":
      return [e.prompt.clip, e.model.clip];
    case "match":
      return e.left.map((word) => word.clip);
    case "story-ask":
      return e.story.map((line) => line.clip);
    default:
      return [];
  }
}

/** The clip of the right sentence. The app plays it only after the answer. */
export function clipAfter(course: PlayedCourse, e: Made): Clip | undefined {
  const unit = course.units.find((u) => u.unit === e.unit);
  const clip = (sentence: { id: string; text: string } | undefined) =>
    sentence && { of: sentence.id, text: sentence.text };
  switch (e.type) {
    case "tiles":
    case "gap":
      return e.clip;
    case "hear-pick":
    case "dictation":
      return e.sentence.clip;
    case "say-in": {
      const of = unit?.questions.find((q) => q.id === e.items[0])?.of;
      return clip(unit?.sentences.find((s) => s.id === of));
    }
    case "change":
      return clip(unit?.sentences.find((s) => s.text === e.lines[0]?.answers[0]));
    default:
      return undefined;
  }
}
