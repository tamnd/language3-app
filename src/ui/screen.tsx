import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Clip, clipOf } from "../packs/clips.ts";
import { AnswerForm } from "./form.tsx";
import { Listen } from "./listen.tsx";
import type { Loaded } from "./load.ts";
import { ResultBox } from "./result.tsx";
import { words } from "./words.ts";

export function Screen({ lesson, preview, save }: Loaded) {
  const [view, setView] = useState(lesson.view);
  const [failed, setFailed] = useState(false);
  const [device, setDevice] = useState({ saved: false, clips: new Map() as ReadonlyMap<string, Clip> });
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

  useEffect(() => {
    save().then(setDevice);
  }, [save]);

  const top = preview && <p class="preview">{words.preview}</p>;
  const bottom = (
    <>
      <p role="alert">{failed && words.notSaved}</p>
      {device.saved && <p class="saved">{words.saved}</p>}
    </>
  );
  if (view.phase === "end") {
    return (
      <>
        {top}
        <h1>{words.end}</h1>
        <p>{words.score(view.first, view.total)}</p>
        <button type="button" class="main" ref={button} onClick={next}>
          {words.restart}
        </button>
        {bottom}
      </>
    );
  }
  const done = view.phase === "done";
  const clip = done && clipOf(device.clips, view.of);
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
      {clip && <Listen key={view.number} clip={clip} />}
      {done && (
        <button type="button" class="main" ref={button} onClick={next}>
          {words.next}
        </button>
      )}
      {bottom}
    </>
  );
}
