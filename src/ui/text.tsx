import type { ScriptPick, ScriptType, ShownSentence, ShownWord } from "../exercises/index.ts";
import type { Clip } from "../exercises/types.ts";
import type { Piece } from "../player/index.ts";
import { Listen } from "./listen.tsx";
import { useStage, useTexts } from "./stage.ts";
import { t } from "./words.ts";

/** The language of a reading. Its letters can be other letters than those of the language. */
export const langOf = (target: string, reading: string) =>
  /[a-z]/i.test(reading.normalize("NFD")) ? `${target}-Latn` : target;

/** A text in the language that the learner learns. A screen reader takes the voice of this language. */
export function New({ children, reading = false }: { children: string; reading?: boolean }) {
  const { target } = useTexts().course;
  return (
    <bdi class="new" lang={reading ? langOf(target, children) : target}>
      {children}
    </bdi>
  );
}

/** A text of the course in the language of the learner. */
export function Own({ children }: { children: string }) {
  const { course } = useTexts();
  return <bdi lang={course.source}>{children}</bdi>;
}

/** The readings of a word or of a sentence, for a learner who cannot read the characters yet. The learner can hide them. */
export function Readings({ of }: { of: Record<string, string | string[]> }) {
  const { course, shows } = useTexts();
  const shown = Object.entries(of).filter(([name]) => shows(name));
  return shown.map(([name, reading]) => {
    const text = [reading].flat().join(" ");
    return (
      <span key={name} class="reading" lang={langOf(course.target, text)}>
        {text}
      </span>
    );
  });
}

/** The buttons that show or hide each reading. A language with no readings has none. */
export function ReadingSwitch() {
  const { player, act } = useStage();
  if (!player.readings.length) return null;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for the fields of a form, and these are buttons.
    <div class="ways" role="group" aria-labelledby="readings">
      <p class="note" id="readings">
        {t("readings")}
      </p>
      {player.readings.map((name) => {
        const on = player.shows(name);
        return (
          <button
            key={name}
            type="button"
            class="small"
            aria-pressed={on}
            onClick={() => act(player.showReading(name, !on))}
          >
            {on && <span aria-hidden="true">{"\u2713 "}</span>}
            {player.course.readings?.[name] ?? name}
          </button>
        );
      })}
    </div>
  );
}

/** A word with its readings, its meaning and its sound. */
export const WordBox = ({ of }: { of: ShownWord }) => (
  <div class="word">
    <p class="big">
      <New>{of.text}</New>
      <Readings of={of.readings} />
    </p>
    <p>
      <Own>{of.meanings.join("; ")}</Own>
    </p>
    <ListenTo clip={of.clip} />
  </div>
);

/** The question of an exercise about the script: the word alone, or its reading. Another reading could say the answer. */
export function Sign({ of: e }: { of: ScriptPick | ScriptType }) {
  const reads = e.ask === "reading";
  return (
    <>
      <p class="big">
        <New reading={!reads}>{reads ? e.word.text : (e.word.readings[e.reading] ?? "")}</New>
      </p>
      {/* Two words can have the same reading, and the meaning says which one the learner must write. */}
      {!reads && e.type === "script-type" && (
        <p>
          <Own>{e.word.meanings.join("; ")}</Own>
        </p>
      )}
    </>
  );
}

/** A sentence with its readings, its meaning and its sound. */
export function Sentence({ of, at, meaning = true }: { of: ShownSentence; at?: number; meaning?: boolean }) {
  return (
    <div class="sentence">
      <p>
        <Marked of={of} at={at} />
        <Readings of={of.readings} />
      </p>
      {meaning && (
        <p>
          <Own>{of.meaning}</Own>
        </p>
      )}
      <ListenTo clip={of.clip} />
    </div>
  );
}

/** A button that plays a text and shows it. */
export const ListenTo = ({ clip, quiet = false }: { clip: Clip | undefined; quiet?: boolean }) =>
  clip ? (
    <Listen clip={clip} quiet={quiet}>
      {t("listenTo")} <New>{clip.text}</New>
    </Listen>
  ) : null;

/** The text of a sentence. The word at the place `at` is strong. */
function Marked({ of, at }: { of: ShownSentence; at: number | undefined }) {
  const { course } = useTexts();
  let from = 0;
  for (const word of of.words.slice(0, at ?? 0)) from = Math.max(from, of.text.indexOf(word, from) + word.length);
  const word = at === undefined ? "" : (of.words[at] ?? "");
  const start = word ? of.text.indexOf(word, from) : -1;
  if (start < 0) return <New>{of.text}</New>;
  return (
    <bdi class="new" lang={course.target}>
      {of.text.slice(0, start)}
      <strong>{word}</strong>
      {of.text.slice(start + word.length)}
    </bdi>
  );
}

export function Pieces({ of, reading }: { of: Piece[]; reading: boolean }) {
  const { target } = useTexts().course;
  const text = of.map((piece) => piece.text).join("");
  return (
    <p lang={reading ? langOf(target, text) : target} dir="auto" class="new">
      {of.map(({ text, marked }) => (marked ? <mark>{text}</mark> : text))}
    </p>
  );
}

/** The name of a person of the scenes. The course has only the id, so this is the id with a capital. */
export const nameOf = (who: string | null) => (who ? who.charAt(0).toUpperCase() + who.slice(1) : "");
