import { useState } from "preact/hooks";
import type { Clip } from "../packs/clips.ts";
import { words } from "./words.ts";

/** Play a clip one time. */
async function play({ data, type }: Clip): Promise<void> {
  const address = URL.createObjectURL(new Blob([data], { type }));
  const audio = new Audio(address);
  audio.onended = () => URL.revokeObjectURL(address);
  await audio.play();
}

/** A button that plays a sentence. The learner reads which sentence it is, and if the voice is not of a person. */
export function Listen({ clip }: { clip: Clip }) {
  const [failed, setFailed] = useState(false);
  return (
    <div class="listen">
      <button
        type="button"
        onClick={() =>
          play(clip).then(
            () => setFailed(false),
            () => setFailed(true),
          )
        }
      >
        {words.listen} <span lang={clip.lang}>{clip.text}</span>
      </button>
      {clip.kind === "synthetic" && <p>{words.computer}</p>}
      {failed && <p role="alert">{words.noSound}</p>}
    </div>
  );
}
