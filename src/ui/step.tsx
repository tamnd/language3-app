import type { Made, Show } from "../exercises/index.ts";
import { clipAfter, type StepView } from "../player/index.ts";
import { Choice } from "./choice.tsx";
import { Match } from "./match.tsx";
import { ResultBox } from "./result.tsx";
import { AnswerBody, EchoBody, RoleBody } from "./speak.tsx";
import { useStage } from "./stage.ts";
import { ListenTo, ReadingSwitch, Sentence, WordBox } from "./text.tsx";
import { type Name, t, WAYS } from "./words.ts";
import { Build, Write } from "./write.tsx";

/** The words that say what the learner must do. */
function task(e: Made): Name {
  if (e.type === "match") return `task-match-${e.by}`;
  if (e.type === "script-pick" || e.type === "script-type") return `task-${e.type}-${e.ask}`;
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
      {done && <After exercise={e} />}
      {(done || e.type === "show") && (
        <button type="button" class="main" data-next={done} onClick={() => act(player.next())}>
          {t("next")}
        </button>
      )}
      {!done && e.needs.length > 0 && (
        <div class="ways">
          {e.needs.map((need) => (
            <button key={need} type="button" class="small" onClick={() => act(player.cannot(need))}>
              {t(WAYS[need].cannot, { language: player.course.name })}
            </button>
          ))}
        </div>
      )}
      <ReadingSwitch />
    </div>
  );
}

/** What the learner sees and hears after the answer. */
function After({ exercise: e }: { exercise: Made }) {
  const { course } = useStage().player;
  if ("sentence" in e) return <Sentence of={e.sentence} />;
  if ("word" in e) return <WordBox of={e.word} />;
  return <ListenTo clip={clipAfter(course, e)} />;
}

function Body({ view }: { view: StepView }) {
  const { exercise: e } = view;
  switch (e.type) {
    case "show":
      return <NewWord exercise={e} />;
    case "match":
      return <Match view={view} exercise={e} />;
    case "script-pick":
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
    case "script-type":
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
    <WordBox of={e.word} />
    <Sentence of={e.sentence} at={e.at} />
  </>
);
