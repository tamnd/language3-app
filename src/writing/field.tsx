// The writing field: a square in which a learner writes one character, stroke by stroke.
// Only `openWriting` loads this file, so a course with no strokes never gets it.

import { render, type TargetedPointerEvent } from "preact";
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Point, Stroke } from "./check.ts";
import type { StrokePack } from "./pack.ts";
import { style } from "./style.ts";
import { fill, message, textsFor, usual } from "./words.ts";
import { Writing, type Written } from "./writing.ts";

export { readStrokes } from "./pack.ts";

export interface FieldProps {
  pack: StrokePack;
  /** The character. The pack must have it. */
  char: string;
  /** The language that the learner knows. */
  language: string;
  /** Called one time for each attempt: after the last stroke, or when the learner goes on. */
  onDone: (written: Written) => void;
  /** `false` when the page has its own rules for the field. The policy of some pages permits no style in the code. */
  styled?: boolean;
}

const join = (line: readonly Point[]) => line.map((p) => p.join(" ")).join(" ");

/** Strokes as the source draws them: a line with a width, or an outline that is filled. */
const Strokes = ({ pack, strokes }: { pack: StrokePack; strokes: readonly Stroke[] }) =>
  strokes.map(({ d }) =>
    pack.draw === "fill" ? (
      <path key={d} d={d} fill="currentColor" />
    ) : (
      <path key={d} d={d} stroke="currentColor" stroke-width={pack.side / 36} />
    ),
  );

/** The way of the pen: a circle at the start, and a line with an arrow. The line moves if the learner permits it. */
function Move({ line, side }: { line: readonly Point[]; side: number }) {
  const tip = useId();
  const [x, y] = line[0] as Point;
  return (
    <g class="move" stroke-width={side / 60}>
      <marker id={tip} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
        <path d="M2 1L8 5L2 9" stroke="var(--main)" stroke-width="2" />
      </marker>
      <circle cx={x} cy={y} r={side / 24} />
      <polyline class="line" points={join(line)} pathLength={1} />
      <polyline points={join(line.slice(-2))} stroke="none" marker-end={`url(#${tip})`} />
    </g>
  );
}

/** The line that the learner draws now. It has its own state, so a move of the pen draws only this line again. */
function Pen({ side, onLine }: { side: number; onLine: (line: Point[]) => void }) {
  const [line, setLine] = useState<readonly Point[]>([]);
  const now = useRef<{ id: number; type: string; line: Point[] } | null>(null);

  const add = (event: TargetedPointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const point = [
      ((event.clientX - box.left) / box.width) * side,
      ((event.clientY - box.top) / box.height) * side,
    ] as const;
    now.current?.line.push(point);
    setLine([...(now.current?.line ?? [])]);
  };
  const isOurs = (event: PointerEvent) => event.pointerId === now.current?.id;
  const stop = () => {
    now.current = null;
    setLine([]);
  };
  const width = side / 24;
  return (
    <>
      <polyline points={join(line)} stroke="var(--main)" stroke-width={width} />
      <rect
        width={side}
        height={side}
        fill="transparent"
        onPointerDown={(event) => {
          // One line at a time. But a pen wins, because the hand can touch the screen before it.
          const other = now.current && !(event.pointerType === "pen" && now.current.type === "touch");
          if (event.button !== 0 || other) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          now.current = { id: event.pointerId, type: event.pointerType, line: [] };
          add(event);
        }}
        onPointerMove={(event) => isOurs(event) && add(event)}
        onPointerUp={(event) => {
          if (!isOurs(event)) return;
          add(event);
          const { line } = now.current as { line: Point[] };
          stop();
          onLine(line);
        }}
        onPointerCancel={(event) => isOurs(event) && stop()}
      />
    </>
  );
}

/** The words of the credit, with links. */
const Credit = ({ text }: { text: string }) => (
  <p class="credit" lang={usual}>
    {text.split(/(https:\/\/[^\s),]+)/).map((part, i) => (i % 2 ? <a href={part}>{part}</a> : part))}
  </p>
);

export function Field({ pack, char, language, onDone, styled = true }: FieldProps) {
  const start = () => new Writing(char, pack.characters.get(char) as readonly Stroke[], pack.side, onDone);
  const [writing, setWriting] = useState(start);
  const [view, setView] = useState(writing.view);
  const [looks, setLooks] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLDivElement>(null);
  const hadFocus = useRef(false);
  const { texts, language: spoken } = textsFor(language);
  const { strokes } = writing;
  const { side } = pack;
  const { count, total, hint, phase } = view;
  const done = phase === "done";

  const act = (step: () => void) => () => {
    hadFocus.current = root.current?.contains(document.activeElement) ?? false;
    step();
    setView(writing.view);
  };
  // The buttons go away at the end. A person with a keyboard must not lose the place, if the page did not take it.
  useLayoutEffect(() => {
    if (done && hadFocus.current && document.activeElement === document.body) said.current?.focus();
  }, [done]);

  const next = strokes[count];
  const written = strokes[count - 1];
  const values = { char, count, total };
  return (
    <div class="writing" lang={spoken} ref={root}>
      {styled && <style>{style}</style>}
      <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={fill(texts.field, values)}>
        <g class="cross">
          <path d={`M${side / 2} 0V${side}M0 ${side / 2}H${side}`} vector-effect="non-scaling-stroke" />
        </g>
        <g class="under">
          {looks && !done && <Strokes pack={pack} strokes={strokes} />}
          {hint === "stroke" && next && <Strokes pack={pack} strokes={[next]} />}
        </g>
        <g class="written">
          <Strokes pack={pack} strokes={done ? strokes : strokes.slice(0, count)} />
        </g>
        {view.last === "shown" && written && <Move key={`shown ${count}`} line={written.line} side={side} />}
        {hint === "stroke" && next && <Move key={`hint ${count}`} line={next.line} side={side} />}
        {hint === "start" && next && (
          <g class="move" stroke-width={side / 60}>
            <circle cx={next.line[0]?.[0]} cy={next.line[0]?.[1]} r={side / 24} />
          </g>
        )}
        {!done && <Pen side={side} onLine={(line) => act(() => writing.draw(line))()} />}
      </svg>
      <p class="count">{fill(texts.count, values)}</p>
      <div class="steps" role="status" ref={said} tabIndex={-1}>
        {message(texts, view, strokes, side).map((text) => (
          <p key={text}>{text}</p>
        ))}
      </div>
      {done ? (
        <button
          type="button"
          onClick={() => {
            const fresh = start();
            setWriting(fresh);
            setView(fresh.view);
            setLooks(false);
            said.current?.focus();
          }}
        >
          {texts.again}
        </button>
      ) : (
        <>
          <button type="button" class="main" onClick={act(() => writing.show())}>
            {texts.show}
          </button>
          <button
            type="button"
            aria-pressed={looks}
            onClick={act(() => {
              if (!looks) writing.look();
              setLooks(!looks);
            })}
          >
            {texts.look}
          </button>
          <button type="button" onClick={act(() => writing.clear())}>
            {texts.empty}
          </button>
          <button type="button" onClick={act(() => writing.skip())}>
            {texts.skip}
          </button>
        </>
      )}
      <Credit text={pack.credit} />
    </div>
  );
}

/** Put the writing field into an element. The result is a function that removes it. */
export function writingField(element: Element, props: FieldProps): () => void {
  render(<Field key={props.char} {...props} />, element);
  return () => render(null, element);
}
