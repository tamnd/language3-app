import type { Made, Show } from "../exercises/index.ts";
import { clipAfter, type StepView } from "../player/index.ts";
import { Choice } from "./choice.tsx";
import { Match } from "./match.tsx";
import { ResultBox } from "./result.tsx";
import { AnswerBody, EchoBody, RoleBody } from "./speak.tsx";
import { useStage } from "./stage.ts";
import { ListenTo, New, Own, Readings, Sentence } from "./text.tsx";
import { type Name, t } from "./words.ts";
import { Build, Write } from "./write.tsx";

/** The words that say what the learner must do. */
function task(e: Made): Name {
  if (e.type === "match") return `task-match-${e.by}`;
  if (e.type === "story-ask") return `task-ask-${e.ask}`;
  return `task-${e.type}`;
}

/** One exercise. The frame is the same for all types. */
export function Step({ view }: { view: StepView }) {
  const { player, clips, act } = useStage();
  const { exercise: e, phase, part, parts, number, total } = view;
  const done = phase === "done";
  const waits = e.needs.includes("listen") && !clips;
  return (
    <div data-exercise={e.id} data-type={e.type}>
      <p class="count" id="count">
        {parts > 1 ? t("place", { part, parts, number, total }) : t("exercise", { number, total })}
      </p>
      <progress aria-labelledby="count" max={view.total} value={view.number - 1 + Number(done)} />
      <h1 id="task" tabIndex={-1}>
        {t(task(e))}
      </h1>
      {view.back && phase === "ask" && <p class="note">{t("back")}</p>}
      {waits && <p role="status">{t("soundLoads")}</p>}
      <Body view={view} />
      <ResultBox view={view} />
      {done && ("sentence" in e ? <Sentence of={e.sentence} /> : <ListenTo clip={clipAfter(player.course, e)} />)}
      {(done || e.type === "show") && (
        <button type="button" class="main" data-next={done} onClick={() => act(player.next())}>
          {t("next")}
        </button>
      )}
      {!done && e.needs.length > 0 && (
        <div class="ways">
          {e.needs.map((need) => (
            <button key={need} type="button" class="small" onClick={() => act(player.cannot(need))}>
              {need === "listen" ? t("noListen") : t("noSpeak")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Body({ view }: { view: StepView }) {
  const { exercise: e } = view;
  switch (e.type) {
    case "show":
      return <NewWord exercise={e} />;
    case "match":
      return <Match view={view} exercise={e} />;
    case "pair":
    case "tone":
    case "hear-pick":
    case "story-ask":
      return <Choice view={view} exercise={e} />;
    case "dictation":
    case "tiles":
      return <Build view={view} exercise={e} />;
    case "gap":
    case "change":
    case "say-in":
      return <Write view={view} exercise={e} />;
    case "echo":
      return <EchoBody exercise={e} />;
    case "answer-aloud":
      return <AnswerBody exercise={e} />;
    case "role":
      return <RoleBody exercise={e} />;
  }
}

const NewWord = ({ exercise: e }: { exercise: Show }) => (
  <>
    <div class="word">
      <p class="big">
        <New>{e.word.text}</New>
        <Readings of={e.word.readings} />
      </p>
      <p>
        <Own>{e.word.meanings.join("; ")}</Own>
      </p>
      <ListenTo clip={e.word.clip} />
    </div>
    <Sentence of={e.sentence} at={e.at} />
  </>
);
