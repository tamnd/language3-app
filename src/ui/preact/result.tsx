import type { Lesson } from "../lesson.ts";
import type { Piece } from "../pieces.ts";
import { message, words } from "../words.ts";

const Sentence = ({ lang, pieces }: { lang: string; pieces: Piece[] }) => (
  <p lang={lang}>{pieces.map(({ text, marked }) => (marked ? <mark>{text}</mark> : text))}</p>
);

/** The result of the last attempt. The element stays in the page, so that a screen reader says each change. */
export function ResultBox({ view, course }: Pick<Lesson, "view" | "course">) {
  const said = message(view);
  return (
    <div class="result" role="status">
      {said && (
        <>
          <p class="head">
            <span aria-hidden="true">{said.sign} </span>
            {said.head}
          </p>
          {said.reason && <p>{said.reason}</p>}
          {view.got.length > 0 && (
            <>
              <p class="label">{words.you}</p>
              <Sentence lang={course.target} pieces={view.got} />
            </>
          )}
          {view.want.length > 0 && (
            <>
              <p class="label">{words.right}</p>
              <Sentence lang={course.target} pieces={view.want} />
            </>
          )}
        </>
      )}
    </div>
  );
}
