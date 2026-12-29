import type { ShownSentence } from "../exercises/index.ts";
import type { Clip } from "../exercises/types.ts";
import type { Piece } from "../player/index.ts";
import { Listen } from "./listen.tsx";
import { useStage } from "./stage.ts";
import { t } from "./words.ts";

/** A text in the language that the learner learns. A screen reader takes the voice of this language. */
export function New({ children }: { children: string }) {
  const { course } = useStage().player;
  return (
    <bdi class="new" lang={course.target}>
      {children}
    </bdi>
  );
}

/** A text of the course in the language of the learner. */
export function Own({ children }: { children: string }) {
  const { course } = useStage().player;
  return <bdi lang={course.source}>{children}</bdi>;
}

/** The readings of a word or of a sentence, for a learner who cannot read the characters yet. */
export function Readings({ of }: { of: Record<string, string | string[]> }) {
  const { course } = useStage().player;
  return Object.values(of).map((reading) => {
    const text = [reading].flat().join(" ");
    const script = /[a-z]/i.test(text) ? `${course.target}-Latn` : course.target;
    return (
      <span key={text} class="reading" lang={script}>
        {text}
      </span>
    );
  });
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
export const ListenTo = ({ clip }: { clip: Clip | undefined }) =>
  clip ? (
    <Listen clip={clip}>
      {t("listenTo")} <New>{clip.text}</New>
    </Listen>
  ) : null;

/** The text of a sentence. The word at the place `at` is strong. */
function Marked({ of, at }: { of: ShownSentence; at: number | undefined }) {
  const { course } = useStage().player;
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

export function Pieces({ of }: { of: Piece[] }) {
  const { course } = useStage().player;
  return (
    <p lang={course.target} dir="auto" class="new">
      {of.map(({ text, marked }) => (marked ? <mark>{text}</mark> : text))}
    </p>
  );
}

/** The name of a person of the scenes. The course has only the id, so this is the id with a capital. */
export const nameOf = (who: string | null) => (who ? who.charAt(0).toUpperCase() + who.slice(1) : "");
