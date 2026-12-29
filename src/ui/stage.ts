// What all parts of the screen use.

import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Clip } from "../packs/clips.ts";
import type { PlayedCourse, Player } from "../player/index.ts";

/** What a text of the course needs. A text can also stand on a screen that has no player. */
export interface Texts {
  course: PlayedCourse;
  /** The clips of this device. It is not there while they load. */
  clips: ReadonlyMap<string, Clip> | undefined;
  /** Say if the learner wants to see a reading. */
  shows: (reading: string) => boolean;
}

export interface Stage {
  player: Player;
  clips: Texts["clips"];
  /** Show what the player shows now, and say when the log is not saved. */
  act: (saved: Promise<void> | void) => void;
}

export const StageContext = createContext<Stage | undefined>(undefined);
export const useStage = (): Stage => useContext(StageContext) as Stage;

export const TextsContext = createContext<Texts | undefined>(undefined);
export const useTexts = (): Texts => useContext(TextsContext) as Texts;
