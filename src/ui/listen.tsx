import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Clip as Wanted } from "../exercises/types.ts";
import { type Clip, clipOf } from "../packs/clips.ts";
import { play } from "./sound.ts";
import { useTexts } from "./stage.ts";
import { t } from "./words.ts";

/** The clip that an exercise wants, when this device has it. */
export function useClip(wanted: Wanted | undefined): Clip | undefined {
  const { clips } = useTexts();
  return wanted && clips && clipOf(clips, wanted.of, wanted.text);
}

export const blob = ({ data, type }: Clip) => new Blob([data], { type });

interface Props {
  clip: Wanted | undefined;
  /** The text on the button. Without it, the button says only that the learner can listen. */
  children?: ComponentChildren;
  /** True when a note about the voices is at another place. */
  quiet?: boolean;
  main?: boolean;
}

/** A button that plays a clip. With no clip there is no button. */
export function Listen({ clip: wanted, children, quiet = false, main = false }: Props) {
  const clip = useClip(wanted);
  const [failed, setFailed] = useState(false);
  if (!clip) return null;
  const start = () =>
    play(blob(clip)).then(
      () => setFailed(false),
      () => setFailed(true),
    );
  return (
    <div class="listen">
      <button type="button" class={main ? "main" : ""} onClick={start}>
        <span aria-hidden="true">{"\u25b6\ufe0e "}</span>
        {children ?? t("listen")}
      </button>
      {!quiet && <VoiceNote clips={[wanted]} />}
      {failed && <p role="alert">{t("noSound")}</p>}
    </div>
  );
}

/** Say that a voice is not the voice of a person. */
export function VoiceNote({ clips: wanted }: { clips: (Wanted | undefined)[] }) {
  const { clips } = useTexts();
  const computer = wanted.some((w) => w && clips && clipOf(clips, w.of, w.text)?.kind === "synthetic");
  return computer ? <p class="note">{t("computer")}</p> : null;
}
