// Write the characters of the new words by hand. This is an offer at the end of a part, and no exercise waits for it.

import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ShownWord } from "../exercises/types.ts";
import type { CharacterWriting } from "../writing/index.ts";
import type { Loaded } from "./load.ts";
import { useStage } from "./stage.ts";
import { New, Own, Readings } from "./text.tsx";
import { t } from "./words.ts";

/** A character, and the first word that has it. */
interface Task {
  char: string;
  word: ShownWord;
}

/** Each character one time, in the order of the words. A character with no strokes is not there. */
function tasksOf(words: readonly ShownWord[], { characters }: CharacterWriting): Task[] {
  const known = new Set(characters);
  const tasks = new Map<string, Task>();
  for (const word of words) {
    for (const char of word.text) if (known.has(char) && !tasks.has(char)) tasks.set(char, { char, word });
  }
  return [...tasks.values()];
}

/** The button, and then the characters one after the other. The learner can close them at each moment. */
export function ByHand({ writing }: { writing: Loaded["writing"] }) {
  const { player } = useStage();
  const words = useMemo(() => (writing ? player.met : []), []);
  const [state, setState] = useState<"closed" | "loads" | "failed" | "none">("closed");
  const [open, setOpen] = useState<{ writing: CharacterWriting; tasks: Task[] }>();
  const button = useRef<HTMLButtonElement>(null);
  const back = useRef(false);
  // The button is there again after the learner closes the field, and the focus goes back to it.
  useLayoutEffect(() => {
    if (!open && back.current) button.current?.focus();
    back.current = !!open;
  }, [open]);

  if (!writing || !words.length) return null;
  const start = async () => {
    if (state === "loads") return;
    setState("loads");
    try {
      const found = await writing();
      const tasks = found ? tasksOf(words, found) : [];
      setState(tasks.length ? "closed" : "none");
      if (found && tasks.length) setOpen({ writing: found, tasks });
    } catch (error) {
      console.warn(error);
      setState("failed");
    }
  };
  if (open) return <Characters {...open} onClose={() => setOpen(undefined)} />;
  return (
    <section class="hand">
      <button type="button" ref={button} aria-disabled={state === "loads"} onClick={start}>
        {t("byHand")}
      </button>
      <p class="note">{t("byHandWhy")}</p>
      <p role="status">
        {state === "loads" && t("strokesLoad")}
        {state === "failed" && t("noStrokes")}
        {state === "none" && t("noCharacters")}
      </p>
    </section>
  );
}

function Characters({
  writing,
  tasks,
  onClose,
}: {
  writing: CharacterWriting;
  tasks: readonly Task[];
  onClose: () => void;
}) {
  const { course } = useStage().player;
  const [at, setAt] = useState(0);
  const [done, setDone] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const { char, word } = tasks[at] as Task;
  const last = at === tasks.length - 1;

  useLayoutEffect(() => {
    setDone(false);
    head.current?.focus();
    return writing.field(field.current as Element, char, course.source, () => setDone(true));
  }, [at]);

  return (
    <section class="hand">
      <h2 ref={head} tabIndex={-1}>
        {t("character", { number: at + 1, total: tasks.length })}
      </h2>
      <p class="character">
        <New>{char}</New>
      </p>
      <p>
        {t("inWord")} <New>{word.text}</New>
        <Readings of={word.readings} />
        <Own>{word.meanings.join("; ")}</Own>
      </p>
      <div ref={field} />
      <div class="two">
        {!last && (
          <button type="button" class={done ? "main" : ""} onClick={() => setAt(at + 1)}>
            {t("nextCharacter")}
          </button>
        )}
        <button type="button" class={done && last ? "main" : ""} onClick={onClose}>
          {t("closeHand")}
        </button>
      </div>
    </section>
  );
}
