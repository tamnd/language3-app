// Find the sound of a text. A track of the book has one line for each word and for each sentence.

import type { Unit } from "./data.ts";
import { simple } from "./text.ts";

export interface Cue {
  file: string;
  time: [start: number, end: number];
  slow?: { file: string; time: [start: number, end: number] };
}

/** The small letters count: two words can differ only in a tone mark. 'May' and 'may' are two words for a reader, but not for an ear. */
export class Sounds {
  readonly #cues = new Map<string, Cue>();

  constructor(units: readonly Unit[]) {
    for (const unit of units) {
      for (const { lines, sound } of Object.values(unit.tracks)) {
        if (!sound) continue;
        for (const [i, line] of lines.entries()) {
          const time = sound.times[i];
          const slow = sound.slow_times?.[i];
          if (!time) continue;
          const cue: Cue = { file: sound.file, time };
          if (sound.slow && slow) cue.slow = { file: sound.slow, time: slow };
          for (const key of [`${line.speaker} ${simple(line.text)}`, simple(line.text)]) {
            if (key.trim() && !this.#cues.has(key)) this.#cues.set(key, cue);
          }
        }
      }
    }
  }

  /** The sound of a text. The voice of this person comes first, then each other voice. */
  of(text: string, who = ""): Cue | undefined {
    const key = simple(text);
    return this.#cues.get(`${who} ${key}`) ?? this.#cues.get(key);
  }
}
