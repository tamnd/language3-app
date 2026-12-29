import type { RefObject } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import type { Made } from "../exercises/index.ts";
import { type Key, LetterRow } from "../letters/index.ts";
import type { PlayedCourse } from "../player/index.ts";
import { useStage } from "./stage.ts";
import { t } from "./words.ts";

interface Help {
  row: LetterRow;
  /** The learner needs a keyboard for the characters of the language. */
  needsKeyboard: boolean;
  /** The name of a reading in which the learner can also answer. */
  reading: string | undefined;
}

/**
 * The keys that help a learner with this course: for its letters, or for the first reading that has keys. An exercise
 * about the script asks for one of the two, and it does not take the other.
 */
function help(course: PlayedCourse, unit: string, e: Made | undefined): Help {
  if (e?.type === "script-type") {
    const row = new LetterRow(course, e.ask === "reading" ? { reading: e.reading } : {});
    return { row, needsKeyboard: row.needsKeyboard, reading: undefined };
  }
  const row = new LetterRow(course);
  if (!row.needsKeyboard) return { row, needsKeyboard: false, reading: undefined };
  for (const [id, { accept_until = "" }] of Object.entries(course.rules.readings ?? {})) {
    if (unit > accept_until) continue;
    const own = new LetterRow(course, { reading: id });
    if (!own.needsKeyboard) return { row: own, needsKeyboard: true, reading: course.readings?.[id] ?? id };
  }
  return { row, needsKeyboard: true, reading: undefined };
}

export function useLetters(exercise?: Made): Help {
  const { player } = useStage();
  const { course, view } = player;
  // The exercises of a review come from many units, and each unit has its own readings.
  const unit = view.kind === "step" ? view.exercise.unit : (player.unit?.unit ?? "");
  return useMemo(() => help(course, unit, exercise), [course, unit, exercise]);
}

/** The row of keys. It is one stop of the Tab key, and the arrows go from key to key. */
export function Letters({ input, exercise }: { input: RefObject<HTMLInputElement | null>; exercise: Made }) {
  const { course } = useStage().player;
  const { row, needsKeyboard, reading } = useLetters(exercise);
  const [at, setAt] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  const press = (key: Key, capital: boolean) => {
    const field = input.current;
    if (!field) return;
    const end = field.value.length;
    const now = { text: field.value, start: field.selectionStart ?? end, end: field.selectionEnd ?? end };
    const next = row.press(now, key, capital);
    field.value = next.text;
    field.setSelectionRange(next.start, next.end);
  };
  const move = (event: KeyboardEvent) => {
    const last = row.keys.length - 1;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const to = event.key === "Home" ? 0 : event.key === "End" ? last : step && (at + step + last + 1) % (last + 1);
    if (to === undefined) return;
    event.preventDefault();
    setAt(to);
    (bar.current?.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      {needsKeyboard && <p class="note">{t("keyboard", { language: course.name })}</p>}
      {reading && <p class="note">{t("reading", { reading })}</p>}
      {row.keys.length > 0 && (
        <div class="letters" role="toolbar" aria-label={t("letters")} ref={bar} onKeyDown={move}>
          {row.keys.map((key, i) => (
            <button
              key={key.small}
              type="button"
              lang={course.target}
              tabIndex={i === at ? 0 : -1}
              // The cursor stays in the field, so a phone does not close its keyboard.
              onMouseDown={(event) => event.preventDefault()}
              onFocus={() => setAt(i)}
              onClick={(event) => press(key, event.shiftKey)}
            >
              {key.small}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
