// What all parts of the screen use.

import { createContext } from "preact";
import { useContext } from "preact/hooks";
import type { Clip } from "../packs/clips.ts";
import type { Player } from "../player/index.ts";

export interface Stage {
  player: Player;
  /** The clips of this device. It is not there while they load. */
  clips: ReadonlyMap<string, Clip> | undefined;
  /** Show what the player shows now, and say when the log is not saved. */
  act: (saved: Promise<void> | void) => void;
}

export const StageContext = createContext<Stage | undefined>(undefined);
export const useStage = (): Stage => useContext(StageContext) as Stage;
