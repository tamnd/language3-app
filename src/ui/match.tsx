import { useState } from "preact/hooks";
import type { Match as Exercise } from "../exercises/index.ts";
import type { StepView } from "../player/index.ts";
import { blob, Listen, useClip, VoiceNote } from "./listen.tsx";
import { play } from "./sound.ts";
import { useStage } from "./stage.ts";
import { New, Own, Readings } from "./text.tsx";
import { t } from "./words.ts";

interface Side {
  side: "left" | "right";
  at: number;
}

/**
 * The learner presses one part on each side, and the two are a pair. A pair has the same number on both sides. After a
 * wrong try, the pairs that are right stay.
 */
export function Match({ view, exercise: e }: { view: StepView; exercise: Exercise }) {
  const { player, act } = useStage();
  const { phase, wrong, given } = view;
  const first = e.left.map((_, at) => (given.length && !wrong.includes(at) ? (given[at] as number) : -1));
  /** For each part on the left, its place on the right, or -1. */
  const [joined, setJoined] = useState(first);
  const [open, setOpen] = useState<Side>();
  const [seen, setSeen] = useState(given);
  if (seen !== given) {
    setSeen(given);
    setJoined(first);
    setOpen(undefined);
  }
  if (phase === "done") return <Pairs exercise={e} view={view} />;

  const sure = (left: number) => phase === "again" && left >= 0 && !wrong.includes(left);
  const press = (now: Side) => {
    const left = now.side === "left" ? now.at : joined.indexOf(now.at);
    if (sure(left)) return;
    if (left >= 0 && joined[left] !== -1) {
      // A press on a pair opens it again.
      setJoined(joined.with(left, -1));
      setOpen(now);
    } else if (!open || open.side === now.side) {
      setOpen(open?.at === now.at && open.side === now.side ? undefined : now);
    } else {
      const [a, b] = now.side === "left" ? [now.at, open.at] : [open.at, now.at];
      setJoined(joined.with(a, b));
      setOpen(undefined);
    }
  };
  const ready = !joined.includes(-1);
  const part = (side: Side["side"], at: number) => {
    const left = side === "left" ? at : joined.indexOf(at);
    const pair = left >= 0 && joined[left] !== -1 ? left + 1 : 0;
    return {
      pair,
      sure: pair > 0 && sure(left),
      open: open?.side === side && open.at === at,
      onPress: () => press({ side, at }),
    };
  };
  const bySound = e.by === "sound";
  return (
    <>
      <div class="match">
        <Column label={bySound ? t("sounds") : t("words")}>
          {e.left.map((word, at) =>
            bySound ? (
              <Sound key={word.id} {...part("left", at)} word={word} number={at + 1} />
            ) : (
              <Part key={word.id} {...part("left", at)}>
                <New>{word.text}</New>
                <Readings of={word.readings} />
              </Part>
            ),
          )}
        </Column>
        <Column label={bySound ? t("words") : t("meanings")}>
          {e.right.map((text, at) => (
            <Part key={at} {...part("right", at)}>
              {bySound ? <New>{text}</New> : <Own>{text}</Own>}
            </Part>
          ))}
        </Column>
      </div>
      {bySound && <VoiceNote clips={e.left.map((word) => word.clip)} />}
      <button type="button" class="main" aria-disabled={!ready} onClick={() => ready && act(player.join(joined))}>
        {t("check")}
      </button>
      <button type="button" onClick={() => act(player.show())}>
        {t("show")}
      </button>
    </>
  );
}

const Column = ({ label, children }: { label: string; children: preact.ComponentChildren }) => (
  // biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and these are buttons.
  <div role="group" aria-label={label}>
    {children}
  </div>
);

interface PartProps {
  /** The number of the pair, or 0. */
  pair: number;
  sure: boolean;
  open: boolean;
  onPress: () => void;
  children?: preact.ComponentChildren;
}

const Part = ({ pair, sure, open, onPress, children }: PartProps) => (
  <button type="button" aria-pressed={open} aria-disabled={sure} class={sure ? "right" : ""} onClick={onPress}>
    {children}
    {pair > 0 && (
      <span class="badge">
        <span class="hidden"> {t("pair")} </span>
        {pair}
        {sure && "\u2713"}
      </span>
    )}
  </button>
);

/** A part that plays its sound at each press. The text would say the answer, so it is not there. */
function Sound({ word, number, onPress, ...part }: PartProps & { word: Exercise["left"][number]; number: number }) {
  const clip = useClip(word.clip);
  const press = () => {
    if (clip) play(blob(clip)).catch(console.warn);
    onPress();
  };
  return (
    <Part {...part} onPress={press}>
      <span aria-hidden="true">{"\u25b6\ufe0e "}</span>
      {t("sound", { number })}
    </Part>
  );
}

/** All right pairs, after the exercise. */
function Pairs({ exercise: e, view }: { exercise: Exercise; view: StepView }) {
  const known = (at: number) => view.given.length > 0 && !view.wrong.includes(at);
  return (
    <ul class="pairs">
      {e.left.map((word, at) => (
        <li key={word.id}>
          <span aria-hidden="true">{known(at) ? "\u2713 " : "\u2192 "}</span>
          <New>{word.text}</New>
          <Readings of={word.readings} />
          {": "}
          <Own>{word.meanings.join("; ") || word.text}</Own>
          {e.by === "sound" && <Listen quiet clip={word.clip} />}
        </li>
      ))}
    </ul>
  );
}
