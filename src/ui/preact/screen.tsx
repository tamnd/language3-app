import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Lesson } from "../lesson.ts";
import { words } from "../words.ts";
import { AnswerForm } from "./form.tsx";
import { ResultBox } from "./result.tsx";

export function Screen({ lesson, preview }: { lesson: Lesson; preview: boolean }) {
  const [view, setView] = useState(lesson.view);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { course } = lesson;

  const act = (saved: Promise<void> | void) => {
    saved?.catch(() => setFailed(true));
    setView(lesson.view);
  };
  const next = () => act(lesson.next());

  const opened = useRef(view);
  useLayoutEffect(() => {
    if (view !== opened.current) (button.current ?? input.current)?.focus();
  }, [view]);

  const top = preview && <p class="preview">{words.preview}</p>;
  const alert = <p role="alert">{failed && words.notSaved}</p>;
  if (view.phase === "end") {
    return (
      <>
        {top}
        <h1>{words.end}</h1>
        <p>{words.score(view.first, view.total)}</p>
        <button type="button" class="main" ref={button} onClick={next}>
          {words.restart}
        </button>
        {alert}
      </>
    );
  }
  const done = view.phase === "done";
  return (
    <>
      {top}
      <p class="count" id="count">
        {words.question(view.number, view.total)}
      </p>
      <progress aria-labelledby="count" max={view.total} value={view.number - 1 + Number(done)} />
      <h1 id="situation" lang={course.source}>
        {view.situation}
      </h1>
      <AnswerForm
        key={view.number}
        course={course}
        hidden={done}
        input={input}
        onCheck={(text) => act(lesson.check(text))}
        onShow={() => act(lesson.show())}
      />
      <ResultBox view={view} course={course} />
      {done && (
        <button type="button" class="main" ref={button} onClick={next}>
          {words.next}
        </button>
      )}
      {alert}
    </>
  );
}
