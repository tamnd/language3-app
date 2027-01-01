// The screen of one round: the line of the progress, one card, and at the end what the learner can say now.

import { useEffect, useMemo, useReducer, useRef } from "preact/hooks";
import type { Round } from "../cards.ts";
import { SKILLS } from "../data.ts";
import { Session } from "../session.ts";
import { rulesOf } from "../words.ts";
import { CardView } from "./cards.tsx";
import { Icon } from "./icons.tsx";
import { silence } from "./sound.ts";
import { StageContext, useStage } from "./stage.ts";
import { Face, Foot, Hear, Rich, Target } from "./text.tsx";
import { fill } from "./texts.ts";

const isField = (x: EventTarget | null) => x instanceof HTMLInputElement || x instanceof HTMLTextAreaElement;

/** The keys 1 to 9 choose an answer. The key Enter presses the main button when no other button has the focus. */
function onKey(event: KeyboardEvent): void {
  if (event.repeat && event.key === "Enter" && !isField(event.target)) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing || isField(event.target)) return;
  if (/^[1-9]$/.test(event.key)) document.querySelector<HTMLElement>(`[data-key="${event.key}"]`)?.click();
  const free = event.target === document.body || (event.target as Element).matches?.(".card");
  if (event.key === "Enter" && free) {
    event.preventDefault();
    document.querySelector<HTMLElement>(".foot .main")?.click();
  }
}

export function RoundView({ round, seed }: { round: Round; seed: string }) {
  const stage = useStage();
  const { t, record } = stage;
  const session = useMemo(() => new Session(round), [round]);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const box = useRef<HTMLElement>(null);
  const { card, at, isBack } = session;
  const { skill } = round;
  const kept = useRef(false);

  useEffect(() => {
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      silence();
    };
  }, []);
  // A new card starts at its top, and a screen reader starts to read there. A field of the card takes the focus itself.
  useEffect(() => {
    scrollTo(0, 0);
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
  }, [at]);

  if (!card && !kept.current) {
    kept.current = true;
    record.keep(session.results);
    if (skill !== "review") record.finish(skill);
  }
  const answer = (right: boolean, missed?: readonly number[]) => {
    session.answer(right, missed);
    // The button that the learner pressed is dead now. The main button takes its place.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".foot .main")?.focus({ preventScroll: true }));
  };
  const next = () => {
    silence();
    session.next();
    draw(0);
  };
  const part = Math.round(session.line * 100);
  const name = skill === "review" ? t.reviewTitle : t.skills[skill];
  return (
    <StageContext.Provider value={{ ...stage, skill }}>
      <div class={`round of-${skill}`} data-seed={seed} data-at={at}>
        <header class="bar">
          <a class="close" href="#unit" aria-label={t.close}>
            <Icon name="close" />
          </a>
          <div
            class="progress"
            role="progressbar"
            aria-label={t.progress}
            aria-valuenow={part}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${part}%` }} />
          </div>
          <h1>{name}</h1>
          <Readings />
        </header>
        <main class="card" tabIndex={-1} ref={box} key={at} data-kind={card?.kind ?? "end"} aria-label={name}>
          {card ? <CardView card={card} back={isBack} onAnswer={answer} onNext={next} /> : <End round={round} />}
        </main>
      </div>
    </StageContext.Provider>
  );
}

/** Show or hide the readings above the signs. */
export function Readings() {
  const { t, source } = useStage();
  const [, draw] = useReducer((n: number) => n + 1, 0);
  if (!rulesOf(source.unit.book.target).readings) return null;
  const { dataset } = document.documentElement;
  const on = dataset.readings !== "off";
  return (
    <button
      type="button"
      class="link readings"
      aria-pressed={on}
      onClick={() => {
        dataset.readings = on ? "off" : "on";
        try {
          localStorage.setItem("lessons.readings", dataset.readings);
        } catch {
          // The choice is then only for this page.
        }
        draw(0);
      }}
    >
      {t.readings}
    </button>
  );
}

function End({ round }: { round: Round }) {
  const { t, record, source, picture, after } = useStage();
  const mood = Object.keys(source.unit.people).find((who) => picture(`face-${who}-happy`));
  const next = SKILLS.find((skill) => !record.steps.includes(skill));
  return (
    <>
      <div class="end-face">{mood && <Face who={mood} mood="happy" />}</div>
      {round.now.length ? (
        <>
          <h2>{t.now}</h2>
          <dl class="now">
            {round.now.map((x, i) => (
              <div key={i}>
                <dt>
                  <Target>{x.text}</Target> <Hear text={x.text} />
                </dt>
                <dd>
                  <Rich>{x.meaning}</Rich>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <h2>{t.nowReview}</h2>
      )}
      {!next && <p>{t.allDone}</p>}
      <Foot>
        {(next || after) && (
          <a class="link" href="#unit">
            {t.home}
          </a>
        )}
        <a class="main" href={next ? `#${next}` : (after ?? "#unit")}>
          {next ? fill(t.nextStep, { step: t.skills[next] }) : after ? t.nextUnit : t.home}
        </a>
      </Foot>
    </>
  );
}
