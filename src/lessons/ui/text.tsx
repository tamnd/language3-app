// Draw the texts of a unit: the target language with its readings, words that a tap explains, and the sound of a line.

import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Gloss, Text } from "../data.ts";
import { bound, pieces, plain } from "../text.ts";
import { Icon } from "./icons.tsx";
import { play } from "./sound.ts";
import { useStage } from "./stage.ts";
import { fill } from "./texts.ts";

/** A text in the language of the learner. Parts of it can be in the target language. */
export function Rich({ children }: { children: Text }) {
  const { tag } = useStage();
  return (
    <>
      {children.map((x) => {
        if (typeof x === "string") return x;
        if ("target" in x) {
          return (
            <span lang={tag} class="target">
              <Rich>{x.target}</Rich>
            </span>
          );
        }
        if ("strong" in x) {
          return (
            <strong>
              <Rich>{x.strong}</Rich>
            </strong>
          );
        }
        if ("em" in x) {
          return (
            <em>
              <Rich>{x.em}</Rich>
            </em>
          );
        }
        if ("ruby" in x) {
          return (
            <ruby>
              {x.ruby[0]}
              <rt>{x.ruby[1]}</rt>
            </ruby>
          );
        }
        if ("link" in x) return <a href={x.link[1]}>{x.link[0]}</a>;
        if ("key" in x) return <code>{x.key}</code>;
        return <span class="gap" role="img" aria-label={"\u2026"} />;
      })}
    </>
  );
}

/** A text in the target language. */
export function Target({ children }: { children: Text }) {
  const { tag } = useStage();
  return (
    <span lang={tag} class="target">
      <Rich>{children}</Rich>
    </span>
  );
}

/** A text in the target language in which a tap on a known word shows its meaning. */
export function Tappable({ children, glosses }: { children: Text; glosses?: readonly Gloss[] }) {
  const { tag, glosses: all } = useStage();
  const [open, setOpen] = useState<number>();
  const box = useRef<HTMLSpanElement>(null);
  const parts = bound(pieces(children, glosses?.length ? [...glosses, ...all] : all));
  useEffect(() => {
    if (open === undefined) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) {
        setOpen(undefined);
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [open]);
  const gloss = open === undefined ? undefined : parts[open]?.gloss;
  return (
    <span class="tappable" ref={box}>
      <span lang={tag} class="target">
        {parts.map((part, i) =>
          part.gloss ? (
            <span key={i} class="bound">
              {part.lead}
              <button
                type="button"
                class="word"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? undefined : i)}
              >
                <Rich>{part.text}</Rich>
              </button>
              {part.tail}
            </span>
          ) : (
            <Rich key={i}>{part.text}</Rich>
          ),
        )}
      </span>
      <span class="gloss" role="status">
        {gloss && (
          <>
            <b lang={tag}>{plain(gloss.text)}</b> <Rich>{gloss.meaning}</Rich>
          </>
        )}
      </span>
    </span>
  );
}

/** Play a line now, when it has a sound. A fault of the device does not stop the lesson. */
export function usePlay() {
  const { sounds, media } = useStage();
  return (text: string, who?: string, slow = false): Promise<void> => {
    const cue = sounds.of(text, who);
    return cue ? play(cue, media, slow) : Promise.resolve();
  };
}

/** The line that tells why the learner reads and does not listen. */
export function Mute() {
  const { t } = useStage();
  return <p class="quiet mute">{t.noSound}</p>;
}

/** The buttons to hear a line. Without a sound, there is nothing. */
export function Hear({
  text,
  who,
  big = false,
  slow = big,
}: {
  text: Text;
  who?: string;
  big?: boolean;
  slow?: boolean;
}) {
  const { t, sounds } = useStage();
  const start = usePlay();
  const [bad, setBad] = useState(false);
  const flat = plain(text);
  const cue = sounds.of(flat, who);
  if (!cue) return null;
  const say = (slowly: boolean) => () =>
    start(flat, who, slowly).then(
      () => setBad(false),
      () => setBad(true),
    );
  // The label of a large button does not say the text, because the text is the answer.
  return (
    <span class={big ? "hear big" : "hear"}>
      <button
        type="button"
        class="sound"
        aria-label={big ? t.hear : fill(t.hearText, { text: flat })}
        onClick={say(false)}
      >
        <Icon name="sound" />
      </button>
      {slow && cue.slow && (
        <button type="button" class="sound slow" aria-label={t.slow} onClick={say(true)}>
          <Icon name="slow" />
        </button>
      )}
      {bad && <span class="quiet">{t.sound}</span>}
    </span>
  );
}

/** The line drawing of a person. Without a drawing, the first letter of the name stands there. */
export function Face({ who, mood = "", named = true }: { who: string; mood?: string; named?: boolean }) {
  const { source, picture, media } = useStage();
  const name = plain(source.unit.people[who]?.name ?? [who]);
  const found = picture(`face-${who}${mood && `-${mood}`}`) ?? picture(`face-${who}`);
  if (!found) {
    return (
      <span class="face letter" aria-hidden="true">
        {Array.from(name)[0]?.toUpperCase()}
      </span>
    );
  }
  return <img class="face" src={media(found.file)} alt={named ? "" : name} width="64" height="64" draggable={false} />;
}

/** The drawing of a thing that a word names. */
export function Drawing({ name }: { name: string }) {
  const { picture, media } = useStage();
  const found = name ? picture(name) : undefined;
  return found ? <img class="drawing" src={media(found.file)} alt={found.alt} width="96" height="96" /> : null;
}

/** The place of the main button at the bottom of the screen. `children` stand above it. */
export function Foot({ children, class: name = "" }: { children: ComponentChildren; class?: string }) {
  return <div class={`foot ${name}`}>{children}</div>;
}

/** The one main button of a screen. The key Enter presses it too. */
export function Main({
  onClick,
  children,
  disabled = false,
}: {
  onClick: () => void;
  children: ComponentChildren;
  disabled?: boolean;
}) {
  return (
    <button type="button" class="main" aria-disabled={disabled} onClick={() => !disabled && onClick()}>
      {children}
    </button>
  );
}
